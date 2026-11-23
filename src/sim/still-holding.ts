// "Still holding short" (Phase 2 PLAN 2.8, PRD §4.2 step 5): if the player forgets to hand a
// departure to tower at its runway hold line, the pilot calls after about 30 seconds of holding
// short, a little impatient ("Ground, Delta four, still holding short three one left").
//
// Once per stop (Q, 2026-11-22): it calls again only after it has moved and stopped there again.
// A handoff to tower ("monitor" or "contact") before then means no call.
//
// Its departure hold is where tower takes a departure once handed off (tower.ts,
// `acceptDepartures`): stopped at the end of a taxi to a runway end that takes departures, ground's
// and taxiing. It runs after movement, on where the tick left everyone (sim.ts, `advance`). It
// only emits an event: nothing moves differently.

import { TICK_HZ } from './movement.ts';
import type { ReachedDestination } from './route.ts';
import { nodeAt } from './stops.ts';
import { emit, type Aircraft, type Sim } from './world.ts';

/** How long a departure holds short, not handed off, before the pilot calls (PRD §4.2: "about 30 seconds"). */
export const STILL_HOLDING_S = 30;

/** Each aircraft's wait at its departure hold (`awaitingHandoffSince`), and the call when it's lasted STILL_HOLDING_S. */
export function checkStillHolding(sim: Sim): void {
  for (const ac of sim.world.aircraft) {
    const hold = ac.advisories.handoff?.facility === 'tower' ? null : departureHold(sim, ac);
    if (hold === null) {
      ac.awaitingHandoffSince = null;
      continue;
    }
    ac.awaitingHandoffSince ??= sim.world.tick;
    // One tick at a time, so this is true in exactly one tick of the stop.
    if (sim.world.tick - ac.awaitingHandoffSince === STILL_HOLDING_S * TICK_HZ) {
      emit(sim, { type: 'still-holding-short', tick: sim.world.tick, callsign: ac.callsign, runwayEnd: hold.runwayEnd, holdShort: hold.holdShort });
    }
  }
}

/** The runway destination it's stopped at, ground's, where tower would take it if handed off; null if it isn't. */
export function departureHold(sim: Sim, ac: Aircraft): Extract<ReachedDestination, { kind: 'runway' }> | null {
  if (ac.controller !== 'ground' || ac.motion !== 'taxi' || ac.v !== 0) return null;
  const clearance = ac.clearance;
  const destination = clearance?.path.destination;
  if (!clearance || destination?.kind !== 'runway' || !sim.tower.ends.get(destination.runwayEnd)?.departures) return null;
  if (ac.s !== nodeAt(ac.track, clearance.pathOffset + clearance.path.nodes.length - 1)) return null;
  return destination;
}
