import { afterEach, describe, expect, it, vi } from 'vitest';
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import type { RadioLine } from '../../voice/lines.ts';
import { CLOSE, decodeAudio, encodeAudio, PROTOCOL_VERSION, type ServerMessage } from '../../voice/protocol.ts';
import type { Clip } from '../../voice/radio.ts';
import { requestsHash } from '../../voice/requests.ts';
import type { LineRow } from '../../voice/session-log.ts';
import { VOICES, voiceNamed } from '../../voice/voices.ts';
import { connectVoice, INTERPRET_TIMEOUT_MS, ProtocolMismatchError, STT_END_TIMEOUT_MS, VoiceCloseError, type SocketLike } from './voice-client.ts';

const TEST = loadAirport(testAirport);

class FakeSocket implements SocketLike {
  binaryType = 'blob';
  onmessage: SocketLike['onmessage'] = null;
  onopen: SocketLike['onopen'] = null;
  onclose: SocketLike['onclose'] = null;
  onerror: SocketLike['onerror'] = null;
  readonly sent: unknown[] = [];
  closed = false;
  send(data: string | Uint8Array<ArrayBuffer>): void {
    if (typeof data === 'string') this.sent.push(JSON.parse(data));
    else {
      const f = decodeAudio(data);
      this.sent.push({ [f.kind]: f.id, pcm: [...f.pcm] });
    }
  }
  close(): void {
    this.closed = true;
  }
  open(): void {
    this.onopen?.({} as Event);
  }
  server(m: ServerMessage): void {
    this.onmessage?.({ data: JSON.stringify(m) } as MessageEvent);
  }
  audio(id: number, bytes: number[]): void {
    const frame = encodeAudio({ kind: 'voice', id, pcm: new Uint8Array(bytes) });
    this.onmessage?.({ data: frame.buffer.slice(frame.byteOffset, frame.byteOffset + frame.byteLength) } as MessageEvent);
  }
  hello(voices = VOICES.map((v) => v.name), protocol = PROTOCOL_VERSION, hashes: Record<string, string> | null = null): void {
    this.server({ type: 'hello', voices, protocol, hashes });
  }
}

const clip = (id: number, text: string, voice = 'Gary'): Clip => ({ id, line: { speaker: 'pilot', callsign: 'DAL4', text } satisfies RadioLine, voice: voiceNamed(voice) });

/** What a clip received: its audio bytes, and how it ended. */
function listen() {
  const got = { pcm: [] as number[][], end: undefined as string | null | undefined };
  return { got, onPcm: (pcm: Uint8Array) => got.pcm.push([...pcm]), onEnd: (e: string | null) => (got.end = e) };
}

const timings = { firstByteMs: 1, ms: 2, usd: 0 };

describe('the voice client', () => {
  it("connects on the server's hello, then streams each line's audio by its request id, ending each on its speak-end", async () => {
    const socket = new FakeSocket();
    const connecting = connectVoice(socket);
    socket.hello();
    const client = await connecting;
    expect(socket.binaryType).toBe('arraybuffer');
    const a = listen();
    const b = listen();
    client.speak(clip(1, 'One.'), a.onPcm, a.onEnd);
    client.speak(clip(2, 'Two.', 'Rob'), b.onPcm, b.onEnd);
    expect(socket.sent).toEqual([
      { type: 'speak', id: 1, voice: 'Gary', text: 'One.' },
      { type: 'speak', id: 2, voice: 'Rob', text: 'Two.' },
    ]);
    socket.server({ type: 'speak-start', id: 1 });
    socket.server({ type: 'speak-start', id: 2 });
    socket.audio(2, [9, 9]);
    socket.audio(1, [1, 0, 2, 0]);
    socket.server({ type: 'speak-end', id: 1, timings });
    expect(a.got).toEqual({ pcm: [[1, 0, 2, 0]], end: null });
    expect(b.got).toEqual({ pcm: [[9, 9]], end: undefined });
    socket.audio(2, [8, 8]);
    socket.server({ type: 'speak-end', id: 2, timings });
    expect(b.got).toEqual({ pcm: [[9, 9], [8, 8]], end: null });
  });

  it("ends a line with the server's error, and on a lost connection ends every open line and every later one, saying so", async () => {
    const socket = new FakeSocket();
    const connecting = connectVoice(socket);
    socket.hello();
    const client = await connecting;
    const problems: string[] = [];
    client.onProblem((m) => problems.push(m));
    const [a, b, c] = [listen(), listen(), listen()];
    client.speak(clip(1, 'One.'), a.onPcm, a.onEnd);
    client.speak(clip(2, 'Two.'), b.onPcm, b.onEnd);
    socket.server({ type: 'error', id: 1, where: 'speak', message: 'spend cap reached' });
    expect(a.got.end).toBe('speak: spend cap reached');
    expect(b.got.end).toBeUndefined();
    socket.onclose?.({} as CloseEvent);
    expect(b.got.end).toBe('the voice server closed the connection');
    client.speak(clip(3, 'Three.'), c.onPcm, c.onEnd);
    expect(c.got.end).toBe('the voice server closed the connection');
    expect(socket.sent).toHaveLength(2);
    expect(problems).toEqual(['the voice server closed the connection']);
  });

  it('says the server is lost by the time an open line fails for it, and not for a line that fails alone', async () => {
    const socket = new FakeSocket();
    const connecting = connectVoice(socket);
    socket.hello();
    const client = await connecting;
    const lostAtFailure: boolean[] = [];
    const speak = (id: number) => client.speak(clip(id, 'One.'), () => undefined, () => lostAtFailure.push(client.isLost));
    speak(1);
    speak(2);
    socket.server({ type: 'error', id: 1, where: 'speak', message: 'HTTP 500' });
    expect(lostAtFailure).toEqual([false]);
    socket.onclose?.({} as CloseEvent);
    speak(3);
    expect(lostAtFailure).toEqual([false, true, true]);
  });

  it('refuses to connect when the socket closes before hello, or when the server lacks a voice the radio may use', async () => {
    const gone = new FakeSocket();
    const failing = connectVoice(gone);
    gone.onclose?.({} as CloseEvent);
    await expect(failing).rejects.toThrow('the voice server closed the connection');
    const short = new FakeSocket();
    const lacking = connectVoice(short);
    short.hello(VOICES.filter((v) => v.name !== 'Daniel').map((v) => v.name));
    await expect(lacking).rejects.toThrow("the voice server can't speak as Daniel");
    expect(short.closed).toBe(true);
  });

  it("rejects with closeReason's text when the socket closes 4401 before hello", async () => {
    const socket = new FakeSocket();
    const connecting = connectVoice(socket);
    socket.onclose?.({ code: CLOSE.badPassword } as CloseEvent);
    await expect(connecting).rejects.toThrow('wrong voice password');
  });

  it("rejects with a VoiceCloseError carrying the close code, so a caller needn't match text", async () => {
    const socket = new FakeSocket();
    const connecting = connectVoice(socket);
    socket.onclose?.({ code: CLOSE.badPassword } as CloseEvent);
    const e = await connecting.then(
      () => null,
      (err: unknown) => err,
    );
    expect(e).toBeInstanceOf(VoiceCloseError);
    expect((e as VoiceCloseError).code).toBe(CLOSE.badPassword);
    // A drop with no server code (1006) still carries its code; the message is the old one.
    const dropped = new FakeSocket();
    const droppedConnecting = connectVoice(dropped);
    dropped.onclose?.({ code: 1006 } as CloseEvent);
    await expect(droppedConnecting).rejects.toMatchObject({ code: 1006, message: 'the voice server closed the connection' });
  });

  it('sends auth first when given a password, and nothing on open when not', async () => {
    const socket = new FakeSocket();
    const connecting = connectVoice(socket, { password: 'correct horse', airport: TEST });
    expect(socket.sent).toEqual([]);
    socket.open();
    expect(socket.sent).toEqual([{ type: 'auth', password: 'correct horse' }]);
    socket.hello();
    const client = await connecting;
    client.speak(clip(1, 'One.'), () => {}, () => {});
    expect(socket.sent[0]).toEqual({ type: 'auth', password: 'correct horse' });
    expect(socket.sent).toHaveLength(2);

    const bare = new FakeSocket();
    const bareConnecting = connectVoice(bare);
    bare.open();
    expect(bare.sent).toEqual([]);
    bare.hello();
    await bareConnecting;
  });

  it('rejects a hello with another protocol version', async () => {
    const newer = new FakeSocket();
    const connecting = connectVoice(newer);
    newer.hello(undefined, PROTOCOL_VERSION + 1);
    await expect(connecting).rejects.toThrow(`the voice server speaks protocol ${PROTOCOL_VERSION + 1} and this page speaks ${PROTOCOL_VERSION}. Reload the page.`);
    expect(newer.closed).toBe(true);
    // A server from before versions says hello without one.
    const old = new FakeSocket();
    const connectingOld = connectVoice(old);
    old.onmessage?.({ data: JSON.stringify({ type: 'hello', voices: VOICES.map((v) => v.name) }) } as MessageEvent);
    await expect(connectingOld).rejects.toThrow(`the voice server speaks protocol unversioned and this page speaks ${PROTOCOL_VERSION}. Reload the page.`);
  });

  it("rejects a hosted server whose requests for the page's airport aren't the page's, before asking for anything (review-fixes 2.5)", async () => {
    const servers: Array<Record<string, string>> = [{ KJFK: '0badcafe', TEST: 'deadbeef' }, { KJFK: '0badcafe' }];
    for (const hashes of servers) {
      const socket = new FakeSocket();
      const connecting = connectVoice(socket, { password: 'correct horse', airport: TEST });
      socket.open();
      socket.hello(undefined, undefined, hashes);
      const error = await connecting.then(
        () => null,
        (e: unknown) => e,
      );
      expect(error).toBeInstanceOf(ProtocolMismatchError);
      expect((error as Error).message).toBe('this page and the voice server are from different versions of the game. Reload the page.');
      expect(socket.closed).toBe(true);
      expect(socket.sent).toEqual([{ type: 'auth', password: 'correct horse' }]);
    }
  });

  it("connects to a hosted server that takes this page's requests, whatever it takes at another airport", async () => {
    const socket = new FakeSocket();
    const connecting = connectVoice(socket, { password: 'correct horse', airport: TEST });
    socket.open();
    socket.hello(undefined, undefined, { KJFK: '0badcafe', TEST: requestsHash(TEST) });
    const client = await connecting;
    client.speak(clip(1, 'One.'), () => {}, () => {});
    expect(socket.sent).toHaveLength(2);
    expect(socket.closed).toBe(false);
  });

  it('a speech-to-text turn: stt-start with the hints, mic frames under its id, stt-end at release, then the transcript; interpret gives the answer', async () => {
    const socket = new FakeSocket();
    const connecting = connectVoice(socket);
    socket.hello();
    const client = await connecting;
    const turn = client.sttStart(['Golf', 'WestJet']);
    turn.push(new Uint8Array([1, 0]));
    turn.push(new Uint8Array([2, 0]));
    const ending = turn.end();
    expect(socket.sent).toEqual([
      { type: 'stt-start', id: 1, hints: ['Golf', 'WestJet'] },
      { mic: 1, pcm: [1, 0] },
      { mic: 1, pcm: [2, 0] },
      { type: 'stt-end', id: 1 },
    ]);
    const stt = { connectMs: 300, readyBeforeRelease: true, finalMs: 320, audioMs: 2000, usd: 0.001 };
    socket.server({ type: 'transcript', id: 1, text: 'westjet thirty five seventy one taxi', timings: stt });
    await expect(ending).resolves.toEqual({ text: 'westjet thirty five seventy one taxi', timings: stt });
    const asking = client.interpret({ prompt: 'P', context: 'C', transcript: 'T', schema: null });
    expect(socket.sent.at(-1)).toEqual({ type: 'interpret', id: 2, prompt: 'P', context: 'C', transcript: 'T', schema: null });
    const t = { ms: 1500, serverMs: 1400, newConnection: false, usd: 0.002 };
    socket.server({ type: 'answer', id: 2, text: '{}', timings: t });
    await expect(asking).resolves.toEqual({ text: '{}', timings: t });
  });

  it("fails a turn's end with its error (even one that came before release), an interpret with its error, and an open interpret when the server goes; a cancelled turn sends stt-cancel", async () => {
    const socket = new FakeSocket();
    const connecting = connectVoice(socket);
    socket.hello();
    const client = await connecting;
    const early = client.sttStart([]);
    socket.server({ type: 'error', id: 1, where: 'stt', message: 'HTTP 401 on connect' });
    await expect(early.end()).rejects.toThrow('stt: HTTP 401 on connect');
    const late = client.sttStart([]);
    const ending = late.end();
    socket.server({ type: 'error', id: 2, where: 'stt', message: 'no final transcript' });
    await expect(ending).rejects.toThrow('stt: no final transcript');
    const dropped = client.sttStart([]);
    dropped.cancel();
    expect(socket.sent.at(-1)).toEqual({ type: 'stt-cancel', id: 3 });
    const refused = client.interpret({ prompt: '', context: '', transcript: '', schema: null });
    socket.server({ type: 'error', id: 4, where: 'interpret', message: 'spend cap' });
    await expect(refused).rejects.toThrow('interpret: spend cap');
    const open = client.interpret({ prompt: '', context: '', transcript: '', schema: null });
    socket.onclose?.({} as CloseEvent);
    await expect(open).rejects.toThrow('the voice server closed the connection');
  });
  it("sends a session-log row as a log message, and drops rows once the server is gone (the loss is said once)", async () => {
    const socket = new FakeSocket();
    const connecting = connectVoice(socket);
    socket.hello();
    const client = await connecting;
    const problems: string[] = [];
    client.onProblem((m) => problems.push(m));
    const row: LineRow = { kind: 'line', clip: 1, speaker: 'pilot', callsign: 'DAL4', voice: 'Gary', text: 'One.', start: 0, end: 900, cut: null, replayed: false, gaps: 0, gapMs: 0 };
    client.log(row);
    expect(socket.sent).toEqual([{ type: 'log', row }]);
    socket.onclose?.({} as CloseEvent);
    client.log(row);
    expect(socket.sent).toHaveLength(1);
    expect(problems).toEqual(['the voice server closed the connection']);
  });
});

describe('the voice client gives up on a request that never answers (review-fixes 2.4)', () => {
  afterEach(() => void vi.useRealTimers());

  /** A connected client on fake timers, the problems it reports, and how a request stands. */
  async function connected() {
    vi.useFakeTimers();
    const socket = new FakeSocket();
    const connecting = connectVoice(socket);
    socket.hello();
    const client = await connecting;
    const problems: string[] = [];
    client.onProblem((m) => problems.push(m));
    const watch = (p: Promise<{ text: string }>) => {
      const seen = { is: 'waiting' };
      p.then(
        (r) => (seen.is = r.text),
        (e: Error) => (seen.is = `failed: ${e.message}`),
      );
      return seen;
    };
    return { socket, client, problems, watch };
  }

  it("a speech-to-text turn's end: fails at its deadline, not before; its late transcript is ignored, and the next turn works", async () => {
    const { socket, client, problems, watch } = await connected();
    const stt = { connectMs: 300, readyBeforeRelease: true, finalMs: 320, audioMs: 2000, usd: 0.001 };
    const turn = client.sttStart([]);
    await vi.advanceTimersByTimeAsync(20_000); // a long hold isn't a wait
    const first = watch(turn.end());
    await vi.advanceTimersByTimeAsync(STT_END_TIMEOUT_MS - 1);
    expect(first.is).toBe('waiting');
    await vi.advanceTimersByTimeAsync(1);
    expect(first.is).toBe('failed: stt: no transcript in 6 s');
    const second = watch(client.sttStart([]).end());
    socket.server({ type: 'transcript', id: 1, text: 'late', timings: stt });
    socket.server({ type: 'transcript', id: 2, text: 'in time', timings: stt });
    await vi.advanceTimersByTimeAsync(STT_END_TIMEOUT_MS * 2);
    expect([first.is, second.is, problems]).toEqual(['failed: stt: no transcript in 6 s', 'in time', []]);
  });

  it('an interpret: fails at its deadline, not before; a late answer or error is ignored, and one in time still counts', async () => {
    const { socket, client, problems, watch } = await connected();
    const t = { ms: 1500, serverMs: 1400, newConnection: false, usd: 0.002 };
    const ask = () => watch(client.interpret({ prompt: 'P', context: 'C', transcript: 'T', schema: null }));
    const [a, b] = [ask(), ask()];
    await vi.advanceTimersByTimeAsync(INTERPRET_TIMEOUT_MS - 1);
    expect([a.is, b.is]).toEqual(['waiting', 'waiting']);
    const c = ask();
    await vi.advanceTimersByTimeAsync(1);
    expect([a.is, b.is, c.is]).toEqual(['failed: interpret: no answer in 16 s', 'failed: interpret: no answer in 16 s', 'waiting']);
    socket.server({ type: 'answer', id: 1, text: 'late', timings: t });
    socket.server({ type: 'error', id: 2, where: 'interpret', message: 'late too' });
    socket.server({ type: 'answer', id: 3, text: 'in time', timings: t });
    await vi.advanceTimersByTimeAsync(INTERPRET_TIMEOUT_MS * 2);
    expect([a.is, b.is, c.is, problems]).toEqual(['failed: interpret: no answer in 16 s', 'failed: interpret: no answer in 16 s', 'in time', []]);
  });
});
