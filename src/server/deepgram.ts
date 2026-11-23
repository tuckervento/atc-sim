// Speech-to-text: Deepgram Nova-3 (Phase 0's pick, Q 2026-11-14), ported from
// spikes/voice-loop/live/stt.ts (novaTurn) and stt/deepgram.ts (novaUrl). Docs read by Phase 0
// on 2026-11-14: developers.deepgram.com/docs/finalize and /docs/keyterm.
//
// - A new session per transmission, opened at push-to-talk down, so the connect (median 317 ms in
//   Phase 0) hides behind the hold. Audio that arrives before the socket opens is kept and sent
//   when it does. Per-transmission sessions bill only the audio sent.
// - linear16, 16 kHz, mono, interim results on, one `keyterm` param per hint.
// - Punctuation on (2.14, Q 2026-11-23): a pause between taxiway names comes back as a comma, so
//   "Charlie, Charlie One" isn't read as CC1. Without it Nova-3 sends no commas at all (Q's play,
//   investigations/2.10-voice-play.md). Docs: developers.deepgram.com/reference/speech-to-text/
//   listen-streaming (`punctuate`, default false; it also capitalizes). `smart_format` stays off:
//   it also writes numbers as digits.
// - At release: {"type":"Finalize"}. The final is the Results message with from_finalize: true;
//   the transcript is every is_final segment, joined in order. Then {"type":"CloseStream"}.
// - Deepgram says from_finalize "is not guaranteed if there's no significant amount of audio".
//   A missing final is an error, never an empty transcript.

import { MIC_SAMPLE_RATE } from '../voice/protocol.ts';
import { redact } from './env.ts';
import type { SpeechToText, SttResult, SttTurn } from './services.ts';
import { novaUsd } from './spend.ts';
import { WsSession, type Json } from './ws-session.ts';

export const ENDPOINT = 'wss://api.deepgram.com/v1/listen';
const MODEL = 'nova-3';
const CONNECT_TIMEOUT_MS = 10_000;
const FINAL_TIMEOUT_MS = 5000;

export interface DeepgramOptions {
  key: string;
  /** The listen endpoint; a fake one in tests. */
  endpoint?: string;
}

function listenUrl(endpoint: string, hints: readonly string[]): string {
  const params = new URLSearchParams({
    model: MODEL,
    language: 'en',
    encoding: 'linear16',
    sample_rate: String(MIC_SAMPLE_RATE),
    channels: '1',
    interim_results: 'true',
    punctuate: 'true',
  });
  for (const term of hints) params.append('keyterm', term);
  return `${endpoint}?${params}`;
}

function dgError(msg: Json): string | undefined {
  if (msg.type !== 'Error') return undefined;
  return `${String(msg.code ?? '')} ${String(msg.description ?? msg.message ?? JSON.stringify(msg).slice(0, 200))}`.trim();
}

function dgText(msg: Json): string {
  const alts = (msg.channel as Json | undefined)?.alternatives;
  if (!Array.isArray(alts) || alts.length === 0) return '';
  const t = (alts[0] as Json).transcript;
  return typeof t === 'string' ? t : '';
}

export function deepgramStt(options: DeepgramOptions): SpeechToText {
  const endpoint = options.endpoint ?? ENDPOINT;
  const keys = [options.key];
  return {
    startTurn({ hints }): SttTurn {
      const started = performance.now();
      const pending: Uint8Array[] = [];
      let session: WsSession | null = null;
      let readyAt: number | null = null;
      let dropped = false;
      let audioBytes = 0;
      let logFrom = 0;
      const fail = (err: unknown): never => {
        throw new Error(`speech-to-text (Deepgram): ${redact(err instanceof Error ? err.message : String(err), keys)}`);
      };

      const ready = WsSession.connect(listenUrl(endpoint, hints), { Authorization: `Token ${options.key}` }, CONNECT_TIMEOUT_MS, keys).then((s) => {
        session = s;
        readyAt = performance.now();
        logFrom = s.log.length;
        if (dropped) {
          void s.close();
          return;
        }
        for (const chunk of pending) s.sendBinary(chunk);
        pending.length = 0;
      });
      // Reported by finish(), and by whoever awaits `ready`.
      ready.catch(() => undefined);

      return {
        ready,
        push(pcm) {
          if (dropped) return;
          audioBytes += pcm.length;
          if (session) session.sendBinary(pcm);
          else pending.push(pcm);
        },
        async finish(): Promise<SttResult> {
          const releaseAt = performance.now();
          try {
            await ready;
          } catch (err) {
            return fail(err);
          }
          const s = session;
          if (!s || readyAt === null) return fail('the session never opened');
          try {
            s.sendJson({ type: 'Finalize' });
            const final = await s.waitFor(
              (m) => {
                const e = dgError(m);
                if (e) throw new Error(`Deepgram error: ${e}`);
                return m.type === 'Results' && m.from_finalize === true ? true : undefined;
              },
              FINAL_TIMEOUT_MS,
              'the final transcript',
              logFrom,
            );
            const segments = s.log.slice(logFrom, final.index + 1).filter(({ msg }) => msg.type === 'Results' && msg.is_final === true);
            const transcript = segments.map(({ msg }) => dgText(msg).trim()).filter(Boolean).join(' ');
            const audioMs = (audioBytes / 2 / MIC_SAMPLE_RATE) * 1000;
            return {
              transcript,
              connectMs: readyAt - started,
              readyBeforeRelease: readyAt <= releaseAt,
              finalMs: final.at - releaseAt,
              audioMs,
              usd: novaUsd(audioMs),
            };
          } catch (err) {
            return fail(err);
          } finally {
            try {
              s.sendJson({ type: 'CloseStream' });
            } catch {
              // Already closed.
            }
            void s.close();
          }
        },
        cancel() {
          dropped = true;
          pending.length = 0;
          void ready.then(() => session?.close(), () => undefined);
        },
      };
    },
  };
}
