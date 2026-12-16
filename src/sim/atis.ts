// The ATIS information letter (Phase 3 PLAN 3C.1; PRD §4.6, §5): a letter that changes now and
// then, as sim state. Departures check in with it (ramp.ts); 3C.2's pilots will sometimes read back
// an old one, which is why `sinceTick` is kept. The weather it describes is flavor, made in the web
// layer (game/atis.ts), and moves nothing here.
//
// Its own generator (a seed mixed with ATIS_SEED_MIX), so its draws move no other.

import { TICK_HZ } from './movement.ts';
import { createRng, nextFloat, nextInRange } from './rng.ts';
import { emit, type AtisState, type Sim } from './world.ts';

/** How long a letter lasts, seconds, drawn uniformly. [Builder] real ATIS is hourly, plus specials. */
export const ATIS_INTERVAL_S: readonly [min: number, max: number] = [40 * 60, 70 * 60];
/** Mixed into the session's seed for its generator. Any fixed value: it only has to differ from the others'. */
const ATIS_SEED_MIX = 0x5a71c0de;

const ticksIn = (seconds: number): number => Math.round(seconds * TICK_HZ);

/** The letter after `letter`, Z wrapping to A. */
export function nextLetter(letter: string): string {
  return String.fromCharCode(((letter.charCodeAt(0) - 64) % 26) + 65);
}

/** The letter before `letter`, A wrapping to Z: the one a pilot with old information has (3C.2). */
export function previousLetter(letter: string): string {
  return String.fromCharCode(((letter.charCodeAt(0) - 65 + 25) % 26) + 65);
}

export function initialAtis(seed: number): AtisState {
  const rng = createRng((seed ^ ATIS_SEED_MIX) | 0);
  const letter = String.fromCharCode(65 + Math.floor(nextFloat(rng) * 26));
  return { letter, sinceTick: 0, nextTick: ticksIn(nextInRange(rng, ...ATIS_INTERVAL_S)), rng };
}

/** The session's ATIS. Throws if it has none: ask `world.atis` first where it may not. */
export function atisOf(sim: Sim): AtisState {
  if (sim.world.atis === null) throw new Error('this session has no ATIS');
  return sim.world.atis;
}

/** The tick's change of letter, if it's due (sim.ts `advance`). */
export function atisAdvance(sim: Sim): void {
  const atis = sim.world.atis;
  const tick = sim.world.tick;
  if (atis === null || tick < atis.nextTick) return;
  const previous = atis.letter;
  atis.letter = nextLetter(previous);
  atis.sinceTick = tick;
  atis.nextTick = tick + ticksIn(nextInRange(atis.rng, ...ATIS_INTERVAL_S));
  emit(sim, { tick, type: 'atis-changed', callsign: null, letter: atis.letter, previous });
}
