// Release times (Phase 3 PLAN 3B.1; PRD §4.4). Some departures have one, like an FAA Expect
// Departure Clearance Time: they must take off within RELEASE_WINDOW_S of it. The pilot knows it
// and says it at check-in. Tower enforces it (3B.2, tower.ts): it launches one only inside its
// window, and gives one that misses it a new, later time. Ground stops and new times, 3B.5.
//
// Which ones, and when (RampOptions.releases; off by default, so sim tests and the soak have none):
// at check-in (ramp.ts), from its own generator (seeded from the session's, as the turnarounds'),
// a departure gets one with probability `share`. Its time is the check-in tick plus its expected
// taxi-out (expectedTaxiOutS) plus a late offset drawn uniformly in `lateS`, rounded up to a whole
// minute: the session's clock starts on a whole minute of its time of day, so it's a whole clock
// minute ("fourteen fifty-two"). With a late offset of 0 it could just make it; most will reach
// the runway early and need holding somewhere (a pad, the penalty box).
//
// Values [Builder] (PRD §4.4: "mechanics are [Proposal]"): the window is the PRD's ±5 minutes.
// The shares by traffic level and the late offsets are the web traffic's (traffic.ts).

import type { Airport, NodeId } from '../airport/types.ts';
import { KNOT_MPS, TAXI_SPEED_KT, TICK_HZ } from './movement.ts';
import { nextFloat, nextInRange, type Rng } from './rng.ts';
import { shortestWayM } from './route.ts';
import { missIsPlayers, noteMiss } from './delay.ts';
import { emit, type Aircraft, type Sim } from './world.ts';

/** A departure with a release must take off no more than this before or after it, seconds (PRD §4.4). */
export const RELEASE_WINDOW_S = 300;

/**
 * How long after a missed window its new release time is, at least, seconds (3B.2; PRD §4.4: "a
 * plane that misses its window gets a new, later time", how much later unsaid) [Builder]: room to
 * get it back to the runway. Q tunes it at playtest B.
 */
export const RELEASE_RETIME_S = 600;

/** A release's window: it may take off from `opensTick` to `closesTick` (PRD §4.4: ±5 minutes). */
export function releaseWindow(release: { tick: number }): { opensTick: number; closesTick: number } {
  return { opensTick: release.tick - RELEASE_WINDOW_S * TICK_HZ, closesTick: release.tick + RELEASE_WINDOW_S * TICK_HZ };
}

/** The new release for a window missed at `tick`: the first whole minute at least RELEASE_RETIME_S on. */
export function retimedReleaseTick(tick: number): number {
  const minute = 60 * TICK_HZ;
  return Math.ceil((tick + RELEASE_RETIME_S * TICK_HZ) / minute) * minute;
}

/** Which departures get release times, and how late (RampOptions.releases). */
export interface ReleaseOptions {
  /** The share of departures that get one, 0–1. */
  share: number;
  /** The late offset past its expected taxi-out, drawn uniformly, seconds. */
  lateS: readonly [min: number, max: number];
}

/**
 * A departure checking in at `checkInTick`: its release tick, or null (none), drawn from `rng`.
 * With probability `share`: the check-in tick, plus `expectedS` of taxi-out, plus a late offset
 * uniform in `lateS`, rounded up to a whole minute. Both numbers are always drawn, so the share
 * doesn't change what later draws give.
 */
export function drawRelease(rng: Rng, share: number, checkInTick: number, expectedS: number, lateS: readonly [number, number]): number | null {
  const has = nextFloat(rng) < share;
  const lateOffsetS = nextInRange(rng, lateS[0], lateS[1]);
  if (!has) return null;
  const minute = 60 * TICK_HZ;
  return Math.ceil((checkInTick + (expectedS + lateOffsetS) * TICK_HZ) / minute) * minute;
}

/**
 * How long a departure at `node` (its ramp exit) should take to reach the runway, seconds: the
 * shortest open way over taxiways to the front hold of any departure line of an end departing in
 * the configuration, at TAXI_SPEED_KT. An estimate with no traffic and no crossings waited for,
 * as an EDCT is set from the scheduled taxi time. Throws if there's no way: a departure's ramp
 * exit with no way to any departing line is the data's bug. Cached by airport, configuration and
 * node: pure geometry.
 */
export function expectedTaxiOutS(sim: Sim, node: NodeId): number {
  const m = taxiOutM(sim, node);
  if (m === null) throw new Error(`no way over taxiways from ${node} to a departing line's hold at ${sim.index.airport.id} (configuration ${sim.tower.configuration?.id ?? 'none'})`);
  return m / (TAXI_SPEED_KT * KNOT_MPS);
}

/** expectedTaxiOutS's way, meters; null: there's none. Cached the same. */
export function taxiOutM(sim: Sim, node: NodeId): number | null {
  const airport = sim.index.airport;
  const config = sim.tower.configuration;
  const key = `${config?.id ?? ''}|${node}`;
  let byKey = TAXI_OUT.get(airport);
  if (!byKey) TAXI_OUT.set(airport, (byKey = new Map()));
  const known = byKey.get(key);
  if (known !== undefined) return known;
  const departing = new Set((config?.runways ?? []).filter((r) => r.roles.includes('departures')).map((r) => r.end));
  const holds = new Set(
    airport.departureLines
      .filter((l) => departing.has(l.runwayEnd))
      .map((l) => {
        const hold = airport.holdShorts.find((h) => h.id === l.holdShort);
        if (!hold) throw new Error(`departure line ${l.id}: no hold-short ${l.holdShort}`);
        return hold.node;
      }),
  );
  const m = shortestWayM(sim.index, node, (e) => e.kind === 'taxiway', (n) => holds.has(n));
  byKey.set(key, m);
  return m;
}

const TAXI_OUT = new WeakMap<Airport, Map<string, number | null>>();

/**
 * `ac` missed its release window (3B.2): it gets a new, later time (retimedReleaseTick), and the
 * miss is recorded for the report, with whether it's the player's (delay.ts), and emitted. A new object: the check-in event holds the old one.
 */
export function retimeRelease(sim: Sim, ac: Aircraft): void {
  if (ac.release === null) throw new Error(`${ac.callsign}: retiming a release it doesn't have`);
  const tick = sim.world.tick;
  const yours = missIsPlayers(sim, ac);
  const missed = { tick, callsign: ac.callsign, releaseTick: ac.release.tick, newReleaseTick: retimedReleaseTick(tick), yours };
  ac.release = { tick: missed.newReleaseTick };
  noteMiss(sim, ac, missed.newReleaseTick, yours);
  sim.world.rules.missedReleases.push(missed);
  emit(sim, { type: 'release-missed', ...missed });
}
