// The voice server over a real socket, with fake services. The fakes implement the three
// interfaces in services.ts and use no provider type, so a local backend could stand in the same way.

import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { decodeAudio, encodeAudio, PROTOCOL_VERSION, type ClientMessage, type ServerMessage } from '../voice/protocol.ts';
import type { LineRow } from '../voice/session-log.ts';
import { VOICES } from '../voice/voices.ts';
import { startServer, type RunningServer } from './server.ts';
import { memorySessionLogs, type SessionLogOpener } from './session-log.ts';
import type { InterpretRequest, Services, SpeechToText, SttTurn, Voice } from './services.ts';
import { SpendMeter } from './spend.ts';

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

async function start(services: Services, meter = new SpendMeter(5), openLog: SessionLogOpener = memorySessionLogs().open) {
  server = await startServer({ services, meter, keys: [KEY], port: 0, openLog });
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
    server = await startServer({ services: f.services, meter: new SpendMeter(5), keys: [KEY], port: 0, log: (l) => logged.push(l), openLog: memorySessionLogs().open });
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
    server = await startServer({ services: f.services, meter: new SpendMeter(5), keys: [KEY], port: 0, openLog: memorySessionLogs().open });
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
    // Room for one interpret's ceiling ($0.0011), not for a second after the first's $0.0003.
    const meter = new SpendMeter(0.0012);
    const c = await start(f.services, meter);
    c.send({ type: 'interpret', id: 1, prompt: 'P', context: 'C', transcript: 'T', schema: null });
    await c.next('answer', 1);
    expect(meter.spent).toBeCloseTo(0.0003, 12);
    c.send({ type: 'interpret', id: 2, prompt: 'P', context: 'C', transcript: 'T', schema: null });
    const refused = await c.next('error', 2);
    expect(refused.where).toBe('interpret');
    expect(refused.message).toMatch(/^spend cap: \$0\.0003 spent \+ up to \$0\.0011 for this interpret would pass --max-spend \$0\.0012$/);
  });

  it('a failed or cancelled request gives its reservation back', async () => {
    const f = fakes();
    const services: Services = {
      stt: { startTurn: (o) => ({ ...f.services.stt.startTurn(o), finish: () => Promise.reject(new Error('no final transcript')) }) },
      interpreter: { interpret: () => Promise.reject(new Error('HTTP 500')) },
      voices: { ...f.services.voices, elevenlabs: { speak: () => Promise.reject(new Error('HTTP 500')) } },
    };
    const meter = new SpendMeter(1);
    /** What's held in flight: the whole cap can be reserved only when nothing is. */
    const nothingHeld = () => {
      try {
        meter.settle(meter.reserve(1, 'check'), 0);
        return true;
      } catch {
        return false;
      }
    };
    const c = await start(services, meter);
    c.send({ type: 'interpret', id: 1, prompt: 'P', context: 'C', transcript: 'T', schema: null });
    await c.next('error', 1);
    expect(nothingHeld(), 'after a failed interpret').toBe(true);
    c.send({ type: 'speak', id: 2, voice: 'Daniel', text: 'Wilco.' });
    await c.next('error', 2);
    expect(nothingHeld(), 'after a failed speak').toBe(true);
    c.send({ type: 'stt-start', id: 3, hints: [] });
    c.send({ type: 'stt-end', id: 3 });
    await c.next('error', 3);
    expect(nothingHeld(), 'after a failed turn').toBe(true);
    c.send({ type: 'stt-start', id: 4, hints: [] });
    c.send({ type: 'stt-cancel', id: 4 });
    c.send({ type: 'speak', id: 5, voice: 'Gary', text: 'Wilco.' });
    await c.next('speak-end', 5);
    expect(meter.spent).toBeCloseTo(0.0002, 12);
    const open = () => meter.reserve(1 - 0.0002, 'check');
    expect(open, 'after a cancelled turn').not.toThrow();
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
    server = await startServer({ services: fakes().services, meter: new SpendMeter(5), keys: [KEY], port: 0, log: (l) => logged.push(l), openLog: logs.open });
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
});
