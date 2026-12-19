// Delay accounting (Phase 3 PLAN 3B.6; PRD §4.4, §8.6): how long each aircraft has been delayed, and
// by whom: the player (ATC delay) or the system. It's reported, never scored, and nothing in the sim
// acts on it but metering's account of whose a backup is (metering.ts). When in doubt, it doesn't
// charge the player.
//
// Only an aircraft that's stopped is delayed (Q, 2026-12-11): what it's waiting on (waiting.ts) says
// whose its delay is (`chargeOf`), counted once a second, kept after it leaves (`rules.delays`).
// - PRD §4.4's rule, actual time less unimpeded time, would charge for what isn't delay: in a light
//   KJFK session (0.3 of the peak, the bot) it came to 40 min for 29 flights that were stopped for
//   about 2 in all. The rest was turns, speeding up, and one-way routing.
// - So longer routes than needed, and following someone slowly, aren't charged.
//
// Whose:
// - One that couldn't go yet whatever the player did (`cantGo`): the system's, wherever it waits.
//   But not if it waits for a new release time the player's own miss brought: that's theirs.
// - Its own wait: the player's for an answer, a handoff, a hold, a crossing tower hasn't been asked
//   for, has approved, or that's theirs alone (a runway not in use; crossings 3), a tug; the system's for tower (its line, a crossing it holds), a gate, ramp taking it in, a ground stop; a gate
//   hold's by its recorded cause.
// - Stuck behind another: by whoever is at the head of that line (`behind`).
//
// A missed release window is the player's if it would have made it without the delay they caused
// since it got that time (`missIsPlayers`): how late it would be at best, by tower's own estimate of its
// roll where tower has one, and never less than a fixed guess.

import { TICK_HZ } from './movement.ts';
import { gateOpenFor } from './ramp.ts';
import { releaseWindow, taxiOutM } from './release.ts';
import { nextStop } from './stops.ts';
import { groundStopOf, trapped } from './traffic-manager.ts';
import { waitingOf, type WaitReason } from './waiting.ts';
import type { Aircraft, AircraftDelay, DelayCause, Sim } from './world.ts';

/** How often it's counted, ticks: each count is worth this many. */
const EVERY = TICK_HZ;

/**
 * How fast an aircraft taxis on average, turns and all, m/s, for how soon one could be at the
 * runway: the soak's bot's median, measured (2026-12-11; 7–9). TAXI_SPEED_KT (20 kt, 10.3 m/s) is a straight's.
 */
const TAXI_AVERAGE_MPS = 8;

/** Tower's, past stopping: lining up or later. */
const COMMITTED: ReadonlySet<Aircraft['status']> = new Set(['lining-up', 'lined-up', 'taking-off']);

/** Tower's line-up, pause and takeoff roll's start for one at the front, seconds: rather long, in the player's favour. */
const FRONT_S = 60;

/** Whose an aircraft's wait is, now. */
export type Charge = { to: 'player'; cause: DelayCause } | { to: 'system' };

const SYSTEM: Charge = { to: 'system' };
const yours = (cause: DelayCause): Charge => ({ to: 'player', cause });

/** Whose `ac`'s wait is now; null: it isn't waiting, or it's no one's. */
export function chargeOf(sim: Sim, ac: Aircraft): Charge | null {
  if (ac.airborne) return null;
  const w = waitingOf(sim, ac.callsign);
  if (w === null) return null;
  if (ac.controller !== 'ramp' && cantGo(sim, ac)) {
    // For a time it was given because the player made it miss the one before, they're why.
    const late = sim.world.rules.delays.find((d) => d.callsign === ac.callsign)?.lateRelease ?? null;
    return late !== null && ac.release?.tick === late && !groundStopOf(sim, ac) ? yours('missed-window') : SYSTEM;
  }
  if (w.kind === 'traffic') return behind(sim, w.behind, ac.callsign);
  if (w.kind === 'departure-queue' && w.hold?.kind === 'behind') return behind(sim, w.hold.callsign, ac.callsign);
  return ownCharge(w);
}

/**
 * Whose `callsign`'s wait behind `ahead` is, by whoever is at the head of that line:
 * - tower's or ramp's, going normally (spacing, an arrival, a pushback): the system's;
 * - one that can't go yet, or waits for a gate, blocking it: the player's (Q; PRD §4.8), unless it
 *   was trapped in its line when the restriction hit it;
 * - one that's waiting on the player, or a jam, where the line runs back into itself: the player's;
 * - one that's moving: no one's.
 */
function behind(sim: Sim, ahead: string, callsign: string): Charge | null {
  const seen = new Set([callsign]);
  for (let at = ahead; ; ) {
    if (seen.has(at)) return yours('line');
    seen.add(at);
    const x = sim.world.aircraft.find((a) => a.callsign === at);
    if (!x || x.airborne) return null;
    if (x.controller === 'ramp') return SYSTEM;
    const w = waitingOf(sim, at);
    const queued = x.controller === 'tower' ? sim.world.tower.departures.find((d) => d.callsign === at)?.hold ?? null : null;
    if (w?.kind === 'traffic') at = w.behind;
    else if (queued?.kind === 'behind') at = queued.callsign;
    else if (w === null) return x.controller === 'tower' ? SYSTEM : null;
    else if (w.kind === 'crossing' && !playersCrossing(w.state)) return SYSTEM;
    else if (cantGo(sim, x) || w.kind === 'gate') return sim.world.rules.trapped.includes(at) ? SYSTEM : yours('line');
    else return x.controller === 'tower' ? SYSTEM : yours('line');
  }
}

/**
 * Whether `ac` couldn't go now whatever the player did, so its wait isn't theirs (Q, 2026-12-11; the
 * map's magenta): a departure under a ground stop, or whose release window opens later than it
 * could be at the runway; an arrival with no gate ramp could give it. Only one out of the ramp.
 */
export function cantGo(sim: Sim, ac: Aircraft): boolean {
  if (ac.airborne || ac.controller === 'ramp' || COMMITTED.has(ac.status)) return false;
  if (ac.role === 'departure') {
    if (groundStopOf(sim, ac)) return true;
    return ac.release !== null && sim.world.tick + toRunwayTicks(sim, ac) < releaseWindow(ac.release).opensTick;
  }
  return ac.controller === 'ground' && gateOpenFor(sim, ac.callsign) === false;
}

/** How long a departure would take to the front of its line from here, ticks; 0 for tower's, or with no way to know. */
function toRunwayTicks(sim: Sim, ac: Aircraft): number {
  if (ac.controller === 'tower') return 0;
  const { nodes, nodeAt, lengthM } = ac.track;
  const ahead = nodeAt.findIndex((at) => at >= ac.s);
  const i = ahead < 0 ? nodes.length - 1 : ahead;
  const node = nodes[i];
  if (node === undefined) throw new Error(`${ac.callsign}: its track has no node ${i}`);
  const way = taxiOutM(sim, node);
  return way === null ? 0 : ((Math.max(0, (nodeAt[i] ?? lengthM) - ac.s) + way) / TAXI_AVERAGE_MPS) * TICK_HZ;
}

/** A crossing wait that's the player's: tower not asked, or one that only wants their cross: approved by tower, or of a runway not in use (crossings 3). */
function playersCrossing(state: Extract<WaitReason, { kind: 'crossing' }>['state']): boolean {
  return state === 'not-requested' || state === 'approved' || state === 'unused';
}

/** Whose a wait is that's the aircraft's own. */
function ownCharge(w: WaitReason): Charge | null {
  switch (w.kind) {
    case 'instructions':
      return yours('answer');
    case 'handoff':
      return yours('handoff');
    case 'hold-position':
    case 'hold-short':
      return yours('hold');
    case 'tug':
      return yours('tug');
    case 'crossing':
      return playersCrossing(w.state) ? yours('crossing') : SYSTEM;
    case 'gate-hold':
      return w.cause === 'player' ? yours('gate-hold') : SYSTEM;
    case 'gate':
    case 'taxi-in':
    case 'ground-stop':
    case 'departure-queue':
      return SYSTEM;
    case 'traffic':
      return null;
  }
}

/** The player's causes that an instruction ends: the pilot waits to be told. A hold, a tug or a line isn't one (Q, 2026-12-11). */
const ASKING: ReadonlySet<DelayCause> = new Set(['answer', 'handoff', 'crossing']);

/** What a pilot needs from the player: a taxi (`instructions`), a handoff, or a crossing asked for or given. */
export type NeedReason = Extract<WaitReason, { kind: 'instructions' | 'handoff' | 'crossing' }>;

/** An aircraft that needs the player, and since when. */
export interface Need {
  callsign: string;
  reason: NeedReason;
  /** When it began to: it stopped; or, if later, its release window let it go, or tower approved its crossing. */
  sinceTick: number;
}

/**
 * Ground's aircraft that need the player now, the longest wait first: the strips mark and time them
 * (review-fixes 1.3), and the Auto speed runs at 1× while there are any (3A.26, `needsPlayer`).
 * Whose wait it is, is the accounting's (`chargeOf`), so one that can't go yet doesn't, wherever it
 * was put, until it can (Q, 2026-12-16). But one never given a taxi always does: it has called.
 */
export function needsOf(sim: Sim): Need[] {
  const needs = sim.world.aircraft.flatMap((ac): Need[] => {
    if (ac.controller !== 'ground') return [];
    const w = waitingOf(sim, ac.callsign);
    if (w === null || answered(sim, ac, w)) return [];
    const charge = chargeOf(sim, ac);
    const asks = (w.kind === 'instructions' && ac.clearance === null) || (charge?.to === 'player' && ASKING.has(charge.cause));
    if (!asks) return [];
    const { sinceTick, ...reason } = w;
    if (reason.kind !== 'instructions' && reason.kind !== 'handoff' && reason.kind !== 'crossing') throw new Error(`${ac.callsign}: needs the player, but its wait is ${reason.kind}`);
    return [{ callsign: ac.callsign, reason, sinceTick: Math.max(sinceTick, askedFrom(sim, ac, reason)) }];
  });
  return needs.sort((a, b) => a.sinceTick - b.sinceTick);
}

/**
 * Whether what `ac` waits for has been given, though it still reads as waiting (`w`) until the next tick:
 * - a new taxi: a command applies at once, but the status is the last tick's (waiting.ts). While paused
 *   that lasts until the player resumes. It isn't at the end of the taxi it has now.
 * - a handoff: said this tick, or before it stopped, this tick, where it's taken; or made with nothing
 *   said (3B.9). Tower or ramp takes it next tick.
 */
function answered(sim: Sim, ac: Aircraft, w: WaitReason): boolean {
  if (w.kind === 'handoff') return sim.autoHandoffs;
  if (w.kind !== 'instructions' || ac.clearance === null) return false;
  const stop = nextStop(sim.index, ac);
  if (stop.kind !== 'end' || stop.at > ac.s) return true;
  const { handoff } = ac.advisories;
  return handoff !== null && (handoff.tick === sim.world.tick || ac.stoppedSince === sim.world.tick);
}

/** The callsigns of `needsOf`, in its order. */
export function needsPlayer(sim: Sim): string[] {
  return needsOf(sim).map((n) => n.callsign);
}

/**
 * The first tick `ac`, stopped where it is, could need the player for `reason`; 0: from when it stopped.
 * An arrival that had no gate counts from its stop: when one came free isn't kept.
 */
function askedFrom(sim: Sim, ac: Aircraft, reason: NeedReason): number {
  const approved = reason.kind === 'crossing' && reason.state === 'approved' ? reason.approvedTick : 0;
  // Never given a taxi, it has needed one since it called, however early for its release.
  if (ac.clearance === null || ac.role !== 'departure' || ac.release === null) return approved;
  return Math.max(approved, Math.ceil(releaseWindow(ac.release).opensTick - toRunwayTicks(sim, ac)));
}

/** This tick's accounting, after everything has moved (sim.ts `advance`), while the session runs. */
export function accountDelays(sim: Sim): void {
  if (sim.world.tick % EVERY !== 0) return;
  const rules = sim.world.rules;
  rules.cantGo = sim.world.aircraft.filter((ac) => cantGo(sim, ac)).map((ac) => ac.callsign);
  rules.trapped = rules.trapped.filter((callsign) => sim.world.aircraft.some((ac) => ac.callsign === callsign && !ac.airborne && trapped(sim, ac)));
  for (const ac of sim.world.aircraft) {
    const known = ac.release ?? rules.delays.find((d) => d.callsign === ac.callsign)?.release ?? null;
    if (known !== null) noteRelease(recordOf(sim, ac), ac.release);
  }
  for (const ac of sim.world.aircraft) {
    const charge = chargeOf(sim, ac);
    if (charge === null) continue;
    const d = recordOf(sim, ac);
    if (charge.to === 'system') d.systemTicks += EVERY;
    else d.player[charge.cause] = (d.player[charge.cause] ?? 0) + EVERY;
  }
}

/** Keeps the player's delay as it was when `release` was given. */
function noteRelease(d: AircraftDelay, release: { tick: number } | null): void {
  if (release === null) d.release = null;
  else if (d.release?.tick !== release.tick) d.release = { tick: release.tick, playerTicks: beforeRelease(d) };
}

/** The player's delay that could make it miss a window: all but waiting for a new one. */
function beforeRelease(d: AircraftDelay): number {
  return Object.entries(d.player).reduce((sum, [cause, ticks]) => (cause === 'missed-window' ? sum : sum + ticks), 0);
}

/**
 * `ac` has missed its release window: whether it's the player's (PRD §4.4): it would have made it
 * without the delay the player has caused since it got that time. How late it would be at best, from
 * where it is, against that delay.
 *
 * `rollStart`: the tick tower estimates it would roll (tower.ts `lineUp`), which knows of a wait for
 * spacing or an arrival; null where tower has none. It's judged by the later of that and the guess
 * (its way there and FRONT_S). Not by the estimate alone: while tower holds one for arrivals that moves
 * on a tick at a time, so the miss is called as it passes the close, and would read as a tick late
 * however long tower held it (review-fixes 1.5).
 */
export function missIsPlayers(sim: Sim, ac: Aircraft, rollStart: number | null): boolean {
  if (ac.release === null) throw new Error(`${ac.callsign}: missed a release it doesn't have`);
  const d = recordOf(sim, ac);
  noteRelease(d, ac.release);
  const caused = beforeRelease(d) - (d.release?.playerTicks ?? 0);
  const guess = sim.world.tick + toRunwayTicks(sim, ac) + FRONT_S * TICK_HZ;
  const takeoff = rollStart === null ? guess : Math.max(rollStart, guess);
  const lateBy = Math.max(1, takeoff - releaseWindow(ac.release).closesTick);
  return caused >= lateBy;
}

/** `ac` got the new release `newTick` for a window it missed (release.ts): `players`, for one that was the player's. */
export function noteMiss(sim: Sim, ac: Aircraft, newTick: number, players: boolean): void {
  recordOf(sim, ac).lateRelease = players ? newTick : null;
  if (!players) noteTrapped(sim, ac);
}

/** A restriction has just hit `ac`: remembers if it could no longer get out of its line (traffic-manager.ts). */
export function noteTrapped(sim: Sim, ac: Aircraft): void {
  const { rules } = sim.world;
  if (trapped(sim, ac) && !rules.trapped.includes(ac.callsign)) rules.trapped.push(ac.callsign);
}

/** Takes a removed aircraft off the lists of those waiting. What it was delayed by is history, and stays. */
export function dropDelay(sim: Sim, callsign: string): void {
  const { rules } = sim.world;
  rules.cantGo = rules.cantGo.filter((c) => c !== callsign);
  rules.trapped = rules.trapped.filter((c) => c !== callsign);
}

function recordOf(sim: Sim, ac: Aircraft): AircraftDelay {
  const found = sim.world.rules.delays.find((d) => d.callsign === ac.callsign);
  if (found) return found;
  const d: AircraftDelay = { callsign: ac.callsign, role: ac.role, player: {}, systemTicks: 0, release: null, lateRelease: null };
  sim.world.rules.delays.push(d);
  return d;
}

/** The player's delay to `callsign` so far, seconds. */
export function playerDelayS(sim: Sim, callsign: string): number {
  const d = sim.world.rules.delays.find((x) => x.callsign === callsign);
  return d === undefined ? 0 : Object.values(d.player).reduce((a, b) => a + b, 0) / TICK_HZ;
}

/** The system's delay to `callsign` so far, seconds. */
export function systemDelayS(sim: Sim, callsign: string): number {
  return (sim.world.rules.delays.find((x) => x.callsign === callsign)?.systemTicks ?? 0) / TICK_HZ;
}
