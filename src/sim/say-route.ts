// Saying a drawn route (Phase 3, 3A.1): a path the player draws on the taxi graph becomes the
// transmission a controller would say for it, a taxi with its hold-shorts and crossings. The
// sim's own resolver is the judge: the result is kept only if `resolveRoute` takes it along
// exactly the drawn edges, so a drawn route can't mean something else on the frequency.
//
// - Destination: what the drawn path ends at. A departure line's front hold (its runway), a ramp
//   entrance (the aircraft's terminal if the entrance serves it, else the first it serves), a
//   holding-area spot, or a hangar spot. Anything else can't be said.
// - Via: the path's taxiway names in order, repeats collapsed, unnamed edges left out (they're
//   connectors, lead-outs and ways in, which the resolver takes on its own). The first name is
//   kept even when it's the taxiway the aircraft is on, as a controller says it.
// - Turns: none at first. Where the resolver leaves the drawn path, or can't choose, at the
//   junction where an item is turned onto, that item gets "left", then "right"; the one that
//   carries the resolution past that junction stays. So a turn is said only where it's needed.
//   The resolver turns onto the next taxiway at the first junction with it (PRD §7): a path that
//   passes one and turns onto it later can't be said, and the answer says where.
// - Hold-shorts (marks at path node indices: hold at `nodes[i]` before `edges[i]`): a runway
//   hold line there means "hold short of" that runway; otherwise the taxiway whose hold point
//   the resolver puts exactly there. A taxiway hold-short applies at the first junction with
//   that taxiway, so one marked anywhere else can't be said.
// - Crossings (marks at runway hold lines on the path): "cross <runway> at <taxiway>", after the
//   taxi in the same transmission (a taxi keeps the aircraft's crossings, apply.ts).
// The bot says its searched paths the same way (src/sim/test/routes.ts, `judge`), with search
// steering wound through it; this is the drawn-path half, kept apart (Q: three uses before
// extracting).

import { configurationIdOf, departsFrom, edgesAt, type AirportIndex } from '../airport/graph.ts';
import type { EdgeId, NodeId, RunwayId } from '../airport/types.ts';
import type { Cross, Destination, HoldShortTarget, Instruction, RouteItem, Taxi, Turn } from './commands.ts';
import { resolveRoute, turnPicks, type RoutePath, type RouteResult, type RouteStart } from './route.ts';

/** A path drawn on the taxi graph from the aircraft's position: `edges[i]` runs from `nodes[i]` to `nodes[i + 1]`. */
export interface DrawnPath {
  nodes: NodeId[];
  edges: EdgeId[];
}

/** Path node indices: a hold-short at `nodes[i]` (before `edges[i]`, or at the end), and crossings at runway hold lines. */
export interface RouteMarks {
  holdShorts: number[];
  crossings: number[];
}

export type SaidRoute =
  /**
   * `sentTo`: the drawn node index the said route ends at: the last, unless the drawn path ends
   * off a destination and was pulled back to a clearance limit (3D.4).
   */
  | { ok: true; instructions: Instruction[]; taxi: Taxi; path: RoutePath; sentTo: number }
  /** `at`: the path node index where it can't be said. */
  | { ok: false; reason: string; at: number };

/** Destination words of the terse syntax: an area or hangar id equal to one can't be said as its name. */
const DESTINATION_WORDS: ReadonlySet<string> = new Set(['RAMP', 'PAD', 'PENALTY', 'HARDSTAND', 'HANGAR']);

/**
 * What a controller says for `drawn`, from `start`, with `marks`; or why it can't be said.
 *
 * @throws Error if `drawn` doesn't start at `start.node`, or its edges don't join its nodes:
 *   the caller's bug, not the player's.
 */
export function sayRoute(index: AirportIndex, start: RouteStart, drawn: DrawnPath, marks: RouteMarks = { holdShorts: [], crossings: [] }): SaidRoute {
  checkDrawn(index, start, drawn);
  const to = destinationOf(index, start, drawn);
  if (typeof to !== 'string') return sayTo(index, start, drawn, to, marks);
  return pullBack(index, start, drawn, marks);
}

/**
 * A drawn path that ends off a destination (3D.4, Q 2026-12-08): from its end back toward the
 * aircraft, the first junction where holding short of a named taxiway or runway there says the
 * path up to it exactly, as an open taxi to that limit. Marks beyond it are dropped. Taxiways the
 * path was drawn onto are tried first, then the rest in name order; a runway's hold line too.
 */
function pullBack(index: AirportIndex, start: RouteStart, drawn: DrawnPath, marks: RouteMarks): SaidRoute {
  for (let m = drawn.nodes.length - 1; m >= 1; m--) {
    const targets = limitsAt(index, drawn, m);
    if (targets.length === 0) continue;
    const prefix: DrawnPath = { nodes: drawn.nodes.slice(0, m + 1), edges: drawn.edges.slice(0, m) };
    const before = (ms: number[]) => ms.filter((i) => i < m);
    // At a departure line's front, facing its runway: a taxi to that runway (3B.9; playtest B: drawn
    // just past the front of 31L, it was sent as "hs 13R", and tower never took it).
    const front = frontAt(index, prefix);
    if (front !== null) {
      const said = sayTo(index, start, prefix, { kind: 'runway', name: front }, { holdShorts: before(marks.holdShorts), crossings: before(marks.crossings) });
      if (said.ok) return said;
    }
    for (const target of targets) {
      const said = sayTo(index, start, prefix, { kind: 'limit', target }, { holdShorts: before(marks.holdShorts), crossings: before(marks.crossings) });
      if (said.ok) return said;
    }
  }
  return { ok: false, reason: 'no named taxiway or runway to hold short of on this route', at: drawn.nodes.length - 1 };
}

/** The runway end whose departure line's front hold line `drawn` ends on, facing the runway; null if none, or that end doesn't depart. */
function frontAt(index: AirportIndex, drawn: DrawnPath): string | null {
  const [node, arrivedBy] = [drawn.nodes.at(-1), drawn.edges.at(-1)];
  const airport = index.airport;
  const line = airport.departureLines.find((l) => {
    if (!departsFrom(airport, l.runwayEnd)) return false;
    const hold = airport.holdShorts.find((h) => h.id === l.holdShort);
    return hold !== undefined && hold.node === node && hold.towardEdge !== arrivedBy;
  });
  return line?.runwayEnd ?? null;
}

/** What can be held short of at drawn node `m`, arrived at by `edges[m - 1]`: the named taxiways there but that one, and the runways whose hold lines there face away from it. */
function limitsAt(index: AirportIndex, drawn: DrawnPath, m: number): HoldShortTarget[] {
  const node = drawn.nodes[m];
  const arrivedBy = drawn.edges[m - 1];
  if (node === undefined || arrivedBy === undefined) return [];
  const here = index.edges.get(arrivedBy)?.name;
  const onto = index.edges.get(drawn.edges[m] ?? '')?.name;
  const names = [...new Set(edgesAt(index, node).flatMap((e) => (e.kind === 'runway' || e.name === undefined || e.name === here ? [] : [e.name])))];
  names.sort((a, b) => Number(b === onto) - Number(a === onto) || a.localeCompare(b));
  const runways = index.airport.holdShorts
    .filter((h) => h.node === node && h.kind === 'runway' && h.towardEdge !== arrivedBy)
    .flatMap((h) => h.runways.map((r) => designatorOf(index, r)));
  return [...names.map((name) => ({ kind: 'taxiway' as const, name })), ...[...new Set(runways)].map((name) => ({ kind: 'runway' as const, name }))];
}

/** `drawn` said as a taxi to `to`, with `marks`; or why it can't be. */
function sayTo(index: AirportIndex, start: RouteStart, drawn: DrawnPath, to: Destination, marks: RouteMarks): SaidRoute {
  const said = itemsOf(index, drawn);
  if (said.items.length === 0) return { ok: false, reason: 'a route names at least one taxiway, and this one is on none', at: 0 };

  const routed = turnsFor(index, start, drawn, to, said);
  if (!routed.ok) return routed;

  const holds = holdShortsFor(index, start, drawn, routed.taxi, marks.holdShorts);
  if (!holds.ok) return holds;

  const crossings = crossingsFor(index, drawn, holds.path, holds.taxi, marks.crossings);
  if (!crossings.ok) return crossings;

  return { ok: true, instructions: [holds.taxi, ...crossings.crossings], taxi: holds.taxi, path: holds.path, sentTo: drawn.nodes.length - 1 };
}

// ---- the drawn path --------------------------------------------------------------------------

function checkDrawn(index: AirportIndex, start: RouteStart, drawn: DrawnPath): void {
  if (drawn.nodes.length !== drawn.edges.length + 1) throw new Error(`drawn path: ${drawn.nodes.length} nodes for ${drawn.edges.length} edges`);
  if (drawn.nodes[0] !== start.node) throw new Error(`drawn path starts at "${drawn.nodes[0]}", the aircraft at "${start.node}"`);
  drawn.edges.forEach((id, i) => {
    const edge = index.edges.get(id);
    const [a, b] = [drawn.nodes[i], drawn.nodes[i + 1]];
    if (!edge) throw new Error(`drawn path: unknown edge "${id}"`);
    if (!((edge.from === a && edge.to === b) || (edge.from === b && edge.to === a))) throw new Error(`drawn path: edge "${id}" doesn't join "${a}" and "${b}"`);
  });
}

/** What the drawn path ends at, as a taxi destination; or why that's no destination. */
function destinationOf(index: AirportIndex, start: RouteStart, drawn: DrawnPath): Destination | string {
  const end = drawn.nodes.at(-1);
  const airport = index.airport;
  // Only a line of an end the configuration departs from: elsewhere its front is a hold short (3.1).
  for (const line of airport.departureLines.filter((l) => departsFrom(airport, l.runwayEnd))) {
    const front = airport.holdShorts.find((h) => h.id === line.holdShort);
    if (front?.node === end) return { kind: 'runway', name: line.runwayEnd };
  }
  const handoff = airport.rampHandoffs.find((h) => h.node === end);
  if (handoff) {
    const serves = handoff.terminals ?? airport.terminals.map((t) => t.id);
    const own = start.terminal !== null && serves.includes(start.terminal) ? start.terminal : null;
    const terminal = own ?? serves[0];
    if (terminal === undefined) return `ramp entrance ${handoff.name} serves no terminal`;
    return { kind: 'ramp', name: terminal };
  }
  const area = airport.holdingAreas.find((a) => a.spots.includes(end ?? ''));
  if (area) {
    const kind = area.kind === 'penaltyBox' ? 'penalty-box' : area.kind;
    return { kind, name: sayableName(area.id, airport.holdingAreas.filter((a) => a.kind === area.kind).length) };
  }
  const hangar = airport.hangars.find((h) => h.spots.includes(end ?? ''));
  if (hangar) return { kind: 'hangar', name: sayableName(hangar.id, airport.hangars.length) };
  return 'a route ends at a runway, a ramp entrance, a pad, the penalty box, a hardstand or a hangar';
}

/** An id as said in a destination; null (unnamed: the only one of its kind) where the id is a destination word. */
function sayableName(id: string, ofKind: number): string | null {
  const name = id.toUpperCase();
  if (!DESTINATION_WORDS.has(name)) return name;
  if (ofKind !== 1) throw new Error(`"${id}" can't be said as a destination, and isn't the only one of its kind`);
  return null;
}

interface Items {
  items: RouteItem[];
  /** For each item, the path node index of the junction it's turned onto at (where the previous named edge ended; 0 for the first). */
  junctions: number[];
}

/** The path's taxiway names in order, repeats collapsed, with no turns yet. */
function itemsOf(index: AirportIndex, drawn: DrawnPath): Items {
  const items: RouteItem[] = [];
  const junctions: number[] = [];
  let lastNamedEnd = 0;
  drawn.edges.forEach((id, i) => {
    const name = index.edges.get(id)?.name;
    if (name === undefined) return;
    if (items.at(-1)?.taxiway !== name) {
      items.push({ taxiway: name, turn: null });
      junctions.push(items.length === 1 ? 0 : lastNamedEnd);
    }
    lastNamedEnd = i + 1;
  });
  return { items, junctions };
}

// ---- turns ------------------------------------------------------------------------------------

type Routed = { ok: true; taxi: Taxi; path: RoutePath } | { ok: false; reason: string; at: number };

/**
 * The via list with the turns it needs to resolve to exactly the drawn path.
 * 1. Each item gets the turn the drawn path takes onto it, by geometry (`turnPicks`).
 * 2. If that doesn't resolve to the drawn path, it's repaired a turn at a time: any item, any
 *    turn, kept only if the resolution then follows the drawn path further. The resolver reports
 *    an ambiguity where two whole routes part, which can be well before the item whose turn
 *    settles it (D2's missing "left on A" shows as ambiguous onto C), so every item is a candidate.
 * 3. Then each turn the resolution doesn't need is dropped, until none is: a turn is said only
 *    where it's needed.
 */
function turnsFor(index: AirportIndex, start: RouteStart, drawn: DrawnPath, to: Destination, said: Items): Routed {
  const items = said.items.map((it, k) => ({ ...it, turn: guessTurn(index, start, drawn, it.taxiway, said.junctions[k] ?? 0) }));
  const resolve = () => {
    const taxi: Taxi = { type: 'taxi', to, via: items.map((it) => ({ ...it })), holdShort: [] };
    const result = resolveRoute(index, taxi, start);
    return { taxi, result, off: offAt(drawn, result) };
  };
  let now = resolve();
  while (now.off !== DONE) {
    let better: typeof now | null = null;
    for (const i of items.keys()) {
      const item = items[i];
      if (!item) continue;
      const was = item.turn;
      for (const turn of (['left', 'right', null] as const).filter((t) => t !== was)) {
        item.turn = turn;
        const tried = resolve();
        if (tried.off > now.off) {
          better = tried;
          break;
        }
      }
      if (better) break;
      item.turn = was;
    }
    if (!better) return { ok: false, reason: cantSay(index, drawn, now.result, now.off), at: Math.max(0, now.off) };
    now = better;
  }
  // Drop turns the resolution doesn't need, until a pass drops none.
  for (let dropped = true; dropped; ) {
    dropped = false;
    for (const item of items) {
      if (item.turn === null) continue;
      const was = item.turn;
      item.turn = null;
      const tried = resolve();
      if (tried.off === DONE) {
        now = tried;
        dropped = true;
      } else item.turn = was;
    }
  }
  if (now.result.type !== 'path') throw new Error('sayRoute: followed the drawn path without a path');
  return { ok: true, taxi: now.taxi, path: now.result };
}

/**
 * The turn the drawn path takes onto `taxiway` at path node `junction`, by the resolver's own
 * geometry (`turnPicks`): null where it goes straight on, where nothing arrives there with a
 * heading, or where the drawn edges match no single way.
 */
function guessTurn(index: AirportIndex, start: RouteStart, drawn: DrawnPath, taxiway: string, junction: number): Turn | null {
  const node = drawn.nodes[junction];
  const arrived = junction === 0 ? start.arrivedVia : drawn.edges[junction - 1];
  if (node === undefined || arrived === null || arrived === undefined) return null;
  // Already on it (the first item, where the aircraft is): no turn onto it, as the resolver says.
  if (index.edges.get(arrived)?.name === taxiway) return null;
  const matches = turnPicks(index, node, arrived, taxiway).filter((p) => p.edges.every((e, j) => drawn.edges[junction + j] === e));
  const [only] = matches;
  return matches.length === 1 && only && only.pick !== 'straight' ? only.pick : null;
}

/** `offAt` for a resolution that follows the whole drawn path. */
const DONE = Number.POSITIVE_INFINITY;

/**
 * How far along the drawn path `result` follows it: the first path node index where it leaves
 * (an ambiguous answer: the node it can't choose at); DONE if it follows all of it; -1 if unable.
 */
function offAt(drawn: DrawnPath, result: RouteResult): number {
  if (result.type === 'unable') return -1;
  if (result.type === 'ambiguous') return drawn.nodes.indexOf(result.node);
  for (let i = 0; i < drawn.edges.length; i++) if (result.edges[i] !== drawn.edges[i]) return i;
  return result.edges.length === drawn.edges.length ? DONE : drawn.edges.length;
}

function cantSay(index: AirportIndex, drawn: DrawnPath, result: RouteResult, off: number): string {
  if (result.type === 'unable') return `no clearance follows this route: ${result.reason}`;
  const node = drawn.nodes[Math.max(0, off)];
  const there = node === undefined ? '' : ` at ${junctionOf(index, node)}`;
  if (result.type === 'ambiguous') return `no clearance picks this way onto ${result.taxiway}${there}`;
  return `no clearance follows this route${there}: the aircraft turns onto the next taxiway at the first junction with it`;
}

function junctionOf(index: AirportIndex, node: NodeId): string {
  const names = [...new Set(edgesAt(index, node).flatMap((e) => (e.name === undefined ? [] : [e.name])))];
  return names.length === 0 ? node : names.join('/');
}

// ---- hold-shorts and crossings --------------------------------------------------------------

/** The taxi with a hold-short for each mark, each holding exactly where it's marked. */
function holdShortsFor(index: AirportIndex, start: RouteStart, drawn: DrawnPath, taxi: Taxi, marks: number[]): Routed {
  const targets: HoldShortTarget[] = [];
  for (const m of [...marks].sort((a, b) => a - b)) {
    const target = holdTargetAt(index, start, drawn, taxi, targets, m);
    if (target === null) return { ok: false, reason: `no hold-short holds it exactly there: a taxiway hold-short holds at the first junction with that taxiway`, at: m };
    if (!targets.some((t) => t.kind === target.kind && t.name === target.name)) targets.push(target);
  }
  const held: Taxi = { ...taxi, holdShort: targets };
  const result = resolveRoute(index, held, start);
  if (result.type !== 'path' || offAt(drawn, result) !== DONE) return { ok: false, reason: 'the hold-shorts change the route', at: 0 };
  return { ok: true, taxi: held, path: result };
}

/** The hold-short that holds at node index `m` of the drawn path; null if none does. */
function holdTargetAt(index: AirportIndex, start: RouteStart, drawn: DrawnPath, taxi: Taxi, before: HoldShortTarget[], m: number): HoldShortTarget | null {
  const candidates: HoldShortTarget[] = [];
  const lineEnd = m === drawn.nodes.length - 1;
  for (const h of index.airport.holdShorts) {
    const faces = lineEnd ? h.node === drawn.nodes[m] : h.node === drawn.nodes[m] && h.towardEdge === drawn.edges[m];
    if (faces && h.kind === 'runway') for (const r of h.runways) candidates.push({ kind: 'runway', name: designatorOf(index, r) });
  }
  const next = drawn.nodes[m + 1];
  if (next !== undefined) {
    const here = index.edges.get(drawn.edges[m] ?? '')?.name;
    const names = [...new Set(edgesAt(index, next).flatMap((e) => (e.kind === 'runway' || e.name === undefined || e.name === here ? [] : [e.name])))];
    const onto = index.edges.get(drawn.edges[m + 1] ?? '')?.name;
    names.sort((a, b) => Number(b === onto) - Number(a === onto) || a.localeCompare(b));
    for (const name of names) candidates.push({ kind: 'taxiway', name });
  }
  for (const target of candidates) {
    const result = resolveRoute(index, { ...taxi, holdShort: [...before, target] }, start);
    if (result.type !== 'path' || offAt(drawn, result) !== DONE) continue;
    const hold = result.clearanceHolds.find((c) => c.target.kind === target.kind && c.target.name === target.name);
    if (!hold) continue;
    // A runway hold-short holds at every hold line of that runway, where it stops anyway: it's
    // enough that this is one of them. A taxiway hold-short holds only at its first junction.
    if (target.kind === 'runway' ? hold.at.some((p) => p.index === m) : hold.at[0]?.index === m) return target;
  }
  return null;
}

/**
 * A runway as a hold-short or crossing names it: the end in use in the airport's configuration, as
 * tower says it (tower.ts `designators`; 3B.9: a route drawn onto 31L said "13R"); else its first.
 */
function designatorOf(index: AirportIndex, runway: RunwayId): string {
  const found = index.airport.runways.find((r) => r.id === runway);
  if (!found) throw new Error(`unknown runway "${runway}"`);
  const config = index.airport.configurations.find((c) => c.id === configurationIdOf(index.airport));
  const inUse = found.ends.find((e) => config?.runways.some((r) => r.end === e.designator));
  return (inUse ?? found.ends[0]).designator;
}

/** A crossing for each mark at a runway hold line on the path, in path order. */
function crossingsFor(index: AirportIndex, drawn: DrawnPath, path: RoutePath, taxi: Taxi, marks: number[]): { ok: true; crossings: Cross[] } | { ok: false; reason: string; at: number } {
  const crossings: Cross[] = [];
  for (const m of [...new Set(marks)].sort((a, b) => a - b)) {
    const line = path.holdShorts.find((h) => h.index === m && h.kind === 'runway');
    if (!line) return { ok: false, reason: 'a crossing is marked where the route meets no runway hold line', at: m };
    const runways = line.runways.map((r) => designatorOf(index, r));
    const held = taxi.holdShort.find((t) => t.kind === 'runway' && runways.includes(t.name));
    if (held) return { ok: false, reason: `runway ${held.name} is marked both to hold short of and to cross`, at: m };
    const at = index.edges.get(drawn.edges[m] ?? '')?.name ?? null;
    crossings.push({ type: 'cross', runways, at });
  }
  return { ok: true, crossings };
}
