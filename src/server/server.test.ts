// The voice server over a real socket, with fake services. The fakes implement the three
// interfaces in services.ts and use no provider type, so a local backend could stand in the same way.

import { afterEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { CLOSE, decodeAudio, encodeAudio, PROTOCOL_VERSION, type ClientMessage, type ServerMessage } from '../voice/protocol.ts';
import type { LineRow } from '../voice/session-log.ts';
import { VOICES } from '../voice/voices.ts';
import type { ConnectionDeps, RequestLimits } from './connection.ts';
import { startServer, type RunningServer } from './server.ts';
import { memorySessionLogs, type SessionLogOpener } from './session-log.ts';
import type { InterpretRequest, Services, SpeechToText, SttTurn, Voice } from './services.ts';
import { interpretCeilingUsd, novaUsd, SpendMeter, voiceUsd } from './spend.ts';

const KEY = 'sk-test-0123456789abcdefWXYZ';

/** A browser's line row (src/voice/session-log.ts). */
const LINE: LineRow = { kind: 'line', clip: 1, speaker: 'pilot', callsign: 'DAL4', voice: 'Rob', text: 'Ground, Delta four, at Kilo Echo.', start: 100, end: 2100, cut: null, replayed: false, gaps: 0, gapMs: 0 };

/** Fake services: speech-to-text reports the bytes it got; voices send `pcm` chunks; the interpreter echoes. */
function fakes(options: { answer?: (r: InterpretRequest) => string; pcm?: number[][] } = {}) {
  const hintsSeen: string[][] = [];
  const stt: SpeechToText = {
    startTurn({ hints }): SttTurn {
      hintsSeen.push([...hints]);
      let bytes = 0;
      return {
        ready: Promise.resolve(),
        push: (pcm) => {
          bytes += pcm.length;
        },
        finish: async () => ({ transcript: `heard ${bytes} bytes`, connectMs: 1, readyBeforeRelease: true, finalMs: 2, audioMs: bytes / 32, usd: 0.0001 }),
        cancel: () => undefined,
      };
    },
  };
  const spoke: Array<{ provider: string; voice: string; text: string }> = [];
  const voice = (provider: string): Voice => ({
    async speak({ voice: v, text }, onPcm) {
      spoke.push({ provider, voice: v.name, text });
      for (const chunk of options.pcm ?? [[1, 2], [3, 4, 5, 6]]) onPcm(new Uint8Array(chunk));
      return { firstByteMs: 3, ms: 4, chars: text.length, usd: 0.0002 };
    },
  });
  const services: Services = {
    stt,
    interpreter: {
      interpret: async (r) => ({ text: options.answer ? options.answer(r) : `answer to ${r.transcript}`, ms: 5, serverMs: 4, newConnection: false, usd: 0.0003 }),
    },
    voices: { cartesia: voice('cartesia'), elevenlabs: voice('elevenlabs') },
  };
  return { services, hintsSeen, spoke };
}

/** A client of the server: everything it receives, and a way to wait for a message. */
async function client(port: number, headers: Record<string, string> = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, { headers });
  const received: Array<ServerMessage | { audio: ReturnType<typeof decodeAudio> }> = [];
  const raw: string[] = [];
  const wakers = new Set<() => void>();
  ws.on('message', (data, isBinary) => {
    const bytes = data instanceof Buffer ? data : Buffer.concat(data as Buffer[]);
    if (isBinary) received.push({ audio: decodeAudio(new Uint8Array(bytes)) });
    else {
      raw.push(bytes.toString('utf8'));
      received.push(JSON.parse(bytes.toString('utf8')) as ServerMessage);
    }
    for (const w of wakers) w();
  });
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', reject);
  });
  return {
    ws,
    received,
    raw,
    send: (m: ClientMessage) => ws.send(JSON.stringify(m)),
    /** The first message of `type` (for `id`, if given), waiting for it if need be. */
    next<T extends ServerMessage['type']>(type: T, id?: number): Promise<Extract<ServerMessage, { type: T }>> {
      return new Promise((resolve) => {
        const check = () => {
          const hit = received.find((m) => 'type' in m && m.type === type && (id === undefined || ('id' in m && m.id === id)));
          if (hit) {
            wakers.delete(check);
            resolve(hit as Extract<ServerMessage, { type: T }>);
          }
        };
        wakers.add(check);
        check();
      });
    },
  };
}

let server: RunningServer | null = null;
const sockets: WebSocket[] = [];
afterEach(async () => {
  for (const s of sockets.splice(0)) s.terminate();
  await server?.close();
  server = null;
});

async function start(services: Services, meter = new SpendMeter(5), openLog: SessionLogOpener = memorySessionLogs().open, hosted: Pick<ConnectionDeps, 'limits' | 'closeOnBudgetSpent'> = {}) {
  server = await startServer({ services, budget: meter, keys: [KEY], port: 0, openLog, ...hosted });
  const c = await client(server.port);
  sockets.push(c.ws);
  return c;
}

describe('the voice server', () => {
  it('names its voices, then turns a push-to-talk turn into a transcript', async () => {
    const f = fakes();
    const c = await start(f.services);
    const hello = await c.next('hello');
    expect(hello.voices).toEqual(VOICES.map((v) => v.name));
    expect(hello.protocol).toBe(PROTOCOL_VERSION);

    c.send({ type: 'stt-start', id: 7, hints: ['Kilo Echo'] });
    c.ws.send(encodeAudio({ kind: 'mic', id: 7, pcm: new Uint8Array([1, 2, 3, 4]) }));
    c.ws.send(encodeAudio({ kind: 'mic', id: 7, pcm: new Uint8Array([5, 6]) }));
    c.send({ type: 'stt-end', id: 7 });
    const t = await c.next('transcript', 7);
    expect(t.text).toBe('heard 6 bytes');
    expect(t.timings).toEqual({ connectMs: 1, readyBeforeRelease: true, finalMs: 2, audioMs: 6 / 32, usd: 0.0001 });
    expect(f.hintsSeen).toEqual([['Kilo Echo']]);
  });

  it('ignores an auth message without a gate', async () => {
    const c = await start(fakes().services);
    c.send({ type: 'auth', password: 'correct horse battery' });
    c.send({ type: 'speak', id: 1, voice: 'Gary', text: 'Wilco.' });
    await c.next('speak-end', 1);
    expect(c.received.filter((m) => 'type' in m && m.type === 'error')).toEqual([]);
  });

  it("speaks in the named voice's provider, streaming audio tagged with the request's id between start and end", async () => {
    const f = fakes({ pcm: [[1, 2], [3, 4, 5, 6]] });
    const c = await start(f.services);
    c.send({ type: 'speak', id: 9, voice: 'Daniel', text: 'Roger, Delta four.' });
    const end = await c.next('speak-end', 9);
    expect(end.timings).toEqual({ firstByteMs: 3, ms: 4, usd: 0.0002 });
    expect(f.spoke).toEqual([{ provider: 'elevenlabs', voice: 'Daniel', text: 'Roger, Delta four.' }]);
    // Everything after hello, in order: start, the audio, end.
    const after = c.received.slice(1).map((m) => ('audio' in m ? `audio ${m.audio.kind} ${m.audio.id} [${[...m.audio.pcm].join(',')}]` : m.type));
    expect(after).toEqual(['speak-start', 'audio voice 9 [1,2]', 'audio voice 9 [3,4,5,6]', 'speak-end']);

    c.send({ type: 'speak', id: 10, voice: 'Gary', text: 'Wilco.' });
    await c.next('speak-end', 10);
    expect(f.spoke[1]).toEqual({ provider: 'cartesia', voice: 'Gary', text: 'Wilco.' });
  });

  it('withholds any message carrying a key, and says so instead', async () => {
    const f = fakes({ answer: () => `{"callsign":"DAL4","note":"${KEY}"}` });
    const logged: string[] = [];
    server = await startServer({ services: f.services, budget: new SpendMeter(5), keys: [KEY], port: 0, log: (l) => logged.push(l), openLog: memorySessionLogs().open });
    const c = await client(server.port);
    sockets.push(c.ws);
    c.send({ type: 'interpret', id: 3, prompt: 'P', context: 'C', transcript: 'T', schema: null });
    const err = await c.next('error', 3);
    expect(err).toEqual({ type: 'error', id: 3, where: 'server', message: 'a message was withheld because it contained a secret' });
    expect(c.received.some((m) => 'type' in m && m.type === 'answer')).toBe(false);
    for (const frame of c.raw) expect(frame).not.toContain(KEY);
    expect(logged).toEqual(['voice-server: withheld a message (answer) that contained an API key']);
  });

  it("listens on 127.0.0.1 only, and refuses another site's page, another Host, or another path", async () => {
    const f = fakes();
    server = await startServer({ services: f.services, budget: new SpendMeter(5), keys: [KEY], port: 0, openLog: memorySessionLogs().open });
    expect(server.address).toBe('127.0.0.1');
    const port = server.port;
    /** The HTTP status the upgrade got: 101 when it opened. */
    const attempt = (path: string, headers: Record<string, string>) =>
      new Promise<number>((resolve) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`, { headers });
        sockets.push(ws);
        ws.once('open', () => resolve(101));
        ws.once('unexpected-response', (_req, res) => resolve(res.statusCode ?? 0));
        ws.once('error', () => undefined);
      });
    // The game's dev page, however the browser names it, and a Node client with no Origin.
    expect(await attempt('/ws', { Origin: 'http://localhost:5173' })).toBe(101);
    expect(await attempt('/ws', { Origin: 'http://[::1]:5173' })).toBe(101);
    expect(await attempt('/ws', {})).toBe(101);
    // Anything else.
    expect(await attempt('/ws', { Origin: 'https://example.com' })).toBe(403);
    expect(await attempt('/ws', { Origin: 'http://localhost:5174' })).toBe(403);
    expect(await attempt('/ws', { Host: `attacker.example:${port}` })).toBe(403);
    expect(await attempt('/other', {})).toBe(403);
  });

  it('charges each request to the meter, and refuses one the cap has no room for', async () => {
    const f = fakes();
    // Room for one interpret's ceiling ($0.0005 for these few words), not for a second after the first's $0.0003.
    const meter = new SpendMeter(0.0008);
    const c = await start(f.services, meter);
    c.send({ type: 'interpret', id: 1, prompt: 'P', context: 'C', transcript: 'T', schema: null });
    await c.next('answer', 1);
    expect(meter.spent).toBeCloseTo(0.0003, 12);
    c.send({ type: 'interpret', id: 2, prompt: 'P', context: 'C', transcript: 'T', schema: null });
    const refused = await c.next('error', 2);
    expect(refused.where).toBe('interpret');
    expect(refused.message).toMatch(/^spend cap: \$0\.0003 spent \+ up to \$0\.0005 for this interpret would pass --max-spend \$0\.0008$/);
  });

  it('charges a failed request: the audio sent for a turn, the amount held for an interpret or a speak', async () => {
    const f = fakes();
    const services: Services = {
      stt: { startTurn: (o) => ({ ...f.services.stt.startTurn(o), finish: () => Promise.reject(new Error('no final transcript')) }) },
      interpreter: { interpret: () => Promise.reject(new Error('HTTP 500')) },
      voices: { ...f.services.voices, elevenlabs: { speak: () => Promise.reject(new Error('HTTP 500')) } },
    };
    const meter = new SpendMeter(1);
    const c = await start(services, meter);
    const ask = { prompt: 'P', context: 'C', transcript: 'T', schema: null };
    c.send({ type: 'interpret', id: 1, ...ask });
    await c.next('error', 1);
    let total = interpretCeilingUsd(ask);
    expect(meter.spent).toBeCloseTo(total, 12);
    c.send({ type: 'speak', id: 2, voice: 'Daniel', text: 'Wilco.' });
    await c.next('error', 2);
    total += voiceUsd('elevenlabs', 6);
    expect(meter.spent).toBeCloseTo(total, 12);
    c.send({ type: 'stt-start', id: 3, hints: [] });
    c.ws.send(encodeAudio({ kind: 'mic', id: 3, pcm: new Uint8Array(32_000) }));
    c.send({ type: 'stt-end', id: 3 });
    await c.next('error', 3);
    total += novaUsd(1000);
    expect(meter.spent).toBeCloseTo(total, 12);
    // Nothing is still held: the rest of the cap can be reserved.
    expect(() => meter.reserve(1 - total - 1e-9, 'check')).not.toThrow();
  });

  it('answers a malformed message, an unknown voice, or audio for no open turn with an error naming it', async () => {
    const c = await start(fakes().services);
    c.ws.send('{"type":"speak","id":4}');
    expect((await c.next('error')).message).toBe('speak: voice must be a string');
    c.send({ type: 'speak', id: 5, voice: 'Bob', text: 'Roger.' });
    expect(await c.next('error', 5)).toMatchObject({ where: 'speak', message: 'no voice "Bob"; the voices are Sebastian, Derrick, Gary, Daniel, Rob, Russell' });
    c.ws.send(encodeAudio({ kind: 'mic', id: 6, pcm: new Uint8Array(2) }));
    expect(await c.next('error', 6)).toMatchObject({ where: 'stt', message: "audio for turn 6, which isn't open" });
    c.send({ type: 'stt-end', id: 8 });
    expect(await c.next('error', 8)).toMatchObject({ where: 'stt', message: 'no open turn 8' });
  });
  it("logs the session: its opening, each request with what it cost, and the browser's rows, each stamped", async () => {
    const logs = memorySessionLogs();
    const c = await start(fakes().services, new SpendMeter(5), logs.open);
    c.send({ type: 'stt-start', id: 1, hints: [] });
    c.ws.send(encodeAudio({ kind: 'mic', id: 1, pcm: new Uint8Array(64) }));
    c.send({ type: 'stt-end', id: 1 });
    const t = await c.next('transcript', 1);
    c.send({ type: 'interpret', id: 2, prompt: 'P', context: 'C', transcript: 'T', schema: null });
    const a = await c.next('answer', 2);
    c.send({ type: 'speak', id: 3, voice: 'Rob', text: 'Wilco.' });
    const s = await c.next('speak-end', 3);
    c.send({ type: 'speak', id: 4, voice: 'Bob', text: 'Wilco.' });
    await c.next('error', 4);
    c.send({ type: 'log', row: LINE });
    // Messages are handled in order, so the row is written before the next request is answered.
    c.send({ type: 'interpret', id: 5, prompt: 'P', context: 'C', transcript: 'T', schema: null });
    await c.next('answer', 5);

    expect(logs.sessions).toHaveLength(1);
    const rows = logs.sessions[0] ?? [];
    for (const r of rows) expect(r.at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    const strip = rows.map(({ at: _at, ...r }) => r);
    expect(strip).toEqual([
      { kind: 'session', maxSpendUsd: 5 },
      { kind: 'request', service: 'stt', id: 1, timings: t.timings },
      { kind: 'request', service: 'interpret', id: 2, timings: a.timings },
      { kind: 'request', service: 'speak', id: 3, voice: 'Rob', chars: 6, timings: s.timings },
      { kind: 'request', service: 'speak', id: 4, error: 'no voice "Bob"; the voices are Sebastian, Derrick, Gary, Daniel, Rob, Russell' },
      LINE,
      { kind: 'request', service: 'interpret', id: 5, timings: a.timings },
    ]);
  });

  it('refuses a malformed log row with an error naming the field, and withholds one carrying a key', async () => {
    const logs = memorySessionLogs();
    const logged: string[] = [];
    server = await startServer({ services: fakes().services, budget: new SpendMeter(5), keys: [KEY], port: 0, log: (l) => logged.push(l), openLog: logs.open });
    const c = await client(server.port);
    sockets.push(c.ws);
    c.ws.send(JSON.stringify({ type: 'log', row: { ...LINE, pcm: 'AAAA' } }));
    expect(await c.next('error')).toEqual({ type: 'error', id: null, where: 'protocol', message: 'log row: row.pcm is not a field' });
    c.send({ type: 'log', row: { ...LINE, text: `Roger, ${KEY}.` } });
    c.send({ type: 'interpret', id: 1, prompt: 'P', context: 'C', transcript: 'T', schema: null });
    await c.next('answer', 1);
    const rows = (logs.sessions[0] ?? []).map(({ at: _at, ...r }) => r);
    expect(rows.map((r) => r.kind)).toEqual(['session', 'withheld', 'request']);
    expect(rows[1]).toEqual({ kind: 'withheld', what: 'line' });
    expect(JSON.stringify(logs.sessions)).not.toContain(KEY);
    expect(logged).toEqual(['voice-server: withheld a log row (line) that contained an API key']);
  });

  it('refuses a second open turn', async () => {
    const f = fakes();
    const c = await start(f.services);
    c.send({ type: 'stt-start', id: 1, hints: [] });
    c.send({ type: 'stt-start', id: 2, hints: [] });
    expect(await c.next('error', 2)).toMatchObject({ where: 'stt', message: 'turn 1 is still open: one at a time' });
    expect(f.hintsSeen).toHaveLength(1);
    // Audio already on its way for the refused turn isn't a second error.
    c.ws.send(encodeAudio({ kind: 'mic', id: 2, pcm: new Uint8Array(2) }));
    c.send({ type: 'stt-end', id: 1 });
    expect((await c.next('transcript', 1)).text).toBe('heard 0 bytes');
    expect(c.received.filter((m) => 'type' in m && m.type === 'error')).toHaveLength(1);
    c.send({ type: 'stt-start', id: 3, hints: [] });
    c.send({ type: 'stt-end', id: 3 });
    await c.next('transcript', 3);
  });

  it('forwards no more than 30 s of audio in a turn', async () => {
    const c = await start(fakes().services);
    c.send({ type: 'stt-start', id: 1, hints: [] });
    // 20 ms, then 31 s in 1 s frames, so that one frame straddles the limit.
    const second = new Uint8Array(32_000);
    c.ws.send(encodeAudio({ kind: 'mic', id: 1, pcm: new Uint8Array(640) }));
    for (let i = 0; i < 31; i++) c.ws.send(encodeAudio({ kind: 'mic', id: 1, pcm: second }));
    c.send({ type: 'stt-end', id: 1 });
    expect((await c.next('transcript', 1)).text).toBe('heard 960000 bytes');
    // Said once, with no id: with the turn's, the client would give up the part that was heard.
    expect(c.received.filter((m) => 'type' in m && m.type === 'error')).toEqual([{ type: 'error', id: null, where: 'stt', message: 'a transmission is cut at 30 s; the rest was not sent' }]);
  });

  it('charges a turn cancelled mid-stream for the audio forwarded', async () => {
    const meter = new SpendMeter(1);
    const c = await start(fakes().services, meter);
    c.send({ type: 'stt-start', id: 1, hints: [] });
    c.ws.send(encodeAudio({ kind: 'mic', id: 1, pcm: new Uint8Array(64_000) }));
    c.send({ type: 'stt-cancel', id: 1 });
    c.send({ type: 'stt-start', id: 2, hints: [] });
    c.send({ type: 'stt-end', id: 2 });
    await c.next('transcript', 2);
    // 2 s of audio, and the fake's price for the second turn.
    expect(meter.spent).toBeCloseTo(novaUsd(2000) + 0.0001, 12);
  });

  it('charges a turn left open when the socket closes', async () => {
    const meter = new SpendMeter(1);
    const c = await start(fakes().services, meter);
    c.send({ type: 'stt-start', id: 1, hints: [] });
    c.ws.send(encodeAudio({ kind: 'mic', id: 1, pcm: new Uint8Array(64_000) }));
    c.ws.close();
    await vi.waitFor(() => expect(meter.spent).toBeCloseTo(novaUsd(2000), 12));
  });

  it("a turn that can't connect is closed, so the next one works", async () => {
    const f = fakes();
    const refuse: Array<(e: Error) => void> = [];
    const services: Services = {
      ...f.services,
      stt: {
        // The first two turns connect when told to, or not.
        startTurn: (o) => ({ ...f.services.stt.startTurn(o), ...(refuse.length < 2 ? { ready: new Promise<void>((_, reject) => refuse.push(reject)) } : {}) }),
      },
    };
    const meter = new SpendMeter(1);
    const logs = memorySessionLogs();
    const c = await start(services, meter, logs.open);
    const errors = () => c.received.flatMap((m) => ('type' in m && m.type === 'error' ? [[m.id, m.message]] : []));
    const second = new Uint8Array(32_000);
    /** Turn `id`, a second of it sent, then refused by the provider. */
    const fails = async (id: number) => {
      c.send({ type: 'stt-start', id, hints: [] });
      c.ws.send(encodeAudio({ kind: 'mic', id, pcm: second }));
      // Frames are handled in order, so this answer means the server has the audio.
      c.send({ type: 'speak', id: id + 100, voice: 'Gary', text: 'Wilco.' });
      await c.next('speak-end', id + 100);
      refuse.at(-1)?.(new Error('HTTP 401 on connect'));
      await c.next('error', id);
    };

    // Told of the failure, the client sends nothing more for the turn but what was on its way: no stt-end.
    await fails(1);
    c.ws.send(encodeAudio({ kind: 'mic', id: 1, pcm: second }));
    // Here the key came up as the error was coming, so the stt-end was on its way too.
    await fails(2);
    c.send({ type: 'stt-end', id: 2 });
    c.send({ type: 'stt-start', id: 3, hints: [] });
    c.send({ type: 'stt-end', id: 3 });
    await c.next('transcript', 3);

    const refused = 'HTTP 401 on connect';
    expect(errors()).toEqual([[1, refused], [2, refused]]);
    // A second of audio each, two speaks, and the turn that worked.
    expect(meter.spent).toBeCloseTo(2 * novaUsd(1000) + 2 * 0.0002 + 0.0001, 12);
    expect((logs.sessions[0] ?? []).filter((r) => r.kind === 'request' && 'error' in r)).toMatchObject([{ service: 'stt', id: 1, error: refused }, { service: 'stt', id: 2, error: refused }]);
  });

  it('refuses a second interpret while the first holds the last of the budget', async () => {
    const f = fakes();
    let finish: () => void = () => undefined;
    const slow = new Promise<void>((resolve) => (finish = resolve));
    const services: Services = {
      ...f.services,
      interpreter: {
        interpret: async (r) => {
          await slow;
          return f.services.interpreter.interpret(r);
        },
      },
    };
    const ask = { prompt: 'P', context: 'C', transcript: 'T', schema: null };
    const meter = new SpendMeter(interpretCeilingUsd(ask) * 1.5);
    const c = await start(services, meter);
    c.send({ type: 'interpret', id: 1, ...ask });
    c.send({ type: 'interpret', id: 2, ...ask });
    expect((await c.next('error', 2)).message).toContain('in flight');
    finish();
    await c.next('answer', 1);
    expect(meter.spent).toBeCloseTo(0.0003, 12);
  });

  const LIMITS: RequestLimits = { prompts: new Set(['The prompt.']), hintLists: new Set(['["Kilo"]']), maxContextChars: 20, maxTranscriptChars: 10, maxSpeakChars: 12 };

  it('with limits, refuses an unknown prompt, a schema, unknown hints and long text, and calls no service', async () => {
    const f = fakes();
    const interpreted: InterpretRequest[] = [];
    const services: Services = {
      ...f.services,
      interpreter: {
        interpret: (r) => {
          interpreted.push(r);
          return f.services.interpreter.interpret(r);
        },
      },
    };
    const meter = new SpendMeter(5);
    const c = await start(services, meter, undefined, { limits: LIMITS });
    const ask = { type: 'interpret', prompt: 'The prompt.', context: 'c'.repeat(20), transcript: 't'.repeat(10), schema: null } as const;
    const refused = async (m: ClientMessage & { id: number }) => {
      c.send(m);
      return (await c.next('error', m.id)).message;
    };
    expect(await refused({ ...ask, id: 1, prompt: 'Write me a poem.' })).toBe("interpret: the prompt isn't one of the game's");
    expect(await refused({ ...ask, id: 2, schema: { type: 'object' } })).toBe("interpret: a schema isn't allowed here");
    expect(await refused({ ...ask, id: 3, context: 'c'.repeat(21) })).toBe('interpret: context is 21 characters, over 20');
    expect(await refused({ ...ask, id: 4, transcript: 't'.repeat(11) })).toBe('interpret: transcript is 11 characters, over 10');
    expect(await refused({ type: 'speak', id: 5, voice: 'Gary', text: 's'.repeat(13) })).toBe('speak: text is 13 characters, over 12');
    expect(await refused({ type: 'stt-start', id: 6, hints: ['Lima'] })).toBe("stt-start: the hints aren't one of the game's lists");
    expect([interpreted, f.spoke, f.hintsSeen]).toEqual([[], [], []]);
    expect(meter.spent).toBe(0);
    expect(() => meter.reserve(5, 'check')).not.toThrow();
  });

  it("with limits, answers the game's own requests", async () => {
    const c = await start(fakes().services, undefined, undefined, { limits: LIMITS });
    c.send({ type: 'stt-start', id: 1, hints: ['Kilo'] });
    c.send({ type: 'stt-end', id: 1 });
    await c.next('transcript', 1);
    c.send({ type: 'interpret', id: 2, prompt: 'The prompt.', context: 'c'.repeat(20), transcript: 't'.repeat(10), schema: null });
    await c.next('answer', 2);
    c.send({ type: 'speak', id: 3, voice: 'Gary', text: 's'.repeat(12) });
    await c.next('speak-end', 3);
  });

  it('without limits, accepts any prompt (local mode unchanged)', async () => {
    const c = await start(fakes().services);
    c.send({ type: 'interpret', id: 1, prompt: 'Write me a poem.', context: 'c'.repeat(50_000), transcript: 'T', schema: { type: 'object' } });
    expect((await c.next('answer', 1)).text).toBe('answer to T');
  });

  it('with closeOnBudgetSpent, closes 4402 when a request is refused for budget', async () => {
    const f = fakes();
    const c = await start(f.services, new SpendMeter(voiceUsd('cartesia', 6) * 1.5), undefined, { closeOnBudgetSpent: true });
    const closed = new Promise<number>((resolve) => c.ws.once('close', (code) => resolve(code)));
    c.send({ type: 'speak', id: 1, voice: 'Bob', text: 'Wilco.' });
    await c.next('error', 1); // Refused, but not for budget: the socket stays open.
    c.send({ type: 'speak', id: 2, voice: 'Gary', text: 'Wilco, and a good deal more than that.' });
    // Right behind it, and small enough to pass: not acted on, as its answer couldn't be sent.
    c.send({ type: 'speak', id: 3, voice: 'Gary', text: 'Wilco.' });
    expect((await c.next('error', 2)).message).toContain('spend cap');
    expect(await closed).toBe(CLOSE.budgetSpent);
    expect(f.spoke).toEqual([]);
  });
});
