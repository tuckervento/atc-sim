// A committed arrival's way out (PLAN 1.14a; Q, 2026-11-17 and 2026-11-21). When tower commits
// an arrival to an exit, it records the exit's lead-off and the taxiway beyond it up to the first
// junction (or a dead end): the only way the arrival can leave, and the junction it ends at. The
// record lasts until the arrival has been in the way out and left it, or is gone.
//
// It's tower's record, not a rule for pilots. From 1.14a to 2026-11-21, traffic held short of a
// recorded way out on its own; Q dropped that (investigations/1.14-rules-and-load.md, rule 7): a
// pilot can't know tower's exit before the arrival is even down, so keeping the way out clear is
// the player's job, with the exit shown on the map. (An approved crossing's room is the other way round: pilots stop
// short of it, though it's tower's too. Q chose that for crossings on 2026-12-18, knowing this; crossing-room.ts.)
// Who reads the record:
// - tower, approving a crossing only where the crosser's body is off the runway's area before a
//   recorded way out beyond it (`roomBeforeGuards`; sweep seed 9: a crosser stopped on 31R). Past
//   that it's the player's. Tower also checks the whole way out is clear when it commits
//   (tower.ts, `leadOffClear`).
// - the map's exit cue (sim.ts, `committedExits`);
// - the test bot, as the player: it never clears anyone into one the wrong way (bot.ts, `usesBy`);
//   its flows never take a way out toward the runway (flows.ts, `wayOut`);
// - the tower-safety test's scripted player, which places no aircraft in one.

import { edgeLength, edgesAt, otherEnd, type AirportIndex } from '../airport/graph.ts';
import type { EdgeId, NodeId, RunwayEndDesignator } from '../airport/types.ts';
import { AIRCRAFT_TYPES } from './aircraft-types.ts';
import { bodySpans } from './occupancy.ts';
import { SPACING_M } from './traffic.ts';
import type { Aircraft, Sim } from './world.ts';

/**
 * An exit's lead-off (`nodes`/`edges`, from the runway out) and the taxiway beyond it, while it
 * continues as a single way: up to the first junction, dead end, closed edge or runway.
 */
export function wayOut(index: AirportIndex, nodes: NodeId[], edges: EdgeId[]): EdgeId[] {
  return wayOutEnding(index, nodes, edges).edges;
}

/** `wayOut`, and the junction it ends at (two or more ways on); null at a dead end, closed edge or runway. */
export function wayOutEnding(index: AirportIndex, nodes: NodeId[], edges: EdgeId[]): { edges: EdgeId[]; junction: NodeId | null } {
  const out = [...edges];
  let node = nodes.at(-1);
  let via = edges.at(-1);
  while (node !== undefined) {
    const onward = edgesAt(index, node).filter((e) => e.id !== via && e.closed === undefined);
    const next = onward[0];
    if (onward.length >= 2) return { edges: out, junction: node };
    if (onward.length !== 1 || next === undefined || next.kind === 'runway' || out.includes(next.id)) break;
    out.push(next.id);
    via = next.id;
    node = otherEnd(next, node);
  }
  return { edges: out, junction: null };
}

/** Guards `callsign`'s way out, and the junction it ends at, on tower committing it to an exit. */
export function guardWayOut(sim: Sim, callsign: string, runwayEnd: RunwayEndDesignator, exit: string | null, way: { edges: EdgeId[]; junction: NodeId | null }): void {
  sim.world.tower.exitGuards.push({ callsign, runwayEnd, exit, edges: way.edges, junction: way.junction, entered: false });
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
 * Tower's check before approving a crossing: whether `ac`, crossing a runway on `route` (its
 * nodes and edges), would have its body off the runway's area before every recorded way out
 * beyond, and the junction it ends at: each one the route meets from `start` (the hold line) on
 * begins at least its length, the arrival's half-span and SPACING_M past `off`, the route's first
 * node off the area. One it meets before `off` is no room at all. Nothing holds it short of the
 * way out (the header): keeping the two apart past there is the player's.
 */
export function roomBeforeGuards(sim: Sim, ac: Aircraft, route: { nodes: NodeId[]; edges: EdgeId[] }, start: number, off: number): boolean {
  for (const guard of sim.world.tower.exitGuards) {
    if (guard.callsign === ac.callsign) continue;
    // Where it would meet the way out: entering it (edge k starts at node k), or the junction at its end.
    const ke = route.edges.findIndex((e, i) => i >= start && guard.edges.includes(e));
    const kj = guard.junction === null ? -1 : route.nodes.findIndex((n, i) => i >= start && n === guard.junction);
    const k = Math.min(...[ke, kj].filter((i) => i >= 0));
    if (!Number.isFinite(k)) continue;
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
