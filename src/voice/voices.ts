// The pilot and tower voices (PRD §6.2; Phase 0's picks, signed off by Q 2026-11-14). The
// server speaks with them (src/server/); the radio (2.4) assigns them to flights. EDIT SPEEDS
// HERE: this table is the only place they're set.
//
// Ported from spikes/voice-loop/live/voices.ts with the same ids and speeds:
// - Cartesia sonic-3.6 at ×1.25 is what Q heard all three at in 0.5 (Sebastian 5/5, Derrick
//   5/4, Gary 5/4). 0.5 found speed close to inert on 3.6.
// - ElevenLabs: Daniel at ×0.9 is what Q heard in 0.5 (naturalness 5, cadence 4). Rob and
//   Russell are library voices Q hasn't calibrated; they start at the provider default ×1.0.
//   Measured live in 0.6: Daniel 124 wpm and Gary 119 are slow, Russell 192 is fast (Q's
//   cadence is 165). Tune by ear: Q's ratings didn't follow wpm.
// - The first API use of a library voice took about 5 s and added it to the account's voices,
//   so the server warms every voice at start.
// Voice ids are the providers' public ids, not secrets.

export type VoiceProvider = 'cartesia' | 'elevenlabs';

export interface VoiceSpec {
  provider: VoiceProvider;
  /** The provider's voice id. */
  id: string;
  name: string;
  /** ElevenLabs voice_settings.speed (0.7-1.2) or Cartesia generation_config.speed (0.6-1.5). */
  speed: number;
  /** Cartesia's top-level `accent` field, from the voice's own accents list. */
  accent: string | null;
}

export const VOICES: readonly VoiceSpec[] = [
  { provider: 'cartesia', id: 'b7187e84-fe22-4344-ba4a-bc013fcb533e', name: 'Sebastian', speed: 1.25, accent: 'standard-german' },
  { provider: 'cartesia', id: '5cf0e4d9-ca2b-4fd5-81fa-89db3b645539', name: 'Derrick', speed: 1.25, accent: null },
  { provider: 'cartesia', id: 'dc52ada6-0e11-4684-a8fa-e0af5b7bdcb2', name: 'Gary', speed: 1.25, accent: null },
  { provider: 'elevenlabs', id: 'onwK4e9ZLuTAKqWW03F9', name: 'Daniel', speed: 0.9, accent: null },
  { provider: 'elevenlabs', id: 'sB7vwSCyX0tQmU24cW2C', name: 'Rob', speed: 1.0, accent: null },
  { provider: 'elevenlabs', id: 'pjaLAvgVlOPFqXDLNM3V', name: 'Russell', speed: 1.0, accent: null },
];

/** The voice called `name`. Throws, listing the voices, for one that isn't here. */
export function voiceNamed(name: string): VoiceSpec {
  const v = VOICES.find((x) => x.name === name);
  if (!v) throw new Error(`no voice ${JSON.stringify(name)}; the voices are ${VOICES.map((x) => x.name).join(', ')}`);
  return v;
}
