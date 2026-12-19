// Route resolution (PLAN 1.8): turns a taxi clearance into a path on the airport graph, or says
// why the pilot can't follow it. Pure and deterministic: no I/O, no clock, no randomness.
//
// The route rule is Q's (PRD §7, "What a taxi route means"): the route names every taxiway, and
// the aircraft never finds its own way. In detail:
// - Ground routes use `taxiway` edges only. Runway edges belong to tower: a route may cross a
//   runway at a node, never travel along one. Ramp lanes belong to the simulated ramp (§8.3).
// - Each route item covers at least one edge. Going along item i, the aircraft turns onto item
//   i + 1 at the first node it reaches where it can: where that taxiway has an edge, or where an
//   unnamed connector to it starts (below). It never skips one: if no way on from there works,
//   it's unable. One exception (Q, 2026-11-22, task 2.13): a turn direction said that this
//   first node can't give, where a node within LOOK_AHEAD_M further along the item can. OSM
//   often draws one junction as several nodes (a fillet before the intersection, an offset
//   crossing), so the side said is there, a few metres on. Otherwise it's the first node's
//   refusal. A route refused, or taken 3 times too far, goes by a second look, LOOK_AHEAD_FAR_M on (1.6).
// - Unnamed connectors count as turns (Q's Q6 answer, 2026-11-15). JFK's parallel taxiways (A
//   and B, ...) meet only through unnamed curved fillets, and "A, then B" means "take the
//   fillet". So between consecutive route items X and Y, the path may cross a short run of
//   unnamed taxiway edges that joins X to Y (`connectorWays`):
//   - a simple chain: every node inside it has exactly two edges (a fork makes it part of a
//     network, such as a pad's lanes, not a turn), and it ends at the first node on Y;
//   - it never touches a runway, so it can't add a crossing the route doesn't name (Q);
//   - at most CONNECTOR_MAX_M long, with no turn onto, along or off it sharper than
//     CONNECTOR_MAX_TURN_DEG, so a fillet built for the other direction is no way on;
//   - where X meets Y directly at a node, connectors from that node aren't considered.
//   The first junction is the first node with a direct edge or a usable connector to Y.
// - A turn direction picks the way by geometry, relative to the heading it arrived with.
//   Through a connector it's measured over the whole turn, from the heading along X to the
//   heading along Y (`waySide`); a jog between parallel taxiways, where that sums to under
//   CONNECTOR_JOG_DEG, turns the way its first bend does. A direct turn within STRAIGHT_ON_DEG
//   of straight is straight on, neither left nor right (Q's run: where Y carries straight on and
//   also branches back sharply on the same side, both were "left", and no route could pick one).
//   With no direction, a straight-on way that completes the route is taken (a turn has to be
//   said); otherwise the way that completes the route; if more than one does (both ways along
//   Y, or connectors either side), it's ambiguous; if none does, unable. With no heading at all
//   (`arrivedVia` null), a direction is unable. Where the last taxiway itself splits and both
//   branches reach the place it holds short of, no direction can settle it: the shorter (`takeSplit`).
// - Before the first item, the aircraft's own way out: if it isn't on the first item already,
//   it goes forward along the taxiway it's on, or along unnamed taxiway edges, to the first
//   node where the first item begins. That's how it leaves a pad spot (unnamed lead-out), a
//   ramp edge (the stub out of the ramp), an exit taxiway, or a departure line at an exit.
//   The way out never crosses a runway (Q): that would be a crossing the route doesn't name,
//   so it's unable, and naming the taxiway it's on makes the crossing part of the route.
// - After the last item, only the destination's own way in: a runway end's departure line to
//   its front hold; a ramp entrance's stub (taxiway edges with the entrance's name); a holding
//   area's (pad, penalty box, hardstand) unnamed taxiway lead-in to the nearest spot; or a
//   hangar's lead-in, unnamed taxiway edges or ramp lanes that pass no ramp handoff, to the
//   nearest hangar spot. A holding area's or hangar's lead-in passes no node on a named taxiway
//   or a runway, so it can't hop across the airport on connectors. It's taken at the first
//   node along the last item where it starts and is open. A closed one is passed by, and named
//   if no open one follows.
// - Named destinations: a holding area by its id, name or a spoken name; a hangar by its id,
//   name or one of its airlines; all ignoring case. An unnamed hangar is "the company hangar":
//   the one whose airlines include `RouteStart.airline`.
// - Never back along the edge just travelled, never along any edge twice, never over a closed
//   edge.
// - Where several failures compete, the reason given is the one that got furthest along.

import { configurationIdOf, departsFrom, edgeLength, edgePolyline, edgesAt, holdingAreaNames, junctionName, otherEnd, type AirportIndex } from '../airport/graph.ts';
import type {
  Closure,
  DepartureLine,
  DepartureLineId,
  Edge,
  EdgeId,
  Hangar,
  HangarId,
  HoldingArea,
  HoldingAreaId,
  HoldShortId,
  HoldShortKind,
  NodeId,
  Point,
  RampHandoff,
  RampHandoffId,
  RunwayEndDesignator,
  RunwayId,
  TerminalId,
} from '../airport/types.ts';
import type { HoldShortTarget, RouteItem, Taxi, Turn } from './commands.ts';

/** Where the aircraft is when it gets the clearance. */
export interface RouteStart {
  /** The node it's at, or the next node ahead if it's moving along an edge. */
  node: NodeId;
  /**
   * The edge it came along to `node`. It gives the heading that "left" and "right" are
   * relative to, and the aircraft can't reverse onto it (PRD §8.2). null: no heading, e.g.
   * parked on a pad spot. It may then leave by any edge.
   */
  arrivedVia: EdgeId | null;
  /** The aircraft's terminal, for a taxi to "the ramp" (a ramp destination with no name). */
  terminal: TerminalId | null;
  /**
   * The aircraft's airline (ICAO, e.g. "DAL"), for a taxi to "the company hangar" (a hangar
   * destination with no name). Omitted or null: unknown.
   */
  airline?: string | null;
}

export type RouteResult = RoutePath | RouteAmbiguous | RouteUnable;

export interface RoutePath {
  type: 'path';
  /** From the start node to the end of the path: one more than `edges`. */
  nodes: NodeId[];
  /** `edges[i]` runs from `nodes[i]` to `nodes[i + 1]`. */
  edges: EdgeId[];
  lengthM: number;
  /**
   * Every hold line the path passes, in order, of every kind. A hold line applies only to
   * traffic at its node about to enter its `towardEdge`, so the hold at `nodes[index]` faces
   * `edges[index]`. The sim stops at each `runway` hold unless cleared to cross (PRD §7).
   */
  holdShorts: PassedHoldShort[];
  /** Where each of the clearance's hold-shorts applies, in the clearance's order. */
  clearanceHolds: ClearanceHold[];
  /** What the path reached. Its last node is `nodes[nodes.length - 1]`. */
  destination: ReachedDestination;
}

export interface PassedHoldShort {
  id: HoldShortId;
  kind: HoldShortKind;
  runways: RunwayId[];
  /** The hold is at `nodes[index]`, facing `edges[index]`. */
  index: number;
}

export interface ClearanceHold {
  target: HoldShortTarget;
  /** The points where it applies, in path order. At least one. */
  at: HoldPoint[];
}

export interface HoldPoint {
  /**
   * Stop at `nodes[index]`, before entering `edges[index]`. The last node's index means the
   * end of the path: a taxi to a runway, told to hold short of that runway, holds at the
   * departure line's front hold.
   */
  index: number;
  /**
   * How far along `edges[index]` past `nodes[index]` it stops, metres: 0 on a hold line, else
   * set back HOLD_SHORT_SETBACK_M from the junction it holds short of (taxiwayHoldPoint).
   */
  aheadM: number;
  /** The hold line at that point, if the airport has one there. */
  holdShort: HoldShortId | null;
}

/**
 * How far short of a taxiway junction a hold-short stops when the airport has no hold line before
 * it, metres (3D.4; Q, 2026-12-08: "match how a natural hold short occurs"). The data's own lines
 * sit 26–147 m before their junctions (medians 58 m at KJFK, 46 m at KLGA). Q tunes it by playing.
 */
export const HOLD_SHORT_SETBACK_M = 50;

/**
 * A hold-short past a split in the last taxiway stops at the split when the junction is at most this
 * far beyond it, metres (`takeSplit`) [Builder]. Further, and the aircraft would stop well short of the
 * place named. KJFK's are 36-71 m.
 */
export const SPLIT_STOP_MAX_M = 100;

export type ReachedDestination =
  /** The front of the runway end's departure line: its `runway` hold, where tower takes over. */
  | { kind: 'runway'; runwayEnd: RunwayEndDesignator; departureLine: DepartureLineId; holdShort: HoldShortId }
  /** A ramp entrance serving the terminal, where ramp takes over. */
  | { kind: 'ramp'; terminal: TerminalId; rampHandoff: RampHandoffId }
  /** One spot of a holding pad, the penalty box or a hardstand: the nearest one along the way in. */
  | { kind: HoldingDestination; holdingArea: HoldingAreaId; spot: NodeId }
  /** One spot of a hangar: the nearest one along its way in. */
  | { kind: 'hangar'; hangar: HangarId; spot: NodeId }
  /**
   * A clearance limit (3D.4): the path ends at the first junction with `target` on the last
   * route item, or at the runway's hold line, and the aircraft stops at `stop`, as holding short
   * of it there would stop it. Its own kind, so tower and ramp leave it alone; but one that ends at
   * a departure line's front hold line, facing the runway, is that `runway` (3B.9).
   */
  | { kind: 'limit'; target: HoldShortTarget; stop: HoldPoint };

/** How the walk reaches a destination; buildPath places a limit's stop (ReachedDestination). */
type Reached =
  | Exclude<ReachedDestination, { kind: 'limit' }>
  /** `splitAt`: where the last taxiway splits on its way to the limit, if it stops there (`takeSplit`). */
  | { kind: 'limit'; target: HoldShortTarget; runwayHold: HoldShortId | null; splitAt: NodeId | null };

/** The taxi destinations that are holding areas, and the area kind each one means. */
type HoldingDestination = 'pad' | 'penalty-box' | 'hardstand';
const HOLDING_KIND: Record<HoldingDestination, HoldingArea['kind']> = { pad: 'pad', 'penalty-box': 'penaltyBox', hardstand: 'hardstand' };
const HOLDING_WHAT: Record<HoldingDestination, string> = { pad: 'pad', 'penalty-box': 'penalty box', hardstand: 'hardstand' };

/** Both ways on `taxiway` from `node` complete the route, and the clearance doesn't say which. */
export interface RouteAmbiguous {
  type: 'ambiguous';
  node: NodeId;
  taxiway: string;
  /** The edges out of `node` that each complete the route, in airport file order. */
  edges: EdgeId[];
}

/** The pilot can't follow the clearance. `reason` names the taxiways, nodes or closure involved. */
export interface RouteUnable {
  type: 'unable';
  reason: string;
}

/**
 * Resolves a taxi clearance from the aircraft's position (PRD §7, "What a taxi route means").
 *
 * The rule (Q, 2026-11-14): the aircraft follows `via` in order, along edges named for each
 * item, and turns onto the next item at the first node it reaches that the two share (or, for a
 * turn direction that node can't give, the first within LOOK_AHEAD_M that can: Q, 2.13). After
 * the last item it takes only the destination's own way in. It never reverses, never uses a
 * closed edge, and never travels along a runway (crossing one at a node is fine). It never
 * finds its own way: a gap in the route is "unable".
 *
 * @throws Error if `start` names a node or edge that doesn't exist, or an edge that doesn't
 *   touch the node. Those are the caller's bugs; everything the player can get wrong is an
 *   `unable` result instead.
 */
export function resolveRoute(index: AirportIndex, taxi: Taxi, start: RouteStart): RouteResult {
  if (!index.nodes.has(start.node)) throw new Error(`route start: unknown node "${start.node}"`);
  let arrived: Edge | null = null;
  if (start.arrivedVia !== null) {
    const edge = index.edges.get(start.arrivedVia);
    if (!edge) throw new Error(`route start: unknown edge "${start.arrivedVia}"`);
    if (edge.from !== start.node && edge.to !== start.node) {
      throw new Error(`route start: edge "${edge.id}" doesn't touch node "${start.node}"`);
    }
    arrived = edge;
  }

  const routeProblem = checkRoute(index, taxi.via) ?? checkTargets(index, taxi.holdShort);
  if (routeProblem !== null) return { type: 'unable', reason: routeProblem };
  const wayIn = resolveWayIn(index, taxi, start);
  if ('type' in wayIn) return wayIn;
  if (wayIn.kind === 'ramp') {
    // Entrances marked for arrivals (or both) first; any other serving the terminal only when
    // none of those completes the route (Q, 2026-11-16: every entrance accessible by all, and
    // the ramp's departures leave by the departure-marked ones, the mirror of this).
    const preferred = wayIn.handoffs.filter((h) => h.use !== 'departures');
    if (preferred.length > 0 && preferred.length < wayIn.handoffs.length) {
      const result = resolveVia(index, taxi, start, arrived, { ...wayIn, handoffs: preferred });
      if (result.type !== 'unable') return result;
      const any = resolveVia(index, taxi, start, arrived, wayIn);
      return any.type === 'unable' ? result : any;
    }
  }
  return resolveVia(index, taxi, start, arrived, wayIn);
}

/**
 * The stub taxiway names at ramp handoff node `node`, for an aircraft that came in along `lane`:
 * the one name its named taxiway edges carry. Empty where `node` isn't a handoff's. Where several
 * names meet (KJFK's NA: NA and N), the lane's own name if it's one of them (Q, 2026-11-23: the
 * taxiway the lane leads into), else all of them.
 */
function rampStubNames(index: AirportIndex, node: NodeId, lane: Edge): string[] {
  if (!index.airport.rampHandoffs.some((h) => h.node === node)) return [];
  const names = [...new Set(edgesAt(index, node).flatMap((e) => (e.kind === 'taxiway' && e.name !== undefined ? [e.name] : [])))];
  // Several names meet here (NA: NA and N): the one the lane is named for, the taxiway it leads
  // into (lane N into N). An unnamed lane there leads into both, which fork 11° either side of it.
  return lane.name !== undefined && names.includes(lane.name) ? [lane.name] : names;
}

/** The route, its start and destination checked, to the destination's way in `wayIn`. */
function resolveVia(index: AirportIndex, taxi: Taxi, start: RouteStart, arrived: Edge | null, wayIn: WayIn): RouteResult {
  const first = taxi.via[0];
  if (!first) throw new Error('checkRoute passed an empty route');
  // The taxiway it's on: the name of the edge it arrived along. A ramp lane's name counts: the
  // stub out of the ramp may carry it (TEST's lane 7 and stub 7). Runway edges carry no name.
  // At a ramp handoff, arrived along a lane, it's the entrance's stub taxiway (P.5): whatever the
  // lane is called (or if it's unnamed), "taxi 31L via A" leaves by the stub as "via VV A" does.
  const stubs = arrived?.kind === 'rampLane' ? rampStubNames(index, start.node, arrived) : [];
  const [stub] = stubs;
  const current = stubs.length === 1 && stub !== undefined ? stub : (arrived && arrived.kind !== 'runway' ? (arrived.name ?? null) : null);
  const ctx: Context = { index, via: taxi.via, wayIn, start: start.node, current, also: stubs.length > 1 ? stubs : [], lookAheadM: LOOK_AHEAD_M };

  if (first.taxiway === current && first.turn !== null) {
    return { type: 'unable', reason: `already on taxiway ${current}, so it can't turn ${first.turn} onto it` };
  }
  // On the first item already, it carries on along it; otherwise it makes its way out to it.
  const search = (lookAheadM: number): { outcome: Outcome; result: RouteResult } => {
    const at = { ...ctx, lookAheadM };
    const outcome = first.taxiway === current ? walkItem(at, 0, start.node, arrived, [], true, null, null, null) : leadOut(at, start.node, arrived, []);
    return { outcome, result: resultOf(index, start.node, outcome, taxi.holdShort) };
  };
  // Two looks, the second longer. Its result is used only where the first is refused or goes
  // CLEARLY_SHORTER times too far (runway-configs 1.6, Q): so no route that works goes another way
  // for it. But it's searched every time, unless the first is ambiguous: telling whether the first went
  // too far takes both. That's about half of a resolve's 0.2 ms (investigations/resolver-cost.md,
  // which also says why a near path that's short enough can't just skip it).
  const near = search(LOOK_AHEAD_M);
  if (near.result.type === 'ambiguous') return near.result;
  const far = search(LOOK_AHEAD_FAR_M);
  if (far.result.type !== 'path') return near.result;
  if (near.result.type === 'unable') return far.result;
  return clearlyShorter(index, [near.outcome, far.outcome]) === far.outcome ? far.result : near.result;
}

function resultOf(index: AirportIndex, start: NodeId, outcome: Outcome, holdShort: HoldShortTarget[]): RouteResult {
  switch (outcome.kind) {
    case 'failed':
      return { type: 'unable', reason: outcome.reason };
    case 'ambiguous':
      return { type: 'ambiguous', node: outcome.node, taxiway: outcome.taxiway, edges: outcome.edges };
    case 'done':
      return buildPath(index, start, outcome, holdShort);
  }
}

/** Problems with the named route itself, wherever the aircraft is. null: none. */
function checkRoute(index: AirportIndex, via: RouteItem[]): string | null {
  if (via.length === 0) return 'the route names no taxiways';
  for (const item of via) {
    if (!index.airport.edges.some((e) => e.kind === 'taxiway' && e.name === item.taxiway)) {
      return `no taxiway ${item.taxiway} at ${index.airport.id}`;
    }
  }
  let previous: string | null = null;
  for (const { taxiway } of via) {
    if (previous === taxiway) return `taxiway ${taxiway} is named twice in a row`;
    if (previous !== null && meetingNodes(index, previous, taxiway).length === 0 && connectorStarts(index, previous, taxiway).length === 0) {
      return dontMeet(index, previous, taxiway);
    }
    previous = taxiway;
  }
  return null;
}

/**
 * How far along a third taxiway two taxiways that don't meet may be joined by it (m), for the
 * refusal to name it. [Builder], from KJFK: F joins B and Z over 109 m, B joins V and U over 56 m,
 * A joins U and VA over about 250 m; the next nearest joiner of a pair of those is 700 m or more.
 */
export const JOIN_MAX_M = 300;

/**
 * "Taxiways a and b don't meet", and, where exactly one other taxiway meets both within JOIN_MAX_M
 * along itself, which one and what to say (Q, 2026-11-23: keep naming it, but say what joins them).
 */
function dontMeet(index: AirportIndex, a: string, b: string): string {
  const plain = `taxiways ${a} and ${b} don't meet`;
  const names = new Set(index.airport.edges.flatMap((e) => (e.kind === 'taxiway' && e.name !== undefined && !e.closed ? [e.name] : [])));
  const joiners = [...names].filter((c) => c !== a && c !== b && alongBetween(index, c, a, b) <= JOIN_MAX_M);
  const [only] = joiners;
  return joiners.length === 1 && only !== undefined ? `${plain}: ${only} joins them (via ${a} ${only} ${b})` : plain;
}

/** The shortest run along taxiway `c` from a node it shares with `a` to one it shares with `b` (m); Infinity if none. */
function alongBetween(index: AirportIndex, c: string, a: string, b: string): number {
  const starts = meetingNodes(index, c, a);
  const ends = new Set(meetingNodes(index, c, b));
  if (starts.length === 0 || ends.size === 0) return Infinity;
  const edges = index.airport.edges.filter((e) => e.kind === 'taxiway' && e.name === c && !e.closed);
  const dist = new Map<NodeId, number>(starts.map((n) => [n, 0]));
  const queue: NodeId[] = [...starts];
  let best = Infinity;
  while (queue.length > 0) {
    queue.sort((x, y) => (dist.get(x) ?? 0) - (dist.get(y) ?? 0));
    const at = queue.shift();
    if (at === undefined) break;
    const d = dist.get(at) ?? 0;
    if (d > JOIN_MAX_M) break;
    if (ends.has(at)) best = Math.min(best, d);
    for (const e of edges) {
      if (e.from !== at && e.to !== at) continue;
      const to = otherEnd(e, at);
      const nd = d + edgeLength(index, e);
      if (nd < (dist.get(to) ?? Infinity)) {
        dist.set(to, nd);
        queue.push(to);
      }
    }
  }
  return best;
}

/** Why an aircraft on taxiway `a` didn't get to taxiway `b`. */
function notReachedReason(index: AirportIndex, a: string, b: string): string {
  const names = (nodes: NodeId[]) => [...new Set(nodes.map((n) => junctionName(index, n)))].join(', ');
  const meet = meetingNodes(index, a, b);
  const connectors = connectorStarts(index, a, b);
  if (meet.length === 0 && connectors.length === 0) return dontMeet(index, a, b);
  const where = [
    meet.length > 0 ? `at ${names(meet)}` : null,
    connectors.length > 0 ? `through unnamed connectors from ${names(connectors)}` : null,
  ].filter((w) => w !== null);
  return `taxiway ${a} doesn't reach ${b} in the direction of travel (they meet only ${where.join(' and ')})`;
}

/** Hold-short targets that don't exist at the airport. null: none. */
function checkTargets(index: AirportIndex, targets: HoldShortTarget[]): string | null {
  for (const target of targets) {
    if (target.kind === 'runway') {
      if (!index.runwayEnds.has(target.name)) return `hold short of runway ${target.name}: no runway ${target.name} at ${index.airport.id}`;
    } else if (!index.airport.edges.some((e) => e.kind !== 'runway' && e.name === target.name)) {
      return `hold short of ${target.name}: no taxiway ${target.name} at ${index.airport.id}`;
    }
  }
  return null;
}

/**
 * The nodes of taxiway `a` where an unnamed connector to taxiway `b` starts, whatever the
 * heading, in airport file order (for "don't meet" and its explanation).
 */
function connectorStarts(index: AirportIndex, a: string, b: string): NodeId[] {
  const nodes = [...new Set(index.airport.edges.filter((e) => e.kind === 'taxiway' && e.name === a).flatMap((e) => [e.from, e.to]))];
  return nodes.filter((n) => connectorWays(index, n, null, [], b).length > 0);
}

/** The nodes where taxiways `a` and `b` meet, closed segments included, in airport file order. */
function meetingNodes(index: AirportIndex, a: string, b: string): NodeId[] {
  const nodesOf = (name: string) =>
    new Set(index.airport.edges.filter((e) => e.kind === 'taxiway' && e.name === name).flatMap((e) => [e.from, e.to]));
  const onB = nodesOf(b);
  return [...nodesOf(a)].filter((n) => onB.has(n));
}

// ---------------------------------------------------------------------------------------------
// The search

interface Context {
  index: AirportIndex;
  via: RouteItem[];
  wayIn: WayIn;
  /** The start node. */
  start: NodeId;
  /** The name of the taxiway the aircraft starts on, if any. */
  current: string | null;
  /** More taxiways the lead-out may follow: the stubs at an entrance where several names meet (NA). */
  also: string[];
  /** How far past the first junction with the next item another is looked for (m): LOOK_AHEAD_M, then LOOK_AHEAD_FAR_M. */
  lookAheadM: number;
}

interface Step {
  edge: Edge;
  /** The node the step arrives at. */
  to: NodeId;
}

type Outcome =
  | { kind: 'done'; steps: Step[]; destination: Reached }
  | { kind: 'ambiguous'; node: NodeId; taxiway: string; edges: EdgeId[] }
  | Failed;

/** `progress` ranks failures: the one that got furthest along the route explains best. */
interface Failed {
  kind: 'failed';
  reason: string;
  progress: number;
}

/**
 * Before the first route item, when the aircraft isn't already on it: it leaves its position
 * the only ways it can without a named route, forward along the taxiway it's on or along
 * unnamed taxiway edges (a pad's lead-out, a connector), and turns onto the first item at the
 * first node where that taxiway begins.
 */
function leadOut(ctx: Context, node: NodeId, arrived: Edge | null, used: EdgeId[], skipped: Skipped | null = null, checkHere = true): Outcome {
  const first = ctx.via[0];
  if (!first) throw new Error('route has no items');
  if (skipped !== null && skipped.m > ctx.lookAheadM) return skipped.failure;
  if (checkHere && waysOnto(ctx.index, node, arrived, used, first.taxiway).length > 0) {
    // As for a later item (`walkItem`): a first junction that can't take it (the turn said isn't
    // there, or it leads nowhere) doesn't end the walk; another node within LOOK_AHEAD_M may, and
    // one that gets there CLEARLY_SHORTER times quicker than a way that does is taken (Q, 2026-11-23).
    const turned = turnOnto(ctx, 0, node, arrived, used);
    if (turned.kind === 'done' && skipped === null) {
      const onward = leadOut(ctx, node, arrived, used, { failure: failed(0, used, 'no later junction'), m: 0 }, false);
      return onward.kind === 'done' && clearlyShorter(ctx.index, [turned, onward]) === onward ? onward : turned;
    }
    if (turned.kind !== 'failed') return turned;
    skipped = lookOn(skipped, turned, 0, used);
  }
  const forward = edgesAt(ctx.index, node).filter(
    (e) =>
      e.kind === 'taxiway' &&
      (e.name === undefined || e.name === ctx.current || ctx.also.includes(e.name)) &&
      e.id !== arrived?.id &&
      !used.includes(e.id),
  );
  if (forward.length === 0) {
    if (skipped !== null) return skipped.failure;
    const reason =
      ctx.current === null
        ? `taxiway ${first.taxiway} can't be reached from ${junctionName(ctx.index, ctx.start)}`
        : notReachedReason(ctx.index, ctx.current, first.taxiway);
    return failed(-1, used, reason);
  }
  return choose(ctx.index, 
    node,
    first.taxiway,
    forward.map((edge) => {
      const runway = runwayAt(ctx.index, otherEnd(edge, node));
      if (runway !== null && skipped !== null) return [edge, skipped.failure];
      if (runway !== null) {
        const where = ctx.current === null ? `from ${junctionName(ctx.index, ctx.start)}` : `on ${ctx.current}`;
        // Outranks the lead-out's other dead ends (a side branch walked further): the crossing is what's in the way.
        const crossing = failed(-1, used, `reaching ${first.taxiway} means crossing runway ${runway} ${where}, which the route doesn't name`);
        return [edge, { ...crossing, progress: crossing.progress + 500_000 }];
      }
      return travel(ctx.index, node, edge, used, -1, (to, now) => leadOut(ctx, to, edge, now, skipped && { ...skipped, m: skipped.m + edgeLength(ctx.index, edge) }));
    }),
  );
}

/** The runway with an edge at `node`, if any: a taxiway reaching that node is on the runway. */
function runwayAt(index: AirportIndex, node: NodeId): RunwayId | null {
  return edgesAt(index, node).find((e) => e.kind === 'runway')?.runway ?? null;
}

/**
 * At `node`, turns onto route item `j`'s taxiway, either way it goes from here: directly, or
 * through an unnamed connector (see `waysOnto`).
 */
function turnOnto(ctx: Context, j: number, node: NodeId, arrived: Edge | null, used: EdgeId[], fork: Fork | null = null): Outcome {
  const item = ctx.via[j];
  if (!item) throw new Error(`route item ${j} doesn't exist`);
  const sided = sidedWays(ctx.index, node, arrived, used, item.taxiway, fork);
  // After a fork, every way on can be too sharp a turn off this branch (T7's VA, A, U, U2: 1.14).
  if (sided.length === 0) {
    const from = ctx.via[j - 1]?.taxiway ?? ctx.current;
    return failed(j, used, `the turn onto ${item.taxiway} at ${junctionName(ctx.index, node)} is too sharp from this branch of ${from ?? 'the taxiway'}`);
  }
  let ways = sided.map((s) => s.way);
  const side = (way: Way) => sided.find((s) => s.way === way)?.side ?? null;
  if (item.turn !== null) {
    const turn = item.turn;
    // Left and right are relative to a heading. With none, the turn can't be followed, and
    // guessing would be a silent fallback.
    if (arrived === null) return failed(j, used, `can't turn ${turn} onto ${item.taxiway} at ${junctionName(ctx.index, node)} with no heading`);
    const said = ways.filter((way) => side(way) === turn);
    // Straight ahead from the fork can still be a turn where the branch ends ("C6 R:C"), if no
    // branch turns that side from the fork (`Fork`).
    ways =
      said.length > 0 || fork === null || gentleSides(ctx.index, fork, arrived, item.taxiway).has(turn)
        ? said
        : ways.filter((way) => side(way) === null && waySide(ctx.index, node, arrived, way) === turn);
    if (ways.length === 0) return failed(j, used, `taxiway ${item.taxiway} doesn't go ${turn} from ${junctionName(ctx.index, node)}`);
  } else if (arrived !== null) {
    // No turn said: straight on, if that completes the route, over any turn.
    const straight = ways.filter((way) => way.steps.length === 0 && side(way) === null);
    if (straight.length > 0 && straight.length < ways.length) {
      const ahead = turnOntoWays(ctx, j, node, straight, used);
      if (ahead.kind !== 'failed') return ahead;
    }
  }
  return turnOntoWays(ctx, j, node, ways, used);
}

/**
 * The ways onto taxiway `name` at `node` (`waysOnto`), each with the side it turns (null: straight
 * on, or no heading). After a fork (`Fork`), sides are from the heading at the fork, and a direct
 * turn sharper than CONNECTOR_MAX_TURN_DEG is a way on only up to FORK_MAX_TURN_DEG, and only where
 * no branch turns that side more gently (`gentleSides`).
 */
function sidedWays(index: AirportIndex, node: NodeId, arrived: Edge | null, used: EdgeId[], name: string, fork: Fork | null): { way: Way; side: Turn | null }[] {
  let ways = waysOnto(index, node, arrived, used, name);
  if (arrived === null) return ways.map((way) => ({ way, side: null }));
  if (fork !== null) {
    const gentle = gentleSides(index, fork, arrived, name);
    ways = ways.filter((way) => {
      if (isGentle(index, node, arrived, way)) return true;
      return Math.abs(turnAngle(index, node, arrived, way.onto)) <= FORK_MAX_TURN_DEG && !gentle.has(forkSide(index, fork, way));
    });
  }
  return ways.map((way) => ({ way, side: fork === null ? waySide(index, node, arrived, way) : forkSide(index, fork, way) }));
}

/** Whether no turn of `way` is sharper than CONNECTOR_MAX_TURN_DEG: a connector's never are (`connectorWays`). */
function isGentle(index: AirportIndex, node: NodeId, arrived: Edge, way: Way): boolean {
  return way.steps.length > 0 || Math.abs(turnAngle(index, node, arrived, way.onto)) <= CONNECTOR_MAX_TURN_DEG;
}

/**
 * The sides taxiway `name` can be turned onto gently (`isGentle`) after `fork`, over all the branches
 * of the taxiway `branch` is on, each at its first junction with `name` within CONNECTOR_MAX_M. A
 * sharper turn to one of these sides is off the branch built for the other way.
 */
function gentleSides(index: AirportIndex, fork: Fork, branch: Edge, name: string): Set<Turn | null> {
  const sides = new Set<Turn | null>();
  const onward = (at: NodeId, last: Edge) => edgesAt(index, at).filter((e) => e.kind === 'taxiway' && e.name === branch.name && e.id !== last.id);
  for (const first of onward(fork.node, fork.arrived)) {
    let [at, last] = [otherEnd(first, fork.node), first];
    let m = edgeLength(index, first);
    while (m <= CONNECTOR_MAX_M) {
      const ways = waysOnto(index, at, last, [], name);
      for (const way of ways) if (isGentle(index, at, last, way)) sides.add(forkSide(index, fork, way));
      const [next, ...others] = onward(at, last);
      // The branch ends at its first junction with `name`, at its own end, or where it forks again.
      if (ways.length > 0 || !next || others.length > 0) break;
      m += edgeLength(index, next);
      [at, last] = [otherEnd(next, at), next];
    }
  }
  return sides;
}

/** Onto route item `j`'s taxiway at `node`, by any of `ways` that completes the route. */
function turnOntoWays(ctx: Context, j: number, node: NodeId, ways: Way[], used: EdgeId[]): Outcome {
  const item = ctx.via[j];
  if (!item) throw new Error(`route item ${j} doesn't exist`);
  // Each item covers at least one edge, so the next junction is looked for from the far end of
  // its first edge on.
  const follow = (way: Way): Outcome =>
    travelSteps(ctx.index, node, way.steps, used, j, (at, now) => travel(ctx.index, at, way.onto, now, j, (to, after) => walkItem(ctx, j, to, way.onto, after, true, null, null, null))[1]);
  // Ways that share their first edge (one connector, both ways along the taxiway at its end)
  // are one option here; where they part, at the connector's end, is where the pilot would ask.
  const groups = new Map<EdgeId, Way[]>();
  for (const way of ways) {
    const first = (way.steps[0]?.edge ?? way.onto).id;
    groups.set(first, [...(groups.get(first) ?? []), way]);
  }
  return choose(ctx.index, 
    node,
    item.taxiway,
    [...groups.values()].map((group): [Edge, Outcome] => {
      const [way] = group;
      if (!way) throw new Error('empty group of ways');
      const first = way.steps[0]?.edge ?? way.onto;
      if (group.length === 1) return [first, follow(way)];
      return [first, choose(ctx.index, way.node, item.taxiway, group.map((w): [Edge, Outcome] => [w.onto, follow(w)]))];
    }),
  );
}

/**
 * How each way onto taxiway `name` from `node` is picked, for an aircraft that arrived along
 * `arrivedVia`: by a turn, or straight on (no turn said). The ways and sides `turnOnto` uses
 * (`sidedWays`); `fork`, where the route item forked, with the edge it arrived there by. Two
 * ways with the same pick can't be told apart by any route.
 */
export function turnPicks(
  index: AirportIndex,
  node: NodeId,
  arrivedVia: EdgeId,
  name: string,
  fork: { node: NodeId; arrivedVia: EdgeId } | null = null,
): { pick: Turn | 'straight'; edges: EdgeId[]; turnsDeg: number[] }[] {
  const edge = (id: EdgeId) => {
    const found = index.edges.get(id);
    if (!found) throw new Error(`unknown edge "${id}"`);
    return found;
  };
  const arrived = edge(arrivedVia);
  return sidedWays(index, node, arrived, [], name, fork && { node: fork.node, arrived: edge(fork.arrivedVia) }).map(({ way, side }) => {
    const turnsDeg: number[] = [];
    let [at, last] = [node, arrived];
    for (const step of [...way.steps.map((s) => s.edge), way.onto]) {
      turnsDeg.push(Math.round(turnAngle(index, at, last, step)));
      [at, last] = [otherEnd(step, at), step];
    }
    return { pick: side ?? 'straight', edges: [...way.steps.map((s) => s.edge.id), way.onto.id], turnsDeg };
  });
}

/** Travels `steps` in order from `node`, then the rest of the route from where they end. */
function travelSteps(index: AirportIndex, node: NodeId, steps: Step[], used: EdgeId[], item: number, then: (at: NodeId, used: EdgeId[]) => Outcome): Outcome {
  const [step, ...rest] = steps;
  if (!step) return then(node, used);
  return travel(index, node, step.edge, used, item, (to, now) => travelSteps(index, to, rest, now, item, then))[1];
}

// ---------------------------------------------------------------------------------------------
// Unnamed connectors (Q6, 2026-11-15)

/** A connector is at most this long (m). JFK's unnamed fillets between taxiways are all under 170 m. */
export const CONNECTOR_MAX_M = 250;
/** No turn onto, along or off a connector may be sharper than this (degrees): no hairpins. */
export const CONNECTOR_MAX_TURN_DEG = 90;
/**
 * After a fork, the sharpest direct turn onto the next taxiway (degrees), where no branch is gentler
 * (runway-configs 1.3, Q). Tower's own limit for a turn off a runway (tower.ts WALK_MAX_TURN_DEG).
 */
export const FORK_MAX_TURN_DEG = 120;
/** Through a connector, a total turn smaller than this (degrees) is a jog: its side is the first turn's. */
export const CONNECTOR_JOG_DEG = 30;

/**
 * One way onto a taxiway from a node: along `steps` (an unnamed connector; empty when the
 * taxiway is right there), then onto `onto`, a taxiway edge leaving `node`'s end of the steps.
 */
interface Way {
  steps: Step[];
  onto: Edge;
  /** Where `onto` starts: the connector's far end, or the node itself. */
  node: NodeId;
}

/**
 * The ways onto taxiway `name` from `node`. Where it meets the taxiway directly, those edges
 * only. Otherwise every unnamed connector from here to it (`connectorWays`).
 */
function waysOnto(index: AirportIndex, node: NodeId, arrived: Edge | null, used: EdgeId[], name: string): Way[] {
  const direct = taxiwayEdgesAt(index, node, name, arrived, used);
  if (direct.length > 0) return direct.map((onto) => ({ steps: [], onto, node }));
  return connectorWays(index, node, arrived, used, name);
}

/**
 * Unnamed connectors from `node` to taxiway `name`: a short run of open, unnamed taxiway edges
 * that joins the two, as at JFK where parallel taxiways meet only through unnamed fillets.
 * - It's a simple chain: every node inside it has exactly two edges, both its own. It ends at
 *   the first node where the taxiway has an edge.
 * - It never touches a runway (Q: no crossing the route doesn't name), and doesn't start on one.
 * - At most CONNECTOR_MAX_M long, and no turn onto it, along it or off it onto the taxiway is
 *   sharper than CONNECTOR_MAX_TURN_DEG. With no heading (`arrived` null), the first turn isn't
 *   checked.
 * Each result is one connector and one way along the taxiway at its end.
 */
function connectorWays(index: AirportIndex, node: NodeId, arrived: Edge | null, used: EdgeId[], name: string): Way[] {
  const ways: Way[] = [];
  if (edgesAt(index, node).some((e) => e.kind === 'runway')) return ways;
  const walk = (at: NodeId, last: Edge | null, steps: Step[], length: number): void => {
    for (const edge of edgesAt(index, at)) {
      if (edge.kind !== 'taxiway' || edge.name !== undefined || edge.closed) continue;
      if (edge.id === last?.id || edge.id === arrived?.id || used.includes(edge.id)) continue;
      if (last !== null && Math.abs(turnAngle(index, at, last, edge)) > CONNECTOR_MAX_TURN_DEG) continue;
      const to = otherEnd(edge, at);
      const total = length + edgeLength(index, edge);
      if (total > CONNECTOR_MAX_M || to === node || steps.some((s) => s.to === to)) continue;
      const there = edgesAt(index, to);
      if (there.some((e) => e.kind === 'runway')) continue;
      const chain = [...steps, { edge, to }];
      const onto = there.filter((e) => e.kind === 'taxiway' && e.name === name && !used.includes(e.id));
      if (onto.length > 0) {
        for (const e of onto) {
          if (Math.abs(turnAngle(index, to, edge, e)) <= CONNECTOR_MAX_TURN_DEG) ways.push({ steps: chain, onto: e, node: to });
        }
        continue;
      }
      if (there.length === 2) walk(to, edge, chain, total);
    }
  };
  walk(node, arrived, [], 0);
  return ways;
}

/**
 * The side a way turns onto its taxiway, for an aircraft that arrived at `node` along
 * `arrived`. Directly: the turn at the node. Through a connector: the whole turn, from the
 * heading it arrived with to the heading it leaves along the taxiway, summed over every bend.
 * A jog between parallel taxiways sums to about nothing, so under CONNECTOR_JOG_DEG it takes
 * the side of its first turn: the side the taxiway lies on.
 */
function waySide(index: AirportIndex, node: NodeId, arrived: Edge, way: Way): Turn | null {
  if (way.steps.length === 0) return turnSide(index, node, arrived, way.onto);
  const angles: number[] = [];
  let [at, last] = [node, arrived];
  for (const step of way.steps) {
    angles.push(turnAngle(index, at, last, step.edge));
    [at, last] = [step.to, step.edge];
  }
  angles.push(turnAngle(index, at, last, way.onto));
  const total = angles.reduce((sum, a) => sum + a, 0);
  if (Math.abs(total) >= CONNECTOR_JOG_DEG) return total > 0 ? 'right' : 'left';
  const first = angles.find((a) => Math.abs(a) >= 1);
  return first === undefined ? null : first > 0 ? 'right' : 'left';
}

/**
 * Walks route item `i` forward from `node`, having arrived along `arrived`. `used` holds the
 * ids of the edges travelled so far. With `checkHere`, `node` itself may be where the aircraft
 * turns onto the next item (or enters the destination's way in, after the last item).
 * `closedWayIn`: on the last item, why a way in passed earlier on this taxiway was closed.
 * `fork`: where this item last forked into branches of its own name, if it has (`Fork`).
 * `skipped`: a said turn the first junction with the next item couldn't give (`Skipped`).
 */
function walkItem(
  ctx: Context,
  i: number,
  node: NodeId,
  arrived: Edge | null,
  used: EdgeId[],
  checkHere: boolean,
  closedWayIn: string | null,
  fork: Fork | null,
  skipped: Skipped | null,
): Outcome {
  const item = ctx.via[i];
  if (!item) throw new Error(`route item ${i} doesn't exist`);
  const next = ctx.via[i + 1];
  if (skipped !== null && skipped.m > ctx.lookAheadM) return skipped.failure;
  if (checkHere) {
    if (next) {
      // The first junction with the next taxiway is where it turns: it never skips one, unless
      // a turn was said that it can't give and another node of the junction can (2.13).
      if (waysOnto(ctx.index, node, arrived, used, next.taxiway).length > 0) {
        const turned = turnOnto(ctx, i + 1, node, arrived, used, fork);
        // Not only a said turn it can't give: a junction that leads nowhere doesn't end the walk
        // either, when another node within LOOK_AHEAD_M completes the route (Q, 2026-11-23).
        if (turned.kind === 'done' && skipped === null) {
          // It turns here; but when a later node within LOOK_AHEAD_M gets there at least
          // CLEARLY_SHORTER times quicker (this node's way round the ring, say), that one (Q, 2026-11-23).
          const onward = walkItem(ctx, i, node, arrived, used, false, closedWayIn, fork, { failure: failed(i + 1, used, 'no later junction'), m: 0 });
          return onward.kind === 'done' && clearlyShorter(ctx.index, [turned, onward]) === onward ? onward : turned;
        }
        if (turned.kind !== 'failed') return turned;
        skipped = lookOn(skipped, turned, i + 1, used);
      }
    } else {
      // A closed way in doesn't end the walk: another one may come further on.
      const entered = tryWayIn(ctx, node, arrived, used);
      if (entered?.kind === 'failed') closedWayIn ??= entered.reason;
      else if (entered) return entered;
    }
  }
  const forward = taxiwayEdgesAt(ctx.index, node, item.taxiway, arrived, used);
  if (forward.length === 0) {
    if (skipped !== null) return skipped.failure;
    const reason = next
      ? notReachedReason(ctx.index, item.taxiway, next.taxiway)
      : ctx.wayIn.kind === 'limit'
        ? `hold short of ${describeLimit(ctx.wayIn.target)}: taxiway ${item.taxiway} doesn't meet ${describeLimit(ctx.wayIn.target)} in the direction of travel`
        : (closedWayIn ?? `taxiway ${item.taxiway} doesn't lead to ${ctx.wayIn.describe} in the direction of travel${missedAll(ctx.wayIn)}`);
    return failed(i, used, reason);
  }
  // More than one way on along the same name: a fork (a Y onto another taxiway, say). The turn
  // off a branch onto the next item is then judged from here (`Fork`).
  const here = forward.length > 1 && arrived !== null ? { node, arrived } : fork;
  const options = forward.map((edge) =>
    travel(ctx.index, node, edge, used, i, (to, now) => walkItem(ctx, i, to, edge, now, true, closedWayIn, here, skipped && { ...skipped, m: skipped.m + edgeLength(ctx.index, edge) })),
  );
  const outcome = choose(ctx.index, node, item.taxiway, options);
  if (outcome.kind !== 'ambiguous' || outcome.node !== node || forward.length < 2) return outcome;
  // Ambiguous at a fork with a next item: the turn onto that is what settles it, so ask about it.
  if (next) return { ...outcome, taxiway: next.taxiway };
  // With none, nothing the player could say settles it.
  return (arrived !== null && takeSplit(ctx.index, node, options.map(([, o]) => o))) || outcome;
}

/**
 * The last taxiway splits at `node`, and more than one branch reaches the limit the route holds short
 * of: the shortest (runway-configs 1.5, Q). No side can be said of the last taxiway, so asking which
 * way has no answer. Where the branches end at different places, one is built for each way along the
 * taxiway named (U at A), and which is right depends on the next clearance. So if the way is no longer
 * than SPLIT_STOP_MAX_M, the aircraft stops at the split (`splitAt`), where it can still take either.
 * null where that's not what it is: another kind of destination, whose branches can lead to different
 * places (Q2, to two stands), or a branch that's ambiguous further on.
 */
function takeSplit(index: AirportIndex, node: NodeId, outcomes: Outcome[]): Outcome | null {
  const ways: { outcome: Extract<Outcome, { kind: 'done' }>; m: number }[] = [];
  for (const outcome of outcomes) {
    if (outcome.kind === 'failed') continue;
    if (outcome.kind === 'ambiguous' || outcome.destination.kind !== 'limit') return null;
    ways.push({ outcome, m: outcome.steps.reduce((sum, s) => sum + edgeLength(index, s.edge), 0) });
  }
  ways.sort((a, b) => a.m - b.m);
  const [shortest] = ways;
  if (!shortest) return null;
  const { outcome, m } = shortest;
  const { destination } = outcome;
  if (destination.kind !== 'limit') return null;
  const ends = new Set(ways.map((w) => w.outcome.steps.at(-1)?.to));
  const stopsThere = ends.size > 1 && m <= SPLIT_STOP_MAX_M && destination.target.kind === 'taxiway';
  return stopsThere ? { ...outcome, destination: { ...destination, splitAt: node } } : outcome;
}

/**
 * Where a route item forked into branches of its own name, and the edge it arrived there by.
 * A pilot at a Y picks the branch for the turn ahead (Q's run: U forks into two branches onto
 * A, one built for each way along A). So after a fork, the turn onto the next item:
 * - takes its side from the heading at the fork, not at the branch's end, where the branch
 *   built for that way along the next taxiway meets it almost straight on. A side no branch turns
 *   from the fork may be said of a way straight ahead from it, by the turn at the branch's end (C6
 *   bends left 300 m before C, so C north-west is straight ahead from the fork, and a right at C);
 * - is no way on when sharper than CONNECTOR_MAX_TURN_DEG at the branch's end, if another branch
 *   turns that side more gently: this is the branch built for the other way. Where none does (D
 *   onto A), it's the only way round, and is taken up to FORK_MAX_TURN_DEG.
 */
interface Fork {
  node: NodeId;
  arrived: Edge;
}

/**
 * A said turn onto the next item that the first junction with it couldn't give (2.13). OSM often
 * draws one junction as several nodes (a fillet that starts before the intersection, a taxiway
 * that crosses at two offset nodes), so the side said can be a few metres on. The walk goes on
 * along the item, `m` metres so far, and turns at the first node within LOOK_AHEAD_M that offers
 * that side; otherwise the answer is `failure`, the first junction's own.
 */
interface Skipped {
  failure: Failed;
  m: number;
}

/**
 * The look-ahead after a junction `turned` couldn't take route item `j`. The failure it ends with,
 * if no later node completes the route, is the first junction's own (a side that isn't there), or a
 * later node's if that one did turn onto `j` and the route failed beyond it: that explains better.
 */
function lookOn(skipped: Skipped | null, turned: Failed, j: number, used: EdgeId[]): Skipped {
  if (skipped === null) return { failure: turned, m: 0 };
  const gotOnto = turned.progress > failed(j, used, '').progress;
  return gotOnto && turned.progress > skipped.failure.progress ? { ...skipped, failure: turned } : skipped;
}

/**
 * How far past the first junction with the next item another is looked for, at first (m). [Builder],
 * from KJFK: the 24 said sides a first node hid lay 5–59 m on (investigations/2.10-voice-play.md).
 */
export const LOOK_AHEAD_M = 60;

/**
 * The second look (`resolveVia`), used only for a route the first refuses or takes CLEARLY_SHORTER times
 * too far (m). It's for a fillet or side branch that leads off before the real junction and goes the wrong
 * way. From KJFK: 180 m reaches every such junction found, and up to 300 m gives the same audit
 * (runway-configs 1.6). Used as the first look, it broke trips that worked.
 */
export const LOOK_AHEAD_FAR_M = 200;

/**
 * When more than one way completes a route, the shortest is taken if every other is at least this
 * many times longer (Q, 2026-11-23: "shortest, if clearly shorter"). Else the route is ambiguous.
 * Lengths are of the part where the ways differ: the stretch they share at the end is dropped.
 */
export const CLEARLY_SHORTER = 3;

/** The one outcome of `outcomes` (all complete) that's clearly shorter than every other (`CLEARLY_SHORTER`), if there is one. */
function clearlyShorter(index: AirportIndex, outcomes: Outcome[]): Outcome | null {
  const paths: { outcome: Outcome; edges: Edge[] }[] = [];
  for (const outcome of outcomes) {
    if (outcome.kind !== 'done') return null; // ambiguous further on: nothing to measure
    paths.push({ outcome, edges: outcome.steps.map((s) => s.edge) });
  }
  // Drop the edges every way ends with.
  let common = 0;
  while (paths.every((p) => p.edges.length > common) && paths.every((p) => p.edges[p.edges.length - 1 - common]?.id === paths[0]?.edges[paths[0].edges.length - 1 - common]?.id)) common++;
  const lengths = paths.map((p) => ({ outcome: p.outcome, m: p.edges.slice(0, p.edges.length - common).reduce((sum, e) => sum + edgeLength(index, e), 0) }));
  lengths.sort((a, b) => a.m - b.m);
  const [shortest, ...rest] = lengths;
  return shortest && rest.every((r) => r.m >= CLEARLY_SHORTER * shortest.m) ? shortest.outcome : null;
}

/**
 * Combines the ways on from a node. If exactly one completes the route, it's that one (which
 * may itself be ambiguous further on). If several do, the shortest if clearly so
 * (`CLEARLY_SHORTER`), else the route is ambiguous here, the first
 * place the pilot would have to ask. If none does, the failure that got furthest (the first of
 * equals).
 */
function choose(index: AirportIndex, node: NodeId, taxiway: string, options: [Edge, Outcome][]): Outcome {
  const completing = options.filter(([, o]) => o.kind !== 'failed');
  const [only] = completing;
  if (only && completing.length === 1) return only[1];
  if (completing.length > 1) {
    const shorter = clearlyShorter(index, completing.map(([, o]) => o));
    if (shorter !== null) return shorter;
    return { kind: 'ambiguous', node, taxiway, edges: completing.map(([e]) => e.id) };
  }
  let best: Failed | null = null;
  for (const [, o] of options) {
    if (o.kind === 'failed' && (best === null || o.progress > best.progress)) best = o;
  }
  if (!best) throw new Error(`no ways on from "${node}" on taxiway ${taxiway}`);
  return best;
}

/** `item`: the route item being travelled, -1 before the first, `via.length` in the way in. */
function failed(item: number, used: EdgeId[], reason: string): Failed {
  return { kind: 'failed', reason, progress: (item + 1) * 1_000_000 + used.length };
}

/**
 * A direct turn within this of straight ahead (degrees) is straight on: neither left nor right.
 * [Builder], mine, from KJFK (investigations/route-retries-q-run.md): of the junctions where two
 * ways onto a taxiway turned the same side, the straighter way was always within 3° and the
 * other at least 18° off; 10 separates every one, a three-way DB junction (+1°, +18°) included.
 */
export const STRAIGHT_ON_DEG = 10;

/**
 * Which way `edge` turns off at `node`, for an aircraft that arrived along `arrived`: by the
 * last stretch of `arrived` into the node and the first stretch of `edge` out of it. null:
 * straight on (within STRAIGHT_ON_DEG) or straight back.
 */
function turnSide(index: AirportIndex, node: NodeId, arrived: Edge, edge: Edge): Turn | null {
  const relative = turnAngle(index, node, arrived, edge);
  const epsilon = 1e-6;
  if (Math.abs(relative) < STRAIGHT_ON_DEG || Math.abs(relative) > 180 - epsilon) return null;
  return relative > 0 ? 'right' : 'left';
}

/**
 * The turn at `node` from `arrived` onto `edge`, in degrees in [-180, 180): clockwise
 * (right) is positive. By the last stretch of `arrived` into the node and the first stretch of
 * `edge` out of it.
 */
function turnAngle(index: AirportIndex, node: NodeId, arrived: Edge, edge: Edge): number {
  return relativeDeg(headingInto(index, node, arrived), headingOutOf(index, node, edge));
}

/** The heading arriving at `node` along `edge`: its last stretch, degrees from north. */
function headingInto(index: AirportIndex, node: NodeId, edge: Edge): number {
  const inward = edgePolyline(index, edge);
  if (edge.to !== node) inward.reverse();
  const [a, b] = [inward.at(-2), inward.at(-1)];
  if (!a || !b) throw new Error(`edge "${edge.id}" has no length`);
  return bearing(a, b);
}

/** The heading leaving `node` along `edge`: its first stretch, degrees from north. */
function headingOutOf(index: AirportIndex, node: NodeId, edge: Edge): number {
  const outward = edgePolyline(index, edge);
  if (edge.from !== node) outward.reverse();
  const [c, d] = [outward[0], outward[1]];
  if (!c || !d) throw new Error(`edge "${edge.id}" has no length`);
  return bearing(c, d);
}

/** `to` relative to `from`, degrees in [-180, 180): clockwise (right) is positive. */
function relativeDeg(from: number, to: number): number {
  return ((((to - from) % 360) + 540) % 360) - 180;
}

/**
 * The side of a way onto the next item after a fork (`Fork`): from the heading arriving at the
 * fork to the heading leaving along the next taxiway. null: straight on (within
 * STRAIGHT_ON_DEG) or straight back.
 */
function forkSide(index: AirportIndex, fork: Fork, way: Way): Turn | null {
  const relative = relativeDeg(headingInto(index, fork.node, fork.arrived), headingOutOf(index, way.node, way.onto));
  if (Math.abs(relative) < STRAIGHT_ON_DEG || Math.abs(relative) > 180 - 1e-6) return null;
  return relative > 0 ? 'right' : 'left';
}

/** Degrees clockwise from north (the local frame's +y), from `a` toward `b`. */
function bearing(a: Point, b: Point): number {
  return (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI;
}

/** The taxiway edges named `name` at `node`, other than `arrived` and edges already used. */
function taxiwayEdgesAt(index: AirportIndex, node: NodeId, name: string, arrived: Edge | null, used: EdgeId[]): Edge[] {
  return edgesAt(index, node).filter(
    (e) => e.kind === 'taxiway' && e.name === name && e.id !== arrived?.id && !used.includes(e.id),
  );
}

/**
 * One way on from `node` along `edge`, as an option for `choose`: the rest of the route from
 * the far end (`then`, given that node and the edges used so far), or, if the edge is closed,
 * a failure naming the closure. `item` is the route item being travelled (-1 before the first).
 */
function travel(
  index: AirportIndex,
  node: NodeId,
  edge: Edge,
  used: EdgeId[],
  item: number,
  then: (to: NodeId, used: EdgeId[]) => Outcome,
): [Edge, Outcome] {
  if (edge.closed) return [edge, failed(item, used, closedReason(index, node, edge, edge.closed))];
  const to = otherEnd(edge, node);
  return [edge, prefix({ edge, to }, then(to, [...used, edge.id]))];
}

function closedReason(index: AirportIndex, node: NodeId, edge: Edge, closure: Closure): string {
  const what = edge.name === undefined ? 'the taxiway' : `taxiway ${edge.name}`;
  return `${what} is closed between ${junctionName(index, node)} and ${junctionName(index, otherEnd(edge, node))} (${closure.reason})`;
}

function prefix(step: Step, outcome: Outcome): Outcome {
  return outcome.kind === 'done' ? { ...outcome, steps: [step, ...outcome.steps] } : outcome;
}

// ---------------------------------------------------------------------------------------------
// The destination's own way in

type WayIn =
  /** `inUse`: the lines the configuration lists, named in a reason that misses them all; null where it lists none. */
  | { kind: 'runway'; describe: string; runwayEnd: RunwayEndDesignator; lines: LineWay[]; inUse: string | null }
  /** `entrances`: every entrance serving the terminal, named in a reason that misses them all. */
  | { kind: 'ramp'; describe: string; terminal: TerminalId; handoffs: RampHandoff[]; entrances: string }
  | { kind: 'holding'; describe: string; destination: HoldingDestination; areas: HoldingArea[] }
  | { kind: 'hangar'; describe: string; hangars: Hangar[] }
  /** A clearance limit (3D.4). `runway`: the target runway's id, for a runway target. */
  | { kind: 'limit'; describe: string; target: HoldShortTarget; runway: RunwayId | null };

/** A departure line walked in queue order, back to front: `steps[i]` leaves `nodes[i]`. */
interface LineWay {
  line: DepartureLine;
  nodes: NodeId[];
  steps: Step[];
  /** Its front hold line's edge toward the runway: arriving along it, an aircraft faces away. */
  towardEdge: EdgeId;
}

/** Orders a departure line's nodes from its back to its front hold. Throws on broken data (validate first). */
function lineWay(index: AirportIndex, line: DepartureLine): LineWay {
  const hold = index.airport.holdShorts.find((h) => h.id === line.holdShort);
  if (!hold) throw new Error(`departure line "${line.id}" refers to unknown hold-short "${line.holdShort}"`);
  const nodes = [hold.node];
  const steps: Step[] = [];
  let ahead = hold.node;
  for (const id of [...line.edges].reverse()) {
    const edge = index.edges.get(id);
    if (!edge) throw new Error(`departure line "${line.id}" refers to unknown edge "${id}"`);
    const behind = otherEnd(edge, ahead);
    nodes.unshift(behind);
    steps.unshift({ edge, to: ahead });
    ahead = behind;
  }
  return { line, nodes, steps, towardEdge: hold.towardEdge };
}

/** A departure line as a player says it: the taxiway at its front. */
function lineName(line: LineWay): string {
  return line.steps.findLast((s) => s.edge.name !== undefined)?.edge.name ?? 'an unnamed taxiway';
}

/** What a route that leads to none of a destination's ways in could have taken, " (T7's ramp entrances: A1, VA)"; '' where that isn't said. */
function missedAll(wayIn: WayIn): string {
  if (wayIn.kind === 'ramp') return ` (${wayIn.entrances})`;
  return wayIn.kind === 'runway' && wayIn.inUse !== null ? ` (${wayIn.inUse})` : '';
}

function resolveWayIn(index: AirportIndex, taxi: Taxi, start: RouteStart): WayIn | RouteUnable {
  const to = taxi.to;
  switch (to.kind) {
    case 'runway': {
      if (!index.runwayEnds.has(to.name)) return { type: 'unable', reason: `no runway ${to.name} at ${index.airport.id}` };
      const lines = index.airport.departureLines.filter((l) => l.runwayEnd === to.name).map((l) => lineWay(index, l));
      if (lines.length === 0) return { type: 'unable', reason: `runway ${to.name} has no departure line at ${index.airport.id}` };
      const configuration = index.airport.configurations.find((c) => c.id === configurationIdOf(index.airport));
      const listed = configuration?.runways.some((u) => u.end === to.name && u.departureLines !== undefined) === true;
      const inUse = listed ? `${to.name}'s departure lines in use: ${[...new Set(lines.map(lineName))].join(', ')}` : null;
      return { kind: 'runway', describe: `runway ${to.name}'s departure line`, runwayEnd: to.name, lines, inUse };
    }
    case 'ramp': {
      const name = to.name ?? start.terminal;
      if (name === null) return { type: 'unable', reason: "taxi to the ramp: no terminal named, and the aircraft's is unknown" };
      // A ramp is named by its terminal's id, the short spoken form ("T4"), not its display name
      // ("Terminal 4"). Command names are uppercase, so case is ignored.
      const terminal = index.airport.terminals.find((t) => t.id.toUpperCase() === name.toUpperCase());
      if (!terminal) return { type: 'unable', reason: `no terminal ${name} at ${index.airport.id}` };
      // Any ramp handoff serving the terminal takes arrivals, whatever its `use` (Q, 2026-11-16:
      // "they all need to be accessible by all"); resolveRoute tries the arrival-marked ones first.
      const handoffs = index.airport.rampHandoffs.filter((h) => h.terminals === undefined || h.terminals.includes(terminal.id));
      if (handoffs.length === 0) return { type: 'unable', reason: `no ramp entrance serves ${terminal.id} at ${index.airport.id}` };
      const entrances = `${terminal.id}'s ramp entrances: ${[...new Set(handoffs.map((h) => h.name))].sort().join(', ')}`;
      return { kind: 'ramp', describe: `a ramp entrance for ${terminal.id}`, terminal: terminal.id, handoffs, entrances };
    }
    case 'pad':
    case 'penalty-box':
    case 'hardstand': {
      const kind = HOLDING_KIND[to.kind];
      const name = to.name;
      // A name matches the area's id, name or a spoken name ("Quebec box"). Command names are
      // uppercase and ids free-form ("padNorth"), so case is ignored.
      const areas = index.airport.holdingAreas.filter(
        (a) => a.kind === kind && (name === null || holdingAreaNames(a).includes(name.toLowerCase())),
      );
      const what = HOLDING_WHAT[to.kind];
      if (areas.length === 0) {
        const reason = name === null ? `${index.airport.id} has no ${what}` : `no ${what} ${name} at ${index.airport.id}`;
        return { type: 'unable', reason };
      }
      const describe = name !== null ? `${what} ${name}` : to.kind === 'pad' ? 'a pad' : `the ${what}`;
      return { kind: 'holding', describe, destination: to.kind, areas };
    }
    case 'hangar': {
      const all = index.airport.hangars;
      if (to.name === null) {
        // "The company hangar": the one belonging to the aircraft's airline.
        const airline = start.airline ?? null;
        if (airline === null) return { type: 'unable', reason: "taxi to the company hangar: the aircraft's airline is unknown" };
        const hangars = all.filter((h) => h.airlines.some((a) => a.toUpperCase() === airline.toUpperCase()));
        if (hangars.length === 0) return { type: 'unable', reason: `no company hangar for ${airline} at ${index.airport.id}` };
        return { kind: 'hangar', describe: `the ${airline} hangar`, hangars };
      }
      // A name matches the hangar's id, name or one of its airlines, ignoring case.
      const name = to.name.toLowerCase();
      const hangars = all.filter((h) => [h.id, h.name, ...h.airlines].some((n) => n.toLowerCase() === name));
      if (hangars.length === 0) return { type: 'unable', reason: `no hangar ${to.name} at ${index.airport.id}` };
      return { kind: 'hangar', describe: `hangar ${to.name}`, hangars };
    }
    case 'limit': {
      const problem = checkTargets(index, [to.target]);
      if (problem !== null) return { type: 'unable', reason: problem };
      const target = { ...to.target };
      if (target.kind === 'taxiway') return { kind: 'limit', describe: `taxiway ${target.name}`, target, runway: null };
      const runway = index.runwayEnds.get(target.name)?.runway;
      if (!runway) throw new Error(`checkTargets passed unknown runway "${target.name}"`);
      return { kind: 'limit', describe: `runway ${target.name}`, target, runway: runway.id };
    }
  }
}

/**
 * Enters the destination's way in at `node`, if it starts here. null: it doesn't start here.
 * A failure: it starts here but is closed.
 */
function tryWayIn(ctx: Context, node: NodeId, arrived: Edge | null, used: EdgeId[]): Outcome | null {
  const wayIn = ctx.wayIn;
  if (wayIn.kind === 'limit') return reachesLimit(ctx, wayIn, node, arrived, used);
  if (wayIn.kind === 'runway') {
    // Several lines may touch this junction (KJFK's 22R: E's queue passes where C's and FB's start).
    // One that goes on along the last taxiway named comes first (runway-configs 2.3, Q); else file order.
    const last = ctx.via.at(-1)?.taxiway;
    const onLast = ({ nodes, steps }: LineWay) => steps[nodes.indexOf(node)]?.edge.name === last;
    const lines = [...wayIn.lines.filter(onLast), ...wayIn.lines.filter((l) => !onLast(l))];
    for (const { line, nodes, steps: lineSteps, towardEdge } of lines) {
      const j = nodes.indexOf(node);
      if (j < 0) continue;
      const steps = lineSteps.slice(j);
      // Joining here would mean reversing along the line.
      if (steps[0] && steps[0].edge.id === arrived?.id) continue;
      // Nor at its front from the runway side, facing away (3B.10; playtest B: from KJFK's Zulu pad,
      // across 31L, it turned on the spot to line up).
      if (steps.length === 0 && arrived?.id === towardEdge) continue;
      const closed = steps.find((s) => s.edge.closed);
      if (closed?.edge.closed) {
        return failed(ctx.via.length, used, closedReason(ctx.index, otherEnd(closed.edge, closed.to), closed.edge, closed.edge.closed));
      }
      const destination = { kind: 'runway' as const, runwayEnd: wayIn.runwayEnd, departureLine: line.id, holdShort: line.holdShort };
      return { kind: 'done', steps, destination };
    }
    return null;
  }
  if (wayIn.kind === 'hangar') {
    const handoffs = new Set(ctx.index.airport.rampHandoffs.map((h) => h.node));
    const hangarOf = (n: NodeId) => wayIn.hangars.find((h) => h.spots.includes(n));
    // Unnamed taxiway edges, or ramp lanes that don't pass a ramp handoff (the ramp's own area).
    const ok = (e: Edge) =>
      (e.kind === 'taxiway' && e.name === undefined) || (e.kind === 'rampLane' && !handoffs.has(e.from) && !handoffs.has(e.to));
    const found = leadIn(ctx.index, node, arrived, used, ok, (n) => hangarOf(n) !== undefined, offRouteNetwork(ctx.index));
    if (found === null) return null;
    if (found.kind === 'closed') return failed(ctx.via.length, used, found.reason);
    const spot = found.steps.at(-1)?.to ?? node;
    const hangar = hangarOf(spot);
    if (!hangar) throw new Error(`lead-in ended off a hangar spot, at "${spot}"`);
    return { kind: 'done', steps: found.steps, destination: { kind: 'hangar', hangar: hangar.id, spot } };
  }
  if (wayIn.kind === 'holding') {
    const areaOf = (n: NodeId) => wayIn.areas.find((a) => a.spots.includes(n));
    const found = leadIn(
      ctx.index,
      node,
      arrived,
      used,
      (e) => e.kind === 'taxiway' && e.name === undefined,
      (n) => areaOf(n) !== undefined,
      offRouteNetwork(ctx.index),
    );
    if (found === null) return null;
    if (found.kind === 'closed') return failed(ctx.via.length, used, found.reason);
    // With no steps, the aircraft is on a spot already.
    const spot = found.steps.at(-1)?.to ?? node;
    const area = areaOf(spot);
    if (!area) throw new Error(`lead-in ended off a spot, at "${spot}"`);
    return { kind: 'done', steps: found.steps, destination: { kind: wayIn.destination, holdingArea: area.id, spot } };
  }
  let closed: string | null = null;
  for (const handoff of wayIn.handoffs) {
    const found = leadIn(ctx.index, node, arrived, used, (e) => e.kind === 'taxiway' && e.name === handoff.name, (n) => n === handoff.node, () => true);
    if (found?.kind === 'open') {
      return { kind: 'done', steps: found.steps, destination: { kind: 'ramp', terminal: wayIn.terminal, rampHandoff: handoff.id } };
    }
    if (found?.kind === 'closed') closed ??= found.reason;
  }
  return closed === null ? null : failed(ctx.via.length, used, closed);
}

/**
 * A clearance limit ends the walk at `node` when the aircraft got here along the last route item
 * (at least one step of it: never where it turned onto it, nor where it started) and, for a
 * taxiway, that taxiway meets it here; for a runway, one of that runway's hold lines here faces
 * onto it. Ends the path with no steps of its own: it stops short of `node` (buildPath).
 */
function reachesLimit(ctx: Context, wayIn: Extract<WayIn, { kind: 'limit' }>, node: NodeId, arrived: Edge | null, used: EdgeId[]): Outcome | null {
  const last = ctx.via.at(-1);
  if (used.length === 0 || !last || arrived?.name !== last.taxiway) return null;
  const { target, runway } = wayIn;
  if (runway === null) {
    const meets = edgesAt(ctx.index, node).some((e) => e.kind !== 'runway' && e.name === target.name);
    return meets ? { kind: 'done', steps: [], destination: { kind: 'limit', target, runwayHold: null, splitAt: null } } : null;
  }
  const line = ctx.index.airport.holdShorts.find(
    (h) => h.node === node && h.kind === 'runway' && h.runways.includes(runway) && h.towardEdge !== arrived.id,
  );
  return line ? { kind: 'done', steps: [], destination: { kind: 'limit', target, runwayHold: line.id, splitAt: null } } : null;
}

type LeadIn = { kind: 'open'; steps: Step[] } | { kind: 'closed'; reason: string };

/**
 * A lead-in may pass only nodes off the route network: no named taxiway and no runway there.
 * Otherwise a holding area's or hangar's unnamed lead-in could hop across connectors and other
 * taxiways, and the aircraft would be finding its own way.
 */
function offRouteNetwork(index: AirportIndex): (node: NodeId) => boolean {
  return (node) => !edgesAt(index, node).some((e) => e.kind === 'runway' || (e.kind === 'taxiway' && e.name !== undefined));
}

/**
 * The shortest way from `start` to a goal node over the edges that pass `edgeOk`, through
 * nodes (after `start`) that pass `passable`. null: there is none. `closed`: there is one, but
 * only through a closed edge, which the reason names.
 */
function leadIn(
  index: AirportIndex,
  start: NodeId,
  arrived: Edge | null,
  used: EdgeId[],
  edgeOk: (edge: Edge) => boolean,
  isGoal: (node: NodeId) => boolean,
  passable: (node: NodeId) => boolean,
): LeadIn | null {
  const open = shortestWay(index, start, arrived, used, (e) => !e.closed && edgeOk(e), isGoal, passable);
  if (open) return { kind: 'open', steps: open };
  const any = shortestWay(index, start, arrived, used, edgeOk, isGoal, passable);
  if (!any) return null;
  let from = start;
  for (const step of any) {
    if (step.edge.closed) return { kind: 'closed', reason: closedReason(index, from, step.edge, step.edge.closed) };
    from = step.to;
  }
  throw new Error(`a way from "${start}" was found only with closed edges allowed, but has none`);
}

/**
 * Dijkstra by length over (node, edge arrived along), so it never reverses onto the edge just
 * travelled, and never reuses `used`. Ways in are a few edges long, so a linear scan for the
 * nearest label is enough. Ties go to the label queued first, which keeps it deterministic.
 */
/**
 * The length of the shortest open way from `start` to a node `isGoal` accepts, over edges `edgeOk`
 * accepts, meters; null: there's none. For an estimate, not a route (3B.1's expected taxi-out,
 * release.ts): it's shortestWay's search, with no route to follow.
 */
export function shortestWayM(index: AirportIndex, start: NodeId, edgeOk: (edge: Edge) => boolean, isGoal: (node: NodeId) => boolean): number | null {
  const steps = shortestWay(index, start, null, [], (e) => !e.closed && edgeOk(e), isGoal, () => true);
  return steps === null ? null : steps.reduce((m, step) => m + edgeLength(index, step.edge), 0);
}

function shortestWay(
  index: AirportIndex,
  start: NodeId,
  arrived: Edge | null,
  used: EdgeId[],
  edgeOk: (edge: Edge) => boolean,
  isGoal: (node: NodeId) => boolean,
  passable: (node: NodeId) => boolean,
): Step[] | null {
  interface Label {
    node: NodeId;
    via: Edge | null;
    dist: number;
    steps: Step[];
  }
  const queue: Label[] = [{ node: start, via: arrived, dist: 0, steps: [] }];
  const settled = new Set<string>();
  while (queue.length > 0) {
    const label = queue.reduce((a, b) => (b.dist < a.dist ? b : a));
    queue.splice(queue.indexOf(label), 1);
    const key = `${label.node}|${label.via?.id ?? ''}`;
    if (settled.has(key)) continue;
    settled.add(key);
    if (isGoal(label.node)) return label.steps;
    if (label.node !== start && !passable(label.node)) continue;
    for (const edge of edgesAt(index, label.node)) {
      if (edge.id === label.via?.id || used.includes(edge.id) || !edgeOk(edge)) continue;
      if (label.steps.some((s) => s.edge.id === edge.id)) continue;
      const to = otherEnd(edge, label.node);
      queue.push({ node: to, via: edge, dist: label.dist + edgeLength(index, edge), steps: [...label.steps, { edge, to }] });
    }
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// The result

function buildPath(
  index: AirportIndex,
  startNode: NodeId,
  done: Extract<Outcome, { kind: 'done' }>,
  targets: HoldShortTarget[],
): RoutePath | RouteUnable {
  const nodes = [startNode, ...done.steps.map((s) => s.to)];
  const edges = done.steps.map((s) => s.edge.id);
  const lengthM = done.steps.reduce((sum, s) => sum + edgeLength(index, s.edge), 0);
  const holdShorts: PassedHoldShort[] = [];
  edges.forEach((edge, i) => {
    for (const h of index.airport.holdShorts) {
      if (h.node === nodes[i] && h.towardEdge === edge) holdShorts.push({ id: h.id, kind: h.kind, runways: h.runways, index: i });
    }
  });
  const lineAt = (i: number) => holdShorts.find((h) => h.index === i)?.id ?? null;

  const clearanceHolds: ClearanceHold[] = [];
  for (const target of targets) {
    if (target.kind === 'runway') {
      const runway = index.runwayEnds.get(target.name)?.runway;
      if (!runway) throw new Error(`checkTargets passed unknown runway "${target.name}"`);
      const at: HoldPoint[] = holdShorts
        .filter((h) => h.kind === 'runway' && h.runways.includes(runway.id))
        .map((h) => ({ index: h.index, aheadM: 0, holdShort: h.id }));
      // A taxi to a runway ends at its departure line's front hold, facing the runway.
      if (done.destination.kind === 'runway') {
        const frontId = done.destination.holdShort;
        const front = index.airport.holdShorts.find((h) => h.id === frontId);
        if (front?.runways.includes(runway.id)) at.push({ index: nodes.length - 1, aheadM: 0, holdShort: front.id });
      }
      if (at.length === 0) {
        return { type: 'unable', reason: `hold short of runway ${target.name}: the route doesn't cross runway ${runway.id}` };
      }
      clearanceHolds.push({ target, at });
      continue;
    }
    // The first node on the taxiway that the path reaches from off it: entering or crossing.
    const name = target.name;
    const i = firstMeeting(index, nodes, done.steps, name);
    if (i < 0) return { type: 'unable', reason: `hold short of ${name}: the route never meets taxiway ${name}` };
    clearanceHolds.push({ target, at: [taxiwayHoldPoint(index, done.steps, i, lineAt)] });
  }
  const reached = done.destination;
  if (reached.kind !== 'limit') return { type: 'path', nodes, edges, lengthM, holdShorts, clearanceHolds, destination: reached };
  const { target } = reached;
  const last = nodes.length - 1;
  // It ends at the first junction with the target on the last route item; one before that, on
  // an earlier item, would leave the rest of the route never flown.
  const met = target.kind === 'taxiway' ? firstMeeting(index, nodes, done.steps, target.name) : firstRunwayHold(index, holdShorts, target.name);
  if (met >= 0 && met < last) {
    const on = namedBefore(done.steps, met) ?? 'the way out';
    const then = namedBefore(done.steps, last) ?? '?';
    return { type: 'unable', reason: `hold short of ${describeLimit(target)}: the route meets ${describeLimit(target)} on ${on}, before ${then}` };
  }
  // On a departure line's front hold line, facing the runway, it's where tower takes over: a taxi to
  // that runway (3B.9; playtest B, `AIC2941 taxi via G Z hs 13R`: tower never took it).
  const line = reached.runwayHold === null ? undefined : index.airport.departureLines.find((l) => l.holdShort === reached.runwayHold && departsFrom(index.airport, l.runwayEnd));
  if (line) return { type: 'path', nodes, edges, lengthM, holdShorts, clearanceHolds, destination: { kind: 'runway', runwayEnd: line.runwayEnd, departureLine: line.id, holdShort: line.holdShort } };
  const stop: HoldPoint =
    reached.runwayHold !== null
      ? { index: last, aheadM: 0, holdShort: reached.runwayHold }
      : reached.splitAt !== null
        ? { index: nodes.lastIndexOf(reached.splitAt), aheadM: 0, holdShort: null }
        : taxiwayHoldPoint(index, done.steps, last, lineAt);
  return { type: 'path', nodes, edges, lengthM, holdShorts, clearanceHolds, destination: { kind: 'limit', target, stop } };
}

/** The first path node, after the start, where the path meets taxiway `name` from off it, or -1. */
function firstMeeting(index: AirportIndex, nodes: NodeId[], steps: Step[], name: string): number {
  return nodes.findIndex((n, k) => k > 0 && steps[k - 1]?.edge.name !== name && edgesAt(index, n).some((e) => e.kind !== 'runway' && e.name === name));
}

/** The index of the first `runway` hold line the path passes protecting runway end `end`'s runway, or -1. */
function firstRunwayHold(index: AirportIndex, holdShorts: PassedHoldShort[], end: string): number {
  const runway = index.runwayEnds.get(end)?.runway;
  if (!runway) throw new Error(`checkTargets passed unknown runway "${end}"`);
  return holdShorts.find((h) => h.kind === 'runway' && h.runways.includes(runway.id))?.index ?? -1;
}

/** The name of the last named edge the path took to reach path node `k`, if any. */
function namedBefore(steps: Step[], k: number): string | null {
  return steps.slice(0, k).findLast((s) => s.edge.name !== undefined)?.edge.name ?? null;
}

function describeLimit(target: HoldShortTarget): string {
  return target.kind === 'runway' ? `runway ${target.name}` : target.name;
}

/**
 * Where holding short of the junction at path node `j` stops (3D.4): on the airport's hold line
 * at the node before it, if it has one; otherwise HOLD_SHORT_SETBACK_M before the junction on
 * the edge in, or at the node before if that edge is shorter. Never further back than that node,
 * so it can't reach back past an earlier junction, a hold line or a runway.
 */
function taxiwayHoldPoint(index: AirportIndex, steps: Step[], j: number, lineAt: (i: number) => HoldShortId | null): HoldPoint {
  const line = lineAt(j - 1);
  if (line !== null) return { index: j - 1, aheadM: 0, holdShort: line };
  const edge = steps[j - 1]?.edge;
  if (!edge) throw new Error(`taxiwayHoldPoint: no step into path node ${j}`);
  return { index: j - 1, aheadM: Math.max(0, edgeLength(index, edge) - HOLD_SHORT_SETBACK_M), holdShort: null };
}
