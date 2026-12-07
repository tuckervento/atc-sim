// See-and-avoid (PRD §4.8, §8.2): aircraft stop for traffic ahead rather than hit it.
//
// Every tick, each aircraft looks along its own track ahead of its nose (within the lookahead)
// for two things, using every body's position at the start of the tick:
// - In line: any part of another body on its track's edges ahead, either way round. It must
//   keep its nose SPACING_M short of the nearest part.
// - An occupied node: at a node ahead, another body on one of the node's other edges (not the
//   track's own), or parked on the node itself, that comes within its own half-span of the
//   node, so its wings may be over the junction. It must keep its nose that half-span plus
//   SPACING_M short of the node.
// - Footprints (the seed-6 fix, investigations/seed6-head-on.md): its own footprint (footprint.ts,
//   the shape 1.12's collision rule uses), swept along its track ahead, first overlapping another
//   body's footprint. It must keep its nose SPACING_M short of that point. The two rules above go
//   by the graph: a body on an edge it will use, or at a node it will pass, measured along the
//   track. The plane can disagree:
//   - Two nodes close in the plane with no edge between them (KJFK's twin ramp edges, e.g. T7's
//     rhW and rhW2, 2.4 m apart, until 1.13c merged them; traffic.test.ts keeps that geometry): a
//     body at one is on neither, so only this rule sees it.
//   - A body past a sharp bend (KJFK's NA stub, doubling back off A): along the track it's far
//     ahead, but its wing is beside the track before the bend.
//   For a body the graph's rules found, it counts only if the contact comes at or before their
//   stop for it, where their stop wouldn't keep them apart. Otherwise theirs stands, so nothing
//   changes where they work: applied to every body, it holds a queue looser through bends (a
//   follower's wing reaches the leader's footprint before its nose reaches the tail, though not
//   before the in-line stop), and that cost a mixed runway takeoffs (tower-capacity.test.ts) with
//   nothing there overlapping. It stops only for an overlap, never for a near miss.
//   - A movement the reservations hold (reservations.ts) isn't stopped this way for a body they
//     hold too: they keep those footprints apart already, with a margin, and their header
//     promises see-and-avoid never stops one short of what it holds for another.
//   - Already overlapping a body: not this rule's business (it's a collision); it doesn't stop.
//   - Airborne, it has no footprint on the ground (rules.ts), so it doesn't sweep one.
// - Converging (investigations/merge-throughput-17-takeoffs.md): at a junction ahead (a node of 3
//   or more edges), another mover coming in on a different edge, neither following it nor
//   head-on along its own route (in-line covers both), that will go through first. It must keep
//   its nose the mover's half-span plus SPACING_M short of the junction, as for an occupied node.
//   The rules above see only where bodies are now, so two movers converging on a free junction
//   saw each other too late to stop. Pilots don't pull out in front of moving traffic, or drive
//   into one that's pulling out: this is that, not the player's give-way (PRD C11).
//   - A mover taxis (motion 'taxi'), isn't held (no hold position, a clearance or the ramp's
//     track, and its mandatory stop beyond the junction), and isn't waiting (stopped, blocked).
//     One that's waiting yields to every mover; movers don't yield to it, unless its nose is
//     already within the mover's half-span of the junction (C3 seed 2, J/Z): the mover's wing
//     couldn't pass it, so that one goes first.
//   - Tower's own movements (an arrival rolling out and off its exit, a departure lining up) are
//     movers at every junction ahead on their track, the one they stop at included: tower stops
//     an arrival with its nose short of its exit's junction but its wings over it (C3 seed 1: a
//     departure on B went through B/V as an arrival came down V, and their wings met). They
//     never yield themselves (only taxiing aircraft look out for converging movers here), so
//     taxiing traffic gives way to them unless it can no longer stop.
//   - Who goes first, decided the same way from both sides: one waiting with its nose under the
//     other's wing at the junction; then one that's moving; then one that can no longer stop short of
//     its yield point at MAX_DECEL_MPS2; then one tower is moving; then the earlier arrival at the
//     junction, at its present speed (at least ETA_FLOOR_MPS); then callsign order, so a tie never
//     leaves both waiting.
//   - Once the first one's nose is past the junction, the rules above take over: an occupied
//     node while its wings are over it, then in line if it leaves on the yielder's next edge.
//   - Clear of its lane in (1.14, 0.75 seed 1 at KJFK U/A; investigations/1.14-seed1-ua-collision.md):
//     the yielder's stop is also held back until its footprint is clear of the ground the mover
//     sweeps on its way in to the junction (yieldPoint, laneOf). A pilot sees the aircraft and the
//     taxiway it's on; nothing of its route beyond the junction is used. At a narrow wedge the lanes
//     run within a wingspan of each other well before the node: on U's branch, 52.6 m short of the
//     node was 20.5 m from A, under a B77W's wing, and the footprint rule saw the contact too late.
//     Elsewhere the stop short of the node is clear and stands. Who goes first doesn't change.
// - The box kept clear (C3 seed 2): a stop for traffic never leaves the aircraft's wings over a
//   junction it hasn't reached. A stop within its half-span plus SPACING_M short of one is
//   pulled back to there (never behind its nose). Not for a movement the reservations hold
//   (reservations.ts): they keep it apart already, and promise see-and-avoid never stops one
//   short of what they hold.
//   - Two movements the reservations hold aren't stopped this way for each other, as above.
// - Giving way to a pushback (F2, 1.14; Q, 2026-11-21: what a pilot can see): an aircraft being
//   pushed back counts, besides its body, as the ground it has still to sweep back to where its
//   push stops (footprint.ts, sweptShape). A pilot sees it moving back (beacon, tug) along its
//   lane and holds off until it's done. Without it, traffic passing a push planned against where
//   the pushed body was, and the push moved into it (0.75 seed 5, ANA5193 and JBU3243 at A1).
//   The ramp's own movements skip it, as they skip every body the reservations hold. An aircraft
//   under tow (tow.ts, 3A.8: the player's tug pulling it back) counts the same way, back to where
//   its tow stops: a pilot sees the tug too.
// It plans to stop there at the planned braking rate. A body ahead never moves back (no
// reversing), except a pushback or a tow, which the rule above covers, so planning against where
// it is now is safe.
//
// Not handled:
// - Right of way, give-way, and gridlock resolution (two aircraft each waiting for the other).
// - A waiter beside a narrow wedge, where two taxiways leave a junction at a narrow angle and run
//   close (B and Q south of B/Q, 5-34 m apart): its stop can leave its wing over the other's lane
//   ahead, and neither can move again. From 1.14 to 2026-11-21 a stop was pulled back out of the
//   path the other had still to take; Q dropped that, since it needs the other's route ahead, which
//   a pilot can't know (investigations/1.14-rules-and-load.md, rule 6). It's the player's to
//   sequence (traffic.test.ts, "a waiter beside a narrow wedge").

import { edgesAt, type AirportIndex } from '../airport/graph.ts';
import type { EdgeId, NodeId, Point } from '../airport/types.ts';
import { MAX_DECEL_MPS2 } from './braking.ts';
import { footprintOf, polygonsOverlap, shapeOf, sweptStretches, type FootprintShape } from './footprint.ts';
import { bodySpans } from './occupancy.ts';
import { nextStop } from './stops.ts';
import { placeOf, pointOf, type Track } from './track.ts';
import type { Aircraft, Sim } from './world.ts';

/** Nose-to-tail spacing behind traffic, when stopped: about a quarter of a widebody's length. */
export const SPACING_M = 20;
/**
 * Once stopped for traffic, an aircraft waits until it could move at least this far. Without
 * it, a follower would stop and start behind a leader creeping onto its own stop point.
 */
export const RESTART_M = 2;
/**
 * The footprint sweep's sample spacing, meters of nose travel. [Builder], mine: about one tick's
 * travel at 20 kt, the spacing the collision rule itself samples at. The first overlap found is
 * then pinned down to CONTACT_TOLERANCE_M.
 */
export const SWEEP_STEP_M = 1;
const CONTACT_TOLERANCE_M = 1e-3;
/**
 * The converging rule's slowest speed for an arrival time: a stopped or crawling mover still gets
 * a finite one, so the nearer of two goes first. [Builder], mine: about 4 kt.
 */
export const ETA_FLOOR_MPS = 2;

/** Part of a body on one edge, in the edge's own frame: meters from `edge.from`, u0 < u1. */
interface Occupant {
  callsign: string;
  wingspanM: number;
  u0: number;
  u1: number;
  /** The edge's length, as the occupant's track measures it. */
  edgeLengthM: number;
}

/** A body's footprint (footprint.ts) and its bounding box: min x, min y, max x, max y. */
interface Body {
  callsign: string;
  shape: FootprintShape;
  box: Box;
}

type Box = [number, number, number, number];

/** An aircraft that taxis, coming up to a junction ahead of its nose (the header's "Converging"). */
interface Approach {
  callsign: string;
  wingspanM: number;
  v: number;
  /** Meters along its track from the nose to the junction. */
  distanceM: number;
  /** The edge it comes in on. */
  via: EdgeId;
  /** Stopped, blocked by traffic: it yields to every mover, and no one yields to it. */
  waiting: boolean;
  /** Moved by tower (its own movements): taxiing traffic gives way to it. */
  tower: boolean;
  /** The aircraft itself, and the junction's distance along its track: for its lane in (laneOf). */
  aircraft: Aircraft;
  junctionAtM: number;
}

/** Where every body is, at the start of a tick. */
export interface Occupancy {
  byEdge: Map<EdgeId, Occupant[]>;
  /** Bodies that are just a node: parked with no trail. */
  byNode: Map<NodeId, Occupant[]>;
  /** Every body on the ground, as its footprint. */
  bodies: Body[];
  /** The aircraft the reservations hold ground for (reservations.ts): moving, finished or parked. */
  reserved: ReadonlySet<string>;
  /** Of those, the ones with a movement under way (not done). */
  reservedMoving: ReadonlySet<string>;
  /** For each junction, the aircraft coming up to it that will go through it, nearest first. */
  approaches: Map<NodeId, Approach[]>;
}

export function occupancyOf(sim: Sim): Occupancy {
  const byEdge = new Map<EdgeId, Occupant[]>();
  const byNode = new Map<NodeId, Occupant[]>();
  const bodies: Body[] = [];
  const approaches = new Map<NodeId, Approach[]>();
  const add = <K>(map: Map<K, Occupant[]>, key: K, o: Occupant) => {
    const list = map.get(key);
    if (list) list.push(o);
    else map.set(key, [o]);
  };
  for (const ac of sim.world.aircraft) {
    // On final or after takeoff: no one's traffic (world.ts).
    if (ac.airborne) continue;
    bodies.push(bodyOf(ac));
    const push = pushBodyOf(sim, ac);
    if (push) bodies.push(push);
    const { nodes, edges, nodeAt } = ac.track;
    const spans = bodySpans(ac);
    if (spans.length === 0) {
      const place = placeOf(ac.track, ac.s);
      const node = nodes[place.i];
      if (place.kind !== 'node' || node === undefined) throw new Error(`${ac.callsign}: a body with no extent must be on a node`);
      add(byNode, node, { callsign: ac.callsign, wingspanM: ac.wingspanM, u0: 0, u1: 0, edgeLengthM: 0 });
    }
    for (const { i, a, b } of spans) {
      const [id, from, start, end] = [edges[i], nodes[i], nodeAt[i], nodeAt[i + 1]];
      const edge = id === undefined ? undefined : sim.index.edges.get(id);
      if (!edge || from === undefined || start === undefined || end === undefined) throw new Error(`${ac.callsign}: track edge ${i} is missing`);
      const len = end - start;
      const forward = edge.from === from;
      const [u0, u1] = forward ? [a - start, b - start] : [len - (b - start), len - (a - start)];
      add(byEdge, edge.id, { callsign: ac.callsign, wingspanM: ac.wingspanM, u0, u1, edgeLengthM: len });
    }
    for (const [node, approach] of approachesOf(sim, ac)) {
      const list = approaches.get(node);
      if (list) list.push(approach);
      else approaches.set(node, [approach]);
    }
  }
  const movements = sim.world.reservations.movements;
  const reserved = new Set(movements.map((m) => m.id));
  const reservedMoving = new Set(movements.filter((m) => !m.done).map((m) => m.id));
  return { byEdge, byNode, bodies, reserved, reservedMoving, approaches };
}

/**
 * The junctions `ac` will go through before its mandatory stop, if it taxis and isn't held; if
 * tower is moving it, every junction ahead on its track (header, "Converging").
 */
function approachesOf(sim: Sim, ac: Aircraft): [NodeId, Approach][] {
  const tower = ac.controller === 'tower' && ac.motion === 'controller';
  if (!tower && (ac.motion !== 'taxi' || ac.holdPosition || (ac.clearance === null && ac.controller !== 'ramp'))) return [];
  const { nodes, edges, nodeAt } = ac.track;
  const stopAt = tower ? Infinity : nextStop(sim.index, ac).at;
  const waiting = ac.v === 0 && ac.blockedBy !== null;
  const found: [NodeId, Approach][] = [];
  for (let j = 1; j < nodes.length; j++) {
    const [node, at, via] = [nodes[j], nodeAt[j], edges[j - 1]];
    if (node === undefined || at === undefined || via === undefined) throw new Error(`${ac.callsign}: track node ${j} is missing`);
    if (at <= ac.s) continue;
    if (at >= stopAt) break;
    if (edgesAt(sim.index, node).length < 3) continue;
    found.push([node, { callsign: ac.callsign, wingspanM: ac.wingspanM, v: ac.v, distanceM: at - ac.s, via, waiting, tower, aircraft: ac, junctionAtM: at }]);
  }
  return found;
}

/**
 * Bodies' footprints, reused while an aircraft stays at the same place on the same track: most
 * aircraft on the ground are standing (parked, idle, holding), and a footprint is most of the
 * cost. As rules.ts's parked shapes: derived from the world, not state. A track is replaced,
 * never changed in place, so the track object and `s` identify the place.
 */
const bodyCache = new WeakMap<Aircraft, { track: Track; s: number; body: Body }>();

/**
 * Each push's swept stretches, built once when it's first seen pushing (its track and where it
 * stops don't change), then trimmed as it goes: building them every tick made the sim 33 times
 * slower (ramp.test.ts's T1 spawn run: 0.2 s, then 7.4 s).
 */
const pushCache = new WeakMap<Aircraft, { track: Track; pushTo: number; stretches: { near: number; far: number; hull: Point[] }[] }>();

/**
 * An aircraft pushing back, or under tow (tow.ts, 3A.8, moved backward the same way): the ground
 * its body has still to sweep, back to where the push or tow stops (the header's "Giving way to a
 * pushback"), in stretches of up to SWEPT_STRETCH_M, the first one whole while the nose is in it.
 * null for anything else.
 */
function pushBodyOf(sim: Sim, ac: Aircraft): Body | null {
  if (ac.status !== 'pushing-back' && ac.status !== 'under-tow') return null;
  let cached = pushCache.get(ac);
  if (!cached || cached.track !== ac.track) {
    const pushTo = backTo(sim, ac);
    cached = { track: ac.track, pushTo, stretches: sweptStretches(ac, ac.s, pushTo) };
    pushCache.set(ac, cached);
  }
  // A push runs back along its track (s falling): a stretch is still ahead while its far end is.
  const ahead = cached.stretches.filter((x) => Math.min(x.near, x.far) < ac.s || x.far === cached.pushTo);
  const shape = shapeOf(ahead.map((x) => x.hull));
  return { callsign: ac.callsign, shape, box: boxOf(shape) };
}

/** Where an aircraft moving backward stops, on its track: its push's end (ramp.ts) or its tow's (tow.ts). */
function backTo(sim: Sim, ac: Aircraft): number {
  if (ac.status === 'under-tow') {
    const stopAt = sim.world.tows.find((t) => t.callsign === ac.callsign)?.stopAt;
    if (stopAt === null || stopAt === undefined) throw new Error(`${ac.callsign}: under tow with nowhere to stop`);
    return stopAt;
  }
  const r = sim.world.ramp.aircraft.find((x) => x.callsign === ac.callsign);
  if (r?.pushTo === null || r?.pushTo === undefined) throw new Error(`${ac.callsign}: pushing back with nowhere to stop`);
  return r.pushTo;
}

function bodyOf(ac: Aircraft): Body {
  const cached = bodyCache.get(ac);
  if (cached && cached.track === ac.track && cached.s === ac.s) return cached.body;
  const shape = footprintOf(ac);
  const body = { callsign: ac.callsign, shape, box: boxOf(shape) };
  bodyCache.set(ac, { track: ac.track, s: ac.s, body });
  return body;
}

/** Where an aircraft must stop for traffic: distance along its track, and who's in the way. */
export interface TrafficStop {
  at: number;
  behind: string;
}

/** The nearest point ahead (within `lookaheadM`) where `ac` must stop for traffic. null: none. */
export function trafficStop(index: AirportIndex, occupancy: Occupancy, ac: Aircraft, lookaheadM: number): TrafficStop | null {
  const { nodes, edges, nodeAt } = ac.track;
  const horizon = ac.s + lookaheadM;
  let best: TrafficStop | null = null;
  /** For each body the graph's rules (in-line, occupied nodes) found ahead, their nearest stop for it. */
  const graphStops = new Map<string, number>();
  const consider = (at: number, behind: string) => {
    if (best === null || at < best.at) best = { at, behind };
  };
  const considerGraph = (at: number, behind: string) => {
    graphStops.set(behind, Math.min(at, graphStops.get(behind) ?? Infinity));
    consider(at, behind);
  };

  // In line, from the edge the nose is on (or about to enter).
  for (let i = placeOf(ac.track, ac.s).i; i < edges.length; i++) {
    const [id, from, start, end] = [edges[i], nodes[i], nodeAt[i], nodeAt[i + 1]];
    if (id === undefined || from === undefined || start === undefined || end === undefined) throw new Error(`${ac.callsign}: track edge ${i} is missing`);
    if (start > horizon) break;
    const edge = index.edges.get(id);
    if (!edge) throw new Error(`${ac.callsign}: unknown edge "${id}"`);
    const len = end - start;
    for (const o of occupancy.byEdge.get(id) ?? []) {
      if (o.callsign === ac.callsign) continue;
      const [t0, t1] = edge.from === from ? [start + o.u0, start + o.u1] : [start + len - o.u1, start + len - o.u0];
      if (t1 <= ac.s) continue; // behind the nose
      considerGraph(Math.max(t0, ac.s) - SPACING_M, o.callsign);
    }
  }

  // Occupied nodes ahead.
  for (let j = 0; j < nodes.length; j++) {
    const [node, at] = [nodes[j], nodeAt[j]];
    if (node === undefined || at === undefined) throw new Error(`${ac.callsign}: track node ${j} is missing`);
    if (at <= ac.s) continue;
    if (at > horizon) break;
    const own = new Set([edges[j - 1], edges[j]]);
    const near: Occupant[] = [...(occupancy.byNode.get(node) ?? [])];
    for (const edge of edgesAt(index, node)) {
      if (own.has(edge.id)) continue;
      for (const o of occupancy.byEdge.get(edge.id) ?? []) {
        const distance = edge.from === node ? o.u0 : o.edgeLengthM - o.u1;
        if (distance <= o.wingspanM / 2) near.push(o);
      }
    }
    for (const o of near) {
      if (o.callsign !== ac.callsign) considerGraph(at - (o.wingspanM / 2 + SPACING_M), o.callsign);
    }
  }

  // Converging movers, at junctions ahead.
  if (ac.motion === 'taxi') {
    for (let j = 1; j < nodes.length; j++) {
      const [node, at] = [nodes[j], nodeAt[j]];
      if (node === undefined || at === undefined) throw new Error(`${ac.callsign}: track node ${j} is missing`);
      if (at <= ac.s) continue;
      if (at > horizon) break;
      const approaches = occupancy.approaches.get(node) ?? [];
      const own = approaches.find((x) => x.callsign === ac.callsign);
      // Not going through it (held short of it, or its stop is there): nothing to yield for.
      if (own === undefined) continue;
      for (const other of approaches) {
        if (other.callsign === ac.callsign || (other.waiting && !inBox(other, own))) continue;
        if (other.distanceM > lookaheadM || other.via === edges[j - 1] || other.via === edges[j]) continue;
        if (occupancy.reservedMoving.has(ac.callsign) && occupancy.reservedMoving.has(other.callsign)) continue;
        if (goesFirst(other, own)) considerGraph(yieldPoint(ac, at - (other.wingspanM / 2 + SPACING_M), node, other), other.callsign);
      }
    }
  }

  // Footprints ahead. A contact past the nearest stop so far (plus the spacing) can't come nearer.
  // (`consider` sets `best` in a closure, which TypeScript's narrowing doesn't see.)
  const nearest = best as TrafficStop | null;
  const limit = nearest === null ? horizon : Math.min(horizon, nearest.at + SPACING_M);
  for (const { at, behind } of footprintStops(occupancy, ac, limit, graphStops)) consider(at, behind);
  if (occupancy.reservedMoving.has(ac.callsign)) return best;
  return clearOfJunctions(index, ac, best);
}

/**
 * The box kept clear (C3 seed 2): a stop for traffic never leaves `ac`'s wings over a junction
 * (a node of 3 or more edges) it hasn't reached. A stop within its half-span plus SPACING_M short
 * of one is pulled back to there, and again for any junction that brings it up to. Never behind
 * the nose: where that's already too late, it stops where it is.
 */
function clearOfJunctions(index: AirportIndex, ac: Aircraft, stop: TrafficStop | null): TrafficStop | null {
  if (stop === null) return null;
  const { nodes, nodeAt } = ac.track;
  const reach = ac.wingspanM / 2 + SPACING_M;
  let at = stop.at;
  for (let j = nodes.length - 1; j >= 0; j--) {
    const [node, nodeS] = [nodes[j], nodeAt[j]];
    if (node === undefined || nodeS === undefined) throw new Error(`${ac.callsign}: track node ${j} is missing`);
    if (nodeS <= ac.s || nodeS - reach >= at) continue;
    if (at < nodeS && edgesAt(index, node).length >= 3) at = nodeS - reach;
  }
  return { at: Math.max(at, ac.s), behind: stop.behind };
}

/**
 * For each body its own footprint would first overlap, swept along its track up to `horizon`:
 * SPACING_M short of that point (the header's "Footprints"). For a body in `graphStops` (the
 * graph's rules found it), only a contact at or before their stop for it counts: one after it,
 * their stop already keeps them apart. The point is pinned down to within CONTACT_TOLERANCE_M on
 * its overlapping side. Each body's sweep also ends at the nearest contact found so far: a later
 * one can't give a nearer stop.
 */
function footprintStops(occupancy: Occupancy, ac: Aircraft, horizon: number, graphStops: ReadonlyMap<string, number>): TrafficStop[] {
  const track = ac.track;
  let end = Math.min(horizon, track.lengthM);
  if (ac.airborne || end <= ac.s) return [];
  const own = bodyOf(ac);
  const nose = pointOf(track, ac.s).point;
  // The footprint is rigid about the nose, so every part of it is always within this of the nose.
  const reach = Math.max(...own.shape.map(([x, y]) => Math.hypot(x - nose[0], y - nose[1])));
  const corridor = corridorBox(track, ac.s, end, reach);
  const reservedMover = occupancy.reservedMoving.has(ac.callsign);
  const overlapsAt = (s: number, body: Body) => {
    const shape = footprintOf({ ...ac, s });
    return boxesOverlap(boxOf(shape), body.box) && polygonsOverlap(shape, body.shape);
  };
  const stops: TrafficStop[] = [];
  for (const body of occupancy.bodies) {
    if (body.callsign === ac.callsign) continue;
    if (reservedMover && occupancy.reserved.has(body.callsign)) continue;
    const bodyEnd = Math.min(end, graphStops.get(body.callsign) ?? Infinity);
    if (bodyEnd <= ac.s || !boxesOverlap(corridor, body.box)) continue;
    if (boxesOverlap(own.box, body.box) && polygonsOverlap(own.shape, body.shape)) continue;
    // Samples SWEEP_STEP_M apart, up to `bodyEnd`. `clear`: the farthest point known not to overlap.
    let clear = ac.s;
    let s = ac.s;
    while (s < bodyEnd) {
      s = Math.min(s + SWEEP_STEP_M, bodyEnd);
      const gap = distanceToBox(pointOf(track, s).point, body.box) - reach;
      if (gap > 0) {
        // Out of reach here, and the nose moves no farther than its travel along the track: so
        // out of reach for `gap` more.
        s = clear = Math.min(s + gap, bodyEnd);
        continue;
      }
      if (!overlapsAt(s, body)) {
        clear = s;
        continue;
      }
      let hit = s;
      while (hit - clear > CONTACT_TOLERANCE_M) {
        const mid = (clear + hit) / 2;
        if (overlapsAt(mid, body)) hit = mid;
        else clear = mid;
      }
      stops.push({ at: hit - SPACING_M, behind: body.callsign });
      end = Math.min(end, hit);
      break;
    }
  }
  return stops;
}

/**
 * Whether `x` is waiting with its nose already in `other`'s way at the junction: within
 * `other`'s half-span of it, under `other`'s wing as it goes through (C3 seed 2). Not plus
 * SPACING_M (Q, 2026-11-17): an exit guard holds traffic just inside that, by design, and the
 * held one would then go first against the arrival it waits for.
 */
function inBox(x: Approach, other: Approach): boolean {
  return x.waiting && x.distanceM < other.wingspanM / 2;
}

/**
 * Of two aircraft coming up to the same junction, whether `a` goes through before `b` (the
 * header's "Converging"): the same answer whichever of them asks.
 */
function goesFirst(a: Approach, b: Approach): boolean {
  const [ia, ib] = [inBox(a, b), inBox(b, a)];
  if (ia !== ib) return ia;
  if (a.waiting !== b.waiting) return b.waiting;
  const committed = (x: Approach, other: Approach) => (x.v * x.v) / (2 * MAX_DECEL_MPS2) > x.distanceM - (other.wingspanM / 2 + SPACING_M);
  const [ca, cb] = [committed(a, b), committed(b, a)];
  if (ca !== cb) return ca;
  if (a.tower !== b.tower) return a.tower;
  const [ta, tb] = [a.distanceM / Math.max(a.v, ETA_FLOOR_MPS), b.distanceM / Math.max(b.v, ETA_FLOOR_MPS)];
  if (ta !== tb) return ta < tb;
  return a.callsign < b.callsign;
}

/**
 * Where `ac` waits for `other` at `node` (the header's "Converging"): `y0`, short of the node by
 * the mover's half-span plus SPACING_M, unless its footprint there would overlap the mover's lane
 * in (laneOf). Then back from there, SWEEP_STEP_M at a time, to the first place it's clear, less
 * SPACING_M. At a narrow wedge the lanes run within a wingspan of each other well before the node:
 * at KJFK U/A (0.75 seed 1), y0 on U's branch was 20.5 m from A, under a B77W's wing, and the
 * footprint rule saw the contact only when it was too late to stop. Elsewhere y0 is clear and
 * stands. Never behind the nose: already in the lane, it waits where it is.
 */
function yieldPoint(ac: Aircraft, y0: number, node: NodeId, other: Approach): number {
  if (y0 <= ac.s) return y0;
  const lane = laneOf(other, node);
  if (lane === null) return y0;
  const inLane = (s: number) => {
    const shape = footprintOf({ ...ac, s });
    return boxesOverlap(boxOf(shape), lane.box) && polygonsOverlap(shape, lane.shape);
  };
  if (!inLane(y0)) return y0;
  for (let s = y0 - SWEEP_STEP_M; s > ac.s; s -= SWEEP_STEP_M) {
    if (!inLane(s)) return s - SPACING_M;
  }
  return ac.s;
}

/**
 * Each mover's lane in to a junction: the ground its body sweeps from where its nose is to the
 * junction (footprint.ts, sweptStretches), in stretches, built when first needed and trimmed as it
 * goes, as the pushes' are (pushCache). By mover, then junction; a new track starts again.
 */
const laneCache = new WeakMap<Aircraft, Map<NodeId, { track: Track; stretches: { near: number; far: number; hull: Point[] }[] }>>();

/** The lane `other` has still to sweep on its way in to `node`, as a shape and its box. null: none left. */
function laneOf(other: Approach, node: NodeId): { shape: FootprintShape; box: Box } | null {
  const ac = other.aircraft;
  let byNode = laneCache.get(ac);
  if (!byNode) {
    byNode = new Map();
    laneCache.set(ac, byNode);
  }
  let cached = byNode.get(node);
  if (!cached || cached.track !== ac.track) {
    cached = { track: ac.track, stretches: other.junctionAtM > ac.s ? sweptStretches(ac, ac.s, other.junctionAtM) : [] };
    byNode.set(node, cached);
  }
  // It moves forward along its track (s rising): a stretch is still ahead while its far end is.
  const ahead = cached.stretches.filter((x) => x.far > ac.s);
  if (ahead.length === 0) return null;
  const shape = shapeOf(ahead.map((x) => x.hull));
  return { shape, box: boxOf(shape) };
}

function boxOf(points: readonly Point[]): Box {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** The box around the track from `s0` to `s1`, grown by `pad` each way. */
function corridorBox(track: Track, s0: number, s1: number, pad: number): Box {
  const points: Point[] = [pointOf(track, s0).point, pointOf(track, s1).point];
  track.points.forEach((p, i) => {
    const at = track.pointAt[i];
    if (at !== undefined && at > s0 && at < s1) points.push(p);
  });
  const [x0, y0, x1, y1] = boxOf(points);
  return [x0 - pad, y0 - pad, x1 + pad, y1 + pad];
}

function boxesOverlap(a: Box, b: Box): boolean {
  return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
}

function distanceToBox(p: Point, box: Box): number {
  const dx = Math.max(box[0] - p[0], 0, p[0] - box[2]);
  const dy = Math.max(box[1] - p[1], 0, p[1] - box[3]);
  return Math.hypot(dx, dy);
}
