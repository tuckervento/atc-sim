// A soak session (PLAN 1.14): the airport at `rates` (traffic.ts), played by the test bot
// (sim/test/bot.ts) and watched by the harness (sim/test/harness.ts), for `minutes` of sim time.
// Each tick: step, drain the events, let the harness see them, let the bot answer them. It stops
// at the first failure (the session ending, a lost or stuck aircraft, an unauthorized crossing,
// or the bot throwing) and says what and when, so a failure is found where it starts.
//
// With `zapStuck` (1.14, Q 2026-11-21) a stuck aircraft doesn't stop it: it's removed from the
// sim and the bot (removeAircraft, bot.forget), recorded as a zap (the harness's `zaps`, with
// its stuck entries), and the run goes on. A zap is a failure to read, never a fix: the run
// gets past the bot's mistakes, which a player would have to handle, without a perfect bot.
// So is a ground-only gridlock (Q, 2026-11-22: the bot's, "a metric for improvement later on"):
// on its last tick before the rules log it, one member is zapped to break it (gridlockToZap). A
// gridlock with tower's or ramp's aircraft in it is the sim's: the rules log it (the session runs
// on since 3A.8) and it stops the run (sessionFailure). Everything else still stops it, and so do more than MAX_ZAPS zaps. What a run finds after a
// zap is in a world play can't quite reach (a place freed at once): each zap counts those before
// it (`after`).

import { indexAirport } from '../../airport/graph.ts';
import type { Airport } from '../../airport/types.ts';
import { createSim, drainEvents, removeAircraft, step, TICK_HZ, type Session, type Sim } from '../../sim/sim.ts';
import { createBot, type Bot, type BotStats } from '../../sim/test/bot.ts';
import { configuredExits, flowRules, type FlowSpec } from '../../sim/test/flows.ts';
import { GRIDLOCK_S } from '../../sim/rules.ts';
import { createHarness, DEFAULT_BOUNDS, type Harness, type HarnessReport, type StuckBounds } from '../../sim/test/harness.ts';
import type { OutPerEnd } from '../../sim/metering.ts';
import { RELEASE_LATE_GRACE_S, releaseWindow, type MissedWindows, type ReleaseOptions } from '../../sim/release.ts';
import type { TrafficManagerOptions } from '../../sim/traffic-manager.ts';
import { soakTraffic, type SoakRates } from './traffic.ts';

export interface RunOptions {
  airport: Airport;
  seed: number;
  minutes: number;
  rates: SoakRates;
  /** The bot's one-way flows; null: none. */
  flows: FlowSpec | null;
  bounds?: StuckBounds;
  /** Zap stuck aircraft and go on (the header), instead of stopping at the first. Default false. */
  zapStuck?: boolean;
  /**
   * Release times for a share of departures (3B.1, 3B.2), for trying the bot with them
   * (`soak-sweep --releases`). Default none; the soak has peak's (3B.7, soak.ts).
   */
  releases?: ReleaseOptions;
  /** Ground stops and new release times (3B.5), as `releases`, for trying the bot with them (`soak-sweep --traffic-manager`). Default none. */
  trafficManager?: TrafficManagerOptions;
  /** What a missed release window costs (3B.11), as the game's `?misses=` (`soak-sweep --misses`). Default strict, as the soak. */
  missedWindows?: MissedWindows;
  /** Departures out for each departing runway before ramp holds the rest (metering.ts), as the game's `?out=` (playtest-2026-12-20 4). Default METER_PER_END, as the soak. */
  outPerEnd?: OutPerEnd;
}

/** A handoff the bot gave (to tower with a departure's taxi, to ramp with an arrival's), and the tick it was scored: took off, or at its gate. */
export interface Handoff {
  callsign: string;
  to: 'tower' | 'ramp';
  tick: number;
  scoredTick: number | null;
}

/** The scoring path's bounds from handoff to what it scores for, minutes (Q, 2026-11-18: 30 to the gate, as the harness's clear-to-gate bound). */
export const TO_TAKEOFF_MIN = 30;
export const TO_GATE_MIN = 30;

/**
 * The handoffs to `to` given at least `boundMin` before `endTick`, so old enough to judge, and
 * those of them not scored within it. A run no longer than the bound judges next to nothing, so
 * check that `judged` isn't empty before reading anything into an empty `late`.
 */
export function judgeHandoffs(handoffs: readonly Handoff[], to: Handoff['to'], boundMin: number, endTick: number): { judged: Handoff[]; late: Handoff[] } {
  const bound = boundMin * 60 * TICK_HZ;
  const judged = handoffs.filter((h) => h.to === to && h.tick + bound <= endTick);
  return { judged, late: judged.filter((h) => h.scoredTick === null || h.scoredTick - h.tick > bound) };
}

export interface RunResult {
  seed: number;
  /** Sim minutes played (less than asked if it stopped at a failure). */
  minutes: number;
  session: Session;
  report: HarnessReport;
  bot: BotStats;
  tookOffBy: Record<string, number>;
  landedBy: Record<string, number>;
  goArounds: number;
  /** New release times the traffic manager gave (3B.5). */
  newReleases: number;
  /** Each aircraft's first handoff to tower or ramp, in order. */
  handoffs: Handoff[];
  /** Takeoff rolls by departures with a release time, and those begun outside its window (3B.7): tower's fault. */
  releasedRolls: number;
  rolledOutside: { callsign: string; tick: number; releaseTick: number }[];
  /** Windows missed by a departure tower already had, and how long before the close it took it, seconds (3B.7). */
  missedWithTower: { callsign: string; tick: number; leftS: number }[];
  /** Seconds from each crossing request to its approval, by runway end crossed. */
  crossingWaitsS: Record<string, number[]>;
  /** What stopped it early, or null. */
  failure: string | null;
  wallS: number;
  /** The sim, as it was at the end, for a closer look. */
  sim: Sim;
}

/** How often the harness's report is checked for lost and stuck aircraft, ticks. */
const CHECK_EVERY = 10;
/** More zaps than this in one run stops it: each is a case to read, so that many is something systemic. */
export const MAX_ZAPS = 20;

/**
 * Whether a takeoff roll at `tick` is outside its release window, for the soak's sim-fault check:
 * before the window opens, or after it closes, unless tower launched it late on purpose (3B.11
 * `late`: a 'release-late' was recorded for this release) and within RELEASE_LATE_GRACE_S of the close.
 */
export function rolledOutsideWindow(tick: number, release: { tick: number }, launchedLate: boolean): boolean {
  const { opensTick, closesTick } = releaseWindow(release);
  if (tick < opensTick) return true;
  if (tick <= closesTick) return false;
  return !(launchedLate && tick <= closesTick + RELEASE_LATE_GRACE_S * TICK_HZ);
}

export function runSession(options: RunOptions): RunResult {
  const started = Date.now();
  const index = indexAirport(options.airport);
  const traffic = soakTraffic(options.airport, options.seed, options.rates, createSim(index, { seed: options.seed }));
  const sim = createSim(index, { seed: options.seed, arrivals: traffic.arrivals, departures: traffic.departures, turnaround: traffic.turnaround, ...(options.releases ? { releases: options.releases } : {}), ...(options.trafficManager ? { trafficManager: options.trafficManager } : {}), ...(options.missedWindows ? { missedWindows: options.missedWindows } : {}), ...(options.outPerEnd ? { outPerEnd: options.outPerEnd } : {}) });
  const flows = options.flows === null ? null : flowRules(index, options.flows, configuredExits(index));
  const bot = createBot(sim, { flows });
  const harness = createHarness(sim, options.bounds ?? DEFAULT_BOUNDS);
  const tookOffBy: Record<string, number> = {};
  const landedBy: Record<string, number> = {};
  let goArounds = 0;
  let newReleases = 0;
  const handoffs = new Map<string, Handoff>();
  let releasedRolls = 0;
  const rolledOutside: RunResult['rolledOutside'] = [];
  // Releases tower launched late on purpose (3B.11 'late'), by callsign and release tick: rolledOutsideWindow.
  const launchedLate = new Set<string>();
  const missedWithTower: RunResult['missedWithTower'] = [];
  /** Departures tower has, by when it took them and the release they had then. */
  const accepted = new Map<string, { tick: number; releaseTick: number | null }>();
  const asked = new Map<string, number>();
  const crossingWaitsS: Record<string, number[]> = {};
  let failure: string | null = null;
  const ticks = Math.round(options.minutes * 60 * TICK_HZ);
  const zapStuck = options.zapStuck ?? false;
  let stuckSeen = 0;
  /** Zaps the stuck entries the harness has added since the last call; a failure, or null. */
  const zapNew = (): string | null => {
    const { stuck, zaps } = harness.report();
    const fresh = stuck.slice(stuckSeen);
    stuckSeen = stuck.length;
    let count = zaps.length;
    for (const callsign of new Set(fresh.map((s) => s.callsign))) {
      if (zaps.some((z) => z.callsign === callsign)) continue;
      if (!sim.world.aircraft.some((a) => a.callsign === callsign)) return `stuck: ${callsign} gone before it could be zapped (tick ${sim.world.tick})`;
      if (count >= MAX_ZAPS) return `too many zaps (${MAX_ZAPS}) at tick ${sim.world.tick}`;
      zap(sim, bot, harness, callsign);
      count += 1;
    }
    return null;
  };
  /** Breaks a ground-only gridlock on its last tick (gridlockToZap); a failure, or null. */
  const zapGridlock = (): string | null => {
    const jam = gridlockToZap(sim);
    if (jam === null) return null;
    if (harness.report().zaps.length >= MAX_ZAPS) return `too many zaps (${MAX_ZAPS}) at tick ${sim.world.tick}`;
    zap(sim, bot, harness, jam.callsign, 'gridlock', jam.others);
    return null;
  };
  for (let t = 0; t < ticks && failure === null; t++) {
    step(sim, 1);
    const events = drainEvents(sim);
    for (const e of events) {
      if (e.type === 'took-off') tookOffBy[e.runwayEnd] = (tookOffBy[e.runwayEnd] ?? 0) + 1;
      if (e.type === 'landed') landedBy[e.runwayEnd] = (landedBy[e.runwayEnd] ?? 0) + 1;
      if (e.type === 'go-around') goArounds += 1;
      if (e.type === 'release-changed') newReleases += 1;
      if (e.type === 'tower-accepted' || e.type === 'takeoff-roll') {
        const release = sim.world.aircraft.find((a) => a.callsign === e.callsign)?.release ?? null;
        if (e.type === 'tower-accepted') accepted.set(e.callsign, { tick: e.tick, releaseTick: release?.tick ?? null });
        else if (release) {
          releasedRolls += 1;
          if (rolledOutsideWindow(e.tick, release, launchedLate.has(`${e.callsign}|${release.tick}`))) rolledOutside.push({ callsign: e.callsign, tick: e.tick, releaseTick: release.tick });
        }
      }
      if (e.type === 'release-late') launchedLate.add(`${e.callsign}|${e.releaseTick}`);
      if (e.type === 'release-missed') {
        const took = accepted.get(e.callsign);
        if (took?.releaseTick === e.releaseTick) missedWithTower.push({ callsign: e.callsign, tick: e.tick, leftS: (releaseWindow({ tick: e.releaseTick }).closesTick - took.tick) / TICK_HZ });
      }
      if (e.type === 'command-applied' && e.instruction.type === 'handoff' && (e.instruction.facility === 'tower' || e.instruction.facility === 'ramp') && !handoffs.has(e.callsign)) {
        handoffs.set(e.callsign, { callsign: e.callsign, to: e.instruction.facility, tick: e.tick, scoredTick: null });
      }
      const handoff = e.callsign === null ? undefined : handoffs.get(e.callsign);
      if (handoff && handoff.scoredTick === null && ((handoff.to === 'tower' && e.type === 'took-off') || (handoff.to === 'ramp' && e.type === 'arrived-at-gate'))) handoff.scoredTick = e.tick;
      if (e.type === 'crossing-requested' && !asked.has(e.callsign)) asked.set(e.callsign, e.tick);
      if (e.type === 'crossing-approved') {
        const since = asked.get(e.callsign);
        if (since !== undefined) {
          for (const d of e.designators) (crossingWaitsS[d] ??= []).push((e.tick - since) / TICK_HZ);
          asked.delete(e.callsign);
        }
      }
    }
    harness.observe(events);
    try {
      bot.step(events);
    } catch (e) {
      failure = `bot: ${e instanceof Error ? e.message : String(e)}`;
      break;
    }
    if ((failure = sessionFailure(sim)) !== null) break;
    else if (zapStuck && (failure = zapGridlock()) !== null) break;
    else if (t % CHECK_EVERY === 0) failure = (zapStuck ? zapNew() : null) ?? firstFailure(harness.report(), zapStuck);
  }
  if (failure === null && zapStuck) failure = zapNew();
  failure ??= firstFailure(harness.report(), zapStuck);
  return {
    seed: options.seed,
    minutes: sim.world.tick / TICK_HZ / 60,
    session: sim.world.session,
    report: harness.report(),
    bot: bot.stats,
    tookOffBy,
    landedBy,
    goArounds,
    newReleases,
    handoffs: [...handoffs.values()],
    releasedRolls,
    rolledOutside,
    missedWithTower,
    crossingWaitsS,
    failure,
    wallS: (Date.now() - started) / 1000,
    sim,
  };
}

/** How long the soak plays each seed, sim minutes (soak.ts). */
export const SOAK_MINUTES = 180;

/**
 * The run's sim faults, empty for a pass (1.14's gate; Q, 2026-11-22: only what's the sim's by
 * its cause alone). With zapping on, a run's failure is only a collision, a gridlock with tower's
 * or ramp's aircraft in it, a lost aircraft, an unauthorized crossing, the bot or runner throwing,
 * or too many zaps. Then each stuck bound that's the sim's (`jammed`: only tower or ramp can break it, or a stand-off), zapped or not,
 * each departure that rolled outside its release window (3B.7), and a run that stopped short. Stuck and ground-gridlock zaps aren't faults here: the soak line
 * lists them for a person to classify (investigations/1.14-zap-sweep.md).
 */
export function simFaults(r: Pick<RunResult, 'failure' | 'minutes' | 'rolledOutside'> & { report: Pick<RunResult['report'], 'jammed'> }, minutes = SOAK_MINUTES): string[] {
  const faults: string[] = [];
  if (r.failure !== null) faults.push(r.failure);
  for (const j of r.report.jammed) faults.push(`jammed: ${j.callsign}, ${j.bound}, since tick ${j.since}, ${j.state}`);
  for (const o of r.rolledOutside) faults.push(`rolled outside its release window: ${o.callsign} at tick ${o.tick}, release ${o.releaseTick}`);
  if (Math.abs(r.minutes - minutes) > 1e-6) faults.push(`ran ${r.minutes.toFixed(1)} of ${minutes} min`);
  return faults;
}

/** Removes an aircraft from the sim and the bot, and tells the harness: a zap (the header). */
function zap(sim: Sim, bot: Bot, harness: Harness, callsign: string, cause: 'stuck' | 'gridlock' = 'stuck', others: readonly string[] = []): void {
  removeAircraft(sim, callsign);
  bot.forget(callsign);
  harness.zapped(callsign, cause, others);
}

/**
 * The run's failure from the rules' end state, checked every tick: the session ended (a
 * collision), or a gridlock was logged (3A.8; with zapping, ground-only jams are zapped first, so
 * one with tower's or ramp's aircraft in it: the sim's). null: neither.
 */
export function sessionFailure(sim: Sim): string | null {
  if (sim.world.session.state !== 'running') return `session ended at tick ${sim.world.tick}`;
  const g = sim.world.rules.gridlocks[0];
  return g === undefined ? null : `gridlock at tick ${g.tick}: ${g.aircraft.map((a) => a.callsign).join(', ')} (origin ${g.origin})`;
}

/**
 * The aircraft to zap to break a ground-only gridlock, on the last tick before the rules would
 * log it (rules.ts: a jam lasting GRIDLOCK_S), and the jam's other members: its first member (the
 * rules keep them sorted). null: no jam due, or every due jam has an aircraft in it that isn't
 * ground's (then it's logged and the run fails: the sim's).
 */
export function gridlockToZap(sim: Sim): { callsign: string; others: string[] } | null {
  const last = GRIDLOCK_S * TICK_HZ - 1;
  for (const jam of sim.world.rules.jams) {
    if (sim.world.tick - jam.since < last) continue;
    const ground = jam.members.every((m) => sim.world.aircraft.find((a) => a.callsign === m)?.controller === 'ground');
    const [first, ...others] = jam.members;
    if (ground && first !== undefined) return { callsign: first, others };
  }
  return null;
}

/** The first failure in the report; stuck aircraft don't count when they're zapped instead. */
function firstFailure(r: HarnessReport, zapStuck: boolean): string | null {
  const [problem] = r.problems;
  if (problem !== undefined) return problem;
  const [lost] = r.lost;
  if (lost) return `lost: ${lost.callsign} at tick ${lost.tick}`;
  if (zapStuck) return null;
  const [stuck] = r.stuck;
  if (stuck) return `stuck: ${stuck.callsign}, ${stuck.bound}, since tick ${stuck.since} (passed at ${stuck.tick}): ${stuck.state}`;
  return null;
}
