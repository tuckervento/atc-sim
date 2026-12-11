// The traffic manager (Phase 3 PLAN 3B.5; PRD §4.4, §8.5): the FAA's traffic-flow people, who at busy
// times restrict departures, some already taxiing or in line. Off unless SimOptions.trafficManager is
// given, by the web session (web/game/traffic.ts `trafficManagerFor`); the soak has none (3B.7).
//
// From its own generator, each on its own clock and either one absent:
// - a new, later release time for one departure (release.ts): in the game, at busy and peak.
// - a ground stop for a destination: none bound there takes off until it lifts. Tower doesn't line one
//   up (tower.ts), and ramp keeps those still at their gates there (ramp.ts). One at a time. In the
//   game, only if the player asked for them at setup: Q, "closer to hard mode", and rare.
// Each is for a departure that's out (metering.ts: off its gate, not parked on a pad), chosen at
// random; a ground stop takes that one's destination. A city chosen any other way would usually stop no
// one: four or five are out at once, rarely two to one city. With no one to hit, it tries again
// RETRY_S later.
//
// A departure trapped in its line (`trapped`) can't be moved out of the way, so a restriction on it
// blocks its line for as long as it lasts. Q: that can happen, but much more rarely. So one is only
// considered, or a city one is bound for, in TRAPPED_CHANCE of restrictions.
//
// While a stop holds an aircraft, its release window closing isn't a miss (tower.ts): the delay isn't
// the player's. When the stop lifts, a window that has closed, or will within LIFT_SLACK_S, is
// given a new time.
//
// The player hears by the status bar, the strips and the log, and tells the pilot (C12), which the sim
// doesn't check. Every stop is recorded (rules.groundStops) for delay accounting (3B.6).
//
// Values [Builder], mine, for Q at playtest B; the intervals and lengths are the web's, by level.

import { noteTrapped } from './delay.ts';
import { departureDemand } from './metering.ts';
import { TICK_HZ } from './movement.ts';
import { releaseWindow, retimedReleaseTick } from './release.ts';
import { createRng, nextFloat, nextInRange } from './rng.ts';
import { emit, type Aircraft, type GroundStop, type Sim, type TrafficManagerState } from './world.ts';

export interface TrafficManagerOptions {
  /** From one new release time to the next, seconds, drawn uniformly. null: none. */
  releaseEveryS: readonly [min: number, max: number] | null;
  /** From one ground stop to the next, seconds, drawn uniformly; the first comes in a quarter to all of `min`. null: none. */
  stopEveryS: readonly [min: number, max: number] | null;
  /** How long a ground stop lasts, and how far off a new release time is, seconds, drawn uniformly. */
  delayS: readonly [min: number, max: number];
}

/** The share of restrictions that may hit a departure trapped in its line (Q: "much rarer"). */
export const TRAPPED_CHANCE = 0.2;
/** With no one to restrict, it tries again after this, seconds. */
const RETRY_S = 60;
/** When a stop lifts, a release window closing within this is given a new time, seconds. */
const LIFT_SLACK_S = 300;
/** Mixed into the session's seed for its generator. Any fixed value: it only has to differ from the others'. */
const SEED_MIX = 0x3b5c10e5;
/** Tower's, past stopping: lining up or later. */
const COMMITTED: ReadonlySet<Aircraft['status']> = new Set(['lining-up', 'lined-up', 'taking-off']);

export function initialTrafficManager(options: TrafficManagerOptions | null, seed: number): TrafficManagerState | null {
  if (options === null) return null;
  for (const [name, range] of Object.entries(options)) {
    if (range !== null && !(range[0] > 0 && range[1] >= range[0])) throw new Error(`trafficManager.${name}: expected 0 < min ≤ max, got ${range[0]}–${range[1]}`);
  }
  const rng = createRng((seed ^ SEED_MIX) | 0);
  const { releaseEveryS, stopEveryS } = options;
  const nextReleaseTick = releaseEveryS && ticksIn(nextInRange(rng, ...releaseEveryS));
  // So a short session sees one.
  const nextStopTick = stopEveryS && ticksIn(nextInRange(rng, stopEveryS[0] / 4, stopEveryS[0]));
  return { rng, nextReleaseTick, nextStopTick, groundStop: null, newRelease: null };
}

/** The ground stop holding `ac`, if any. */
export function groundStopOf(sim: Sim, ac: Aircraft): GroundStop | null {
  const stop = sim.world.trafficManager?.groundStop ?? null;
  return stop && ac.role === 'departure' && ac.destination === stop.destination ? stop : null;
}

/**
 * Whether a departure can no longer get out of its line: tower's, at the front; or on the line
 * with no exit still ahead of its nose (airport/types.ts `DepartureLine.exits`; KJFK's 31L: past J).
 */
export function trapped(sim: Sim, ac: Aircraft): boolean {
  if (ac.controller === 'tower') return true;
  const destination = ac.clearance?.path.destination;
  if (destination?.kind !== 'runway') return false;
  const line = sim.index.airport.departureLines.find((l) => l.id === destination.departureLine);
  if (!line) throw new Error(`${ac.callsign}: no departure line ${destination.departureLine}`);
  const { nodes, nodeAt, edges } = ac.track;
  const exits = new Set(line.exits.map((e) => e.node));
  if (nodes.some((n, i) => exits.has(n) && (nodeAt[i] ?? -1) >= ac.s)) return false;
  return edges.some((e, i) => line.edges.includes(e) && (nodeAt[i] ?? Infinity) < ac.s);
}

/** Its decisions this tick (sim.ts `advance`), before tower's, so tower sees a stop the tick it's issued. */
export function trafficManagerDecide(sim: Sim): void {
  const tm = sim.world.trafficManager;
  const options = sim.trafficManager;
  if (!tm || !options) return;
  const tick = sim.world.tick;
  if (tm.groundStop && tick >= tm.groundStop.untilTick) lift(sim, tm);
  if (options.stopEveryS && tm.nextStopTick !== null && tick >= tm.nextStopTick) {
    tm.nextStopTick = tick + (restrict(sim, tm, options, true) ? ticksIn(nextInRange(tm.rng, ...options.stopEveryS)) : RETRY_S * TICK_HZ);
  }
  if (options.releaseEveryS && tm.nextReleaseTick !== null && tick >= tm.nextReleaseTick) {
    tm.nextReleaseTick = tick + (restrict(sim, tm, options, false) ? ticksIn(nextInRange(tm.rng, ...options.releaseEveryS)) : RETRY_S * TICK_HZ);
  }
}

/** Issues a ground stop (`stop`) or a new release time; false if there's no one to hit, or a stop's already in force. */
function restrict(sim: Sim, tm: TrafficManagerState, options: TrafficManagerOptions, stop: boolean): boolean {
  const tick = sim.world.tick;
  const mayTrap = nextFloat(tm.rng) < TRAPPED_CHANCE;
  const pick = nextFloat(tm.rng);
  const until = wholeMinute(tick + ticksIn(nextInRange(tm.rng, ...options.delayS)));
  if (stop && tm.groundStop) return false;

  const out = departureDemand(sim).filter((a) => !COMMITTED.has(a.status) && !groundStopOf(sim, a));
  const spared = mayTrap ? [] : out.filter((a) => trapped(sim, a));
  const free = out.filter((a) => !spared.includes(a));
  // A stop takes its target's city: not one a spared aircraft is bound for too.
  const among = stop ? free.filter((a) => a.destination !== null && !spared.some((b) => b.destination === a.destination)) : free;
  const ac = among[Math.floor(pick * among.length)];
  if (!ac) return false;
  if (!stop) {
    // As far past its present release, if that's still to come.
    newRelease(sim, tm, ac, until + Math.max(0, (ac.release?.tick ?? 0) - tick));
    return true;
  }
  const { destination } = ac;
  if (destination === null) throw new Error(`${ac.callsign}: a ground stop for no destination`);
  tm.groundStop = { destination, fromTick: tick, untilTick: until };
  sim.world.rules.groundStops.push({ ...tm.groundStop });
  for (const a of out) if (a.destination === destination) noteTrapped(sim, a);
  emit(sim, { tick, type: 'ground-stop-issued', callsign: null, destination, untilTick: until, affected: out.filter((a) => a.destination === destination).map((a) => a.callsign) });
  return true;
}

/** The stop's time is up: those it held go on, with a new release time where theirs ran out under it. */
function lift(sim: Sim, tm: TrafficManagerState): void {
  const tick = sim.world.tick;
  const stop = tm.groundStop;
  if (!stop) throw new Error('no ground stop to lift');
  const held = sim.world.aircraft.filter((a) => groundStopOf(sim, a) && !a.airborne && !COMMITTED.has(a.status));
  tm.groundStop = null;
  emit(sim, { tick, type: 'ground-stop-lifted', callsign: null, destination: stop.destination });
  for (const ac of held) {
    if (ac.release && releaseWindow(ac.release).closesTick < tick + LIFT_SLACK_S * TICK_HZ) newRelease(sim, tm, ac, retimedReleaseTick(tick));
  }
}

/** Gives `ac` a new release time. A new object: the check-in event holds the old one. */
function newRelease(sim: Sim, tm: TrafficManagerState, ac: Aircraft, at: number): void {
  const tick = sim.world.tick;
  const releaseTick = ac.release?.tick ?? null;
  const newReleaseTick = wholeMinute(at);
  ac.release = { tick: newReleaseTick };
  noteTrapped(sim, ac);
  tm.newRelease = { callsign: ac.callsign, tick, releaseTick: newReleaseTick };
  emit(sim, { tick, type: 'release-changed', callsign: ac.callsign, releaseTick, newReleaseTick });
}

const ticksIn = (seconds: number): number => Math.round(seconds * TICK_HZ);

/** The first whole minute at or after `tick`: a whole clock minute (release.ts). */
function wholeMinute(tick: number): number {
  const minute = 60 * TICK_HZ;
  return Math.ceil(tick / minute) * minute;
}
