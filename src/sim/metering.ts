// Ramp metering (Phase 3 PLAN 3B.4; PRD §8.3, §4.2.1, §4.4): when departures back up, ramp
// holds some at the gate before they call, as JFK meters departures, and releases them as the
// lines clear. The hold is recorded with its cause, heavy traffic or the player's congestion, for
// delay accounting (3B.6): gate-hold time the player's congestion caused is ATC delay.
//
// Backed up (the threshold is the builder's): the departures out of their gates and not yet
// airborne (`departureDemand`) are METER_PER_END for each end the configuration departs from
// (`meterCapacity`): the takeoff rate limits them, not the lines' length. One count for the airport: which line a departure joins isn't known until
// ground clears it. A departure due to ask to push (its readyTick past) is held at its gate while
// that's so; they're released one at a time, oldest first, as demand falls below it. One already
// asking to push isn't pulled back. A held one never calls ground: the call comes at the end of
// its taxi-out (ramp.ts checkIn).
//
// The cause (a direct test, which 3B.6 may refine): the player's congestion while any departure
// in the demand has waited on the player for PLAYER_WAIT_S (waiting.ts: no clearance, at its
// front hold with no handoff, told to hold position, at a runway it hasn't asked to cross, at
// one of its own hold-shorts); otherwise traffic.

import { TICK_HZ } from './movement.ts';
import { waitingOf, type WaitReason } from './waiting.ts';
import { emit, type Aircraft, type GateHoldCause, type RampAircraft, type Sim } from './world.ts';

/**
 * Departures out of their gates (and not airborne) for each departing end before they're backed
 * up [Builder; Q's pick, 2026-12-10]. A KJFK probe of the soak (4 seeds, after its first 20 min)
 * had 8 out at load 1's median, 10 at its 90th percentile, 13 at its 95th, 16 at most; at 0.75,
 * 5 at the median and 8 at most. So at the 31s (two departing ends, 10) it meters load 1's busy
 * tail and not 0.75. Q tunes it at playtest B.
 */
export const METER_PER_END = 5;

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

/** How many departures can be out before they're backed up: METER_PER_END for each end the configuration departs from. */
export function meterCapacity(sim: Sim): number {
  return [...sim.tower.ends.values()].filter((e) => e.departures).length * METER_PER_END;
}

/** The wait reasons that are the player's to end (waiting.ts). */
function onPlayer(w: WaitReason): boolean {
  switch (w.kind) {
    case 'instructions':
    case 'handoff':
    case 'hold-position':
    case 'hold-short':
      return true;
    case 'crossing':
      return w.state === 'not-requested';
    default:
      return false;
  }
}

/** Whose the backup is now: the player's while one of `demand` has waited on the player PLAYER_WAIT_S. */
export function backupCause(sim: Sim, demand: readonly Aircraft[]): GateHoldCause {
  for (const a of demand) {
    if (a.controller === 'ramp') continue;
    const w = waitingOf(sim, a.callsign);
    if (w && onPlayer(w) && sim.world.tick - w.sinceTick >= PLAYER_WAIT_S * TICK_HZ) return 'player';
  }
  return 'traffic';
}

/**
 * Ramp's metering this tick (rampDecide): the departures due to ask to push (`due`, readyTick
 * past) that it releases now, oldest readyTick first, one per free place below capacity. The rest
 * stay at their gates, their gate holds recorded (rules.gateHolds): opened, kept, split when the
 * cause changes, and closed when released (or no longer due). Metering turning on or off, or its
 * cause changing, emits `metering`.
 */
export function meterDepartures(sim: Sim, due: readonly RampAircraft[]): RampAircraft[] {
  const tick = sim.world.tick;
  const holds = sim.world.rules.gateHolds;
  const demand = departureDemand(sim);
  const room = meterCapacity(sim) - demand.length;
  const order = [...due].sort((a, b) => (a.readyTick ?? 0) - (b.readyTick ?? 0));
  const released = order.slice(0, Math.max(0, room));
  const held = new Set(order.slice(released.length).map((r) => r.callsign));
  const cause = held.size > 0 ? backupCause(sim, demand) : null;
  for (const h of holds) {
    if (h.toTick === null && (!held.has(h.callsign) || h.cause !== cause)) h.toTick = tick;
  }
  for (const callsign of held) {
    if (cause && !holds.some((h) => h.callsign === callsign && h.toTick === null)) holds.push({ callsign, fromTick: tick, toTick: null, cause });
  }
  if (cause !== sim.world.ramp.metering) {
    sim.world.ramp.metering = cause;
    emit(sim, { tick, type: 'metering', callsign: null, on: cause !== null, cause });
  }
  return released;
}
