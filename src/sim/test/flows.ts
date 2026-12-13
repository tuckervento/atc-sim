// One-way flows for the test bot (PLAN 1.14; Q, 2026-11-17): which directions along which edges
// the bot's routes may take, so its own traffic never meets head-on on the busy taxiways. Test
// data only: the airport data has no flows, and the player is free to route any way.
//
// - Rings: a taxiway that closes on itself (JFK's A and B round the central terminal area) is
//   taken one way round. Its direction comes from walking it, edge to edge, and the walk's
//   shoelace sign (x east, y north: negative is clockwise); a ring that isn't a simple loop is a
//   spec error.
// - Way-outs: an arrival exit's lead-off and the taxiway beyond it to the first junction
//   (exit-guards.ts, `wayOut`) are never taken toward the runway. An arrival waiting in its way
//   out would otherwise be met head-on by a route going in (1.14's plan, F3a).
// - Exceptions: a directed edge the rules forbid but some route can't do without (T7's VA onto
//   A), each with its reason. One that forbids nothing is a spec error.
// - Alongside pairs: two edges that run too close for two aircraft side by side (KJFK's Q beside
//   B, south of B/Q, 5-34 m apart). Each says which way along one is the same way along the
//   other; the bot counts a use of either as a use of both (bot.ts, `usesBy`), so it holds a
//   clearance against traffic going the other way along the pair, as on one lane. It sequences,
//   it doesn't forbid. The bot is the player here: since 2026-11-21 a meeting like that is the
//   player's to prevent, not the pilots' (Q). An end that isn't on its edge is a spec error.

import { edgesAt, otherEnd, type AirportIndex } from '../../airport/graph.ts';
import type { EdgeId, NodeId, RunwayExit } from '../../airport/types.ts';
import { wayOut } from '../exit-guards.ts';

export type RingDirection = 'clockwise' | 'counterclockwise';

export interface FlowSpec {
  rings: { taxiway: string; dir: RingDirection }[];
  /** Directed edges allowed after all: along `edge` from `from`. */
  exceptions: { edge: EdgeId; from: NodeId; reason: string }[];
  /** Whether exit way-outs are forbidden toward the runway. */
  forbidInwardWayOuts: boolean;
  /** Edges too close to pass on: along `a.edge` from `a.from` is the same way as along `b.edge` from `b.from`. */
  alongside: { a: { edge: EdgeId; from: NodeId }; b: { edge: EdgeId; from: NodeId }; reason: string }[];
  /**
   * Edges the bot never routes over, either way, in the configurations listed (3A.14): where its
   * traffic meets side by side on lanes too close to pass, which an alongside pair (opposed use only)
   * can't prevent. The sim keeps them; in play they're the player's to manage (Q, 2026-11-21).
   */
  avoid?: { edge: EdgeId; configurations: string[]; reason: string }[];
}

export interface FlowRules {
  /** Whether a route may go along `edge` from `from`. */
  allowed(edge: EdgeId, from: NodeId): boolean;
  /** The uses that going along `edge` from `from` stands for on its alongside partners (`FlowSpec.alongside`). */
  alongside(edge: EdgeId, from: NodeId): { edge: EdgeId; from: NodeId }[];
  /** Every forbidden direction, and why: for tests and reports. */
  forbidden: readonly { edge: EdgeId; from: NodeId; why: 'ring' | 'way-out' | 'avoid'; taxiway: string | null }[];
}

/** The arrival exits of the airport's default configuration (all of an end's, where it lists none). */
export function configuredExits(index: AirportIndex): RunwayExit[] {
  const airport = index.airport;
  const id = airport.defaultConfiguration ?? airport.configurations[0]?.id;
  const config = airport.configurations.find((c) => c.id === id);
  if (!config) throw new Error(`${airport.id} has no configuration`);
  return config.runways.flatMap((use) =>
    use.roles.includes('arrivals') ? airport.runwayExits.filter((x) => x.runwayEnd === use.end && (use.arrivalExits === undefined || use.arrivalExits.includes(x.id))) : [],
  );
}

export function flowRules(index: AirportIndex, spec: FlowSpec, exits: RunwayExit[]): FlowRules {
  const forbidden: { edge: EdgeId; from: NodeId; why: 'ring' | 'way-out' | 'avoid'; taxiway: string | null }[] = [];
  const configuration = index.airport.defaultConfiguration ?? index.airport.configurations[0]?.id;
  for (const a of spec.avoid ?? []) {
    const e = index.edges.get(a.edge);
    if (!e) throw new Error(`avoided edge (${a.reason}): unknown edge ${a.edge}`);
    if (configuration === undefined || !a.configurations.includes(configuration)) continue;
    for (const from of [e.from, e.to]) forbidden.push({ edge: e.id, from, why: 'avoid', taxiway: e.name ?? null });
  }
  for (const ring of spec.rings) {
    const walk = ringWalk(index, ring.taxiway);
    const walkDir: RingDirection = signedArea(index, walk.map((s) => s.from)) < 0 ? 'clockwise' : 'counterclockwise';
    for (const { edge, from, to } of walk) forbidden.push({ edge, from: walkDir === ring.dir ? to : from, why: 'ring', taxiway: ring.taxiway });
  }
  if (spec.forbidInwardWayOuts) {
    for (const x of exits) {
      const lead = index.edges.get(x.edge);
      if (!lead) throw new Error(`exit ${x.id}: unknown edge "${x.edge}"`);
      let node = x.node;
      for (const id of wayOut(index, [x.node, otherEnd(lead, x.node)], [x.edge])) {
        const edge = index.edges.get(id);
        if (!edge) throw new Error(`exit ${x.id}: unknown edge "${id}"`);
        const out = otherEnd(edge, node);
        // Inward: from its outer end, back toward the runway.
        if (!forbidden.some((f) => f.edge === id && f.from === out)) forbidden.push({ edge: id, from: out, why: 'way-out', taxiway: edge.name ?? null });
        node = out;
      }
    }
  }
  for (const ex of spec.exceptions) {
    const i = forbidden.findIndex((f) => f.edge === ex.edge && f.from === ex.from);
    if (i < 0) throw new Error(`flow exception ${ex.edge} from ${ex.from} (${ex.reason}) forbids nothing`);
    forbidden.splice(i, 1);
  }
  const byEdge = new Map<EdgeId, Set<NodeId>>();
  for (const f of forbidden) byEdge.set(f.edge, (byEdge.get(f.edge) ?? new Set()).add(f.from));
  const partners = new Map<string, { edge: EdgeId; from: NodeId }[]>();
  const pairUp = (x: { edge: EdgeId; from: NodeId }, y: { edge: EdgeId; from: NodeId }) => {
    const key = `${x.from}>${x.edge}`;
    partners.set(key, [...(partners.get(key) ?? []), y]);
  };
  for (const pair of spec.alongside) {
    const [ea, eb] = [index.edges.get(pair.a.edge), index.edges.get(pair.b.edge)];
    if (!ea || !eb) throw new Error(`alongside pair (${pair.reason}): unknown edge ${!ea ? pair.a.edge : pair.b.edge}`);
    for (const [x, e] of [[pair.a, ea], [pair.b, eb]] as const) {
      if (e.from !== x.from && e.to !== x.from) throw new Error(`alongside pair (${pair.reason}): ${x.from} isn't an end of ${x.edge}`);
    }
    // The same way along each, and the other way along each.
    const back = (x: { edge: EdgeId; from: NodeId }, e: typeof ea) => ({ edge: x.edge, from: otherEnd(e, x.from) });
    pairUp(pair.a, pair.b);
    pairUp(pair.b, pair.a);
    pairUp(back(pair.a, ea), back(pair.b, eb));
    pairUp(back(pair.b, eb), back(pair.a, ea));
  }
  return {
    allowed: (edge, from) => !(byEdge.get(edge)?.has(from) ?? false),
    alongside: (edge, from) => partners.get(`${from}>${edge}`) ?? [],
    forbidden,
  };
}

/** Ring `name` walked once round from its first edge in file order. Throws unless it's a simple loop. */
function ringWalk(index: AirportIndex, name: string): { edge: EdgeId; from: NodeId; to: NodeId }[] {
  const ringEdges = (node: NodeId) => edgesAt(index, node).filter((e) => e.kind === 'taxiway' && e.name === name);
  const all = index.airport.edges.filter((e) => e.kind === 'taxiway' && e.name === name);
  const first = all[0];
  if (!first) throw new Error(`no taxiway ${name}`);
  const walk: { edge: EdgeId; from: NodeId; to: NodeId }[] = [];
  let [node, edge] = [first.from, first];
  for (;;) {
    const to = otherEnd(edge, node);
    walk.push({ edge: edge.id, from: node, to });
    if (to === first.from) break;
    const onward = ringEdges(to).filter((e) => e.id !== edge.id);
    const next = onward[0];
    if (ringEdges(to).length !== 2 || !next || walk.length > all.length) throw new Error(`taxiway ${name} isn't a simple loop at ${to}`);
    [node, edge] = [to, next];
  }
  if (walk.length !== all.length) throw new Error(`taxiway ${name} isn't one loop: the walk covers ${walk.length} of its ${all.length} edges`);
  return walk;
}

/** Twice the signed area of the polygon through `nodes` (x east, y north): negative is clockwise. */
function signedArea(index: AirportIndex, nodes: NodeId[]): number {
  let area = 0;
  nodes.forEach((id, i) => {
    const [a, b] = [index.nodes.get(id), index.nodes.get(nodes[(i + 1) % nodes.length] ?? '')];
    if (!a || !b) throw new Error(`unknown node near "${id}"`);
    area += a.x * b.y - b.x * a.y;
  });
  return area;
}
