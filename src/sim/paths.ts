// Where aircraft are and are going, as polylines for the map (playtest PLAN P.4). Read only:
// nothing here changes how anything moves.

import { edgePolyline, edgesAt, otherEnd } from '../airport/graph.ts';
import type { Edge, Point } from '../airport/types.ts';
import { departureTracks } from './ramp.ts';
import type { Sim } from './sim.ts';
import { pointOf, type Track } from './track.ts';

/**
 * The aircraft's own track from its nose to the track's end: a ground-cleared taxi, a pushback,
 * a taxi-in, a rollout or a line-up all keep theirs. Empty once the nose is at the end.
 * - On final the nose is short of the track's start (`s` is negative), so the whole track is
 *   ahead: the line starts at the track's start.
 * - Being pushed back, the nose goes backward along the push track, so what's ahead is the rest
 *   of the push (down to where it stops), then the taxi-out from there; once the push is done
 *   and the tug disconnects, just the taxi-out.
 * Throws for a callsign not in the sim.
 */
export function trackAhead(sim: Sim, callsign: string): Point[] {
  const ac = sim.world.aircraft.find((a) => a.callsign === callsign);
  if (!ac) throw new Error(`trackAhead: no aircraft "${callsign}"`);
  const r = sim.world.ramp.aircraft.find((x) => x.callsign === callsign);
  if (r && (r.phase === 'pushback' || r.phase === 'pushed')) {
    if (r.plan === null) throw new Error(`trackAhead: ${callsign} is pushing back with no plan`);
    const { plan, out } = departureTracks(sim, r.gate, ac.type, r.plan);
    const taxi = between(out, plan.pushTo, out.lengthM);
    if (r.phase === 'pushed') return taxi;
    return [...between(ac.track, ac.s, plan.pushTo), ...taxi.slice(1)];
  }
  if (ac.s >= ac.track.lengthM) return [];
  return between(ac.track, Math.max(ac.s, 0), ac.track.lengthM);
}

/** The track's polyline from distance `a` to distance `b`, either way round. Both ends are exact points. */
function between(track: Track, a: number, b: number): Point[] {
  const inside: Point[] = [];
  track.points.forEach((p, i) => {
    const at = track.pointAt[i];
    if (at === undefined) throw new Error(`between: point ${i} has no distance`);
    if (at > Math.min(a, b) && at < Math.max(a, b)) inside.push(p);
  });
  if (a > b) inside.reverse();
  return [pointOf(track, a).point, ...inside, pointOf(track, b).point];
}

/**
 * The taxiway segments with an aircraft on them, from the junction behind to the junction ahead:
 * each taxiway edge any grounded aircraft's body covers (from `s - lengthM` to `s` on its track),
 * widened through nodes with exactly two edges until a node with three or more, a dead end, or
 * an edge that isn't a taxiway. An aircraft across a junction occupies the segments on both
 * sides. Stopped aircraft count. Ramp lanes and runways never do, and an airborne aircraft is
 * on none. One polyline per edge, each edge once.
 */
export function occupiedSegments(sim: Sim): Point[][] {
  const seen = new Set<string>();
  const lines: Point[][] = [];
  for (const ac of sim.world.aircraft) {
    if (ac.airborne) continue;
    const { track } = ac;
    const tail = ac.s - ac.lengthM;
    track.edges.forEach((id, i) => {
      const [from, to] = [track.nodeAt[i], track.nodeAt[i + 1]];
      if (from === undefined || to === undefined) throw new Error(`occupiedSegments: edge ${i} of ${ac.callsign}'s track has no distances`);
      // The body must cover some of the edge: an edge the nose has only just reached, or the tail just left, doesn't count.
      if (!(from < ac.s && to > tail)) return;
      const edge = sim.index.edges.get(id);
      if (!edge) throw new Error(`occupiedSegments: unknown edge "${id}"`);
      if (edge.kind !== 'taxiway') return;
      for (const member of segmentOf(sim, edge)) {
        if (seen.has(member.id)) continue;
        seen.add(member.id);
        lines.push(edgePolyline(sim.index, member));
      }
    });
  }
  return lines;
}

/** The taxiway edges from `edge`'s junction to its other junction, in both directions. */
function segmentOf(sim: Sim, edge: Edge): Edge[] {
  const members = new Set<Edge>([edge]);
  for (const start of [edge.from, edge.to]) {
    let here = edge;
    let node = start;
    for (;;) {
      const at = edgesAt(sim.index, node);
      if (at.length !== 2) break;
      const next = at.find((e) => e !== here);
      if (!next || next.kind !== 'taxiway' || members.has(next)) break;
      members.add(next);
      here = next;
      node = otherEnd(next, node);
    }
  }
  return [...members];
}
