import { describe, expect, it } from 'vitest';
import { voiceNamed } from '../voice/voices.ts';
import { elevenlabsVoice } from './elevenlabs.ts';
import { voiceUsd } from './spend.ts';

const KEY = 'xi-test-0123456789abcdefWXYZ';

/** A streamed response delivering `chunks` one by one. */
function streamed(chunks: number[][], status = 200): Response {
  return new Response(
    new ReadableStream<Uint8Array>({
      start(c) {
        for (const ch of chunks) c.enqueue(new Uint8Array(ch));
        c.close();
      },
    }),
    { status },
  );
}

function fakeFetch(reply: () => Response): { fetch: typeof fetch; sent: Array<{ url: string; init: RequestInit | undefined }> } {
  const sent: Array<{ url: string; init: RequestInit | undefined }> = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), init });
    return reply();
  }) as typeof fetch;
  return { fetch: f, sent };
}

describe('elevenlabsVoice', () => {
  it("streams Flash v2.5 PCM at 24 kHz in whole samples, at the voice's speed", async () => {
    const bytes = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const { fetch, sent } = fakeFetch(() => streamed([[1, 2, 3], [4], [5, 6, 7, 8, 9], [10, 11, 12]]));
    const got: Uint8Array[] = [];
    const daniel = voiceNamed('Daniel');
    const result = await elevenlabsVoice({ key: KEY, fetch }).speak({ voice: daniel, text: 'Roger.' }, (pcm) => got.push(pcm));

    expect(sent[0]?.url).toBe(`https://api.elevenlabs.io/v1/text-to-speech/${daniel.id}/stream?output_format=pcm_24000`);
    const headers = sent[0]?.init?.headers as Record<string, string>;
    expect(headers['xi-api-key']).toBe(KEY);
    expect(JSON.parse(String(sent[0]?.init?.body))).toEqual({ text: 'Roger.', model_id: 'eleven_flash_v2_5', voice_settings: { speed: 0.9 } });

    for (const pcm of got) expect(pcm.length % 2, 'a chunk with half a sample').toBe(0);
    expect(got.flatMap((p) => [...p])).toEqual(bytes);
    expect(result.chars).toBe(6);
    expect(result.usd).toBeCloseTo(voiceUsd('elevenlabs', 6), 12);
    expect(result.firstByteMs).toBeGreaterThanOrEqual(0);
  });

  it('throws, with no key in the message, for an HTTP error or a response with no audio', async () => {
    const denied = fakeFetch(() => new Response(`{"detail":"invalid api key ${KEY}"}`, { status: 401 }));
    const message = await elevenlabsVoice({ key: KEY, fetch: denied.fetch })
      .speak({ voice: voiceNamed('Rob'), text: 'Roger.' }, () => undefined)
      .catch((e: Error) => e.message);
    expect(message).toBe('voice Rob (ElevenLabs): HTTP 401: {"detail":"invalid api key [redacted]"}');

    const silent = fakeFetch(() => streamed([]));
    await expect(elevenlabsVoice({ key: KEY, fetch: silent.fetch }).speak({ voice: voiceNamed('Rob'), text: 'Roger.' }, () => undefined)).rejects.toThrow(
      'voice Rob (ElevenLabs): HTTP 200 but no audio',
    );
  });

  it("refuses a voice that isn't ElevenLabs'", async () => {
    const { fetch } = fakeFetch(() => streamed([[0, 0]]));
    await expect(elevenlabsVoice({ key: KEY, fetch }).speak({ voice: voiceNamed('Gary'), text: 'Roger.' }, () => undefined)).rejects.toThrow(
      "voice Gary is a cartesia voice, not ElevenLabs'",
    );
  });
});
