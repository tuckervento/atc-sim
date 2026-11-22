// What the voice server spends, and the cap that stops a run (PRD §11: $5/hr soft, $10/hr hard).
// Prices are Phase 0's (docs/spikes/voice-loop.md § Shortlist and § Findings, read 2026-11-14),
// list rates where there's a promo, so estimates err high. Plan credits make voice cheaper in
// practice. The meter is per server run and in memory; 2.7's session logs keep the record.

import type { VoiceProvider } from '../voice/voices.ts';

/** Deepgram Nova-3: $0.0077/min list plus $0.0013/min for keyterms, billed on audio sent. */
const NOVA_USD_PER_MIN = 0.0077 + 0.0013;
/** gpt-6-luna, USD per 1M tokens (30-minute cache writes). */
const OPENAI_PER_1M = { input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5 };
/** Cartesia sonic-3.6 at $65 per 1M characters (Pro overage); ElevenLabs Flash v2.5 at $0.04 per 1K (pay-as-you-go). */
const VOICE_USD_PER_CHAR: Readonly<Record<VoiceProvider, number>> = { cartesia: 65 / 1_000_000, elevenlabs: 0.04 / 1000 };

/** Upper bounds checked before a request whose cost isn't known yet. */
export const CEILING_USD = {
  /** A 30 s transmission. */
  stt: novaUsd(30_000),
  /** 6k uncached input tokens and the full 1024 output tokens. */
  interpret: (6000 * OPENAI_PER_1M.input + 1024 * OPENAI_PER_1M.output) / 1e6,
};

export interface Tokens {
  uncached: number;
  cacheRead: number;
  cacheWrite: number;
  output: number;
}

export function novaUsd(audioMs: number): number {
  return (audioMs / 60_000) * NOVA_USD_PER_MIN;
}

export function openaiUsd(t: Tokens): number {
  return (t.uncached * OPENAI_PER_1M.input + t.cacheRead * OPENAI_PER_1M.cacheRead + t.cacheWrite * OPENAI_PER_1M.cacheWrite + t.output * OPENAI_PER_1M.output) / 1e6;
}

export function voiceUsd(provider: VoiceProvider, chars: number): number {
  return chars * VOICE_USD_PER_CHAR[provider];
}

export class SpendMeter {
  readonly capUsd: number;
  private total = 0;

  constructor(capUsd: number) {
    if (!(Number.isFinite(capUsd) && capUsd > 0)) throw new Error(`--max-spend must be a positive number of dollars, got ${capUsd}`);
    this.capUsd = capUsd;
  }

  get spent(): number {
    return this.total;
  }

  /** Throws if a request costing up to `ceilingUsd` would take the run past its cap. */
  check(ceilingUsd: number, what: string): void {
    if (this.total + ceilingUsd > this.capUsd) {
      throw new Error(`spend cap: $${this.total.toFixed(4)} spent + up to $${ceilingUsd.toFixed(4)} for this ${what} would pass --max-spend $${this.capUsd}`);
    }
  }

  add(usd: number): void {
    if (!(Number.isFinite(usd) && usd >= 0)) throw new Error(`spend: bad amount ${usd}`);
    this.total += usd;
  }
}
