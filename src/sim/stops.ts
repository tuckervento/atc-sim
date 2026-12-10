// Where an aircraft must stop on its track (PRD §7, §4.5; docs/terse-syntax.md, "How the sim
// applies commands"):
// - At every `runway` hold line its path passes, unless it holds a crossing clearance for
//   every runway the line protects. One clearance covers one crossing: the next one on the
//   route for that runway (at its `at` taxiway, if it names one). It's used up there.
// - At each of its clearance's taxiway hold-shorts, until `continue` releases it or a new
//   clearance replaces it. A clearance hold-short of a runway needs nothing extra: it's at a
//   runway hold line the path passes, or at the path's end (the departure runway's own hold).
// - At the end of its track: its destination, or with no clearance, the node it's on or
//   heading for.
// ILS, LAHSO and intermediate hold lines never stop it by themselves (the command format has
// no "hold short of the ILS critical area"); only a clearance hold-short that resolves to one
// does.
//
// The nose stops exactly on the hold node, with no margin: route.ts's "stop at nodes[index],
// before entering edges[index]". Entering the edge toward the runway is entering the runway.
// A taxiway hold-short at a junction with no hold line stops set back from the junction, part
// way along the edge in (HoldPoint.aheadM, 3D.4): see holdPointStop.

import type { AirportIndex } from '../airport/graph.ts';
import type { HoldShortId, RunwayId } from '../airport/types.ts';
import type { HoldShortTarget } from './commands.ts';
import type { HoldPoint } from './route.ts';
import type { Track } from './track.ts';
import type { Aircraft, CrossingClearance } from './world.ts';

export type Stop =
  | { kind: 'end'; at: number }
  | { kind: 'runway-hold'; at: number; trackIndex: number; holdShort: HoldShortId; runways: RunwayId[] }
  | {
      kind: 'clearance-hold';
      at: number;
      trackIndex: number;
      /** The point's path index, as `Clearance.released` records it. */
      pathIndex: number;
      /** The hold line at the point, if the airport has one there. */
      holdShort: HoldShortId | null;
      target: HoldShortTarget;
    };

/** The nearest point at or ahead of the nose where the aircraft must stop. */
export function nextStop(index: AirportIndex, ac: Aircraft): Stop {
  return stopsAhead(index, ac)[0] ?? endStop(ac);
}

/**
 * The end of the track; for an open taxi, its clearance limit's stop short of the junction the
 * path ends at (3D.4), never behind the nose.
 */
function endStop(ac: Aircraft): Stop {
  const clearance = ac.clearance;
  const destination = clearance?.path.destination;
  if (!clearance || destination?.kind !== 'limit') return { kind: 'end', at: ac.track.lengthM };
  // null only with the nose at the junction itself, the track's end: it's there.
  return { kind: 'end', at: holdPointStop(ac.track, destination.stop, clearance.pathOffset, ac.s) ?? ac.track.lengthM };
}

/**
 * Every stop from the nearest one up to, at most, the next point beyond it, nearest first: all
 * the stops at the nearest point (a runway hold line before a clearance hold-short there).
 */
export function stopsAhead(index: AirportIndex, ac: Aircraft): Stop[] {
  const end = endStop(ac);
  const clearance = ac.clearance;
  if (!clearance) return [end];
  const { path, pathOffset } = clearance;
  // In track order; at the same point, a runway hold line comes first.
  const points: { pathIndex: number; at: number; make: (at: number, trackIndex: number) => Stop | null }[] = [];
  // Crossing clearances are used up in path order, so plan on a copy.
  const crossings = copyCrossings(ac.crossings);
  for (const hold of path.holdShorts) {
    if (hold.kind !== 'runway') continue;
    const at = nodeAt(ac.track, hold.index + pathOffset);
    if (at < ac.s) continue;
    points.push({
      pathIndex: hold.index,
      at,
      make: (at, trackIndex) =>
        useCrossing(crossings, hold.runways, crossingTaxiway(index, ac.track, trackIndex))
          ? null
          : { kind: 'runway-hold', at, trackIndex, holdShort: hold.id, runways: hold.runways },
    });
  }
  for (const { target, at: holdPoints } of path.clearanceHolds) {
    if (target.kind !== 'taxiway') continue;
    for (const point of holdPoints) {
      if (clearance.released.includes(point.index)) continue;
      const at = holdPointStop(ac.track, point, pathOffset, ac.s);
      if (at === null) continue;
      points.push({
        pathIndex: point.index,
        at,
        make: (at, trackIndex) => ({ kind: 'clearance-hold', at, trackIndex, pathIndex: point.index, holdShort: point.holdShort, target }),
      });
    }
  }
  // Stable: at the same point, runway hold lines (pushed first) stay first.
  points.sort((a, b) => a.at - b.at);
  const stops: Stop[] = [];
  for (const { pathIndex, at, make } of points) {
    const trackIndex = pathIndex + pathOffset;
    const first = stops[0];
    if (first && at > first.at) break;
    const stop = make(at, trackIndex);
    if (stop) stops.push(stop);
  }
  const first = stops[0];
  // Only a limit's end can come before a stop on the path (one at its own junction, say).
  if (!first || end.at < first.at) return [end];
  if (end.at === first.at) stops.push(end);
  return stops;
}

/**
 * Uses the crossing clearances for `runways` at a hold line on `taxiway`: for each runway, the
 * first clearance that names it and either names no taxiway or this one. All or nothing:
 * returns false, changing nothing, unless every runway is covered.
 */
export function useCrossing(crossings: CrossingClearance[], runways: RunwayId[], taxiway: string | null): boolean {
  const covering = runways.map((r) => crossings.find((c) => c.runways.includes(r) && (c.at === null || c.at === taxiway)));
  if (covering.some((c) => c === undefined)) return false;
  runways.forEach((r, i) => {
    const c = covering[i];
    if (c) c.runways = c.runways.filter((x) => x !== r);
  });
  const left = crossings.filter((c) => c.runways.length > 0);
  crossings.splice(0, crossings.length, ...left);
  return true;
}

/** The taxiway a hold line at track node `i` is on: the edge toward the runway, else the one before. */
export function crossingTaxiway(index: AirportIndex, track: Track, i: number): string | null {
  for (const id of [track.edges[i], track.edges[i - 1]]) {
    const name = id === undefined ? undefined : index.edges.get(id)?.name;
    if (name !== undefined) return name;
  }
  return null;
}

/**
 * Where on the track a clearance hold point stops the nose, or null once the nose is past it.
 * On a hold line (aheadM 0) that's the node itself. Set back from a junction (aheadM > 0, 3D.4),
 * it's that far along the edge in; a nose already past that point but not yet at the junction
 * stops where it is, never reversing. (Moving, it can't: the clearance that put the point
 * there was refused as too close to stop for.)
 */
export function holdPointStop(track: Track, point: HoldPoint, pathOffset: number, s: number): number | null {
  const at = nodeAt(track, point.index + pathOffset);
  if (point.aheadM === 0) return at < s ? null : at;
  const junction = nodeAt(track, point.index + pathOffset + 1);
  if (junction <= s) return null;
  return Math.max(s, Math.min(at + point.aheadM, junction));
}

export function copyCrossings(crossings: CrossingClearance[]): CrossingClearance[] {
  return crossings.map((c) => ({ ...c, runways: [...c.runways] }));
}

export function nodeAt(track: Track, i: number): number {
  const at = track.nodeAt[i];
  if (at === undefined) throw new Error(`track node ${i} is out of range`);
  return at;
}
