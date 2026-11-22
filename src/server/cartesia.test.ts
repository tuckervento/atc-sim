import { afterEach, describe, expect, it } from 'vitest';
import { voiceNamed } from '../voice/voices.ts';
import { cartesiaVoice } from './cartesia.ts';
import { fakeProvider, type FakeConnection, type FakeProvider } from './fake-ws.ts';
import { voiceUsd } from './spend.ts';

const KEY = 'ct-test-0123456789abcdefWXYZ';
const b64 = (bytes: number[]) => Buffer.from(bytes).toString('base64');

/** Answers each line with `chunks` (base64, odd lengths on purpose), then done. */
function speaks(chunks: number[][]) {
  return (c: FakeConnection, msg: Record<string, unknown>) => {
    const context_id = msg.context_id;
    for (const ch of chunks) c.socket.send(JSON.stringify({ type: 'chunk', data: b64(ch), context_id, step_time: 5 }));
    c.socket.send(JSON.stringify({ type: 'done', context_id }));
  };
}

let fake: FakeProvider | null = null;
let voice: ReturnType<typeof cartesiaVoice> | null = null;
afterEach(async () => {
  voice?.close();
  voice = null;
  await fake?.close();
  fake = null;
});

describe('cartesiaVoice', () => {
  it('streams whole samples from base64 chunks of any length, over one socket for every line', async () => {
    fake = await fakeProvider({ onJson: speaks([[1, 2, 3], [4], [5, 6, 7, 8, 9], [10, 11, 12]]) });
    voice = cartesiaVoice({ key: KEY, endpoint: `${fake.base}/tts/websocket` });
    const got: Uint8Array[] = [];
    const result = await voice.speak({ voice: voiceNamed('Sebastian'), text: 'Roger, Delta four.' }, (pcm) => got.push(pcm));
    for (const pcm of got) expect(pcm.length % 2, 'a chunk with half a sample').toBe(0);
    expect(got.flatMap((p) => [...p])).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(result.chars).toBe(18);
    expect(result.usd).toBeCloseTo(voiceUsd('cartesia', 18), 12);

    const c = fake.connections[0];
    if (!c) throw new Error('no connection');
    expect(new URL(c.url, 'ws://x').searchParams.get('cartesia_version')).toBe('2026-08-14');
    expect(c.headers['x-api-key']).toBe(KEY);
    expect(c.headers['cartesia-version']).toBe('2026-08-14');
    const first = c.frames[0];
    if (!first || !('json' in first)) throw new Error('no request');
    expect(first.json).toEqual({
      model_id: 'sonic-3.6',
      transcript: 'Roger, Delta four.',
      voice: { id: voiceNamed('Sebastian').id },
      output_format: { container: 'raw', encoding: 'pcm_s16le', sample_rate: 24000 },
      context_id: first.json.context_id,
      continue: false,
      language: 'en',
      generation_config: { speed: 1.25 },
      accent: 'standard-german',
    });

    // A second line, in a voice with no accent, goes over the same socket.
    await voice.speak({ voice: voiceNamed('Derrick'), text: 'Wilco.' }, () => undefined);
    expect(fake.connections).toHaveLength(1);
    const second = c.frames[1];
    if (!second || !('json' in second)) throw new Error('no second request');
    expect(second.json.accent).toBeUndefined();
    expect(second.json.context_id).not.toBe(first.json.context_id);
  });

  it('opens a new socket for the next line when the last one closed', async () => {
    fake = await fakeProvider({ onJson: speaks([[0, 0]]) });
    voice = cartesiaVoice({ key: KEY, endpoint: `${fake.base}/tts/websocket` });
    await voice.speak({ voice: voiceNamed('Gary'), text: 'Roger.' }, () => undefined);
    const closed = new Promise((resolve) => fake?.connections[0]?.socket.once('close', resolve));
    fake.connections[0]?.socket.close(1001, 'going away');
    await closed;
    await voice.speak({ voice: voiceNamed('Gary'), text: 'Roger.' }, () => undefined);
    expect(fake.connections).toHaveLength(2);
  });

  it("rejects with Cartesia's error, and refuses a voice that isn't Cartesia's", async () => {
    fake = await fakeProvider({
      onJson(c, msg) {
        c.socket.send(JSON.stringify({ type: 'error', status_code: 400, title: 'Bad Request', message: `invalid voice for key ${KEY}`, context_id: msg.context_id }));
      },
    });
    voice = cartesiaVoice({ key: KEY, endpoint: `${fake.base}/tts/websocket` });
    await expect(voice.speak({ voice: voiceNamed('Derrick'), text: 'Roger.' }, () => undefined)).rejects.toThrow(
      'voice Derrick (Cartesia): Cartesia error 400: Bad Request invalid voice for key [redacted]',
    );
    await expect(voice.speak({ voice: voiceNamed('Daniel'), text: 'Roger.' }, () => undefined)).rejects.toThrow("voice Daniel is an elevenlabs voice, not Cartesia's");
  });
});
