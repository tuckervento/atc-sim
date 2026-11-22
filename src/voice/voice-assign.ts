// Which voice each flight speaks with (PRD §6.2; Phase 2 PLAN, 2.4):
// - A flight keeps one voice for the session, from its first line on.
// - Tower has its own voice, Daniel (Q, 2026-11-22), which no pilot gets. It's an ElevenLabs
//   voice, so pilots keep all three Cartesia voices for the two thirds of flights on Cartesia.
// - A new flight draws Cartesia with probability 2/3 (Phase 0's split), then a voice of that
//   provider that no nearby flight has. If that provider has none free, a free voice from the
//   other provider, since sounding different matters more than the split; if every voice is in
//   use nearby, the provider's voice used by the fewest nearby flights.
// What counts as nearby is the caller's: this file knows callsigns, not positions.

import { pick, type Rng } from './rng.ts';
import { VOICES, voiceNamed, type VoiceProvider, type VoiceSpec } from './voices.ts';

/** Tower's voice (Q, 2026-11-22). */
export const TOWER_VOICE: VoiceSpec = voiceNamed('Daniel');
/** Every voice but tower's. */
export const PILOT_VOICES: readonly VoiceSpec[] = VOICES.filter((v) => v !== TOWER_VOICE);
/** Phase 0's split: about two thirds of flights on Cartesia. */
export const CARTESIA_SHARE = 2 / 3;

export class VoiceAssigner {
  private readonly rng: Rng;
  private readonly assigned = new Map<string, VoiceSpec>();

  constructor(rng: Rng) {
    this.rng = rng;
  }

  towerVoice(): VoiceSpec {
    return TOWER_VOICE;
  }

  /** `callsign`'s voice, assigned on first use. `nearby`: the flights it should sound unlike. */
  voiceFor(callsign: string, nearby: Iterable<string>): VoiceSpec {
    const known = this.assigned.get(callsign);
    if (known !== undefined) return known;
    const inUse = new Map<VoiceSpec, number>();
    for (const cs of nearby) {
      const v = cs === callsign ? undefined : this.assigned.get(cs);
      if (v !== undefined) inUse.set(v, (inUse.get(v) ?? 0) + 1);
    }
    const provider: VoiceProvider = this.rng() < CARTESIA_SHARE ? 'cartesia' : 'elevenlabs';
    const other: VoiceProvider = provider === 'cartesia' ? 'elevenlabs' : 'cartesia';
    const free = (p: VoiceProvider) => PILOT_VOICES.filter((v) => v.provider === p && !inUse.has(v));
    const own = free(provider);
    const fallback = free(other);
    let voice: VoiceSpec;
    if (own.length > 0) voice = pick(this.rng, own);
    else if (fallback.length > 0) voice = pick(this.rng, fallback);
    else {
      const ofProvider = PILOT_VOICES.filter((v) => v.provider === provider);
      const fewest = Math.min(...ofProvider.map((v) => inUse.get(v) ?? 0));
      voice = pick(this.rng, ofProvider.filter((v) => (inUse.get(v) ?? 0) === fewest));
    }
    this.assigned.set(callsign, voice);
    return voice;
  }
}
