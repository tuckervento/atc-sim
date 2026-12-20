// The soak harness (PLAN 1.14): watches a session tick by tick and says what went wrong, so a
// soak's acceptance (0 lost or stuck aircraft, 0 collisions, 0 gridlocks) is a report, not a hope.
//
// - Lost: an aircraft gone from the sim without leaving properly: a departure `departed` (after
//   lift-off), an arrival towed (`towed-to-hangar`) or turned into a departure (`turnaround`).
// - Stuck: over a bound (StuckBounds) between two milestones of its flight, waiting for a crossing
//   approval, standing still (not parked, not on final, not waiting at a holding area for a gate),
//   or stopped behind the same aircraft. The
//   last two catch what the sim's gridlock rule can't: a wait that's no cycle (rules.ts counts
//   only aircraft blocked by each other), such as one held behind an aircraft that's idle.
//   A departure waiting for its release time or a ground stop (the sim's `rules.cantGo`), or any
//   stopped behind one, is waiting, not stuck (3B.7): that time counts toward neither of those
//   two, nor toward its check-in or tower's acceptance to takeoff (tower's since runway-configs 1.4).
//   A release can mean a longer wait than the bounds. Not an
//   arrival with no gate, which can't go either: one left at a ramp entrance backs up the taxiways.
// - Stand-off (runway-configs 4.1a): stopping for the same aircraft again and again, each time within
//   STAND_OFF_GAP_TICKS of the last, for a bound. See-and-avoid's who-goes-first changing its mind, so
//   it's the sim's bug, never the bot's: it counts as jammed. One of the two is enough (the other can be
//   stopped throughout), and neither is steadily blocked, so the gridlock rule sees nothing.
// - Problems: the session ending (a collision), a gridlock (logged; 3A.8, the session runs on),
//   and any unauthorized crossing.
// - "Ramp and tower never jam themselves" (PLAN 1.14): the bounds only the controllers' own
//   aircraft can break, tower's (accepted to lift-off) and ramp's (accepted to the gate, and two
//   `ready` departures each the other's push blocker, `RampAircraft.pushBlocker`: 3A.19).
// The sim has no per-aircraft lifecycle record, so the harness keeps one: when each callsign
// first appears in `world.aircraft`, and the tick of each milestone event.

import type { Sim, SimEvent } from '../world.ts';

export interface StuckBounds {
  checkInToTakeoffS: number;
  acceptedToTakeoffS: number;
  clearToGateS: number;
  /** clear-of-runway to the gate when it went by a holding area first. */
  clearToGateHoldingS: number;
  rampAcceptedToGateS: number;
  crossingApprovalS: number;
  unmovedS: number;
  sameBlockerS: number;
  /** Two `ready` departures each the other's push blocker (3A.19): neither can ever go first. */
  pushDeadlockS: number;
  /** Stopping for the same aircraft over and over (4.1a, the header). */
  standOffS: number;
}

/** The plan's starting bounds (1.14), to be tuned with Q at checkpoint C3. */
export const DEFAULT_BOUNDS: StuckBounds = {
  checkInToTakeoffS: 40 * 60,
  acceptedToTakeoffS: 20 * 60,
  clearToGateS: 30 * 60,
  clearToGateHoldingS: 60 * 60,
  rampAcceptedToGateS: 10 * 60,
  crossingApprovalS: 10 * 60,
  unmovedS: 10 * 60,
  sameBlockerS: 10 * 60,
  // A deadlock from the start; the minute only rides out a blocker that's a movement for a moment (3A.19).
  pushDeadlockS: 60,
  standOffS: 60,
};

/**
 * Stops for the same aircraft this close together are one stand-off, ticks (1 s). Moving up behind a
 * leader can't do it: RESTART_M (traffic.ts, 2 m) from rest to rest takes 3.8 s. Found 0.2 s apart (4.1).
 */
const STAND_OFF_GAP_TICKS = 10;

export type StuckBound = 'check-in to took-off' | 'tower-accepted to took-off' | 'clear-of-runway to gate' | 'ramp-accepted to gate' | 'crossing approval' | 'unmoved' | 'same blocker' | 'push deadlock' | 'stand-off';

export interface Stuck {
  callsign: string;
  bound: StuckBound;
  /** The tick its wait began, and the tick the bound was passed. */
  since: number;
  tick: number;
  /** Its controller, status and blocker then. */
  state: string;
}

export interface HarnessReport {
  counts: { seen: number; checkedIn: number; tookOff: number; departed: number; landed: number; atGate: number; towed: number; turned: number; holding: number };
  /** The longest of each wait among the flights that finished it, seconds. */
  maxS: { checkInToTakeoff: number; acceptedToTakeoff: number; clearToGate: number; rampAcceptedToGate: number; crossingApproval: number };
  lost: { callsign: string; tick: number }[];
  stuck: Stuck[];
  /** The stuck entries that are the sim's: those only a controller's own aircraft can cause (tower's, ramp's), and stand-offs. */
  jammed: Stuck[];
  problems: string[];
  /** Aircraft the soak removed for being stuck (1.14 zap), in order. */
  zaps: Zap[];
}

/**
 * A stuck aircraft the soak removed so the run could go on (1.14, Q 2026-11-21): a failure to
 * read, never a fix. `after`: the zaps before it. What the run finds after a zap is in a world
 * play can't quite reach (a place freed at once), so it's read with that in mind.
 */
export interface Zap {
  callsign: string;
  tick: number;
  /** Stuck past a bound, or one of a ground-only gridlock, zapped on its last tick to break it (Q, 2026-11-22). */
  cause: 'stuck' | 'gridlock';
  /** A gridlock's other members; empty for a stuck one. */
  with: string[];
  /** Its stuck entries, by the tick it was zapped. */
  stuck: Stuck[];
  after: number;
}

export interface Harness {
  /** After each tick's `drainEvents`. */
  observe(events: readonly SimEvent[]): void;
  report(): HarnessReport;
  /** `callsign` has just been removed from the sim (removeAircraft), stuck or in a gridlock with `others`: a zap, not lost. Throws for an aircraft it doesn't know, or one already gone. */
  zapped(callsign: string, cause?: Zap['cause'], others?: readonly string[]): void;
}

type Milestone = 'check-in' | 'tower-accepted' | 'took-off' | 'departed' | 'landed' | 'clear-of-runway' | 'ramp-accepted' | 'arrived-at-gate' | 'towed-to-hangar' | 'turnaround';
const MILESTONES: ReadonlySet<string> = new Set<Milestone>(['check-in', 'tower-accepted', 'took-off', 'departed', 'landed', 'clear-of-runway', 'ramp-accepted', 'arrived-at-gate', 'towed-to-hangar', 'turnaround']);
const ENDS: ReadonlySet<string> = new Set<Milestone>(['departed', 'towed-to-hangar', 'turnaround']);
const SIMS: ReadonlySet<StuckBound> = new Set<StuckBound>(['tower-accepted to took-off', 'ramp-accepted to gate', 'push deadlock', 'stand-off']);

interface Life {
  at: Partial<Record<Milestone, number>>;
  ended: boolean;
  /** Went by a holding area (an `arrived` at one). */
  holding: boolean;
  crossingSince: number | null;
  still: { key: string; since: number };
  blocker: { by: string; since: number } | null;
  /** A `ready` departure: the one it and its push blocker are each other's, and since when. */
  pushDeadlock: { with: string; since: number } | null;
  /** Its unbroken run of stops for one aircraft: who, and its first and last tick. */
  standOff: { by: string; since: number; last: number } | null;
  flagged: Set<StuckBound>;
  /** Ticks since its check-in it waited for a release or a ground stop, or was behind one that did. */
  excused: number;
  /** The part of `excused` since tower accepted it. */
  excusedWithTower: number;
}

export function createHarness(sim: Sim, bounds: StuckBounds): Harness {
  const lives = new Map<string, Life>();
  const lost: HarnessReport['lost'] = [];
  const stuck: Stuck[] = [];
  const problems: string[] = [];
  const zaps: Zap[] = [];
  const maxS: HarnessReport['maxS'] = { checkInToTakeoff: 0, acceptedToTakeoff: 0, clearToGate: 0, rampAcceptedToGate: 0, crossingApproval: 0 };
  const counts: HarnessReport['counts'] = { seen: 0, checkedIn: 0, tookOff: 0, departed: 0, landed: 0, atGate: 0, towed: 0, turned: 0, holding: 0 };

  const longest = (key: keyof HarnessReport['maxS'], from: number | undefined, to: number) => {
    if (from !== undefined) maxS[key] = Math.max(maxS[key], (to - from) / 10);
  };

  function onEvent(e: SimEvent): void {
    if (e.type === 'session-ended') {
      problems.push(`session ended at tick ${e.tick}: ${e.cause.kind} of ${e.cause.aircraft.map((a) => a.callsign).join(', ')} (origin ${e.cause.origin})`);
      return;
    }
    if (e.type === 'gridlock') {
      problems.push(`gridlock at tick ${e.tick}: ${e.gridlock.aircraft.map((a) => a.callsign).join(', ')} (origin ${e.gridlock.origin})`);
      return;
    }
    if (e.callsign === null) return;
    const life = lives.get(e.callsign);
    if (e.type === 'unauthorized-crossing') problems.push(`unauthorized crossing by ${e.callsign} at tick ${e.tick} (${e.runways.join(', ')})`);
    if (!life) return;
    if (e.type === 'crossing-requested') life.crossingSince ??= e.tick;
    if (e.type === 'stopped-for-traffic') {
      const before = life.standOff;
      const same = before !== null && before.by === e.behind && e.tick - before.last <= STAND_OFF_GAP_TICKS;
      life.standOff = { by: e.behind, since: same ? before.since : e.tick, last: e.tick };
    }
    if (e.type === 'crossing-approved') {
      longest('crossingApproval', life.crossingSince ?? undefined, e.tick);
      life.crossingSince = null;
    }
    // A holding area or hangar it was sent to; not an open taxi's limit (3D.4), which the bot never
    // gives: one left there is the player's to move, so it isn't exempt from 'unmoved' below.
    if (e.type === 'arrived' && e.destination.kind !== 'runway' && e.destination.kind !== 'ramp' && e.destination.kind !== 'limit' && !life.holding) {
      life.holding = true;
      counts.holding += 1;
    }
    if (!MILESTONES.has(e.type)) return;
    const m = e.type as Milestone;
    life.at[m] ??= e.tick;
    if (ENDS.has(m)) life.ended = true;
    switch (m) {
      case 'check-in':
        counts.checkedIn += 1;
        break;
      case 'took-off':
        counts.tookOff += 1;
        longest('checkInToTakeoff', life.at['check-in'], e.tick);
        longest('acceptedToTakeoff', life.at['tower-accepted'], e.tick);
        break;
      case 'departed':
        counts.departed += 1;
        break;
      case 'landed':
        counts.landed += 1;
        break;
      case 'arrived-at-gate':
        counts.atGate += 1;
        longest('clearToGate', life.at['clear-of-runway'], e.tick);
        longest('rampAcceptedToGate', life.at['ramp-accepted'], e.tick);
        break;
      case 'towed-to-hangar':
        counts.towed += 1;
        break;
      case 'turnaround':
        counts.turned += 1;
        break;
      default:
        break;
    }
  }

  function flag(callsign: string, life: Life, bound: StuckBound, since: number, state: string): void {
    if (life.flagged.has(bound)) return;
    life.flagged.add(bound);
    stuck.push({ callsign, bound, since, tick: sim.world.tick, state });
  }

  /** It's a departure that can't go yet, or behind one, however many are between them. */
  function waitsOnRelease(ac: Sim['world']['aircraft'][number]): boolean {
    const seen = new Set<string>();
    let callsign: string | null = ac.callsign;
    while (callsign !== null && !seen.has(callsign)) {
      const at: string = callsign;
      const x = sim.world.aircraft.find((a) => a.callsign === at);
      if (x?.role === 'departure' && sim.world.rules.cantGo.includes(at)) return true;
      seen.add(at);
      callsign = x?.blockedBy ?? null;
    }
    return false;
  }

  function watch(): void {
    const now = sim.world.tick;
    const present = new Set<string>();
    const parkedByRamp = new Set(sim.world.ramp.aircraft.filter((r) => r.phase === 'at-gate' || r.phase === 'ready' || r.phase === 'parked').map((r) => r.callsign));
    const ready = new Map(sim.world.ramp.aircraft.filter((r) => r.phase === 'ready').map((r) => [r.callsign, r.pushBlocker]));
    for (const ac of sim.world.aircraft) {
      present.add(ac.callsign);
      const key = `${ac.track.nodes[0] ?? ''}|${ac.track.lengthM.toFixed(1)}|${ac.s.toFixed(2)}`;
      let life = lives.get(ac.callsign);
      if (!life) {
        life = { at: {}, ended: false, holding: false, crossingSince: null, still: { key, since: now }, blocker: null, pushDeadlock: null, standOff: null, flagged: new Set(), excused: 0, excusedWithTower: 0 };
        lives.set(ac.callsign, life);
        counts.seen += 1;
      }
      const state = `${ac.controller}/${ac.status}${ac.blockedBy === null ? '' : ` behind ${ac.blockedBy}`}`;
      const excused = waitsOnRelease(ac);
      if (excused && life.at['check-in'] !== undefined) life.excused += 1;
      if (excused && life.at['tower-accepted'] !== undefined) life.excusedWithTower += 1;
      const over = (since: number | undefined, limitS: number) => since !== undefined && now - since > limitS * 10;
      const { at } = life;
      if (at['took-off'] === undefined) {
        if (over(at['check-in'] === undefined ? undefined : at['check-in'] + life.excused, bounds.checkInToTakeoffS)) flag(ac.callsign, life, 'check-in to took-off', at['check-in'] ?? now, state);
        if (over(at['tower-accepted'] === undefined ? undefined : at['tower-accepted'] + life.excusedWithTower, bounds.acceptedToTakeoffS)) flag(ac.callsign, life, 'tower-accepted to took-off', at['tower-accepted'] ?? now, state);
      }
      if (at['arrived-at-gate'] === undefined) {
        if (over(at['clear-of-runway'], life.holding ? bounds.clearToGateHoldingS : bounds.clearToGateS)) flag(ac.callsign, life, 'clear-of-runway to gate', at['clear-of-runway'] ?? now, state);
        if (over(at['ramp-accepted'], bounds.rampAcceptedToGateS)) flag(ac.callsign, life, 'ramp-accepted to gate', at['ramp-accepted'] ?? now, state);
      }
      if (life.crossingSince !== null && over(life.crossingSince, bounds.crossingApprovalS)) flag(ac.callsign, life, 'crossing approval', life.crossingSince, state);
      // Standing still: not while parked at a gate, on final or airborne, nor waiting at a holding
      // area it was sent to for want of a gate (that wait is clear-of-runway to gate's, with a
      // holding area: soak seed 1, CPA8416 at Zulu).
      const destination = ac.clearance?.path.destination.kind;
      const holding = ac.status === 'arrived' && destination !== undefined && destination !== 'runway' && destination !== 'ramp' && destination !== 'limit';
      if (key !== life.still.key || ac.airborne || ac.status === 'parked' || parkedByRamp.has(ac.callsign) || holding || excused) life.still = { key, since: now };
      else if (over(life.still.since, bounds.unmovedS)) flag(ac.callsign, life, 'unmoved', life.still.since, state);
      if (ac.blockedBy === null || excused) life.blocker = null;
      else if (life.blocker?.by !== ac.blockedBy) life.blocker = { by: ac.blockedBy, since: now };
      else if (over(life.blocker.since, bounds.sameBlockerS)) flag(ac.callsign, life, 'same blocker', life.blocker.since, state);
      if (life.standOff !== null && now - life.standOff.last > STAND_OFF_GAP_TICKS) life.standOff = null;
      if (life.standOff !== null && over(life.standOff.since, bounds.standOffS)) flag(ac.callsign, life, 'stand-off', life.standOff.since, `${state}, stopping for ${life.standOff.by} again and again`);
      // Ready to push, its blocker ready too and blocked by it: neither can go first.
      const pushBlocker = ready.get(ac.callsign) ?? null;
      const mutual = pushBlocker !== null && ready.get(pushBlocker) === ac.callsign ? pushBlocker : null;
      if (mutual === null) life.pushDeadlock = null;
      else if (life.pushDeadlock?.with !== mutual) life.pushDeadlock = { with: mutual, since: now };
      else if (over(life.pushDeadlock.since, bounds.pushDeadlockS)) flag(ac.callsign, life, 'push deadlock', life.pushDeadlock.since, `ramp/ready, each the other's push blocker with ${mutual}`);
    }
    for (const [callsign, life] of lives) {
      if (life.ended || present.has(callsign)) continue;
      life.ended = true;
      lost.push({ callsign, tick: now });
    }
  }

  return {
    observe(events) {
      for (const e of events) onEvent(e);
      watch();
    },
    report() {
      return { counts: { ...counts }, maxS: { ...maxS }, lost: [...lost], stuck: [...stuck], jammed: stuck.filter((s) => SIMS.has(s.bound)), problems: [...problems], zaps: zaps.map((z) => ({ ...z, with: [...z.with], stuck: [...z.stuck] })) };
    },
    zapped(callsign, cause = 'stuck', others = []) {
      const life = lives.get(callsign);
      if (!life) throw new Error(`harness: zapped ${callsign}, which it never saw`);
      if (life.ended) throw new Error(`harness: zapped ${callsign}, which had already gone`);
      life.ended = true;
      zaps.push({ callsign, tick: sim.world.tick, cause, with: [...others], stuck: stuck.filter((s) => s.callsign === callsign), after: zaps.length });
    },
  };
}
