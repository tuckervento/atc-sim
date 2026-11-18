// A committed arrival's way out (PLAN 1.14a; Q, 2026-11-17). When tower commits an arrival to an
// exit, it guards the exit's lead-off and the taxiway beyond it up to the first junction (or a
// dead end): the only way the arrival can leave. Until the arrival has been in it and left it,
// no other aircraft enters: one about to holds short, stopped for traffic behind the arrival.
//
// Why: tower checks the lead-off once, when it commits (tower.ts, `leadOffClear`). A crosser
// cleared down the exit's taxiway afterwards met the arrival head-on, and nothing reverses
// (TEST's D north, a single lane up to A: tower-safety seed 3). Holding at the junction, not at
// the lead-off, leaves the arrival somewhere to go once it's ground's.
//
// The hold point: the arrival's half-span plus SPACING_M short of the node where the way out
// starts, as traffic.ts holds short of an occupied node, so the junction stays free for the
// arrival to turn through. Never on a runway (sweep seed 9: a crosser held on 31R): tower
// approves a crossing only with room to hold short of a guarded way out beyond the runway
// (`roomBeforeGuards`), and an aircraft that's still short of a runway's area holds at its edge,
// one already in it carries on off it. The guard ends once the arrival's body has left the way out, or the
// arrival is gone. One that sits in it keeps the others waiting: that's waiting, not a gridlock
// (nothing is waiting for them).

import { edgeLength, edgesAt, otherEnd, type AirportIndex } from '../airport/graph.ts';
import type { EdgeId, NodeId } from '../airport/types.ts';
import { AIRCRAFT_TYPES } from './aircraft-types.ts';
import { bodySpans } from './occupancy.ts';
import { placeOf } from './track.ts';
import { SPACING_M } from './traffic.ts';
import type { Aircraft, Sim } from './world.ts';

/**
 * An exit's lead-off (`nodes`/`edges`, from the runway out) and the taxiway beyond it, while it
 * continues as a single way: up to the first junction, dead end, closed edge or runway.
 */
export function wayOut(index: AirportIndex, nodes: NodeId[], edges: EdgeId[]): EdgeId[] {
  const out = [...edges];
  let node = nodes.at(-1);
  let via = edges.at(-1);
  while (node !== undefined) {
    const onward = edgesAt(index, node).filter((e) => e.id !== via && e.closed === undefined);
    const next = onward[0];
    if (onward.length !== 1 || next === undefined || next.kind === 'runway' || out.includes(next.id)) break;
    out.push(next.id);
    via = next.id;
    node = otherEnd(next, node);
  }
  return out;
}

/** Guards `callsign`'s way out, on tower committing it to an exit. */
export function guardWayOut(sim: Sim, callsign: string, edges: EdgeId[]): void {
  sim.world.tower.exitGuards.push({ callsign, edges, entered: false });
}

/** Once a tick: notes each guarded arrival entering its way out, and ends a guard once it has left it (or is gone). */
export function updateExitGuards(sim: Sim): void {
  sim.world.tower.exitGuards = sim.world.tower.exitGuards.filter((guard) => {
    const ac = sim.world.aircraft.find((a) => a.callsign === guard.callsign);
    if (!ac) return false;
    const inside = bodySpans(ac).some(({ i }) => guard.edges.includes(ac.track.edges[i] ?? ''));
    if (inside) guard.entered = true;
    return inside || !guard.entered;
  });
}

/**
 * Where `ac` must hold short of a guarded way out its track enters ahead, and the arrival it
 * waits for; null if none. Not for the arrival itself, nor for one already in the way out.
 */
export function exitGuardStop(sim: Sim, ac: Aircraft): { at: number; behind: string } | null {
  let best: { at: number; behind: string } | null = null;
  // On a runway already: it carries on off it, whatever's beyond.
  if (ac.runways.length > 0) return null;
  const spans = bodySpans(ac);
  const here = placeOf(ac.track, ac.s).i;
  for (const guard of sim.world.tower.exitGuards) {
    if (guard.callsign === ac.callsign) continue;
    const edges = new Set(guard.edges);
    if (spans.some(({ i }) => edges.has(ac.track.edges[i] ?? ''))) continue;
    const j = ac.track.edges.findIndex((e, k) => k >= here && edges.has(e));
    if (j < 0) continue;
    const arrival = sim.world.aircraft.find((a) => a.callsign === guard.callsign);
    if (!arrival) throw new Error(`exit guard for ${guard.callsign}, which is gone`);
    const entry = ac.track.nodeAt[j];
    if (entry === undefined) throw new Error(`${ac.callsign}: track node ${j} is missing`);
    let at = Math.max(ac.s, entry - (AIRCRAFT_TYPES[arrival.type].wingspanM / 2 + SPACING_M));
    // Not on a runway: short of the first runway area before it, if it comes to one.
    const area = ac.track.edges.findIndex((e, k) => k >= here && k < j && sim.runwayAreas.has(e));
    const areaAt = area < 0 ? undefined : ac.track.nodeAt[area];
    if (areaAt !== undefined && areaAt < at) at = Math.max(ac.s, areaAt);
    if (best === null || at < best.at) best = { at, behind: guard.callsign };
  }
  return best;
}

/**
 * Whether `ac`, crossing a runway on `route` (its nodes and edges), can hold short of every
 * guarded way out beyond with its body off the runway's area: each one the route meets from
 * `start` (the hold line) on begins at least its length, the arrival's half-span and SPACING_M
 * past `off`, the route's first node off the area. One it meets before `off` is no room at all.
 */
export function roomBeforeGuards(sim: Sim, ac: Aircraft, route: { nodes: NodeId[]; edges: EdgeId[] }, start: number, off: number): boolean {
  for (const guard of sim.world.tower.exitGuards) {
    if (guard.callsign === ac.callsign) continue;
    const k = route.edges.findIndex((e, i) => i >= start && guard.edges.includes(e));
    if (k < 0) continue;
    if (k < off) return false;
    const arrival = sim.world.aircraft.find((a) => a.callsign === guard.callsign);
    if (!arrival) throw new Error(`exit guard for ${guard.callsign}, which is gone`);
    let distance = 0;
    for (let i = off; i < k; i++) {
      const edge = sim.index.edges.get(route.edges[i] ?? '');
      if (!edge) throw new Error(`${ac.callsign}: route edge ${i} is missing`);
      distance += edgeLength(sim.index, edge);
    }
    if (distance < ac.lengthM + AIRCRAFT_TYPES[arrival.type].wingspanM / 2 + SPACING_M) return false;
  }
  return true;
}
