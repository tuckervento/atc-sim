// The test bot (PLAN 1.14): a "perfect player" that works ground at KJFK (or any airport) by
// terse commands alone, as Q would type them, so the soak tests exercise the sim the way a
// session does. It may be conservative: the soak tests the sim's reliability, not the bot's
// throughput.
//
// - Departures: on `check-in`, a route (routes.ts) to the end of 31L or 31R that's quicker by
//   taxi time (length ÷ TAXI_MPS) plus the departures it already has going there × HEADWAY_S.
//   At most MAX_UNACCEPTED cleared to an end with a short line and not yet tower's (31R's line is
//   473 m long; 4L's in the 4s about 1.1 km, 3A.14), and
//   none newly to 31R while a 31R crossing is held (31R's gaps are scarce: 1.14's F2). Handed to
//   tower with the taxi: "taxi 31L via KF L:B R:J R:Z, monitor tower". To an end's first line in use,
//   except where that line is in OVERFLOW_FROM (4s-31L's short K4 line, runway-configs 3.6, Q): then to
//   the first of the end's lines, in order, with room for it (the departures already sent there and not
//   yet off, nose to tail SPACING_M apart, and this one, within the line's length; any line takes one),
//   and to none of them, like a capped end, while all are full.
// - Arrivals: on `clear-of-runway`, the same tick (its exit's guard stays up while it sits there,
//   exit-guards.ts), to a ramp entrance of its terminal if ramp has a gate for it (`gatesFor`):
//   arrival-marked entrances first, then "both" (BOTH_PENALTY_M), then departure-marked
//   (DEPARTURES_PENALTY_M: every entrance takes both, Q 2026-11-16; C3 seed 1's QTR9717 had gates
//   only through T8's TA). Never one a departure is at or already leaving by (pushing back or
//   taxiing out), or whose gates the bot's other arrivals still heading for it would use up (else
//   they queue there), nor one whose own way in reaches no gate for it (`gatesFor` by entrance:
//   T8's S reaches one B77W stand). One a departure still at its gate plans to leave by only when
//   there's no other: ramp then keeps that departure at its gate until the arrival is in (1.14's
//   F3b, ramp.ts). Handed to ramp with the
//   taxi. An entrance can become busy after the arrival was sent there (ramp picks a departure's
//   exit at its gate), or lose its last gate for it (checked every GATE_RECHECK_S): one still
//   REROUTE_MIN_M or more short of it is sent to another. Nearer, it carries on.
// - No gate yet (none at any entrance, `gatesFor`): to a free holding area, one aircraft each
//   (the resolver picks the nearest spot, so a second would queue behind the first), the one with
//   the shortest route. Every spot is drive-through (1.14's pads), so it can always be left. Once
//   it's there and a gate has freed (checked every GATE_RECHECK_S), on to the gate as above. With
//   no area free it waits where it is, even in its exit's way out (exit-guards.ts; Q, 2026-11-22:
//   it used to throw). If nothing frees, it's stuck, and the soak zaps it (1.14).
// - Crossings: at a runway hold it asks (`request-crossing`), and crosses once tower approves. At one
//   for a runway the configuration doesn't use it says `cross` at once: that's ground's (crossings 3).
//   A route that crosses twice (31R's U2 and U3) asks at each hold in turn. An approval tower
//   cancels before the aircraft is on the runway: it holds position and asks again. Asking at a
//   hold, it asks in the same request for those coming up behind to the same crossing, within
//   GROUP_REACH_M of its line with nothing asked yet (crossings 4: tower answers them together).
//   Not done: adding one that arrives behind a crossing already asked for and held.
// - Shared lanes (Q's decision 3): a clearance waits while another aircraft still has to use one
//   of its edges the other way (its remaining track), a guarded exit way out (outward), or an
//   aircraft standing with no clearance (either way). Waiting ones are retried every tick, oldest
//   first. An aircraft already at the start of the contested edge isn't held: it's there. Except
//   re-routing an arrival: its new way's first edge counts too, since its route so far didn't use
//   it, and with none free it keeps its route (crossings 2, Q 2026-12-18). A use the other way
//   counts only if the two could meet (`opposed`). On a crossing's way, from a runway hold line
//   through the protected area (`crossingEdges`), the meeting distance adds what the other covers
//   while this one is held at the crossing (CROSSING_HOLD_S): both may be held there (crossings 2,
//   Q 2026-12-18; at first it counted however far off, which held arrivals for traffic kilometers away).
//
// No randomness, and everything in insertion order: the same sim gives the same commands. Any
// command the sim answers with unable, ambiguous or crossing-unable is a bot bug, and throws.

import { edgeLength, edgesAt, otherEnd, type AirportIndex } from '../../airport/graph.ts';
import type { DepartureLineId, EdgeId, HoldingArea, HoldingAreaId, HoldShortId, NodeId, RampHandoff, RunwayEndDesignator, RunwayId } from '../../airport/types.ts';
import { applyCommand } from '../apply.ts';
import { bodySpans } from '../occupancy.ts';
import { nodeAt } from '../stops.ts';
import { departurePlansFor, gatesFor } from '../ramp.ts';
import { releaseWindow } from '../release.ts';
import { SPACING_M } from '../traffic.ts';
import { parseTerse } from '../terse.ts';
import { crossingOnRoute, crossingTarget, designators, needsTower } from '../tower.ts';
import { groundStopOf } from '../traffic-manager.ts';
import { placeOf, pointOf } from '../track.ts';
import type { Aircraft, Sim, SimEvent } from '../world.ts';
import type { FlowRules } from './flows.ts';
import { findRoute, goalText, routeStart, type FoundRoute, type RouteGoal } from './routes.ts';

export interface BotOptions {
  /** The one-way flows its routes keep; null: none. */
  flows: FlowRules | null;
}

export interface BotStats {
  clearances: number;
  /** Clearances held for traffic using the way the other way (decision 3), and the longest wait, seconds. */
  opposingHolds: number;
  maxOpposingWaitS: number;
  /** Crossing requests by runway, and the longest from request to approval, seconds. */
  crossingRequests: Record<string, number>;
  maxCrossingWaitS: Record<string, number>;
  /** Approvals tower cancelled before the aircraft was on the runway. */
  cancelledCrossings: number;
  /** Arrivals sent to another entrance after theirs became busy. */
  reroutes: number;
  /** Arrivals sent to a holding area for want of a gate. */
  holdingUses: number;
  /** Departures parked at a holding area until they can take off (3B.3). */
  parks: number;
}

export interface Bot {
  /** After each tick's `drainEvents`: answers them, then clears whoever is waiting. */
  step(events: readonly SimEvent[]): void;
  readonly stats: BotStats;
  /** Every transmission, in order. */
  readonly said: readonly string[];
  /**
   * Drops everything the bot keeps about `callsign`, which a test has just removed from the sim
   * (removeAircraft; the soak's zap, 1.14). Without it the bot would look for it and throw.
   */
  forget(callsign: string): void;
}

export const TAXI_MPS = 8;
/**
 * A departure with a release window still to open is handed to tower this long before it opens
 * (3B.2), seconds: about a line-up. Earlier, tower would only hold it at the front (PRD §4.4); the
 * bot doesn't hand off early.
 */
export const HANDOFF_LEAD_S = 60;
/** A departure that would wait longer than this at the front, seconds, is parked out of the way instead (3B.3). */
export const PARK_OVER_S = 300;
/**
 * Seconds between takeoffs at the peak (1.14a: 31 and 22 an hour beside 15 and 25 arrivals). 4L
 * (the 4s, 3A.14): departures only, beside 31L's; mine, a little over tower's 60 s spacing.
 */
export const HEADWAY_S: Readonly<Record<string, number>> = { '31L': 116, '31R': 164, '4L': 90 };
/** Departures cleared to an end and not yet tower's, at most, by end (31R: 1.14a; 4L: mine, 31R's 5 per 473 m of line, about 1.1 km of K). */
export const MAX_UNACCEPTED: Readonly<Record<string, number>> = { '31R': 5, '4L': 10 };
/**
 * Ends that get no new departures while a crossing of their runway is held (1.14's F2, 31R's
 * scarce gaps; 4L's in the 4s, which every arrival crosses, 3A.14).
 */
export const HOLD_WHILE_CROSSING_HELD: ReadonlySet<string> = new Set(['31R', '4L']);
/**
 * First lines too short for the bot's queue to one end, which then overflows to the end's next lines (runway-configs
 * 3.6, Q): 4s-31L's K4 line, about 330 m on the far side of 31L. A departure crossing 31L at K into a full line
 * stops on the runway and holds the line's takeoff (soak seed 1, 4s-31L at 36 / 30).
 */
export const OVERFLOW_FROM: ReadonlySet<DepartureLineId> = new Set(['line31L-K4']);
/** How much farther an entrance arrivals share with departures counts as, against an arrival-only one. */
export const BOTH_PENALTY_M = 1500;
/** Departure-marked entrances last: only where the others reach no gate (C3 seed 1, QTR9717 at T8's TA). */
export const DEPARTURES_PENALTY_M = 3000;
/** How far short of its entrance an arrival must still be to be sent to another. */
export const REROUTE_MIN_M = 300;
/** How often an arrival's entrance is checked for a gate it can still reach from there, seconds. */
export const GATE_RECHECK_S = 30;

interface Waiting {
  callsign: string;
  role: 'departure' | 'arrival';
  since: number;
  /** Held for opposing traffic since this tick, if it is. */
  heldSince: number | null;
}

interface Request {
  runways: string[];
  since: number;
  held: boolean;
}

export function createBot(sim: Sim, options: BotOptions): Bot {
  const index = sim.index;
  const stats: BotStats = { clearances: 0, opposingHolds: 0, maxOpposingWaitS: 0, crossingRequests: {}, maxCrossingWaitS: {}, cancelledCrossings: 0, reroutes: 0, holdingUses: 0, parks: 0 };
  const said: string[] = [];
  /** Waiting for a clearance, oldest first. */
  const waiting = new Map<string, Waiting>();
  /**
   * Departures cleared, by callsign: their runway end, whether tower has them yet, and whether
   * the handoff is still to say (a release window to open: handOffDue, 3B.2).
   */
  const departures = new Map<string, { end: RunwayEndDesignator; line: DepartureLineId | null; accepted: boolean; handoffDue: boolean }>();
  /** Arrivals cleared to a ramp entrance, not yet ramp's: the entrance. */
  const arrivalsTo = new Map<string, string>();
  /** Open crossing requests. */
  const requests = new Map<string, Request>();
  /** At a runway hold: the hold line, and the runways it protects. */
  const holdingAt = new Map<string, { holdShort: HoldShortId; runways: RunwayId[] }>();
  /** Told to hold position after a cancelled approval: released with the next `cross`. */
  const stopped = new Set<string>();
  /** Arrivals sent to a holding area for want of a gate, until they're sent on to one. */
  const holdingTo = new Map<string, HoldingAreaId>();
  /** Departures sent to a holding area until they can take off (3B.3), until they're sent on to a runway. */
  const parkedAt = new Map<string, HoldingAreaId>();

  const aircraft = (callsign: string): Aircraft | undefined => sim.world.aircraft.find((a) => a.callsign === callsign);

  function say(text: string): void {
    const parsed = parseTerse(text);
    if (!parsed.ok) throw new Error(`bot: '${text}' doesn't parse: ${parsed.error.message}`);
    const before = sim.events.length;
    applyCommand(sim, parsed.command);
    said.push(text);
    for (const e of sim.events.slice(before)) {
      if (e.type === 'unable' || e.type === 'ambiguous' || e.type === 'crossing-unable' || e.type === 'not-on-frequency' || e.type === 'unknown-callsign') {
        throw new Error(`bot: '${text}' at tick ${sim.world.tick}: ${JSON.stringify(e)}`);
      }
    }
  }

  function ask(callsigns: string[], runways: string[]): void {
    say(`${callsigns.join(' ')} request-crossing`);
    for (const callsign of callsigns) {
      requests.set(callsign, { runways, since: sim.world.tick, held: false });
      for (const r of runways) stats.crossingRequests[r] = (stats.crossingRequests[r] ?? 0) + 1;
    }
  }

  /**
   * Those coming up behind `leader` to its crossing at `holdShort`, nearest first (the header's "Crossings"): ground's,
   * nothing asked yet, whose next crossing tower owns is that hold (as tower would find it), within GROUP_REACH_M of it.
   */
  function comingUpTo(leader: string, holdShort: HoldShortId): string[] {
    const near: { callsign: string; leftM: number }[] = [];
    for (const ac of sim.world.aircraft) {
      if (ac.callsign === leader || ac.controller !== 'ground' || ac.airborne || requests.has(ac.callsign) || holdingAt.has(ac.callsign) || !ac.clearance) continue;
      const target = crossingTarget(sim, ac, null);
      if ('unable' in target || target.holdShort !== holdShort) continue;
      const { path, pathOffset } = ac.clearance;
      const hold = path.holdShorts.find((h) => h.id === holdShort && nodeAt(ac.track, h.index + pathOffset) >= ac.s);
      if (!hold) continue;
      const leftM = nodeAt(ac.track, hold.index + pathOffset) - ac.s;
      if (leftM <= GROUP_REACH_M) near.push({ callsign: ac.callsign, leftM });
    }
    return near.sort((a, b) => a.leftM - b.leftM || (a.callsign < b.callsign ? -1 : 1)).map((n) => n.callsign);
  }

  function onEvent(e: SimEvent): void {
    switch (e.type) {
      case 'check-in':
        waiting.set(e.callsign, { callsign: e.callsign, role: 'departure', since: e.tick, heldSince: null });
        return;
      case 'clear-of-runway':
        waiting.set(e.callsign, { callsign: e.callsign, role: 'arrival', since: e.tick, heldSince: null });
        return;
      case 'holding-short':
        if (e.runways.length > 0 && e.holdShort !== null) holdingAt.set(e.callsign, { holdShort: e.holdShort, runways: e.runways });
        return;
      case 'crossing-held': {
        const r = requests.get(e.callsign);
        if (r) r.held = true;
        return;
      }
      case 'crossing-approved': {
        const r = requests.get(e.callsign);
        if (r) {
          const waitS = (e.tick - r.since) / 10;
          for (const runway of r.runways) stats.maxCrossingWaitS[runway] = Math.max(stats.maxCrossingWaitS[runway] ?? 0, waitS);
        }
        requests.delete(e.callsign);
        holdingAt.delete(e.callsign);
        say(`${e.callsign} cross ${e.designators.join(' ')}${stopped.delete(e.callsign) ? ', continue' : ''}`);
        return;
      }
      case 'crossing-cancelled': {
        stats.cancelledCrossings += 1;
        const ac = aircraft(e.callsign);
        // Not on the runway yet: it stops, and asks again where it stops.
        if (ac && !e.runways.some((r) => ac.runways.includes(r))) {
          say(`${e.callsign} hold`);
          stopped.add(e.callsign);
          ask([e.callsign], e.runways);
        }
        return;
      }
      case 'crossing-unable':
        throw new Error(`bot: ${e.callsign}'s crossing request at tick ${e.tick}: ${e.reason}`);
      case 'tower-accepted': {
        const d = departures.get(e.callsign);
        if (d) d.accepted = true;
        return;
      }
      case 'took-off':
        departures.delete(e.callsign);
        return;
      case 'ramp-accepted':
        arrivalsTo.delete(e.callsign);
        return;
      default:
        return;
    }
  }

  /**
   * Aircraft stopped at a runway hold with nothing asked: asks for them (two crossings on one route ask in turn), or,
   * for a runway the configuration doesn't use, clears them across itself (crossings 3).
   */
  function sweepHolds(): void {
    for (const [callsign, at] of holdingAt) {
      const ac = aircraft(callsign);
      if (!ac || ac.status !== 'holding-short') {
        holdingAt.delete(callsign);
        continue;
      }
      if (!needsTower(sim, crossingOnRoute(sim, ac, at.holdShort))) {
        holdingAt.delete(callsign);
        say(`${callsign} cross ${designators(sim, at.runways).join(' ')}${stopped.delete(callsign) ? ', continue' : ''}`);
        continue;
      }
      if (!requests.has(callsign)) ask([callsign, ...comingUpTo(callsign, at.holdShort)], at.runways);
    }
  }

  // ---- Routes and their candidates ----

  /**
   * The line to send `ac` to at `end`: undefined, the end's first (no overflow there); null, every line full
   * (OVERFLOW_FROM).
   */
  function overflowLine(ac: Aircraft, end: RunwayEndDesignator): DepartureLineId | null | undefined {
    const lines = index.airport.departureLines.filter((l) => l.runwayEnd === end);
    if (!OVERFLOW_FROM.has(lines[0]?.id ?? '')) return undefined;
    for (const line of lines) {
      const sent = [...departures].filter(([, d]) => d.line === line.id).map(([cs]) => aircraft(cs)?.lengthM ?? 0);
      if (sent.length === 0) return line.id;
      const lengthM = line.edges.reduce((sum, id) => {
        const edge = index.edges.get(id);
        if (!edge) throw new Error(`bot: line ${line.id} has no edge ${id}`);
        return sum + edgeLength(index, edge);
      }, 0);
      if (sent.reduce((sum, m) => sum + m + SPACING_M, 0) + ac.lengthM <= lengthM) return line.id;
    }
    return null;
  }

  function departureChoices(ac: Aircraft): { route: FoundRoute; end: RunwayEndDesignator; line: DepartureLineId | null; score: number }[] {
    const start = routeStart(ac);
    const ends = sim.tower.ends;
    const queued = (end: string) => [...departures.values()].filter((d) => d.end === end).length;
    const unaccepted = (end: string) => [...departures.values()].filter((d) => d.end === end && !d.accepted).length;
    const crossingHeld = (runway: string) => [...requests.values()].some((r) => r.held && r.runways.includes(runway));
    const out: { route: FoundRoute; end: RunwayEndDesignator; line: DepartureLineId | null; score: number }[] = [];
    for (const [end, setup] of ends) {
      if (!setup.departures) continue;
      const cap = MAX_UNACCEPTED[end];
      if (cap !== undefined && unaccepted(end) >= cap) continue;
      if (HOLD_WHILE_CROSSING_HELD.has(end) && crossingHeld(setup.runway)) continue;
      const line = overflowLine(ac, end);
      if (line === null) continue;
      const route = findRoute(index, start, line === undefined ? { kind: 'runway', end } : { kind: 'runway', end, line }, options.flows);
      if (!route) continue;
      const to = route.path.destination;
      out.push({ route, end, line: to.kind === 'runway' ? (to.departureLine ?? null) : null, score: route.lengthM / TAXI_MPS + queued(end) * (HEADWAY_S[end] ?? 120) });
    }
    return out.sort((a, b) => a.score - b.score);
  }

  function arrivalChoices(ac: Aircraft): { route: FoundRoute; handoff: RampHandoff; score: number }[] {
    const terminal = ac.terminal;
    if (terminal === null) throw new Error(`bot: arrival ${ac.callsign} has no terminal`);
    const start = routeStart(ac);
    const free: { route: FoundRoute; handoff: RampHandoff; score: number }[] = [];
    const planned: typeof free = [];
    for (const handoff of index.airport.rampHandoffs) {
      if (!handoff.terminals?.includes(terminal)) continue;
      const use = busy(handoff, ac.callsign);
      if (use === 'busy') continue;
      // An entrance whose own way in reaches no gate for it: ramp would leave it waiting there (C3 seed 3).
      if (gatesFor(sim, ac.callsign, handoff.id).length === 0) continue;
      const goal: RouteGoal = { kind: 'ramp', terminal, handoff: handoff.id };
      const route = findRoute(index, start, goal, options.flows);
      if (!route) continue;
      const penalty = handoff.use === 'arrivals' ? 0 : handoff.use === 'departures' ? DEPARTURES_PENALTY_M : BOTH_PENALTY_M;
      (use === 'free' ? free : planned).push({ route, handoff, score: route.lengthM + penalty });
    }
    return (free.length > 0 ? free : planned).sort((a, b) => a.score - b.score);
  }

  /**
   * 'busy': an entrance a departure is at or already leaving by (pushing back, taxiing out), or
   * that the bot's other arrivals heading for it would leave no gate at (they queue there
   * otherwise: better than waiting in an exit, whose guard closes its junction behind them; C3
   * seed 1, JBU2739 held 150 s at V). 'planned': only a departure still at its gate plans to
   * leave by it (ramp holds that one at its gate once an arrival is cleared there). 'free'.
   */
  function busy(handoff: RampHandoff, self: string): 'busy' | 'planned' | 'free' {
    const heading = [...arrivalsTo].filter(([cs, h]) => cs !== self && h === handoff.id).length;
    if (heading > 0 && heading >= gatesFor(sim, self, handoff.id).length) return 'busy';
    const node = index.nodes.get(handoff.node);
    if (!node) throw new Error(`no node ${handoff.node}`);
    for (const other of sim.world.aircraft) {
      if (other.callsign === self || other.airborne) continue;
      const [x, y] = pointOf(other.track, other.s).point;
      if (Math.hypot(x - node.x, y - node.y) < other.lengthM) return 'busy';
    }
    let planned = false;
    for (const r of sim.world.ramp.aircraft) {
      if (!departureLeaving(r.phase)) continue;
      const atGate = r.phase === 'at-gate' || r.phase === 'ready';
      if (r.rampHandoff === handoff.id) {
        if (!atGate) return 'busy';
        planned = true;
        continue;
      }
      const ac = aircraft(r.callsign);
      if (!ac || r.plan === null) continue;
      const plans = departurePlansFor(sim, r.gate, ac.type);
      if ('unable' in plans || plans[r.plan]?.rampHandoff !== handoff.id) continue;
      if (!atGate) return 'busy';
      planned = true;
    }
    return planned ? 'planned' : 'free';
  }

  function clearWaiting(): void {
    let uses: Uses | null = null;
    for (const w of [...waiting.values()]) {
      const ac = aircraft(w.callsign);
      if (!ac) {
        waiting.delete(w.callsign);
        continue;
      }
      uses = usesBy(sim, w.callsign, options.flows);
      const cleared = w.role === 'departure' ? clearDeparture(ac, uses) : clearArrival(ac, uses);
      if (cleared) {
        if (w.heldSince !== null) stats.maxOpposingWaitS = Math.max(stats.maxOpposingWaitS, (sim.world.tick - w.heldSince) / 10);
        waiting.delete(w.callsign);
        stats.clearances += 1;
      } else if (w.heldSince === null) {
        w.heldSince = sim.world.tick;
        stats.opposingHolds += 1;
      }
    }
  }

  function clearDeparture(ac: Aircraft, uses: Uses): boolean {
    const choices = departureChoices(ac);
    if (choices.length === 0 && waiting.get(ac.callsign)?.heldSince === null && [...sim.tower.ends.values()].every((s) => !s.departures || findRoute(index, routeStart(ac), { kind: 'runway', end: s.end }, options.flows) === null)) {
      throw new Error(`bot: no route for departure ${ac.callsign} from ${routeStart(ac).node}`);
    }
    const nearest = choices[0];
    if (nearest && !parkedAt.has(ac.callsign) && park(ac, sim.world.tick + taxiTicks(nearest.route.lengthM), uses)) return true;
    const pick = choices.find((c) => !opposed(sim, c.route.path, uses));
    if (!pick) return false;
    // A release window that opens after it would reach the runway: no handoff yet (3B.2).
    const reachTick = sim.world.tick + taxiTicks(pick.route.lengthM);
    const go = goTick(ac);
    const later = go !== null && go - HANDOFF_LEAD_S * 10 > reachTick;
    parkedAt.delete(ac.callsign);
    say(`${ac.callsign} taxi ${pick.end} via ${pick.route.via}${later ? '' : ', monitor tower'}`);
    departures.set(ac.callsign, { end: pick.end, line: pick.line, accepted: false, handoffDue: later });
    return true;
  }

  /** Departures cleared without a handoff for a release window (clearDeparture): handed to tower HANDOFF_LEAD_S before it opens. */
  function handOffDue(): void {
    for (const [callsign, d] of departures) {
      if (!d.handoffDue) continue;
      const ac = aircraft(callsign);
      if (!ac) continue;
      const go = goTick(ac);
      if (go !== null && sim.world.tick < go - HANDOFF_LEAD_S * 10) continue;
      say(`${callsign} monitor tower`);
      d.handoffDue = false;
    }
  }

  // ---- Parking a departure that can't go yet (3B.3) ----

  const taxiTicks = (lengthM: number): number => (lengthM / TAXI_MPS) * 10;

  /** The first tick it may take off: its release window's opening, or the end of a ground stop for where it's bound (3B.5). null: any time. */
  function goTick(ac: Aircraft): number | null {
    const ticks = [ac.release && releaseWindow(ac.release).opensTick, groundStopOf(sim, ac)?.untilTick ?? null].filter((t) => t !== null);
    return ticks.length === 0 ? null : Math.max(...ticks);
  }

  /**
   * Sends a departure that would reach its runway at `reachTick` with more than PARK_OVER_S to
   * wait to the nearest free holding area instead: one with a way back to every departing end (not
   * KJFK's Zulu pad), from which it can be back in time. False: nothing to wait for, or nowhere.
   */
  function park(ac: Aircraft, reachTick: number, uses: Uses): boolean {
    const go = goTick(ac);
    if (go === null || go - reachTick <= PARK_OVER_S * 10) return false;
    const ends = [...sim.tower.ends.values()].filter((e) => e.departures).map((e) => e.end);
    const choices: { route: FoundRoute; goal: RouteGoal; area: HoldingArea }[] = [];
    for (const area of index.airport.holdingAreas) {
      if (!holdingFree(area, ac.callsign)) continue;
      const goal: RouteGoal = { kind: 'holding', area: area.id };
      const route = findRoute(index, routeStart(ac), goal, options.flows);
      const [node, arrivedVia] = [route?.path.nodes.at(-1), route?.path.edges.at(-1)];
      if (!route || node === undefined || arrivedVia === undefined) continue;
      const back = ends.map((end) => findRoute(index, { node, arrivedVia, terminal: ac.terminal }, { kind: 'runway', end }, options.flows));
      if (back.some((r) => r === null)) continue;
      // In time by the nearest end's way back: it takes whichever suits (departureChoices).
      const nearest = Math.min(...back.map((r) => r?.lengthM ?? Infinity));
      if (sim.world.tick + taxiTicks(route.lengthM + nearest) + HANDOFF_LEAD_S * 10 <= go) choices.push({ route, goal, area });
    }
    const pick = choices.sort((a, b) => a.route.lengthM - b.route.lengthM).find((c) => !opposed(sim, c.route.path, uses));
    if (!pick) return false;
    say(`${ac.callsign} taxi ${goalText(index, pick.goal)} via ${pick.route.via}`);
    parkedAt.set(ac.callsign, pick.area.id);
    departures.delete(ac.callsign);
    stats.parks += 1;
    return true;
  }

  /** Every GATE_RECHECK_S: departures already cleared that now have long to wait (retimed) are parked; parked ones due back are cleared to a runway. */
  function recheckParking(): void {
    if (sim.world.tick % (GATE_RECHECK_S * 10) !== 0) return;
    for (const [callsign, d] of [...departures]) {
      const ac = aircraft(callsign);
      if (!ac || d.accepted || ac.controller !== 'ground') continue;
      // Not one at, or cleared over, a runway crossing, nor too near its line's front to turn off.
      if (requests.has(callsign) || holdingAt.has(callsign) || stopped.has(callsign) || ac.crossings.length > 0) continue;
      const leftM = ac.track.lengthM - ac.s;
      if (leftM >= REROUTE_MIN_M) park(ac, sim.world.tick + taxiTicks(leftM), usesBy(sim, callsign, options.flows));
    }
    for (const callsign of [...parkedAt.keys()]) {
      const ac = aircraft(callsign);
      if (!ac || ac.status !== 'arrived' || waiting.has(callsign)) continue;
      const go = goTick(ac);
      const [first] = departureChoices(ac);
      if (first && (go === null || sim.world.tick + taxiTicks(first.route.lengthM) + 2 * HANDOFF_LEAD_S * 10 >= go)) {
        waiting.set(callsign, { callsign, role: 'departure', since: sim.world.tick, heldSince: null });
      }
    }
  }

  /**
   * Arrivals whose entrance has become busy, or (checked every GATE_RECHECK_S) has no gate left for
   * them, still far enough short of it: to another one.
   */
  function rerouteArrivals(): void {
    const recheck = sim.world.tick % (GATE_RECHECK_S * 10) === 0;
    for (const [callsign, handoffId] of [...arrivalsTo]) {
      const ac = aircraft(callsign);
      const handoff = index.airport.rampHandoffs.find((h) => h.id === handoffId);
      if (!ac || !handoff) throw new Error(`bot: arrival ${callsign} to ${handoffId}: gone or no such entrance`);
      if (ac.controller !== 'ground' || ac.track.lengthM - ac.s < REROUTE_MIN_M) continue;
      if (busy(handoff, callsign) === 'free' && !(recheck && gatesFor(sim, callsign, handoffId).length === 0)) continue;
      if (clearArrival(ac, usesBy(sim, callsign, options.flows), handoffId)) stats.reroutes += 1;
    }
  }

  /**
   * `current`: the entrance it's already heading for, re-routing: no new taxi if that's still the pick. Re-routing, a
   * way's first edge counts too (`opposedBy`'s `firstEdge`): it's at that edge's start, its route so far didn't use it
   * (crossings 2, 4s-4L seed 3: WJA1662 turned at B/K up K into JBU3285 coming down). None free: it keeps its route.
   */
  function clearArrival(ac: Aircraft, uses: Uses, current: string | null = null): boolean {
    const firstEdge = current !== null;
    if (gatesFor(sim, ac.callsign).length === 0) return sendToHolding(ac, uses, firstEdge);
    const pick = arrivalChoices(ac).find((c) => !opposed(sim, c.route.path, uses, firstEdge));
    if (!pick || pick.handoff.id === current) return false;
    say(`${ac.callsign} taxi ramp ${ac.terminal} via ${pick.route.via}, contact ramp`);
    arrivalsTo.set(ac.callsign, pick.handoff.id);
    holdingTo.delete(ac.callsign);
    return true;
  }

  /** No gate yet: to the free holding area with the shortest route (false: it waits where it is). */
  function sendToHolding(ac: Aircraft, uses: Uses, firstEdge = false): boolean {
    if (holdingTo.has(ac.callsign)) return false;
    const start = routeStart(ac);
    const choices: { route: FoundRoute; goal: RouteGoal; area: HoldingArea }[] = [];
    for (const area of index.airport.holdingAreas) {
      if (!holdingFree(area, ac.callsign)) continue;
      const goal: RouteGoal = { kind: 'holding', area: area.id };
      const route = findRoute(index, start, goal, options.flows);
      if (route) choices.push({ route, goal, area });
    }
    const pick = choices.sort((a, b) => a.route.lengthM - b.route.lengthM).find((c) => !opposed(sim, c.route.path, uses, firstEdge));
    if (pick) {
      say(`${ac.callsign} taxi ${goalText(index, pick.goal)} via ${pick.route.via}`);
      holdingTo.set(ac.callsign, pick.area.id);
      stats.holdingUses += 1;
      return true;
    }
    // No area free: it waits where it is, even in its exit's way out (Q, 2026-11-22). If nothing
    // frees, the harness calls it stuck and the soak zaps it (1.14); it used to throw here.
    return false;
  }

  /** No other aircraft is on one of the area's spots or sent there by the bot. */
  function holdingFree(area: HoldingArea, self: string): boolean {
    if ([...holdingTo, ...parkedAt].some(([cs, id]) => cs !== self && id === area.id)) return false;
    return !area.spots.some((spot) => {
      const node = index.nodes.get(spot);
      if (!node) throw new Error(`no node ${spot}`);
      return sim.world.aircraft.some((o) => {
        if (o.callsign === self || o.airborne) return false;
        const [x, y] = pointOf(o.track, o.s).point;
        return Math.hypot(x - node.x, y - node.y) < o.lengthM;
      });
    });
  }

  /** Every GATE_RECHECK_S: arrivals stopped at a holding area whose terminal has a gate again, back to be cleared on to it. */
  function recheckHolding(): void {
    if (sim.world.tick % (GATE_RECHECK_S * 10) !== 0) return;
    for (const callsign of [...holdingTo.keys()]) {
      const ac = aircraft(callsign);
      if (!ac) {
        holdingTo.delete(callsign);
        continue;
      }
      if (ac.status !== 'arrived' || waiting.has(callsign) || gatesFor(sim, callsign).length === 0) continue;
      waiting.set(callsign, { callsign, role: 'arrival', since: sim.world.tick, heldSince: null });
    }
  }

  return {
    stats,
    said,
    forget(callsign) {
      for (const m of [waiting, departures, arrivalsTo, requests, holdingAt, holdingTo, parkedAt]) m.delete(callsign);
      stopped.delete(callsign);
    },
    step(events) {
      for (const e of events) onEvent(e);
      sweepHolds();
      rerouteArrivals();
      recheckHolding();
      recheckParking();
      clearWaiting();
      handOffDue();
    },
  };
}

// ---- The opposing-use check (decision 3) ----

/** A route as nodes and the edges between them. */
interface Way {
  nodes: readonly NodeId[];
  edges: readonly EdgeId[];
}

/**
 * Every directed use of an edge by others, as "from>edge", with how far that user still has to go
 * to reach it, meters along its route (0: there now, or no clearance to go anywhere else).
 */
type Uses = Map<string, number>;

/**
 * Only a user that could meet this one counts (Q, 2026-11-17): one reaching the contested edge
 * within 2 × this one's distance to its far end, plus MEET_MARGIN_M. Twice, because this one may
 * be held up on the way (a queue, a crossing) while the other isn't; the margin covers bodies'
 * lengths and the spacing between them. Mine.
 */
const MEET_FACTOR = 2;
const MEET_MARGIN_M = 300;
/**
 * On a crossing's way (`crossingEdges`) the meeting distance grows by how far the other goes while this one is held at
 * the crossing for this long: both may be held there, and then they meet there (crossings 2, 4s seed 3: ICE688 and
 * JBU362 at F). Just over the p90 of held crossings at the peak (4s seed 1: 107 s at 4L, 105 s at 31L; max 179 s).
 * Unbounded, as first built, it held EIN3547 on F off 4R for CPA9068 2.2 km off, which it would have been long across
 * before (4s seed 1, zapped). Mine.
 */
const CROSSING_HOLD_S = 110;

/** How far short of a hold line another aircraft may be and still be asked for with the one at it (crossings 4): about two narrowbodies and their spacing. Mine. */
const GROUP_REACH_M = 150;

/**
 * Whether `way`, for `self`, meets traffic using it the other way (`usesBy`), ignoring the edge it starts on (it's
 * already there) unless `firstEdge` (a re-route: it's at that edge's start, and its route so far didn't use it).
 */
export function opposedBy(sim: Sim, self: string, way: Way, flows: FlowRules | null = null, { firstEdge = false }: { firstEdge?: boolean } = {}): boolean {
  return opposed(sim, way, usesBy(sim, self, flows), firstEdge);
}

/**
 * Every directed use of an edge by others but `self` (`Uses`): a body with no clearance uses its
 * edges both ways. With `flows`, a use of an edge is also a use of its alongside partners the same
 * way (flows.ts, "Alongside pairs"): two lanes too close to pass on count as one.
 */
function usesBy(sim: Sim, self: string, flows: FlowRules | null): Uses {
  const index = sim.index;
  const uses: Uses = new Map();
  const put = (key: string, distanceM: number) => uses.set(key, Math.min(distanceM, uses.get(key) ?? Infinity));
  const add = (key: string, distanceM: number) => {
    put(key, distanceM);
    if (flows === null) return;
    const [from, edge] = key.split('>');
    if (from === undefined || edge === undefined) throw new Error(`bot: bad use key ${key}`);
    for (const p of flows.alongside(edge, from)) put(`${p.from}>${p.edge}`, distanceM);
  };
  for (const other of sim.world.aircraft) {
    if (other.callsign === self || other.airborne || other.controller === 'tower') continue;
    if (other.clearance === null) {
      for (const { i } of bodySpans(other)) {
        const e = other.track.edges[i];
        const edge = e === undefined ? undefined : index.edges.get(e);
        if (edge) [add(`${edge.from}>${edge.id}`, 0), add(`${edge.to}>${edge.id}`, 0)];
      }
      continue;
    }
    const here = placeOf(other.track, other.s).i;
    for (let i = here; i < other.track.edges.length; i++) add(`${other.track.nodes[i]}>${other.track.edges[i]}`, Math.max(0, (other.track.nodeAt[i] ?? 0) - other.s));
  }
  for (const guard of sim.world.tower.exitGuards) {
    if (guard.callsign === self) continue;
    for (const [from, edge] of outward(index, guard.edges)) add(`${from}>${edge}`, 0);
  }
  return uses;
}

/**
 * The test behind `opposedBy`. On a crossing's way (`crossingEdges`) a use the other way counts farther off, by what it
 * covers in CROSSING_HOLD_S (crossings 2, 4s seed 3 at F): both may be held at the crossing, and then they meet there.
 */
function opposed(sim: Sim, way: Way, uses: Uses, firstEdge = false): boolean {
  const index = sim.index;
  // This one's distance to each edge's far end, from the start of the way.
  let through = 0;
  for (let i = 0; i < way.edges.length; i++) {
    const [id, to] = [way.edges[i], way.nodes[i + 1]];
    const edge = id === undefined ? undefined : index.edges.get(id);
    if (!edge || to === undefined) throw new Error(`bot: way edge ${i} is missing`);
    through += edgeLength(index, edge);
    if (i === 0 && !firstEdge) continue;
    const other = uses.get(`${to}>${edge.id}`);
    const reach = MEET_FACTOR * through + MEET_MARGIN_M + (crossingEdges(sim).has(edge.id) ? CROSSING_HOLD_S * TAXI_MPS : 0);
    if (other !== undefined && other < reach) return true;
  }
  return false;
}

/** Built once per sim's runway areas: `crossingEdges`. */
const crossingCache = new WeakMap<ReadonlyMap<EdgeId, unknown>, ReadonlySet<EdgeId>>();

/**
 * Every edge of a runway crossing's way (crossings 2): inside a runway's protected area, and from each runway hold
 * line on toward it (its `towardEdge`), up to the area, which most of JFK's hold lines stand a few edges short of (4s
 * seed 3: ICE688 and JBU362 met on F between ICE688's hold line and 4L's area). The walk goes on through a node with
 * one way on, and stops at the area or at a junction.
 */
function crossingEdges(sim: Sim): ReadonlySet<EdgeId> {
  const cached = crossingCache.get(sim.runwayAreas);
  if (cached) return cached;
  const index = sim.index;
  const edges = new Set<EdgeId>(sim.runwayAreas.keys());
  for (const hold of index.airport.holdShorts) {
    if (hold.kind !== 'runway') continue;
    let node: NodeId = hold.node;
    let edge = index.edges.get(hold.towardEdge);
    if (!edge) throw new Error(`bot: hold ${hold.id} has no edge ${hold.towardEdge}`);
    while (!sim.runwayAreas.has(edge.id)) {
      edges.add(edge.id);
      node = otherEnd(edge, node);
      const via: string = edge.id;
      const on = edgesAt(index, node).filter((e) => e.id !== via);
      const next = on[0];
      if (on.length !== 1 || next === undefined) break;
      edge = next;
    }
  }
  crossingCache.set(sim.runwayAreas, edges);
  return edges;
}

/** A ramp departure still on its way out of the ramp, whose exit is set. */
function departureLeaving(phase: string): boolean {
  return phase === 'at-gate' || phase === 'ready' || phase === 'pushback' || phase === 'pushed' || phase === 'taxi-out';
}

/** A guard's edges, each with the node it's left by going outward (away from the runway). */
function outward(index: AirportIndex, edges: EdgeId[]): [NodeId, EdgeId][] {
  const out: [NodeId, EdgeId][] = [];
  for (let i = 0; i < edges.length; i++) {
    const edge = index.edges.get(edges[i] ?? '');
    if (!edge) throw new Error(`no edge ${edges[i]}`);
    const next = index.edges.get(edges[i + 1] ?? '');
    const prev = index.edges.get(edges[i - 1] ?? '');
    // The node shared with the next edge is the far one; failing that, the one shared with the previous is the near one.
    const from = next ? (next.from === edge.to || next.to === edge.to ? edge.from : edge.to) : prev ? (prev.from === edge.from || prev.to === edge.from ? edge.from : edge.to) : edge.from;
    out.push([from, edge.id]);
  }
  return out;
}
