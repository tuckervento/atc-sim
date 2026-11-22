import { describe, expect, it } from 'vitest';
import type { RadioLine } from '../../voice/lines.ts';
import { encodeAudio, type ServerMessage } from '../../voice/protocol.ts';
import type { Clip } from '../../voice/radio.ts';
import { VOICES, voiceNamed } from '../../voice/voices.ts';
import { connectVoice, type SocketLike } from './voice-client.ts';

class FakeSocket implements SocketLike {
  binaryType = 'blob';
  onmessage: SocketLike['onmessage'] = null;
  onclose: SocketLike['onclose'] = null;
  onerror: SocketLike['onerror'] = null;
  readonly sent: unknown[] = [];
  closed = false;
  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }
  close(): void {
    this.closed = true;
  }
  server(m: ServerMessage): void {
    this.onmessage?.({ data: JSON.stringify(m) } as MessageEvent);
  }
  audio(id: number, bytes: number[]): void {
    const frame = encodeAudio({ kind: 'voice', id, pcm: new Uint8Array(bytes) });
    this.onmessage?.({ data: frame.buffer.slice(frame.byteOffset, frame.byteOffset + frame.byteLength) } as MessageEvent);
  }
  hello(voices = VOICES.map((v) => v.name)): void {
    this.server({ type: 'hello', voices });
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
});

