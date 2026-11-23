// Route names checked against the airport (P.9). The interpreter hears "bravo juliet" and may
// write `BJ`, or "charlie charlie one" and write `CC1` (investigations/2.10-voice-play.md, fact 3).
// The reader knows only syntax, so a name that is no taxiway or ramp lane at the airport gets here:
// one that splits, one way only, into names that exist and meet on the airport's graph is split
// (`BJ` is `B J`); any other unknown name makes the answer not understood. Built from airport
// data, so no airport is named in code. Only route items are checked: a taxi's `via` and a
// correction's `via`. Hold-short targets, crossing places and destinations are not.

import { edgesAt, indexAirport, type AirportIndex } from '../airport/graph.ts';
import type { Airport } from '../airport/types.ts';
import type { Instruction, RouteItem, Transmission } from '../sim/commands.ts';
import { edgeNames } from './prompt.ts';

export type RouteNamesChecked = { ok: true; command: Transmission } | { ok: false; reason: string };

interface Known {
  index: AirportIndex;
  names: ReadonlySet<string>;
}

const knownByAirport = new WeakMap<Airport, Known>();

function known(airport: Airport): Known {
  let k = knownByAirport.get(airport);
  if (k === undefined) {
    k = { index: indexAirport(airport), names: new Set([...edgeNames(airport, 'taxiway'), ...edgeNames(airport, 'rampLane')]) };
    knownByAirport.set(airport, k);
  }
  return k;
}

/** Whether a taxiway or ramp lane named `a` shares a node with one named `b`. */
function meet({ index, names }: Known, a: string, b: string): boolean {
  for (const edge of index.airport.edges) {
    if (edge.name !== a) continue;
    for (const node of [edge.from, edge.to]) {
      if (edgesAt(index, node).some((e) => e.name === b && names.has(b))) return true;
    }
  }
  return false;
}

/**
 * Every way `name` is a run of two or more known names, each meeting the one before it. A name
 * doesn't follow itself: it meets itself everywhere, but "QQ" isn't "Q Q". Stops
 * counting at two: more than one way is all the caller needs to know.
 */
function splits(k: Known, name: string): string[][] {
  const found: string[][] = [];
  const grow = (rest: string, parts: string[]): void => {
    if (found.length > 1) return;
    if (rest === '') {
      if (parts.length > 1) found.push(parts);
      return;
    }
    for (let n = 1; n <= rest.length; n++) {
      const part = rest.slice(0, n);
      const prev = parts[parts.length - 1];
      if (k.names.has(part) && (prev === undefined || (prev !== part && meet(k, prev, part)))) grow(rest.slice(n), [...parts, part]);
    }
  };
  grow(name, []);
  return found;
}

/**
 * The command with its route names made airport names, or why it can't be: "no taxiway X at
 * <airport id>". A split item's turn stays on its first part.
 */
export function checkRouteNames(airport: Airport, command: Transmission): RouteNamesChecked {
  // An unknown station's transmission is only say-again: no route.
  if (command.callsign === null) return { ok: true, command };
  const k = known(airport);
  let unknown: string | null = null;
  const route = (via: RouteItem[]): RouteItem[] =>
    via.flatMap((item) => {
      if (k.names.has(item.taxiway)) return [item];
      const ways = splits(k, item.taxiway);
      const only = ways.length === 1 ? ways[0] : undefined;
      if (only === undefined) {
        unknown ??= item.taxiway;
        return [item];
      }
      return only.map((taxiway, i) => ({ taxiway, turn: i === 0 ? item.turn : null }));
    });
  const instructions = command.instructions.map((i): Instruction => {
    if (i.type === 'taxi') return { ...i, via: route(i.via) };
    if (i.type === 'correction' && i.via !== null) return { ...i, via: route(i.via) };
    return i;
  });
  if (unknown !== null) return { ok: false, reason: `no taxiway ${unknown} at ${airport.id}` };
  return { ok: true, command: { ...command, instructions } };
}
