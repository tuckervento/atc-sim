// The junction audit (runway-configs 1.1): every turn from one named taxiway onto another that an
// aircraft could drive, said to the sim's own resolver (route.ts) as a player would type it, and what
// came back. It judges the router and the map data together; it fixes nothing.
//
// - A turn: from taxiway X, at a node, onto taxiway Y, directly or through at most CONNECTOR_MAX_M of
//   unnamed taxiway, touching no runway. One with a bend sharper than TURN_MAX_DEG isn't a real turn.
// - Each turn is asked from two starts: at its node, and from up to RUN_UP_M back along X. The second
//   matters: the router turns at the first place X meets Y, so a fillet before the junction can take
//   the turn (B to G at B/G, from the north-east).
// - Each start is asked for up to ENDS_TRIED real endpoints ahead on Y, nearest first: a taxiway or a
//   runway to hold short of, or a ramp entrance. An endpoint the aircraft passes on its way to the turn
//   is left out: the router is right to refuse it. A turn with no endpoint is asked to stop at a marker
//   taxiway added just past it, in a copy of the airport.
// - It works when the route gets there in no more than the turn's own distance plus SLACK_M. Taking
//   another turn of the same junction there is fine, and counted (`byAnotherTurn`).
// - A turn's class is its worst answer.
// - Taxiways that meet only along a third named one (B and Z, by F) aren't turns. The router refuses
//   them and names the third (Q, 2026-11-23, P.6); `joinedPairs` lists them.
//
// And every trip in a runway configuration (`auditTrips`): each ramp entrance and lane to each
// departure line in use, and each arrival exit to each terminal entrance, by the test bot's route
// finder (routes.ts) without its one-way flows, since the player needn't keep them.

import { edgeLength, edgePolyline, edgesAt, indexAirport, junctionName, otherEnd, withConfiguration, type AirportIndex } from '../../airport/graph.ts';
import type { Airport, Edge, EdgeId, Node, NodeId, RunwayExit } from '../../airport/types.ts';
import type { Taxi } from '../commands.ts';
import { CONNECTOR_MAX_M, resolveRoute, shortestWayM, type RouteResult, type RouteStart } from '../route.ts';
import { addAircraft, createSim, drainEvents, step } from '../sim.ts';
import { parseTerse } from '../terse.ts';
import { configuredExits } from './flows.ts';
import { explainRoute, findRoute, routeStart, type RouteGoal } from './routes.ts';

/**
 * A bend sharper than this isn't a real turn (degrees). Tower's own limit for a turn off a runway
 * (tower.ts WALK_MAX_TURN_DEG). KJFK's bends have no gap to put it in: H/Z is 114°, C/V 119.9°.
 */
export const TURN_MAX_DEG = 120;
/** How far back along X a turn is also tried from, meters: past the router's 60 m look-ahead, whatever is before it. */
export const RUN_UP_M = 300;
/** Endpoints asked for per start, nearest first. */
export const ENDS_TRIED = 4;
/** How far along Y endpoints are looked for, meters. */
const AHEAD_M = 3000;
/** How much longer than the turn's own way still counts as taking it, meters: another fillet of the junction. */
export const SLACK_M = 150;
/** Unnamed edges in a row, at most. */
const MAX_UNNAMED = 6;

/** Worst last. `asks`: the pilot asks which way, and no side said settles it. */
export const TURN_CLASSES = ['plain', 'side', 'long', 'asks', 'refused'] as const;
export type AskedClass = (typeof TURN_CLASSES)[number];
export type TurnClass = AskedClass | 'not-real';

export interface DrivableTurn {
  from: string;
  to: string;
  /** Where it leaves X, and the X edge it arrived along. */
  node: NodeId;
  arrivedVia: EdgeId;
  /** The unnamed edges between, in order; empty for a direct turn. */
  via: EdgeId[];
  /** Y's first edge, and the node it starts from. */
  onto: EdgeId;
  ontoFrom: NodeId;
  /** The length of `via`, meters. */
  viaM: number;
  /** Each bend, degrees, right positive. */
  bends: number[];
}

/** One clearance put to the router. */
export interface Ask {
  start: RouteStart;
  /** How far back along X it started, meters: 0 at the turn's node. */
  backM: number;
  /** As typed, after the callsign; ending in "…" where `typable` is false. */
  command: string;
  /** False when it was asked to stop just past the turn, at the marker: nothing ahead on Y can be named. */
  typable: boolean;
  /** The way through this turn, meters. */
  intendedM: number;
  /** The edges from the start through the turn onto Y. */
  intended: EdgeId[];
  answer: string;
  /** The route's length, if there was one. */
  actualM: number | null;
  class: AskedClass;
  /** The turn that works when none said doesn't (class `side`). */
  side: 'L' | 'R' | null;
  /** It got there in good time, by another turn. */
  byAnotherTurn: boolean;
}

export interface AuditedTurn {
  turn: DrivableTurn;
  /** Stable while the map data is: the taxiways, and the edges of the turn. */
  key: string;
  class: TurnClass;
  asks: Ask[];
  /** The ask that set the class: the first of the worst. null for `not-real`. */
  worst: Ask | null;
}

/** Every turn at the airport, in file order, each with its class. */
export function auditTurns(index: AirportIndex): AuditedTurn[] {
  return drivableTurns(index).map((turn) => {
    const key = `${turn.from}>${turn.to}|${[turn.arrivedVia, ...turn.via, turn.onto].join('|')}`;
    if (turn.bends.some((b) => Math.abs(b) > TURN_MAX_DEG)) return { turn, key, class: 'not-real', asks: [], worst: null };
    const asks = asksFor(index, turn);
    let worst: Ask | null = null;
    for (const ask of asks) if (worst === null || TURN_CLASSES.indexOf(ask.class) > TURN_CLASSES.indexOf(worst.class)) worst = ask;
    if (worst === null) throw new Error(`${key}: nothing was asked`);
    return { turn, key, class: worst.class, asks, worst };
  });
}

/** Every turn, hairpins included: the bends decide which are real. */
export function drivableTurns(index: AirportIndex): DrivableTurn[] {
  const found: DrivableTurn[] = [];
  for (const node of index.nodes.keys()) {
    if (onRunway(index, node)) continue;
    for (const arrived of openTaxiway(index, node)) {
      if (arrived.name === undefined) continue;
      const from = arrived.name;
      const walk = (at: NodeId, last: Edge, via: Edge[], viaM: number, bends: number[]): void => {
        for (const edge of openTaxiway(index, at)) {
          if (edge.id === last.id || via.includes(edge)) continue;
          const turned = [...bends, bendDeg(index, last, at, edge)];
          if (edge.name !== undefined) {
            if (edge.name !== from) found.push({ from, to: edge.name, node, arrivedVia: arrived.id, via: via.map((e) => e.id), onto: edge.id, ontoFrom: at, viaM, bends: turned });
            continue;
          }
          const to = otherEnd(edge, at);
          const total = viaM + edgeLength(index, edge);
          if (total <= CONNECTOR_MAX_M && via.length < MAX_UNNAMED && !onRunway(index, to)) walk(to, edge, [...via, edge], total, turned);
        }
      };
      walk(node, arrived, [], 0, []);
    }
  }
  return found;
}

export interface JoinedPair {
  from: string;
  to: string;
  /** The one other taxiway that joins them. */
  by: string;
  answer: string;
}

/** Whether the router refuses `from` then `to` because they don't meet, naming the one other taxiway that joins them. */
export function joinedBy(index: AirportIndex, from: string, to: string): JoinedPair | null {
  const edge = index.airport.edges.find((e) => e.kind === 'taxiway' && e.name === from);
  if (!edge) throw new Error(`no taxiway ${from}`);
  const result = resolveRoute(index, taxiOf(`taxi via ${token(from)} ${token(to)} hs ${token(from)}`), { node: edge.to, arrivedVia: edge.id, terminal: null });
  if (result.type !== 'unable') return null;
  const by = /^taxiways \S+ and \S+ don't meet: (\S+) joins them/.exec(result.reason)?.[1];
  return by === undefined ? null : { from, to, by, answer: result.reason };
}

/** Every such pair. Slow (about 7 s at KJFK: the router looks for a joiner for each pair), so for the tool, not a test. */
export function joinedPairs(index: AirportIndex): JoinedPair[] {
  const meets = new Map<string, Set<string>>();
  for (const node of index.nodes.keys()) {
    const names = new Set(edgesAt(index, node).flatMap((e) => (e.kind === 'taxiway' && e.name !== undefined ? [e.name] : [])));
    for (const a of names) {
      const near = meets.get(a) ?? new Set<string>();
      meets.set(a, near);
      for (const b of names) if (a !== b) near.add(b);
    }
  }
  const pairs: JoinedPair[] = [];
  for (const [from, near] of meets) {
    for (const to of meets.keys()) {
      // Only pairs some third taxiway meets both of: no other pair has a joiner.
      if (to === from || near.has(to) || ![...near].some((by) => meets.get(by)?.has(to))) continue;
      const pair = joinedBy(index, from, to);
      if (pair !== null) pairs.push(pair);
    }
  }
  return pairs;
}

// ---------------------------------------------------------------------------------------------

interface Endpoint {
  /** The clearance with `@` where the turn goes: "taxi via B @G hs A". */
  command: string;
  /** From the start of Y's first edge, meters. */
  alongM: number;
  typable: boolean;
}

interface RunUp {
  start: RouteStart;
  backM: number;
  /** X's edges from the start to the turn's node, in order. */
  edges: EdgeId[];
}

function asksFor(index: AirportIndex, turn: DrivableTurn): Ask[] {
  const atNode: RunUp = { start: { node: turn.node, arrivedVia: turn.arrivedVia, terminal: null }, backM: 0, edges: [] };
  const back = runUp(index, turn);
  return [atNode, ...(back === null ? [] : [back])].flatMap((from) => {
    const ends = endpointsAhead(index, turn, from).slice(0, ENDS_TRIED);
    if (ends.length > 0) return ends.map((end) => ask(index, turn, from, end));
    const marked = withMarker(index, otherEnd(edgeOf(index, turn.onto), turn.ontoFrom));
    const alongM = edgeLength(index, edgeOf(index, turn.onto));
    return [ask(marked, turn, from, { command: `taxi via ${token(turn.from)} @${token(turn.to)} hs ${MARKER}`, alongM, typable: false })];
  });
}

function ask(index: AirportIndex, turn: DrivableTurn, from: RunUp, end: Endpoint): Ask {
  const intendedM = from.backM + turn.viaM + end.alongM;
  const intended = [...from.edges, ...turn.via, turn.onto];
  const say = (side: '' | 'L:' | 'R:') => resolveRoute(index, taxiOf(end.command.replace('@', side)), from.start);
  const arrives = (r: RouteResult) => r.type === 'path' && r.lengthM <= intendedM + SLACK_M;
  const plain = say('');
  const side = arrives(plain) ? null : arrives(say('L:')) ? 'L' : arrives(say('R:')) ? 'R' : null;
  return {
    start: from.start,
    backM: from.backM,
    command: withoutMarker(end.command.replace('@', '')),
    typable: end.typable,
    intendedM,
    intended,
    answer: withoutMarker(answerText(index, plain)),
    actualM: plain.type === 'path' ? plain.lengthM : null,
    class: arrives(plain) ? 'plain' : side !== null ? 'side' : plain.type === 'path' ? 'long' : plain.type === 'ambiguous' ? 'asks' : 'refused',
    side,
    byAnotherTurn: plain.type === 'path' && arrives(plain) && !intended.every((e, i) => plain.edges[i] === e),
  };
}

/** What the router answered, in words. */
export function answerText(index: AirportIndex, result: RouteResult): string {
  if (result.type === 'unable') return `unable: ${result.reason}`;
  if (result.type === 'ambiguous') return `which way on ${result.taxiway} at ${junctionName(index, result.node)}?`;
  return `goes, ${Math.round(result.lengthM)} m`;
}

/**
 * A start up to RUN_UP_M back along X from the turn, going as straight as X does; it stops where X
 * ends or meets a runway. null when X has no edge before the one the turn arrives along.
 */
function runUp(index: AirportIndex, turn: DrivableTurn): RunUp | null {
  let edge = edgeOf(index, turn.arrivedVia);
  let at = otherEnd(edge, turn.node);
  const edges = [edge];
  let backM = 0;
  while (backM < RUN_UP_M && !onRunway(index, at)) {
    let before: { edge: Edge; bend: number } | null = null;
    for (const e of openTaxiway(index, at)) {
      if (e.name !== turn.from || edges.includes(e) || onRunway(index, otherEnd(e, at))) continue;
      const bend = Math.abs(bendDeg(index, e, at, edge));
      if (bend <= TURN_MAX_DEG && (before === null || bend < before.bend)) before = { edge: e, bend };
    }
    if (before === null) break;
    backM += edgeLength(index, edge);
    edge = before.edge;
    edges.unshift(edge);
    at = otherEnd(edge, at);
  }
  const [first, ...rest] = edges;
  if (first === undefined || rest.length === 0) return null;
  return { start: { node: otherEnd(first, at), arrivedVia: first.id, terminal: null }, backM, edges: rest.map((e) => e.id) };
}

/** What can be named ahead on Y, along every branch of it, nearest first. */
function endpointsAhead(index: AirportIndex, turn: DrivableTurn, from: RunUp): Endpoint[] {
  const passed = passedNodes(index, from.start.node, [...from.edges, ...turn.via]);
  const alreadyMet = (name: string) => passed.some((n) => edgesAt(index, n).some((e) => e.kind !== 'runway' && e.name === name));
  const route = `via ${token(turn.from)} @${token(turn.to)}`;
  const ends: Endpoint[] = [];
  const add = (command: string, alongM: number) => {
    if (!ends.some((e) => e.command === command)) ends.push({ command, alongM, typable: true });
  };
  const onto = edgeOf(index, turn.onto);
  const seen = new Set([onto.id]);
  const queue = [{ edge: onto, at: otherEnd(onto, turn.ontoFrom), alongM: edgeLength(index, onto) }];
  for (let next = queue.shift(); next !== undefined; next = queue.sort((a, b) => a.alongM - b.alongM).shift()) {
    const { edge, at, alongM } = next;
    if (alongM > AHEAD_M) break;
    for (const e of edgesAt(index, at)) {
      if (e.kind !== 'runway' && e.name !== undefined && e.name !== turn.to && e.name !== turn.from && !alreadyMet(e.name)) add(`taxi ${route} hs ${token(e.name)}`, alongM);
    }
    for (const h of index.airport.holdShorts) {
      if (h.node !== at || h.kind !== 'runway' || h.towardEdge === edge.id) continue;
      for (const id of h.runways) {
        const end = index.runways.get(id)?.ends[0].designator;
        if (end === undefined) throw new Error(`hold ${h.id}: unknown runway ${id}`);
        add(`taxi ${route} hs ${end}`, alongM);
      }
    }
    for (const h of index.airport.rampHandoffs) {
      const terminal = h.terminals?.[0];
      if (h.node === at && h.name === turn.to && terminal !== undefined) add(`taxi ramp ${terminal} ${route}`, alongM);
    }
    if (onRunway(index, at)) continue;
    for (const e of openTaxiway(index, at)) {
      if (e.name !== turn.to || seen.has(e.id) || Math.abs(bendDeg(index, edge, at, e)) > TURN_MAX_DEG) continue;
      seen.add(e.id);
      queue.push({ edge: e, at: otherEnd(e, at), alongM: alongM + edgeLength(index, e) });
    }
  }
  return ends;
}

/** The marker taxiway's name: no airport has it, and the syntax takes it. */
const MARKER = 'ZZ9';

/** A command or an answer as it reads without the marker, which no player ever sees. */
function withoutMarker(text: string): string {
  return text
    .replace(` hs ${MARKER}`, ' …')
    .replace(new RegExp(`hold short of ${MARKER}: taxiway (\\S+) doesn't meet ${MARKER}`), "taxiway $1 doesn't go that way")
    .replaceAll(`/${MARKER}`, '');
}

/** A copy of `index` with a 1 m taxiway MARKER at `at`, to stop short of. */
function withMarker(index: AirportIndex, at: NodeId): AirportIndex {
  const here = index.nodes.get(at);
  if (!here) throw new Error(`unknown node "${at}"`);
  const node: Node = { ...here, id: 'audit-marker', x: here.x + 1, y: here.y };
  const edge: Edge = { id: 'audit-marker-edge', kind: 'taxiway', name: MARKER, from: at, to: node.id };
  return {
    ...index,
    airport: { ...index.airport, nodes: [...index.airport.nodes, node], edges: [...index.airport.edges, edge] },
    nodes: new Map(index.nodes).set(node.id, node),
    edges: new Map(index.edges).set(edge.id, edge),
    edgesAtNode: new Map(index.edgesAtNode).set(at, [...edgesAt(index, at), edge]).set(node.id, [edge]),
  };
}

/** A name as the syntax takes it: one starting with a digit gets '#'. */
function token(name: string): string {
  return /^\d/.test(name) ? `#${name}` : name;
}

export function taxiOf(command: string): Taxi {
  const parsed = parseTerse(`TST1 ${command}`);
  if (!parsed.ok) throw new Error(`"${command}" doesn't parse: ${parsed.error.message}`);
  const taxi = parsed.command.type === 'transmission' ? parsed.command.instructions.find((i) => i.type === 'taxi') : undefined;
  if (taxi?.type !== 'taxi') throw new Error(`"${command}" isn't a taxi`);
  return taxi;
}

function edgeOf(index: AirportIndex, id: EdgeId): Edge {
  const edge = index.edges.get(id);
  if (!edge) throw new Error(`unknown edge "${id}"`);
  return edge;
}

function openTaxiway(index: AirportIndex, node: NodeId): Edge[] {
  return edgesAt(index, node).filter((e) => e.kind === 'taxiway' && e.closed === undefined);
}

function onRunway(index: AirportIndex, node: NodeId): boolean {
  return edgesAt(index, node).some((e) => e.kind === 'runway');
}

/** `start` and every node after it along `edges`. */
function passedNodes(index: AirportIndex, start: NodeId, edges: EdgeId[]): NodeId[] {
  const nodes = [start];
  let at = start;
  for (const id of edges) nodes.push((at = otherEnd(edgeOf(index, id), at)));
  return nodes;
}

/** The bend at `node` from arriving along `a` to leaving along `b`, degrees in (-180, 180], right positive. */
function bendDeg(index: AirportIndex, a: Edge, node: NodeId, b: Edge): number {
  const into = edgePolyline(index, a);
  if (a.to !== node) into.reverse();
  const outOf = edgePolyline(index, b);
  if (b.from !== node) outOf.reverse();
  const [p, q, r, s] = [into.at(-2), into.at(-1), outOf[0], outOf[1]];
  if (!p || !q || !r || !s) throw new Error(`edges ${a.id}, ${b.id} have no shape`);
  const heading = (u: readonly [number, number], v: readonly [number, number]) => (Math.atan2(v[0] - u[0], v[1] - u[1]) * 180) / Math.PI;
  const bend = (((heading(r, s) - heading(p, q)) % 360) + 360) % 360;
  if (Number.isNaN(bend)) throw new Error(`no bend between ${a.id} and ${b.id}`);
  return bend > 180 ? bend - 360 : bend;
}

// ---------------------------------------------------------------------------------------------
// Trips

/** A trip over this many times the shortest way on the taxiways is the long way round. */
export const TRIP_LONG = 2;

/** `elsewhere`: the route found ends at another departure line or entrance. */
export type TripClass = 'plain' | 'long' | 'elsewhere' | 'no-route';

export interface AuditedTrip {
  configuration: string;
  kind: 'departure' | 'arrival';
  /** Stable while the data is. */
  key: string;
  /** "T7 VA", "x31L-MC A320". */
  from: string;
  /** "line31L-Z", "T4 KG". */
  to: string;
  start: RouteStart;
  goal: NodeId;
  class: TripClass;
  /** As typed, after the callsign: the route found or, with none, the first one tried (null: no way there at all). */
  command: string | null;
  answer: string;
  edges: EdgeId[];
  actualM: number | null;
  /** The shortest way on open taxiways, whatever the turns; null if there's none. */
  shortestM: number | null;
}

/**
 * Every trip `configurationId` can ask of a player. `skipped`: exits tower can't send an aircraft type
 * to ("x31R-D1 B77W: why"), so there's no trip to ask for.
 */
export function auditTrips(airport: Airport, configurationId: string): { trips: AuditedTrip[]; skipped: string[] } {
  const configured = withConfiguration(airport, configurationId);
  const index = indexAirport(configured);
  const configuration = configured.configurations.find((c) => c.id === configurationId);
  if (!configuration) throw new Error(`no configuration ${configurationId}`);
  const trips: AuditedTrip[] = [];
  const skipped: string[] = [];

  const ends = configuration.runways.filter((u) => u.roles.includes('departures')).map((u) => u.end);
  // From the index, which has only the lines the configuration uses (runway-configs 2.3).
  for (const line of index.airport.departureLines.filter((l) => ends.includes(l.runwayEnd))) {
    const goal = configured.holdShorts.find((h) => h.id === line.holdShort)?.node;
    if (goal === undefined) throw new Error(`line ${line.id}: no hold ${line.holdShort}`);
    // The finder takes a runway end's first line, so it gets an airport with this one only; what it
    // finds is then said with every line there.
    const only = indexAirport({ ...configured, departureLines: [line] });
    for (const handoff of configured.rampHandoffs) {
      for (const lane of edgesAt(index, handoff.node).filter((e) => e.kind === 'rampLane')) {
        const start: RouteStart = { node: handoff.node, arrivedVia: lane.id, terminal: handoff.terminals?.[0] ?? null };
        const from = `${handoff.terminals?.join(',') ?? '?'} ${handoff.name}`;
        trips.push(trip(index, only, { configuration: configurationId, kind: 'departure', key: `${configurationId}|${handoff.id}|${lane.id}|${line.id}`, from, to: line.id, start, goal }, { kind: 'runway', end: line.runwayEnd }, `taxi ${line.runwayEnd}`, (r) => r.destination.kind === 'runway' && r.destination.departureLine === line.id));
      }
    }
  }

  for (const exit of configuredExits(index)) {
    for (const type of ['A320', 'B77W'] as const) {
      const at = arrivalStart(configured, exit, type);
      if (typeof at === 'string') {
        skipped.push(`${exit.id} ${type}: ${at}`);
        continue;
      }
      for (const handoff of configured.rampHandoffs) {
        for (const terminal of handoff.terminals ?? []) {
          const start = { ...at, terminal };
          trips.push(trip(index, index, { configuration: configurationId, kind: 'arrival', key: `${configurationId}|${exit.id}|${type}|${terminal}|${handoff.id}`, from: `${exit.id} ${type}`, to: `${terminal} ${handoff.name}`, start, goal: handoff.node }, { kind: 'ramp', terminal, handoff: handoff.id }, `taxi ramp ${terminal}`, (r) => r.destination.kind === 'ramp' && r.destination.rampHandoff === handoff.id));
        }
      }
    }
  }
  return { trips, skipped };
}

type TripHead = Pick<AuditedTrip, 'configuration' | 'kind' | 'key' | 'from' | 'to' | 'start' | 'goal'>;

/** Finds the trip's route on `findOn`, says it on `index`, and judges where it ends and how long it is. */
function trip(index: AirportIndex, findOn: AirportIndex, head: TripHead, goal: RouteGoal, say: string, arrives: (r: Extract<RouteResult, { type: 'path' }>) => boolean): AuditedTrip {
  const shortestM = shortestWayM(index, head.start.node, (e) => e.kind === 'taxiway', (n) => n === head.goal);
  const found = findRoute(findOn, head.start, goal, null);
  if (found === null) {
    // The finder's log: "  KF L:B J Z: unable: …" for each route it tried to say.
    const tried = explainRoute(findOn, head.start, goal, null).map((line) => /^ {2}(.+?): (.+)$/.exec(line)).find((m) => m !== null);
    return { ...head, class: 'no-route', command: tried?.[1] === undefined ? null : `${say} via ${tried[1]}`, answer: tried?.[2] ?? 'no way there on the taxiways', edges: [], actualM: null, shortestM };
  }
  const command = `${say} via ${found.via}`;
  const result = resolveRoute(index, taxiOf(command), head.start);
  if (result.type !== 'path' || !arrives(result)) {
    return { ...head, class: 'elsewhere', command, answer: answerText(index, result), edges: [], actualM: result.type === 'path' ? result.lengthM : null, shortestM };
  }
  const long = shortestM !== null && result.lengthM > TRIP_LONG * shortestM;
  return { ...head, class: long ? 'long' : 'plain', command, answer: answerText(index, result), edges: result.edges, actualM: result.lengthM, shortestM };
}

/**
 * Where tower leaves a lone arrival of `type` at `exit`, once it's handed to ground: flown in the sim
 * with that exit the only one for its runway end. Why not, if tower can't send `type` there.
 */
function arrivalStart(airport: Airport, exit: RunwayExit, type: 'A320' | 'B77W'): RouteStart | string {
  const configurations = airport.configurations.map((c) =>
    c.id !== airport.defaultConfiguration ? c : { ...c, runways: c.runways.map(({ exitOrder: _, ...use }) => (use.end === exit.runwayEnd ? { ...use, arrivalExits: [exit.id] } : use)) },
  );
  const sim = createSim(indexAirport({ ...airport, configurations }), { seed: 1 });
  try {
    addAircraft(sim, { callsign: 'ARR1', type, at: { kind: 'final', runwayEnd: exit.runwayEnd, distanceM: 3000 } });
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  for (let t = 0; t < 3000; t++) {
    step(sim, 1);
    if (!drainEvents(sim).some((e) => e.type === 'clear-of-runway')) continue;
    const ac = sim.world.aircraft.find((a) => a.callsign === 'ARR1');
    if (!ac) throw new Error(`${exit.id}: ARR1 is gone`);
    return routeStart(ac);
  }
  throw new Error(`${exit.id}: ${type} never cleared the runway`);
}

// ---------------------------------------------------------------------------------------------
// The failures, numbered for triage

export interface NumberedFailure {
  number: number;
  kind: 'turn' | 'trip';
  /** "B to G (north-west) at B/G", the way it heads on G; "T7 VA to line31L, line31L-JA". */
  title: string;
  class: Exclude<TurnClass, 'plain' | 'not-real'> | Exclude<TripClass, 'plain'>;
  /** Where the aircraft is when it's told. */
  start: string;
  command: string;
  answer: string;
  /** The turn's own way, or the shortest way on the taxiways for a trip, meters. */
  intendedM: number | null;
  actualM: number | null;
  /** The turn's sharpest bend, degrees; null for a trip. */
  sharpestDeg: number | null;
  /** Where to mark it on the map, and the way to draw: the turn as intended, or the trip as routed. */
  node: NodeId;
  edges: EdgeId[];
  /** Every audited turn or trip it stands for. */
  keys: string[];
}

/**
 * One failure per junction and way onto Y (whichever way along X it was approached), the worst
 * answer shown; then one per place a trip fails from, or departure line nothing reaches. Numbers
 * follow the names, so they change as failures come and go; the keys don't.
 */
export function numberedFailures(index: AirportIndex, turns: AuditedTurn[], trips: AuditedTrip[]): NumberedFailure[] {
  const byName = (a: { title: string }, b: { title: string }) => (a.title < b.title ? -1 : a.title > b.title ? 1 : 0);
  const rank = (c: AskedClass) => TURN_CLASSES.indexOf(c);
  type Unnumbered = Omit<NumberedFailure, 'number'>;

  const turnGroups = new Map<string, { turn: DrivableTurn; key: string; class: Exclude<AskedClass, 'plain'>; worst: Ask }[]>();
  for (const t of turns) {
    if (t.class === 'plain' || t.class === 'not-real' || t.worst === null) continue;
    const group = `${t.turn.from}|${t.turn.to}|${t.turn.node}|${t.turn.onto}`;
    turnGroups.set(group, [...(turnGroups.get(group) ?? []), { turn: t.turn, key: t.key, class: t.class, worst: t.worst }]);
  }
  const turnFailures = [...turnGroups.values()].map((group): Unnumbered => {
    const shown = group.reduce((a, b) => (rank(b.class) > rank(a.class) ? b : a));
    const { turn, worst } = shown;
    const where = junctionName(index, turn.node);
    const heading = `on ${turn.from} heading ${headingName(index, worst.start.arrivedVia, worst.start.node)}`;
    const ontoEnd = otherEnd(edgeOf(index, turn.onto), turn.ontoFrom);
    return {
      kind: 'turn',
      title: `${turn.from} to ${turn.to} (${headingName(index, turn.onto, ontoEnd)}) at ${where}`,
      class: shown.class,
      start: worst.backM === 0 ? `${heading}, at ${where}` : `${heading}, ${Math.round(worst.backM)} m before ${where}`,
      command: worst.command,
      answer: worst.side === null ? worst.answer : `${worst.answer}; ${worst.side}:${turn.to} works`,
      intendedM: worst.intendedM,
      actualM: worst.actualM,
      sharpestDeg: Math.max(...turn.bends.map(Math.abs)),
      node: turn.node,
      edges: worst.intended,
      keys: group.map((t) => t.key),
    };
  });

  const tripGroups = new Map<string, AuditedTrip[]>();
  for (const t of trips) {
    if (t.class === 'plain') continue;
    // No way there at all is about the line or entrance; anything else, about where it starts.
    const group = `${t.class}|${t.class === 'no-route' ? t.to : tripFrom(t)}`;
    tripGroups.set(group, [...(tripGroups.get(group) ?? []), t]);
  }
  const tripFailures = [...tripGroups.values()].map((group): Unnumbered => {
    const over = (t: AuditedTrip) => (t.actualM ?? 0) / (t.shortestM ?? 1);
    const shown = group.reduce((a, b) => (over(b) > over(a) ? b : a));
    const froms = [...new Set(group.map(tripFrom))];
    const tos = [...new Set(group.map((t) => t.to))];
    const noRoute = shown.class === 'no-route';
    if (shown.class === 'plain') throw new Error('a plain trip is no failure');
    return {
      kind: 'trip',
      title: noRoute ? `any entrance (${froms.length}) to ${tos.join(', ')}` : `${froms.join(', ')} to ${tos.join(', ')}`,
      class: shown.class,
      start: shown.kind === 'arrival' ? `where tower leaves it at ${shown.from}` : `at ramp entrance ${shown.from}`,
      command: shown.command ?? '(no route to say)',
      answer: shown.answer,
      intendedM: shown.shortestM,
      actualM: shown.actualM,
      sharpestDeg: null,
      node: noRoute ? shown.goal : shown.start.node,
      edges: shown.edges,
      keys: group.map((t) => t.key),
    };
  });
  return [...turnFailures.sort(byName), ...tripFailures.sort(byName)].map((f, i) => ({ number: i + 1, ...f }));
}

/** The compass point an aircraft arriving at `node` along `id` is heading to: "south-west". */
function headingName(index: AirportIndex, id: EdgeId | null, node: NodeId): string {
  if (id === null) throw new Error('no heading');
  const edge = edgeOf(index, id);
  const into = edgePolyline(index, edge);
  if (edge.to !== node) into.reverse();
  const [p, q] = [into.at(-2), into.at(-1)];
  if (!p || !q) throw new Error(`edge ${edge.id} has no shape`);
  const deg = ((Math.atan2(q[0] - p[0], q[1] - p[1]) * 180) / Math.PI + 360) % 360;
  return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(deg / 45) % 8] ?? 'north';
}

// ---------------------------------------------------------------------------------------------
// Q's verdicts on the failures (runway-configs 1.2)

/** Failures with one cause and one verdict. `accept`: what to say instead; `fix`: the plan's task. */
export type VerdictGroup = (
  | { verdict: 'accept'; say: string }
  | { verdict: 'fix'; task: string }
) & {
  reason: string;
  turns: TurnVerdict[];
  trips: TripVerdict[];
};

/** `number` and `title` are the failure's in investigations/junction-audit.md; today's numbers move as fixes land. */
export interface TurnVerdict {
  number: number;
  title: string;
  /** Each audited turn's key, and how it fails. */
  keys: Record<string, Exclude<AskedClass, 'plain'>>;
}

/** Trips from one place to any of `to`, in every configuration and for every aircraft type. `from` null: from anywhere. */
export interface TripVerdict {
  number: number;
  title: string;
  from: string | null;
  to: string[];
  class: Exclude<TripClass, 'plain'>;
}

export interface VerdictCheck {
  /** Fails, with no verdict. */
  unsorted: string[];
  /** Has a verdict, but fails another way than it did then. */
  changed: string[];
  /** Has a verdict, but works now, or isn't there any more: take it off the list. */
  stale: string[];
}

/** Compares an audit of every configuration with the verdicts. All three empty: every failure is one Q has ruled on. */
export function checkVerdicts(turns: AuditedTurn[], trips: AuditedTrip[], groups: VerdictGroup[]): VerdictCheck {
  const check: VerdictCheck = { unsorted: [], changed: [], stale: [] };
  for (const item of [...turns, ...trips]) {
    if (item.class === 'plain' || item.class === 'not-real') continue;
    const ruled = verdictOn(item, groups);
    const what = `${item.key} (${item.class})${'asks' in item ? `: ${item.worst?.command} → ${item.worst?.answer}` : `: ${item.command} → ${item.answer}`}`;
    if (ruled === null) check.unsorted.push(what);
    else if (ruled.class !== item.class) check.changed.push(`#${ruled.number} was ${ruled.class}, now ${what}`);
  }
  const turnClass = new Map(turns.map((t) => [t.key, t.class]));
  const works = (c: string | undefined) => c === undefined || c === 'plain' || c === 'not-real';
  for (const group of groups) {
    for (const t of group.turns) for (const key of Object.keys(t.keys)) if (works(turnClass.get(key))) check.stale.push(`#${t.number} ${t.title}: ${key}`);
    for (const t of group.trips) {
      for (const to of t.to) if (trips.filter((trip) => isTrip(trip, t.from, to)).every((trip) => works(trip.class))) check.stale.push(`#${t.number} ${t.from ?? 'anywhere'} to ${to}`);
    }
  }
  return check;
}

/** The verdict on a failing turn or trip, with the number and class it had then; null if there's none. */
export function verdictOn(item: AuditedTurn | AuditedTrip, groups: VerdictGroup[]): { group: VerdictGroup; number: number; class: string } | null {
  for (const group of groups) {
    if ('asks' in item) {
      for (const t of group.turns) {
        const was = t.keys[item.key];
        if (was !== undefined) return { group, number: t.number, class: was };
      }
      continue;
    }
    for (const t of group.trips) if (t.to.some((to) => isTrip(item, t.from, to))) return { group, number: t.number, class: t.class };
  }
  return null;
}

function isTrip(trip: AuditedTrip, from: string | null, to: string): boolean {
  return trip.to === to && (from === null || from === tripFrom(trip));
}

/** The place a trip starts, whatever the aircraft type: "T7 VA", "x31R-C5". */
function tripFrom(trip: AuditedTrip): string {
  return trip.kind === 'arrival' ? (trip.from.split(' ')[0] ?? trip.from) : trip.from;
}
