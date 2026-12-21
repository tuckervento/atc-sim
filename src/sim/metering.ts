// Ramp metering (Phase 3 PLAN 3B.4; PRD §8.3, §4.2.1, §4.4): when departures back up, ramp
// holds some at the gate before they call, as JFK meters departures, and releases them as the
// lines clear. Each hold is recorded with its own cause, heavy traffic or the player's congestion,
// for delay accounting (3B.6): gate-hold time the player's congestion caused is ATC delay.
//
// Backed up (the threshold is the builder's): the departures out of their gates and not yet
// airborne (`departureDemand`) are the limit, METER_PER_END unless SimOptions.outPerEnd says
// otherwise, for each end the configuration departs from (`meterCapacity`): the takeoff rate limits
// them, not the lines' length. One count for the airport: which line a departure joins isn't known until
// ground clears it. A departure due to ask to push (its readyTick past) is held at its gate while
// that's so; they're released one at a time, oldest first, as demand falls below it. One already
// asking to push isn't pulled back. A held one never calls ground: the call comes at the end of
// its taxi-out (ramp.ts checkIn).
//
// The cause, one per held departure (review-fixes 1.2; Q, 2026-12-17: a hold is the player's only
// if it wouldn't exist without them): take out of the count the departures that have waited
// PLAYER_WAIT_S on the player (delay.ts `chargeOf`, 3B.6). The held departures that would then
// have had room, oldest readyTick first, are held by the player's congestion; the rest by
// traffic. So with more out than capacity even without the player's, no hold is theirs. Before
// this, one such departure made every hold the player's, which made it hard to see what caused
// them (Q, 2026-12-15). The cause only bills the hold: which departures are released doesn't
// depend on it. A hold whose cause changes is closed and a new one opened; the others are kept.

import { TICK_HZ } from './movement.ts';
import { waitingOf } from './waiting.ts';
import { chargeOf } from './delay.ts';
import { emit, type Aircraft, type GateHoldCause, type RampAircraft, type Sim } from './world.ts';

/**
 * Departures out of their gates (and not airborne) for each departing end before they're backed
 * up [Builder; Q's pick, 2026-12-10]. A KJFK probe of the soak (4 seeds, after its first 20 min)
 * had 8 out at load 1's median, 10 at its 90th percentile, 13 at its 95th, 16 at most; at 0.75,
 * 5 at the median and 8 at most. So at the 31s (two departing ends, 10) it meters load 1's busy
 * tail and not 0.75. The default: Q is trying the others in OUT_PER_END (playtest-2026-12-20 4, 8).
 */
export const METER_PER_END: OutPerEnd = 5;

/** The limits Q is trying, for each departing end (playtest-2026-12-20 4): SimOptions.outPerEnd, the dev switch `?out=`. */
export const OUT_PER_END = [5, 8, 10] as const;
export type OutPerEnd = (typeof OUT_PER_END)[number];

/** How long a departure must have waited on the player before the backup counts as the player's, seconds [Builder]. */
export const PLAYER_WAIT_S = 30;

/** The ramp phases of a departure that has left its gate (or is asking to). */
const OUT: ReadonlySet<RampAircraft['phase']> = new Set(['ready', 'pushback', 'pushed', 'taxi-out']);

/** Where a departure is parked out of the way, waiting (PRD §4.4): at the end of a taxi there, it isn't part of the backup. */
const PARKED: ReadonlySet<string> = new Set(['pad', 'penalty-box', 'hardstand']);

/** Departures out of their gates (or asking to push) and not yet airborne, in the sim's order. One parked on a pad isn't out (3B.3). */
export function departureDemand(sim: Sim): Aircraft[] {
  const phases = new Map(sim.world.ramp.aircraft.map((r) => [r.callsign, r.phase]));
  return sim.world.aircraft.filter((a) => {
    if (a.role !== 'departure' || a.airborne) return false;
    if (a.status === 'arrived' && PARKED.has(a.clearance?.path.destination.kind ?? '')) return false;
    const phase = phases.get(a.callsign);
    return phase === undefined || OUT.has(phase);
  });
}

/** How many departures can be out before they're backed up: the limit (`sim.outPerEnd`) for each end the configuration departs from. */
export function meterCapacity(sim: Sim): number {
  return [...sim.tower.ends.values()].filter((e) => e.departures).length * sim.outPerEnd;
}

/** The departures in `demand` that have waited PLAYER_WAIT_S on the player: not ramp's, and their wait charged to the player (delay.ts). */
export function waitingOnPlayer(sim: Sim, demand: readonly Aircraft[]): Aircraft[] {
  return demand.filter((a) => {
    if (a.controller === 'ramp') return false;
    const w = waitingOf(sim, a.callsign);
    return w !== null && chargeOf(sim, a)?.to === 'player' && sim.world.tick - w.sinceTick >= PLAYER_WAIT_S * TICK_HZ;
  });
}

/**
 * How many of the `held` departures, oldest first, are held by the player's congestion: those
 * that would have had room below `capacity` were the `onPlayer` of the `out` departures not out.
 */
export function playersHolds(capacity: number, out: number, onPlayer: number, held: number): number {
  const released = Math.max(0, capacity - out);
  const releasedWithout = Math.max(0, capacity - (out - onPlayer));
  return Math.min(held, releasedWithout - released);
}

/**
 * Ramp's metering this tick (rampDecide): the departures due to ask to push (`due`, readyTick
 * past) that it releases now, oldest readyTick first, one per free place below capacity. The rest
 * stay at their gates, their gate holds recorded (rules.gateHolds), each with its own cause:
 * opened, kept, split when that hold's cause changes, and closed when released (or no longer due).
 * Metering is the player's while any hold is. Metering turning on or off, or its cause changing,
 * emits `metering`.
 */
export function meterDepartures(sim: Sim, due: readonly RampAircraft[]): RampAircraft[] {
  const tick = sim.world.tick;
  const holds = sim.world.rules.gateHolds;
  const demand = departureDemand(sim);
  const capacity = meterCapacity(sim);
  const room = capacity - demand.length;
  const order = [...due].sort((a, b) => (a.readyTick ?? 0) - (b.readyTick ?? 0));
  const released = order.slice(0, Math.max(0, room));
  const heldOrder = order.slice(released.length);
  const players = heldOrder.length > 0 ? playersHolds(capacity, demand.length, waitingOnPlayer(sim, demand).length, heldOrder.length) : 0;
  const held = new Map<string, GateHoldCause>(heldOrder.map((r, i) => [r.callsign, i < players ? 'player' : 'traffic']));
  for (const h of holds) {
    if (h.toTick === null && held.get(h.callsign) !== h.cause) h.toTick = tick;
  }
  for (const [callsign, cause] of held) {
    if (!holds.some((h) => h.callsign === callsign && h.toTick === null)) holds.push({ callsign, fromTick: tick, toTick: null, cause });
  }
  const cause: GateHoldCause | null = held.size === 0 ? null : players > 0 ? 'player' : 'traffic';
  if (cause !== sim.world.ramp.metering) {
    sim.world.ramp.metering = cause;
    emit(sim, { tick, type: 'metering', callsign: null, on: cause !== null, cause });
  }
  return released;
}
