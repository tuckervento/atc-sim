// What the voice server spends, and the cap that stops a run (PRD §11: $5/hr soft, $10/hr hard).
// Prices are Phase 0's (docs/spikes/voice-loop.md § Shortlist and § Findings, read 2026-11-14),
// list rates where there's a promo, so estimates err high. Plan credits make voice cheaper in
// practice. SpendMeter is per server run and in memory (2.7's session logs keep the record); the
// hosted server's daily budget is budget.ts's.

import { checkUsd, SpendCapError, type Budget, type Reservation } from './budget.ts';
import type { InterpretRequest } from './services.ts';
import type { VoiceProvider } from '../voice/voices.ts';

/** Deepgram Nova-3: $0.0077/min list plus $0.0013/min for keyterms, billed on audio sent. */
const NOVA_USD_PER_MIN = 0.0077 + 0.0013;
/** gpt-6-luna, USD per 1M tokens (30-minute cache writes). */
const OPENAI_PER_1M = { input: 0.1, cacheRead: 0.01, cacheWrite: 0.125, output: 0.5 };
/** Cartesia sonic-3.6 at $65 per 1M characters (Pro overage); ElevenLabs Flash v2.5 at $0.04 per 1K (pay-as-you-go). */
const VOICE_USD_PER_CHAR: Readonly<Record<VoiceProvider, number>> = { cartesia: 65 / 1_000_000, elevenlabs: 0.04 / 1000 };

/** Upper bounds, reserved before a request whose cost isn't known yet. */
export const CEILING_USD = {
  /** A 30 s transmission. */
  stt: novaUsd(30_000),
  /** 6k uncached input tokens and the full 1024 output tokens: for the tools, which send only the game's own text. The server uses interpretCeilingUsd. */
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

/** Tokens the request adds around its text: roles, separators, the schema's name. Generous. */
const REQUEST_OVERHEAD_TOKENS = 200;
/** The longest answer openai.ts asks for. Here so that the limit sent and the ceiling below can't drift apart. */
export const MAX_OUTPUT_TOKENS = 1024;

/**
 * The most an interpreter request can cost, whatever text a client sends: no token is shorter than
 * a byte, so its bytes bound its input tokens, here all at the dearest input rate, with a full answer.
 */
export function interpretCeilingUsd(r: InterpretRequest): number {
  const text = `${r.prompt}${r.context}${r.transcript}${r.schema === null ? '' : JSON.stringify(r.schema)}`;
  const inputTokens = Buffer.byteLength(text, 'utf8') + REQUEST_OVERHEAD_TOKENS;
  return (inputTokens * Math.max(OPENAI_PER_1M.input, OPENAI_PER_1M.cacheWrite) + MAX_OUTPUT_TOKENS * OPENAI_PER_1M.output) / 1e6;
}

export function voiceUsd(provider: VoiceProvider, chars: number): number {
  return chars * VOICE_USD_PER_CHAR[provider];
}

/** A local run's --max-spend. */
export class SpendMeter implements Budget {
  readonly capUsd: number;
  private readonly open = new Set<Reservation>();
  private total = 0;

  constructor(capUsd: number) {
    if (!(Number.isFinite(capUsd) && capUsd > 0)) throw new Error(`--max-spend must be a positive number of dollars, got ${capUsd}`);
    this.capUsd = capUsd;
  }

  get spent(): number {
    return this.total;
  }

  reserve(ceilingUsd: number, what: string): Reservation {
    checkUsd(ceilingUsd);
    let inFlight = 0;
    for (const r of this.open) inFlight += r.ceilingUsd;
    if (this.total + inFlight + ceilingUsd > this.capUsd) {
      const held = inFlight > 0 ? ` + $${inFlight.toFixed(4)} in flight` : '';
      throw new SpendCapError(`spend cap: $${this.total.toFixed(4)} spent${held} + up to $${ceilingUsd.toFixed(4)} for this ${what} would pass --max-spend $${this.capUsd}`);
    }
    const r: Reservation = { ceilingUsd };
    this.open.add(r);
    return r;
  }

  settle(r: Reservation, actualUsd: number): void {
    checkUsd(actualUsd);
    if (!this.open.delete(r)) throw new Error('spend: this reservation is already settled');
    this.total += actualUsd;
  }

  add(usd: number): void {
    checkUsd(usd);
    this.total += usd;
  }
}
