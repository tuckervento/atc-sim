// Drawing a route with the mouse (Phase 3, 3A.2). Pure and immutable, like the selection.
//
// With one aircraft selected, clicks on the map extend its draft route along the taxi graph; the
// draft is sent as the clearance that follows it exactly (`sayRoute`, 3A.1), through the same
// console path as a typed command. This module is the logic; main.ts wires it to the map and keys.

import { departsFrom, edgeLength, edgePolyline, edgesAt, otherEnd, type AirportIndex } from '../../airport/graph.ts';
import type { EdgeId, NodeId, Point } from '../../airport/types.ts';
import type { HoldPoint, RouteStart } from '../../sim/route.ts';
import { sayRoute, type DrawnPath, type RouteMarks } from '../../sim/say-route.ts';
import { toTerse } from '../../voice/answer.ts';

/**
 * A destination this close to the nearest node is the one meant, m. KJFK has a taxiway node 4–11 m
 * from most ramp entrances, a pixel apart on the map, and a route must end on the entrance itself
 * (say-route.ts): the playtest found ending there a coin flip. KLGA's nearest is 13 m (18).
 */
const DESTINATION_PULL_M = 15;

/**
 * The node nearest `world` that an open taxiway meets, within `maxM` metres; null if none. Ramp
 * lanes are the simulated ramp's and runways are tower's, so a node only they meet isn't one to
 * draw a ground route to. A route destination (`isDestination`) within DESTINATION_PULL_M of that
 * node is taken instead.
 */
export function nearestNode(index: AirportIndex, world: Point, maxM: number): NodeId | null {
  const snappable = (id: NodeId) => edgesAt(index, id).some((e) => e.kind === 'taxiway' && e.closed === undefined);
  let best: { id: NodeId; x: number; y: number; d: number } | null = null;
  for (const node of index.nodes.values()) {
    const d = Math.hypot(node.x - world[0], node.y - world[1]);
    if (d > maxM || (best && d >= best.d) || !snappable(node.id)) continue;
    best = { id: node.id, x: node.x, y: node.y, d };
  }
  if (best === null || isDestination(index, best.id)) return best?.id ?? null;
  let pulled: { id: NodeId; d: number } | null = null;
  for (const node of index.nodes.values()) {
    const d = Math.hypot(node.x - best.x, node.y - best.y);
    if (d > DESTINATION_PULL_M || (pulled && d >= pulled.d) || !isDestination(index, node.id) || !snappable(node.id)) continue;
    pulled = { id: node.id, d };
  }
  return pulled?.id ?? best.id;
}

/** A node a drawn route can end at, as say-route.ts `destinationOf` reads it: the front hold of a departing end's line, a ramp entrance, a holding-area or hangar spot. */
function isDestination(index: AirportIndex, node: NodeId): boolean {
  const airport = index.airport;
  return (
    airport.departureLines.some((line) => departsFrom(airport, line.runwayEnd) && airport.holdShorts.find((h) => h.id === line.holdShort)?.node === node) ||
    airport.rampHandoffs.some((h) => h.node === node) ||
    airport.holdingAreas.some((a) => a.spots.includes(node)) ||
    airport.hangars.some((h) => h.spots.includes(node))
  );
}

/** A route being drawn for one aircraft: a path on the taxi graph from where it was, and its marks. */
export interface Draft {
  callsign: string;
  /** Where the aircraft was when drawing began: the path's first node, and the edge it came by. */
  start: RouteStart;
  /** `edges[i]` runs from `nodes[i]` to `nodes[i + 1]`. */
  nodes: readonly NodeId[];
  edges: readonly EdgeId[];
  /** The edge count after each click's leg, for undo. */
  legs: readonly number[];
  /** Path node indices: hold short at `nodes[i]`, before `edges[i]`. */
  holdShorts: readonly number[];
  /** Path node indices of runway hold lines to cross. */
  crossings: readonly number[];
  /** Where the last send said it can't be said (a path node index), for the map; null if none. */
  failAt: number | null;
}

export function startDraft(callsign: string, start: RouteStart): Draft {
  return { callsign, start, nodes: [start.node], edges: [], legs: [], holdShorts: [], crossings: [], failAt: null };
}

/**
 * The draft extended by the shortest way along open taxiways from its end to `node`: never back
 * along the edge it arrived by, never along an edge it already uses. The same draft for its own
 * end; null if `node` can't be reached that way.
 */
export function extendTo(index: AirportIndex, draft: Draft, node: NodeId): Draft | null {
  const from = draft.nodes.at(-1);
  if (from === undefined) throw new Error(`${draft.callsign}: a draft with no nodes`);
  if (node === from) return draft;
  const arrived = draft.edges.at(-1) ?? draft.start.arrivedVia;
  const nameOf = (e: EdgeId) => index.edges.get(e)?.name;
  // The last taxiway named so far: along the draft back to the edge the aircraft came by.
  const before = [...(draft.start.arrivedVia === null ? [] : [draft.start.arrivedVia]), ...draft.edges];
  const lastNamed = [...before].reverse().map(nameOf).find((n) => n !== undefined) ?? null;
  const onUnnamed = arrived !== null && nameOf(arrived) === undefined;
  const leg = shortestLeg(index, from, arrived, node, new Set(draft.edges), { lastNamed, onUnnamed });
  if (!leg) return null;
  const edges = [...draft.edges, ...leg.edges];
  return { ...draft, nodes: [...draft.nodes, ...leg.nodes], edges, legs: [...draft.legs, edges.length], failAt: null };
}

/** The draft without its last click's leg, and without marks on the nodes that leg added. */
export function undo(draft: Draft): Draft {
  if (draft.legs.length === 0) return draft;
  const legs = draft.legs.slice(0, -1);
  const keep = legs.at(-1) ?? 0;
  const onPath = (i: number) => i <= keep;
  return {
    ...draft,
    nodes: draft.nodes.slice(0, keep + 1),
    edges: draft.edges.slice(0, keep),
    legs,
    holdShorts: draft.holdShorts.filter(onPath),
    crossings: draft.crossings.filter(onPath),
    failAt: null,
  };
}

/**
 * The draft with the mark at `node` toggled: at a runway hold line facing the draft's next edge, a
 * crossing (the aircraft stops at every runway hold line anyway, so that's the mark that matters
 * there); anywhere else, a hold-short. The same draft for a node not on it.
 */
export function toggleMarkAt(index: AirportIndex, draft: Draft, node: NodeId): Draft {
  const i = draft.nodes.indexOf(node);
  if (i < 0) return draft;
  const toward = draft.edges[i];
  const runwayLine = toward !== undefined && index.airport.holdShorts.some((h) => h.kind === 'runway' && h.node === node && h.towardEdge === toward);
  const toggle = (marks: readonly number[]) => (marks.includes(i) ? marks.filter((m) => m !== i) : [...marks, i].sort((a, b) => a - b));
  return runwayLine ? { ...draft, crossings: toggle(draft.crossings), failAt: null } : { ...draft, holdShorts: toggle(draft.holdShorts), failAt: null };
}

export type Trimmed = { ok: true; from: number; drawn: DrawnPath; marks: RouteMarks } | { ok: false; reason: string };

/**
 * The draft from where the aircraft is now (`now`, `routeStartOf`): it may have moved on while
 * the route was drawn. `from` is that node's index in the draft; marks are shifted to match.
 */
export function trimTo(draft: Draft, now: RouteStart): Trimmed {
  const from = draft.nodes.findIndex((n, i) => n === now.node && (i === 0 ? now.arrivedVia === draft.start.arrivedVia : draft.edges[i - 1] === now.arrivedVia));
  if (from < 0) return { ok: false, reason: `${draft.callsign} has left the drawn route` };
  if (from >= draft.edges.length) return { ok: false, reason: `${draft.callsign} is at the end of the drawn route` };
  const shift = (marks: readonly number[]) => marks.filter((m) => m >= from).map((m) => m - from);
  return {
    ok: true,
    from,
    drawn: { nodes: draft.nodes.slice(from), edges: draft.edges.slice(from) },
    marks: { holdShorts: shift(draft.holdShorts), crossings: shift(draft.crossings) },
  };
}

export type Sent = { ok: true; text: string } | { ok: false; reason: string; at: number | null };

/**
 * The console text for the draft, from where the aircraft is now: the clearance that follows it
 * exactly (`sayRoute`). Else why not, and where (a node index in the draft; null if nowhere).
 */
export function sendText(index: AirportIndex, draft: Draft, now: RouteStart): Sent {
  const trimmed = trimTo(draft, now);
  if (!trimmed.ok) return { ok: false, reason: trimmed.reason, at: null };
  const said = sayRoute(index, now, trimmed.drawn, trimmed.marks);
  if (!said.ok) return { ok: false, reason: said.reason, at: said.at + trimmed.from };
  return { ok: true, text: toTerse({ type: 'transmission', callsign: draft.callsign, instructions: said.instructions }) };
}

/** A draft as the map draws it (draw.ts MapDraft, less its color): world points. */
export interface DraftShape {
  /** Along the drawn edges, first node to the last one sent. One point for a draft with no edges yet. */
  line: Point[];
  /**
   * Along the drawn edges past the junction a draft ending off a destination is sent to (3D.4),
   * to its last node: drawn faded. Empty when all of it is sent.
   */
  tail: Point[];
  /** Where the sent route stops at its clearance limit (3D.4); null for one to a destination. */
  stop: Point | null;
  /** Where each hold-short holds it: on the hold line, or set back from a junction with none (3D.4). */
  holdShorts: Point[];
  crossings: Point[];
  failAt: Point | null;
}

/**
 * What the map draws for `draft`, said from where drawing began (`sayRoute`, as `sendText` says
 * it from where the aircraft is now): how much of it is sent, and where it stops. A draft that
 * can't be said is drawn whole, its marks at their nodes.
 */
export function draftShape(index: AirportIndex, draft: Draft): DraftShape {
  const point = (node: NodeId | undefined): Point => {
    const n = node === undefined ? undefined : index.nodes.get(node);
    if (!n) throw new Error(`${draft.callsign}: draft node "${node}" isn't in the airport`);
    return [n.x, n.y];
  };
  const polylineOf = (i: number): Point[] => {
    const id = draft.edges[i];
    const edge = id === undefined ? undefined : index.edges.get(id);
    if (!edge) throw new Error(`${draft.callsign}: draft edge "${id}" isn't in the airport`);
    const points = edgePolyline(index, edge);
    if (edge.from !== draft.nodes[i]) points.reverse();
    return points;
  };
  const lineOf = (from: number, to: number): Point[] => {
    const line: Point[] = [point(draft.nodes[from])];
    for (let i = from; i < to; i++) line.push(...polylineOf(i).slice(1));
    return line;
  };
  /** A hold point (route.ts): `aheadM` along edge `index` from its node. */
  const holdAt = (p: HoldPoint): Point => (p.aheadM === 0 ? point(draft.nodes[p.index]) : pointAlong(polylineOf(p.index), p.aheadM));

  const last = draft.nodes.length - 1;
  const said = draft.edges.length === 0 ? null : sayRoute(index, draft.start, { nodes: [...draft.nodes], edges: [...draft.edges] }, { holdShorts: [...draft.holdShorts], crossings: [...draft.crossings] });
  const ok = said?.ok ? said : null;
  const sentTo = ok?.sentTo ?? last;
  const destination = ok?.path.destination;
  const holds = ok?.path.clearanceHolds.flatMap((c) => c.at) ?? [];
  const holdShortAt = (m: number): Point => {
    const held = holds.find((p) => p.index === m);
    return held ? holdAt(held) : point(draft.nodes[m]);
  };
  return {
    line: lineOf(0, sentTo),
    tail: sentTo < last ? lineOf(sentTo, last) : [],
    stop: destination?.kind === 'limit' ? holdAt(destination.stop) : null,
    holdShorts: draft.holdShorts.map(holdShortAt),
    crossings: draft.crossings.map((m) => point(draft.nodes[m])),
    failAt: draft.failAt === null ? null : point(draft.nodes[draft.failAt]),
  };
}

/** The point `m` metres along `polyline` from its start; its end if it's shorter. */
function pointAlong(polyline: Point[], m: number): Point {
  let left = m;
  for (let k = 1; k < polyline.length; k++) {
    const [p, q] = [polyline[k - 1], polyline[k]];
    if (!p || !q) break;
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (left <= len && len > 0) return [p[0] + ((q[0] - p[0]) * left) / len, p[1] + ((q[1] - p[1]) * left) / len];
    left -= len;
  }
  const end = polyline.at(-1);
  if (!end) throw new Error('pointAlong: an empty polyline');
  return end;
}

/** Where a leg search is on the named taxiways: the last one it was on, and whether it's on unnamed edges since. */
interface Naming {
  lastNamed: string | null;
  onUnnamed: boolean;
}

/**
 * Dijkstra over (node, edge arrived by): open taxiway edges, never straight back, none in `used`.
 * The nodes after `from`, and the edges. An unnamed run never leads back onto the taxiway it left:
 * the resolver takes an unnamed connector only to turn from one taxiway onto another (route.ts),
 * so "A, a fillet, A" can't be said (KJFK: the shortest way along A cuts a fillet at N).
 */
function shortestLeg(index: AirportIndex, from: NodeId, arrived: EdgeId | null, to: NodeId, used: ReadonlySet<EdgeId>, naming: Naming): { nodes: NodeId[]; edges: EdgeId[] } | null {
  type State = { node: NodeId; via: EdgeId | null; d: number } & Naming;
  const key = (s: { node: NodeId; via: EdgeId | null } & Naming) => `${s.node}|${s.via ?? ''}|${s.onUnnamed ? (s.lastNamed ?? '') : ''}`;
  const first: State = { node: from, via: arrived, d: 0, ...naming };
  const dist = new Map<string, number>([[key(first), 0]]);
  const prev = new Map<string, { from: string; edge: EdgeId; node: NodeId }>();
  const open: State[] = [first];
  while (open.length > 0) {
    open.sort((a, b) => a.d - b.d);
    const cur = open.shift();
    if (!cur) break;
    const k = key(cur);
    if (cur.d > (dist.get(k) ?? Infinity)) continue;
    if (cur.node === to) {
      const nodes: NodeId[] = [];
      const edges: EdgeId[] = [];
      for (let at = k; at !== key(first); ) {
        const p = prev.get(at);
        if (!p) throw new Error('route-draw: broken path');
        nodes.unshift(p.node);
        edges.unshift(p.edge);
        at = p.from;
      }
      return { nodes, edges };
    }
    // Edges on this way already: the draft's, and this leg's so far.
    const leg = new Set<EdgeId>();
    for (let at = k; prev.has(at); at = prev.get(at)?.from ?? '') leg.add(prev.get(at)?.edge ?? '');
    for (const edge of edgesAt(index, cur.node)) {
      if (edge.kind !== 'taxiway' || edge.closed !== undefined || edge.id === cur.via || used.has(edge.id) || leg.has(edge.id)) continue;
      if (cur.onUnnamed && edge.name !== undefined && edge.name === cur.lastNamed) continue;
      const next: State = {
        node: otherEnd(edge, cur.node),
        via: edge.id,
        d: cur.d + edgeLength(index, edge),
        lastNamed: edge.name ?? cur.lastNamed,
        onUnnamed: edge.name === undefined,
      };
      const nk = key(next);
      if (next.d >= (dist.get(nk) ?? Infinity)) continue;
      dist.set(nk, next.d);
      prev.set(nk, { from: k, edge: edge.id, node: next.node });
      open.push(next);
    }
  }
  return null;
}
