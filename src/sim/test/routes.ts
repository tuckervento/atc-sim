// Route finding for the test bot (PLAN 1.14). The sim never finds its own way (route.ts: the
// route names every taxiway), so the bot, like a controller, picks the way and says it as a
// `via` list:
// - Search: shortest path (Dijkstra) over (node, edge arrived by) on open taxiway edges, never
//   straight back, never a direction the flow rules forbid (flows.ts), never an avoided move.
//   Crossing a runway the configuration uses costs ACTIVE_CROSSING_M more: the bot crosses one
//   only where it must (31R's north side), never to save taxi distance. A turn onto, along or
//   off an unnamed connector is never sharper than CONNECTOR_MAX_TURN_DEG, as the resolver's,
//   except in the lead-out: from the start along unnamed edges only (a pad spot's way off), where
//   the resolver takes any turn (route.ts, `leadOut`).
// - Say it: the path's taxiway names in order, repeats collapsed; the first name is kept even
//   when it's the taxiway the aircraft is on. Turns are guessed with `turnPicks` where the path
//   changes taxiway.
// - Judge: `resolveRoute`, the sim's own resolver. A resolved path is taken only if it keeps the
//   flows and reaches the goal (for a ramp, the entrance asked for: the resolver prefers
//   arrival-marked ones). Otherwise it's repaired a turn at a time: where the answer is ambiguous,
//   or the path went another way where the search turned, the turn the search took; on the item
//   an unable reason names, none, then left, then right. Ambiguous in the lead-out, the first
//   item's turn is what settles it (none, left, right); failing that, the search avoids its move
//   there and so names another first taxiway (South's loop spot, left by Q5 not Q6).
// - Steer: failing that, the search avoids one turn (an edge, from the edge it was reached by)
//   and runs again, up to MAX_TRIES times: where the resolver left its path; the turn onto the
//   taxiway an unable reason names; a junction with an item's taxiway the search passed before
//   turning onto it (the resolver turns at the first one: A/VA); or the second use of an edge,
//   which the resolver never makes.
// Results are cached per airport, flow rules, start and goal.

import { edgeLength, edgePolyline, edgesAt, otherEnd, type AirportIndex } from '../../airport/graph.ts';
import type { DepartureLineId, Edge, EdgeId, HoldingAreaId, NodeId, RampHandoffId, RunwayEndDesignator, TerminalId } from '../../airport/types.ts';
import type { RouteItem, Taxi, Turn } from '../commands.ts';
import { CONNECTOR_MAX_TURN_DEG, resolveRoute, turnPicks, type RoutePath, type RouteStart } from '../route.ts';
import { placeOf } from '../track.ts';
import type { Aircraft } from '../world.ts';
import type { FlowRules } from './flows.ts';

export type RouteGoal =
  /** To the end's first departure line in use, or to `line`, one of the end's (runway-configs 3.6: the bot's overflow). */
  | { kind: 'runway'; end: RunwayEndDesignator; line?: DepartureLineId }
  | { kind: 'ramp'; terminal: TerminalId; handoff: RampHandoffId }
  /** A holding area by id, any of its spots: the resolver picks the nearest along the way in. */
  | { kind: 'holding'; area: HoldingAreaId };

/** The clearance's destination for `goal`, as typed: "31L", "ramp T4", "pad kilo", "penalty quebec", "hardstand south". */
export function goalText(index: AirportIndex, goal: RouteGoal): string {
  if (goal.kind === 'runway') return goal.end;
  if (goal.kind === 'ramp') return `ramp ${goal.terminal}`;
  const word = holdingWord(index, goal.area);
  if (!DESTINATION_WORDS.has(goal.area.toLowerCase())) return `${word} ${goal.area}`;
  // An id the syntax takes as a destination word (TEST's 'hardstand'): unnamed, which the sim
  // resolves to the only one of its kind (docs/terse-syntax.md).
  const area = index.airport.holdingAreas.find((a) => a.id === goal.area);
  if (index.airport.holdingAreas.filter((a) => a.kind === area?.kind).length !== 1) throw new Error(`holding area "${goal.area}" can't be named in a taxi, and isn't the only one of its kind`);
  return word;
}

/** Destination words of the terse syntax: an area id equal to one can't follow its kind's word. */
const DESTINATION_WORDS: ReadonlySet<string> = new Set(['ramp', 'pad', 'penalty', 'hardstand', 'hangar']);

function holdingWord(index: AirportIndex, id: HoldingAreaId): 'pad' | 'penalty' | 'hardstand' {
  const area = index.airport.holdingAreas.find((a) => a.id === id);
  if (!area) throw new Error(`no holding area ${id}`);
  return area.kind === 'penaltyBox' ? 'penalty' : area.kind;
}

export interface FoundRoute {
  /** The clearance's route as typed: "KF L:B J Z". */
  via: string;
  items: RouteItem[];
  path: RoutePath;
  lengthM: number;
}

/** Searches, each with one more avoided move. */
export const MAX_TRIES = 40;
/** The extra cost of crossing a runway in use: more than any detour on the airport. */
export const ACTIVE_CROSSING_M = 20_000;

/** Where a new clearance would start for `ac`: as apply.ts's `routeStartOf` (not exported). */
export function routeStart(ac: Aircraft): RouteStart {
  const place = placeOf(ac.track, ac.s);
  const nodeIndex = place.kind === 'node' ? place.i : place.i + 1;
  const node = ac.track.nodes[nodeIndex];
  if (node === undefined) throw new Error(`${ac.callsign}: track node ${nodeIndex} is missing`);
  const arrivedVia = nodeIndex > 0 ? (ac.track.edges[nodeIndex - 1] ?? null) : null;
  return { node, arrivedVia, terminal: ac.terminal, ...(ac.airline === null ? {} : { airline: ac.airline }) };
}

/** The typed form of a route: "KF L:B J Z" (a name starting with a digit gets '#'). */
export function viaText(items: RouteItem[]): string {
  return items.map((it) => `${it.turn === null ? '' : it.turn === 'left' ? 'L:' : 'R:'}${/^\d/.test(it.taxiway) ? '#' : ''}${it.taxiway}`).join(' ');
}

const caches = new WeakMap<AirportIndex, Map<FlowRules | null, Map<string, FoundRoute | null>>>();

/** A route from `start` to `goal` that the resolver follows, keeping `rules`; null if none was found. */
export function findRoute(index: AirportIndex, start: RouteStart, goal: RouteGoal, rules: FlowRules | null): FoundRoute | null {
  let byRules = caches.get(index);
  if (!byRules) caches.set(index, (byRules = new Map()));
  let cache = byRules.get(rules);
  if (!cache) byRules.set(rules, (cache = new Map()));
  const key = `${start.node}|${start.arrivedVia ?? ''}|${start.terminal ?? ''}|${goal.kind}:${goal.kind === 'runway' ? `${goal.end}/${goal.line ?? ''}` : goal.kind === 'ramp' ? `${goal.terminal}/${goal.handoff}` : goal.area}`;
  if (cache.has(key)) return cache.get(key) ?? null;
  const found = search(index, start, goal, rules);
  cache.set(key, found);
  return found;
}

/** `findRoute`'s tries, one line each, uncached: why a route wasn't found. */
export function explainRoute(index: AirportIndex, start: RouteStart, goal: RouteGoal, rules: FlowRules | null): string[] {
  const lines: string[] = [];
  search(index, start, goal, rules, (line) => lines.push(line));
  return lines;
}

function search(index: AirportIndex, start: RouteStart, goal: RouteGoal, rules: FlowRules | null, log?: (line: string) => void): FoundRoute | null {
  const target = goalOf(index, goal);
  const avoid = new Set<string>();
  for (let tryNo = 0; tryNo < MAX_TRIES; tryNo++) {
    const path = shortest(index, start, target, rules, avoid);
    if (path === null) {
      log?.(`try ${tryNo + 1}: no path keeps the flows${avoid.size > 0 ? ` and avoids ${[...avoid].join(', ')}` : ''}`);
      return null;
    }
    log?.(`try ${tryNo + 1}: search path ${path.edges.map((e, i) => `${index.edges.get(e)?.name ?? '·'}@${path.nodes[i + 1]}`).join(' ')}`);
    // The resolver never takes an edge twice (T7's VA leaves by A's 21 m, so a later lap of A can't pass it).
    const again = path.edges.findIndex((e, i) => path.edges.indexOf(e) < i);
    const judged: Judged = again >= 0 ? { kind: 'no', diverged: again } : judge(index, start, goal, rules, path, log);
    if (judged.kind === 'ok') return judged.route;
    // Steer the search off the move where the resolver left it, or that the unable reason names.
    const at = judged.diverged;
    const [n, e] = at === null ? [undefined, undefined] : [path.nodes[at], path.edges[at]];
    const arrived = at === null ? null : at === 0 ? start.arrivedVia : (path.edges[at - 1] ?? null);
    if (n === undefined || e === undefined || avoid.has(turn(arrived, n, e))) {
      log?.(`try ${tryNo + 1}: nothing left to steer by`);
      return null;
    }
    avoid.add(turn(arrived, n, e));
  }
  return null;
}

interface Target {
  /** The goal nodes (a holding area's spots; else one), and the edges they may be reached by (the line's last edge; the entrance's stub; a spot's lanes). */
  nodes: Set<NodeId>;
  via: Set<EdgeId>;
  destination: (path: RoutePath) => boolean;
}

function goalOf(index: AirportIndex, goal: RouteGoal): Target {
  if (goal.kind === 'runway') {
    const lines = index.airport.departureLines.filter((l) => l.runwayEnd === goal.end);
    const line = goal.line === undefined ? lines[0] : lines.find((l) => l.id === goal.line);
    if (!line) throw new Error(goal.line === undefined ? `no departure line for ${goal.end}` : `${goal.line} isn't one of ${goal.end}'s lines in use (${lines.map((l) => l.id).join(', ') || 'none'})`);
    const hold = index.airport.holdShorts.find((h) => h.id === line.holdShort);
    const last = line.edges.at(-1);
    if (!hold || last === undefined) throw new Error(`line ${line.id}: no front hold`);
    return { nodes: new Set([hold.node]), via: new Set([last]), destination: (p) => p.destination.kind === 'runway' && p.destination.runwayEnd === goal.end && (goal.line === undefined || p.destination.departureLine === goal.line) };
  }
  if (goal.kind === 'holding') {
    const area = index.airport.holdingAreas.find((a) => a.id === goal.area);
    if (!area) throw new Error(`no holding area ${goal.area}`);
    const via = new Set(area.spots.flatMap((spot) => edgesAt(index, spot).filter((e) => e.kind === 'taxiway').map((e) => e.id)));
    // By one of its entrances only: a lane that only leads out (South's PB link to Q6) can bring an
    // aircraft in backwards, to a spot nothing leads off (1.14).
    const entrances = new Set(area.entrances ?? []);
    const lastName = (p: RoutePath) => p.edges.map((e) => index.edges.get(e)?.name).filter((n) => n !== undefined).at(-1);
    return { nodes: new Set(area.spots), via, destination: (p) => 'holdingArea' in p.destination && p.destination.holdingArea === area.id && entrances.has(lastName(p) ?? '') };
  }
  const handoff = index.airport.rampHandoffs.find((h) => h.id === goal.handoff);
  if (!handoff) throw new Error(`no ramp handoff ${goal.handoff}`);
  const stub = edgesAt(index, handoff.node).filter((e) => e.kind === 'taxiway' && e.name === handoff.name);
  if (stub.length === 0) throw new Error(`ramp handoff ${handoff.id} has no taxiway stub named ${handoff.name}`);
  return { nodes: new Set([handoff.node]), via: new Set(stub.map((e) => e.id)), destination: (p) => p.destination.kind === 'ramp' && p.destination.rampHandoff === handoff.id };
}

const move = (node: NodeId, edge: EdgeId) => `${node}>${edge}`;
/** A move with the edge it was made from: what the search avoids, so the same edge stays usable going straight through. */
const turn = (arrived: EdgeId | null, node: NodeId, edge: EdgeId) => `${arrived ?? ''}>${node}>${edge}`;

interface SearchPath {
  nodes: NodeId[];
  edges: EdgeId[];
}

/** Dijkstra over (node, edge arrived by): open taxiway edges, never straight back, flows kept, avoided moves skipped. */
function shortest(index: AirportIndex, start: RouteStart, target: Target, rules: FlowRules | null, avoid: Set<string>): SearchPath | null {
  const active = activeCrossings(index);
  /** `lead`: still in the lead-out, every edge from the start unnamed. */
  type State = { node: NodeId; via: EdgeId | null; d: number; lead: boolean };
  const key = (s: { node: NodeId; via: EdgeId | null; lead: boolean }) => `${s.node}|${s.via ?? ''}|${s.lead ? 'L' : ''}`;
  const dist = new Map<string, number>();
  const prev = new Map<string, { from: string; node: NodeId; edge: EdgeId }>();
  const heap: State[] = [];
  const push = (s: State) => {
    heap.push(s);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      const [a, b] = [heap[p], heap[i]];
      if (!a || !b || a.d <= b.d) break;
      [heap[p], heap[i]] = [b, a];
      i = p;
    }
  };
  const pop = (): State | undefined => {
    const top = heap[0];
    const last = heap.pop();
    if (heap.length > 0 && last) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        let m = i;
        if ((heap[l]?.d ?? Infinity) < (heap[m]?.d ?? Infinity)) m = l;
        if ((heap[r]?.d ?? Infinity) < (heap[m]?.d ?? Infinity)) m = r;
        if (m === i) break;
        const [a, b] = [heap[i], heap[m]];
        if (!a || !b) break;
        [heap[i], heap[m]] = [b, a];
        i = m;
      }
    }
    return top;
  };
  const startEdge = start.arrivedVia === null ? undefined : index.edges.get(start.arrivedVia);
  const first = { node: start.node, via: start.arrivedVia, d: 0, lead: startEdge?.name === undefined };
  dist.set(key(first), 0);
  push(first);
  for (let s = pop(); s !== undefined; s = pop()) {
    const k = key(s);
    if (s.d > (dist.get(k) ?? Infinity)) continue;
    if (target.nodes.has(s.node) && s.via !== null && target.via.has(s.via) && s.d > 0) {
      const nodes: NodeId[] = [s.node];
      const edges: EdgeId[] = [];
      for (let c = prev.get(k); c !== undefined; c = prev.get(c.from)) {
        edges.unshift(c.edge);
        nodes.unshift(c.node);
      }
      return { nodes, edges };
    }
    for (const e of edgesAt(index, s.node)) {
      if (e.kind !== 'taxiway' || e.closed !== undefined || e.id === s.via) continue;
      if (rules !== null && !rules.allowed(e.id, s.node)) continue;
      if (avoid.has(turn(s.via, s.node, e.id))) continue;
      if (!s.lead && s.via !== null && sharpConnector(index, s.via, s.node, e)) continue;
      const next = { node: otherEnd(e, s.node), via: e.id, d: s.d + edgeLength(index, e) + (active.has(move(s.node, e.id)) ? ACTIVE_CROSSING_M : 0), lead: s.lead && e.name === undefined };
      const nk = key(next);
      if (next.d < (dist.get(nk) ?? Infinity)) {
        dist.set(nk, next.d);
        prev.set(nk, { from: k, node: s.node, edge: e.id });
        push(next);
      }
    }
  }
  return null;
}

/** Whether going from `via` onto `next` at `node` is a turn onto, along or off an unnamed connector sharper than the resolver takes. */
function sharpConnector(index: AirportIndex, via: EdgeId, node: NodeId, next: Edge): boolean {
  const before = index.edges.get(via);
  if (!before || (before.name !== undefined && next.name !== undefined)) return false;
  return turnDeg(index, before, node, next) > CONNECTOR_MAX_TURN_DEG;
}

/** The turn from arriving at `node` along `a` to leaving along `b`, degrees (0 straight on, 180 straight back). */
function turnDeg(index: AirportIndex, a: Edge, node: NodeId, b: Edge): number {
  const pa = edgePolyline(index, a);
  const pb = edgePolyline(index, b);
  const inA = a.to === node ? pa : [...pa].reverse();
  const outB = b.from === node ? pb : [...pb].reverse();
  const [p, q] = [inA[inA.length - 2], inA[inA.length - 1]];
  const [r, t] = [outB[0], outB[1]];
  if (!p || !q || !r || !t) throw new Error(`edges ${a.id}, ${b.id} have no shape`);
  const h1 = Math.atan2(q[0] - p[0], q[1] - p[1]);
  const h2 = Math.atan2(t[0] - r[0], t[1] - r[1]);
  const d = Math.abs(((h2 - h1) * 180) / Math.PI) % 360;
  return d > 180 ? 360 - d : d;
}

const crossingCache = new WeakMap<AirportIndex, Set<string>>();

/** The moves into a runway the default configuration uses: its runway hold lines, as (node, edge). */
function activeCrossings(index: AirportIndex): Set<string> {
  const cached = crossingCache.get(index);
  if (cached) return cached;
  const airport = index.airport;
  const id = airport.defaultConfiguration ?? airport.configurations[0]?.id;
  const ends = airport.configurations.find((c) => c.id === id)?.runways.map((r) => r.end) ?? [];
  const runways = new Set(ends.map((end) => index.runwayEnds.get(end)?.runway.id));
  const moves = new Set(airport.holdShorts.filter((h) => h.kind === 'runway' && h.runways.some((r) => runways.has(r))).map((h) => move(h.node, h.towardEdge)));
  crossingCache.set(index, moves);
  return moves;
}

type Judged = { kind: 'ok'; route: FoundRoute } | { kind: 'no'; diverged: number | null };

/**
 * The search path said as a route, and what the resolver makes of it. A route the resolver
 * can't follow is repaired a turn at a time (the item the answer names: none, left, right),
 * and failing that, the search is steered off the move onto the first item repaired.
 */
function judge(index: AirportIndex, start: RouteStart, goal: RouteGoal, rules: FlowRules | null, path: SearchPath, log?: (line: string) => void): Judged {
  const { items, starts } = itemsOf(index, start, path);
  if (items.length === 0) return { kind: 'no', diverged: null };
  const to: Taxi['to'] =
    goal.kind === 'runway'
      ? { kind: 'runway', name: goal.end }
      : goal.kind === 'ramp'
        ? { kind: 'ramp', name: goal.terminal }
        : { kind: holdingWord(index, goal.area) === 'penalty' ? 'penalty-box' : holdingWord(index, goal.area) === 'pad' ? 'pad' : 'hardstand', name: goal.area };
  const target = goalOf(index, goal);
  const tried = new Set<string>(items.map((it, i) => `${i}:${it.turn}`));
  let firstRepaired: number | null = null;
  // The lead-out: the path's nodes before its first named edge, when the start is off any taxiway.
  const startEdge = start.arrivedVia === null ? undefined : index.edges.get(start.arrivedVia);
  const leadOut = startEdge?.name === undefined ? path.nodes.slice(0, (starts[0] ?? 0) + 1) : [];
  /** Where the answer was ambiguous in the lead-out: the first item's turns are tried there, then the search steers off it. */
  let leadAmbiguous: number | null = null;
  const nextFirstTurn = (): boolean => {
    const turn = ([null, 'left', 'right'] as const).find((t) => !tried.has(`0:${t}`));
    const item = items[0];
    if (turn === undefined || !item) return false;
    tried.add(`0:${turn}`);
    item.turn = turn;
    return true;
  };
  const steer = (item: number | null) => ({ kind: 'no' as const, diverged: item === null ? null : (passedJunction(index, path, items, starts, item) ?? starts[item] ?? null) });
  /** The next turn not yet tried on item `i` (none, left, right), set on it; false if all were. */
  const retry = (i: number): boolean => {
    const item = items[i];
    if (i <= 0 || !item) return false;
    const turn = ([null, 'left', 'right'] as const).find((t) => !tried.has(`${i}:${t}`));
    if (turn === undefined) return false;
    tried.add(`${i}:${turn}`);
    item.turn = turn;
    firstRepaired ??= i;
    return true;
  };
  const named = (name: string | undefined) => items.findIndex((it, i) => i > 0 && it.taxiway === name);
  for (let attempt = 0; attempt <= 3 * items.length; attempt++) {
    const taxi: Taxi = { type: 'taxi', to, via: items.map((it) => ({ ...it })), holdShort: [] };
    const result = resolveRoute(index, taxi, start);
    log?.(`  ${viaText(taxi.via)}: ${result.type === 'path' ? `path to ${JSON.stringify(result.destination)}` : result.type === 'unable' ? `unable: ${result.reason}` : `ambiguous at ${result.node} onto ${result.taxiway}`}`);
    if (result.type === 'path') {
      const ok = result.edges.every((e, i) => rules === null || rules.allowed(e, result.nodes[i] ?? '')) && target.destination(result);
      if (ok) return { kind: 'ok', route: { via: viaText(items), items: taxi.via, path: result, lengthM: result.lengthM } };
      const diverged = divergence(path, result);
      // Gone another way where the search turned onto an item: say the turn it took there.
      const k = diverged === null ? -1 : starts.indexOf(diverged);
      const node = diverged === null ? undefined : path.nodes[diverged];
      if (k > 0 && node !== undefined) {
        const fix = turnFromSearch(index, path, items, node, items[k]?.taxiway ?? '', k);
        if (fix !== null && !tried.has(`${fix.item}:${fix.turn}`)) {
          tried.add(`${fix.item}:${fix.turn}`);
          const item = items[fix.item];
          if (item) item.turn = fix.turn;
          firstRepaired ??= fix.item;
          continue;
        }
      }
      // A repaired turn that resolves the wrong way: its other turns first.
      if (firstRepaired !== null && retry(firstRepaired)) continue;
      return diverged !== null ? { kind: 'no', diverged } : steer(firstRepaired);
    }
    if (result.type === 'ambiguous') {
      const fix = turnFromSearch(index, path, items, result.node, result.taxiway);
      if (fix !== null && !tried.has(`${fix.item}:${fix.turn}`)) {
        tried.add(`${fix.item}:${fix.turn}`);
        const item = items[fix.item];
        if (item) item.turn = fix.turn;
        firstRepaired ??= fix.item;
        continue;
      }
      // Ambiguous in the lead-out: the first item's turn, else steer off the search's move there.
      if (leadOut.includes(result.node)) {
        leadAmbiguous ??= path.nodes.indexOf(result.node);
        if (nextFirstTurn()) continue;
        return { kind: 'no', diverged: leadAmbiguous };
      }
      // The resolver meets the taxiway before the search turned onto it: steer off that turn.
      return steer(firstRepaired ?? named(result.taxiway));
    }
    // Settling a lead-out ambiguity by the first item's turn: on through its turns, then steer off it.
    if (leadAmbiguous !== null) {
      if (nextFirstTurn()) continue;
      return { kind: 'no', diverged: leadAmbiguous };
    }
    const pair = reasonPair(result.reason);
    if (pair !== null) {
      // The item the reason is about: X turned onto the way it says, or X just before Y.
      const [x, y, side] = pair;
      const k = y === undefined ? items.findIndex((it, i) => i > 0 && it.taxiway === x && it.turn === side) : items.findIndex((it, i) => it.taxiway === x && items[i + 1]?.taxiway === y);
      if (retry(k) || (y !== undefined && retry(k + 1))) continue;
      const at = boundaryFromReason(index, path, result.reason);
      return at !== null ? { kind: 'no', diverged: at } : steer(firstRepaired);
    }
    return steer(firstRepaired ?? items.length - 1);
  }
  return steer(firstRepaired);
}

/**
 * What an unable reason is about, in route order: [X, undefined, side] for "taxiway X doesn't go
 * left from …"; [X, Y] for "X doesn't reach Y", "X and Y don't meet" or "the turn onto Y …
 * branch of X". null for any other reason.
 */
function reasonPair(reason: string): [string, string | undefined, Turn | null] | null {
  const turn = /^taxiway (\S+) doesn't go (left|right) from /.exec(reason);
  if (turn?.[1]) return [turn[1], undefined, turn[2] === 'left' ? 'left' : 'right'];
  const pair = /^taxiways? (\S+) (?:doesn't reach|and) (\S+)/.exec(reason);
  if (pair?.[1] && pair[2]) return [pair[1], pair[2], null];
  const sharp = /^the turn onto (\S+) at .* branch of (\S+)$/.exec(reason);
  if (sharp?.[1] && sharp[2]) return [sharp[2], sharp[1], null];
  return null;
}

/**
 * For an unable route, the search path's move onto the taxiway the reason says it can't get
 * onto ("taxiway X doesn't reach Y", "taxiways X and Y don't meet", "the turn onto Y … branch of
 * X"): the first edge after the path's last X edge before Y. null if the reason names no such pair.
 */
function boundaryFromReason(index: AirportIndex, path: SearchPath, reason: string): number | null {
  const pair =
    /^taxiways? (\S+) (?:doesn't reach|and) (\S+)/.exec(reason)?.slice(1, 3) ??
    /^the turn onto (\S+) at .* branch of (\S+)$/.exec(reason)?.slice(1, 3).reverse() ??
    null;
  if (pair === null) return null;
  const [x, y] = pair;
  const name = (i: number) => index.edges.get(path.edges[i] ?? '')?.name;
  const onX = path.edges.findIndex((_, i) => name(i) === x);
  const toY = path.edges.findIndex((_, i) => i > onX && name(i) === y);
  if (onX < 0 || toY < 0) return null;
  for (let i = toY - 1; i >= onX; i--) if (name(i) === x) return i + 1;
  return null;
}

/**
 * Where the search path, on the item before `item`, went on past a junction with `item`'s
 * taxiway before turning onto it: the resolver turns at the first such junction, so that's the
 * move to steer off (A/VA: from A clockwise, VA's crossing toward B comes 21 m before its stub).
 */
function passedJunction(index: AirportIndex, path: SearchPath, items: RouteItem[], starts: number[], item: number): number | null {
  const [from, to, name] = [starts[item - 1], starts[item], items[item]?.taxiway];
  if (from === undefined || to === undefined || name === undefined) return null;
  for (let i = from + 1; i < to; i++) {
    const node = path.nodes[i];
    if (node !== undefined && edgesAt(index, node).some((e) => e.name === name && e.closed === undefined)) return i;
  }
  return null;
}

/** The first index where the resolved path leaves the searched one (null: it doesn't, or ran past it). */
function divergence(path: SearchPath, resolved: RoutePath): number | null {
  for (let i = 0; i < path.edges.length; i++) if (resolved.edges[i] !== path.edges[i]) return i;
  return null;
}

/**
 * The path's taxiway names in order, repeats collapsed, each with the turn the search took onto
 * it; and the index of each item's first edge in the path.
 */
function itemsOf(index: AirportIndex, start: RouteStart, path: SearchPath): { items: RouteItem[]; starts: number[] } {
  const items: RouteItem[] = [];
  const starts: number[] = [];
  // Where the path left the last named edge before each new name: the junction the turn is at.
  let lastNamed: { node: NodeId; edge: EdgeId } | null = start.arrivedVia === null ? null : { node: start.node, edge: start.arrivedVia };
  path.edges.forEach((id, i) => {
    const edge = index.edges.get(id);
    const node = path.nodes[i];
    if (!edge || node === undefined) throw new Error(`search path edge ${i} is missing`);
    if (edge.name === undefined) return;
    if (items.at(-1)?.taxiway !== edge.name) {
      const junction = lastNamed;
      items.push({ taxiway: edge.name, turn: items.length === 0 || junction === null ? null : guessTurn(index, path, junction, edge.name) });
      starts.push(i);
    }
    lastNamed = { node: path.nodes[i + 1] ?? node, edge: id };
  });
  return { items, starts };
}

/** The turn onto `name` at `junction` that follows the search path from there; null if straight on or unclear. */
function guessTurn(index: AirportIndex, path: SearchPath, junction: { node: NodeId; edge: EdgeId }, name: string): Turn | null {
  const at = path.nodes.indexOf(junction.node);
  if (at < 0) return null;
  const picks = turnPicks(index, junction.node, junction.edge, name);
  const match = picks.filter((p) => p.edges.every((e, j) => path.edges[at + j] === e));
  const [only] = match;
  if (!only || match.length !== 1 || only.pick === 'straight') return null;
  return only.pick;
}

/**
 * For an ambiguous answer at `node` onto `taxiway` (or a resolved path gone another way there):
 * the turn the search took there, on that item (`onItem`, else the first unturned item of that name).
 */
function turnFromSearch(index: AirportIndex, path: SearchPath, items: RouteItem[], node: NodeId, taxiway: string, onItem: number | null = null): { item: number; turn: Turn } | null {
  const at = path.nodes.indexOf(node);
  const arrived = path.edges[at - 1];
  const item = onItem ?? items.findIndex((it, i) => i > 0 && it.taxiway === taxiway && it.turn === null);
  if (at < 1 || arrived === undefined || item < 0) return null;
  const picks = turnPicks(index, node, arrived, taxiway);
  const match = picks.filter((p) => p.edges.every((e, j) => path.edges[at + j] === e) && p.pick !== 'straight');
  const [only] = match;
  return only && match.length === 1 && only.pick !== 'straight' ? { item, turn: only.pick } : null;
}
