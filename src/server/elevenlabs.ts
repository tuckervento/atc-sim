// ElevenLabs Flash v2.5 over HTTP streaming (Phase 0's pick for about a third of flights): the
// request spikes/voice-loop/live/tts.ts sends (POST /v1/text-to-speech/{voice}/stream with
// output_format=pcm_24000 and voice_settings.speed), on Node's fetch with keep-alive, kept warm
// by warm.ts. Audio is streamed to the caller as it arrives, in whole samples.

import { VOICE_SAMPLE_RATE } from '../voice/protocol.ts';
import type { VoiceSpec } from '../voice/voices.ts';
import { describeError, redact, USER_AGENT } from './env.ts';
import { Aligner } from './pcm.ts';
import type { SpeakResult, Voice } from './services.ts';
import { voiceUsd } from './spend.ts';
import { onHost } from './warm.ts';

export const MODEL = 'eleven_flash_v2_5';
export const HOST = 'api.elevenlabs.io';
const TIMEOUT_MS = 15_000;

export interface ElevenLabsOptions {
  key: string;
  /** Injected in tests; Node's fetch otherwise. */
  fetch?: typeof fetch;
}

export function elevenlabsVoice(options: ElevenLabsOptions): Voice {
  const doFetch = options.fetch ?? fetch;
  const keys = [options.key];
  return {
    async speak({ voice, text }: { voice: VoiceSpec; text: string }, onPcm: (pcm: Uint8Array) => void): Promise<SpeakResult> {
      const fail = (message: string): never => {
        throw new Error(`voice ${voice.name} (ElevenLabs): ${redact(message, keys)}`);
      };
      if (voice.provider !== 'elevenlabs') throw new Error(`voice ${voice.name} is a ${voice.provider} voice, not ElevenLabs'`);
      const url = `https://${HOST}/v1/text-to-speech/${encodeURIComponent(voice.id)}/stream?output_format=pcm_${VOICE_SAMPLE_RATE}`;
      const t0 = performance.now();
      let firstByteAt: number | null = null;
      let bytes = 0;
      const align = new Aligner((pcm) => {
        bytes += pcm.length;
        onPcm(pcm);
      });
      let status = 0;
      let httpError: string | null = null;
      try {
        await onHost(HOST, async () => {
          const res = await doFetch(url, {
            method: 'POST',
            headers: { 'xi-api-key': options.key, 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
            body: JSON.stringify({ text, model_id: MODEL, voice_settings: { speed: voice.speed } }),
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
          status = res.status;
          if (!res.ok || !res.body) {
            httpError = `HTTP ${res.status}: ${await res.text()}`;
            return;
          }
          for await (const chunk of res.body) {
            if (chunk.byteLength === 0) continue;
            firstByteAt ??= performance.now();
            align.push(chunk);
          }
        });
      } catch (err) {
        return fail(describeError(err, keys));
      }
      if (httpError !== null) return fail(httpError);
      if (bytes === 0 || firstByteAt === null) return fail(`HTTP ${status} but no audio`);
      return { firstByteMs: firstByteAt - t0, ms: performance.now() - t0, chars: text.length, usd: voiceUsd('elevenlabs', text.length) };
    },
  };
}
