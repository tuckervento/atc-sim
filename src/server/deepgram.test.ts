import { afterEach, describe, expect, it } from 'vitest';
import { deepgramStt } from './deepgram.ts';
import { fakeProvider, type FakeConnection, type FakeProvider } from './fake-ws.ts';
import { novaUsd } from './spend.ts';

const KEY = 'dg-test-0123456789abcdefWXYZ';

/** A Results message as Nova-3 sends it. */
function results(transcript: string, more: Record<string, unknown>): string {
  return JSON.stringify({ type: 'Results', channel: { alternatives: [{ transcript }] }, ...more });
}

let fake: FakeProvider | null = null;
afterEach(async () => {
  await fake?.close();
  fake = null;
});

describe('deepgramStt', () => {
  it('keeps audio sent before the socket opens, sends it in order, and joins the final segments at Finalize', async () => {
    fake = await fakeProvider({
      holdMs: 200,
      onJson(c: FakeConnection, msg) {
        if (msg.type !== 'Finalize') return;
        c.socket.send(results('delta four', { is_final: true }));
        c.socket.send(results('hold', { is_final: false }));
        c.socket.send(results('hold position', { is_final: true, from_finalize: true }));
      },
    });
    const stt = deepgramStt({ key: KEY, endpoint: `${fake.base}/v1/listen` });
    const turn = stt.startTurn({ hints: ['Kilo Echo', 'Speedbird'] });
    // Sent while the fake still holds the upgrade.
    turn.push(new Uint8Array([1, 2]));
    turn.push(new Uint8Array([3, 4, 5, 6]));
    await turn.ready;
    turn.push(new Uint8Array([7, 8]));
    const result = await turn.finish();

    const c = fake.connections[0];
    if (!c) throw new Error('no connection');
    const url = new URL(c.url, 'ws://x');
    expect(url.pathname).toBe('/v1/listen');
    expect(Object.fromEntries([...url.searchParams].filter(([k]) => k !== 'keyterm'))).toEqual({
      model: 'nova-3',
      language: 'en',
      encoding: 'linear16',
      sample_rate: '16000',
      channels: '1',
      interim_results: 'true',
      // 2.14: commas where the controller pauses, so "Charlie, Charlie One" isn't read as CC1.
      punctuate: 'true',
    });
    expect(url.searchParams.getAll('keyterm')).toEqual(['Kilo Echo', 'Speedbird']);
    expect(c.headers.authorization).toBe(`Token ${KEY}`);

    const audio = c.frames.filter((f): f is { binary: Uint8Array } => 'binary' in f).map((f) => [...f.binary]);
    expect(audio).toEqual([[1, 2], [3, 4, 5, 6], [7, 8]]);
    // Finalize comes after all the audio.
    const order = c.frames.map((f) => ('binary' in f ? 'audio' : String(f.json.type)));
    expect(order.slice(0, 4)).toEqual(['audio', 'audio', 'audio', 'Finalize']);

    expect(result.transcript).toBe('delta four hold position');
    expect(result.readyBeforeRelease).toBe(true);
    expect(result.connectMs).toBeGreaterThanOrEqual(150);
    // 8 bytes = 4 samples at 16 kHz.
    expect(result.audioMs).toBeCloseTo(0.25, 10);
    expect(result.usd).toBeCloseTo(novaUsd(0.25), 15);
    await fake.waitForJson(c, 'CloseStream');
  });

  it('rejects, rather than returning empty text, when the socket closes before a final transcript', async () => {
    fake = await fakeProvider({
      onJson(c, msg) {
        if (msg.type === 'Finalize') c.socket.close(1011, 'internal');
      },
    });
    const turn = deepgramStt({ key: KEY, endpoint: `${fake.base}/v1/listen` }).startTurn({ hints: [] });
    turn.push(new Uint8Array([0, 0]));
    await expect(turn.finish()).rejects.toThrow(/^speech-to-text \(Deepgram\): while waiting for the final transcript: socket closed \(code 1011, internal\)/);
  });

  it("reports Deepgram's own error", async () => {
    fake = await fakeProvider({
      onJson(c, msg) {
        if (msg.type === 'Finalize') c.socket.send(JSON.stringify({ type: 'Error', code: 'BAD_AUDIO', description: 'not linear16' }));
      },
    });
    const turn = deepgramStt({ key: KEY, endpoint: `${fake.base}/v1/listen` }).startTurn({ hints: [] });
    turn.push(new Uint8Array([0, 0]));
    await expect(turn.finish()).rejects.toThrow('speech-to-text (Deepgram): Deepgram error: BAD_AUDIO not linear16');
  });
});
