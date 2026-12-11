// Tugs (3A.8, PRD §8.7): the player selects one of ground's aircraft and calls a tug (terse
// `DAL4 tow`, the T key). After TUG_DELAY_S the tug pulls it backward along the way it came, to
// the nearest place it can turn or take another way, then leaves; the aircraft waits for
// instructions. The same call again, while it's still coming, calls it off (3A.17). The player doesn't talk to the tug (no radio call), and each tow counts (`rules.tows`).
//
// - Where to: the first junction behind the nose (a node with at least three open taxiway or
//   ramp-lane edges: a way off the line it's on), with the nose pulled TOW_CLEAR (its half-span
//   plus SPACING_M, the box traffic.ts's `clearOfJunctions` keeps clear) short of it. Then others
//   can pass through the junction, and the towed aircraft can drive up to it and turn.
// - The way back: its own track behind the nose, then on from the track's start along the
//   straightest open taxiway at each node (no turn sharper than MAX_TURN_DEG, as a pushed tail).
//   Taxiways only (Q, 2026-12-07): never onto a ramp lane, where ramp's own movements, kept apart
//   by their reservations (reservations.ts), don't expect it (a probe towing departures back from
//   their ramp exits met pushbacks and ramp taxis); an aircraft whose way back is a ramp lane is
//   at its terminal exit, and the player tows the other one. Nor onto a runway edge, nor past a
//   runway's hold line toward the runway.
// - Refused (`tow-refused`, nothing changes) for an aircraft that's moving, already has a tug, is
//   in a runway's area, whose way back is a ramp lane, or ends before such a junction, or has
//   none within MAX_TOW_M, or no room behind it for its body there. The frequency check comes first (apply.ts): ground's aircraft only.
// - Called: its clearance, crossings, hold and handoff are dropped, so it stays stopped (`idle`)
//   while the tug comes. Instructions to it are unable until the tow is done (apply.ts).
// - Towing: a new track, nose-forward, from the way back's far end to the node ahead of the nose
//   (built at the tug's arrival; the aircraft hasn't moved since the call); motion `controller`,
//   status `under-tow`. It runs back like a pushback (the push's speed and braking) and stops
//   SPACING_M short of any other aircraft its swept ground would meet, waiting until that's clear.
//   Others give way to that swept ground (traffic.ts, `pushBodyOf`), as to a pushback.
// - Done at `stopAt`: `idle`, motion `taxi`, no clearance. A new taxi resolves from the junction
//   ahead of it (apply.ts `routeStartOf`: its nose is inside the edge before the junction).

import { edgeLength, edgePolyline, edgesAt, junctionName, otherEnd, type AirportIndex } from '../airport/graph.ts';
import type { Edge, EdgeId, NodeId } from '../airport/types.ts';
import { footprintOf, polygonsOverlap, sweptStretches } from './footprint.ts';
import { safeSpeed, STOP_SNAP_M, TICK_HZ, TICK_S } from './movement.ts';
import { MAX_TURN_DEG, PUSH_ACCEL_MPS2, PUSH_DECEL_MPS2, PUSH_SPEED_MPS } from './ramp.ts';
import { buildTrack, placeOf, type Track } from './track.ts';
import { SPACING_M } from './traffic.ts';
import { emit, type Aircraft, type Sim, type Tow } from './world.ts';

/** How long a tug takes to come, seconds. [Builder] (PRD §8.7: "a few minutes"). Q to judge at playtest A. */
export const TUG_DELAY_S = 120;
/** The furthest a tug pulls an aircraft back, nose to nose, meters. Beyond it, the tow is refused. */
export const MAX_TOW_M = 600;

/** The player's tug call for `ac`, ground's (apply.ts has checked the frequency). */
export function callTow(sim: Sim, ac: Aircraft): void {
  const tick = sim.world.tick;
  const refuse = (reason: string) => emit(sim, { tick, type: 'tow-refused', callsign: ac.callsign, reason });
  const existing = towOf(sim, ac.callsign);
  if (existing) {
    if (existing.phase === 'towing') return refuse("under tow: it can't be called off");
    return cancelTow(sim, ac, existing);
  }
  if (ac.v !== 0) return refuse("moving: a tug is for an aircraft that's stopped");
  if (ac.runways.length > 0) return refuse('on a runway');
  const plan = planTow(sim.index, ac);
  if ('refused' in plan) return refuse(plan.refused);
  Object.assign(ac, { clearance: null, crossings: [], holdPosition: false });
  ac.advisories.handoff = null;
  const dueTick = tick + TUG_DELAY_S * TICK_HZ;
  sim.world.tows.push({ callsign: ac.callsign, phase: 'coming', dueTick, junction: plan.junction, stopAt: null });
  sim.world.rules.tows.push({ tick, callsign: ac.callsign });
  emit(sim, { tick, type: 'tow-called', callsign: ac.callsign, dueTick });
}

/**
 * The same call again, while the tug is still on its way, calls it off. The aircraft has been idle
 * with no clearance since the call, so it takes instructions at once (apply.ts lets them through
 * once the record is gone). A tug called off doesn't count in the report (Q, 3A.17).
 */
function cancelTow(sim: Sim, ac: Aircraft, tow: Tow): void {
  const calledAt = tow.dueTick - TUG_DELAY_S * TICK_HZ;
  const i = sim.world.rules.tows.findIndex((t) => t.callsign === ac.callsign && t.tick === calledAt);
  if (i < 0) throw new Error(`${ac.callsign}: a tug coming with no call counted at tick ${calledAt}`);
  sim.world.rules.tows.splice(i, 1);
  dropTow(sim, ac.callsign);
  emit(sim, { tick: sim.world.tick, type: 'tow-cancelled', callsign: ac.callsign });
}

/** The tug's record for `callsign`, if it has one coming or attached. */
export function towOf(sim: Sim, callsign: string): Tow | undefined {
  return sim.world.tows.find((t) => t.callsign === callsign);
}

/** Drops `callsign`'s tug, for an aircraft leaving the sim (sim.ts, removeAircraft). */
export function dropTow(sim: Sim, callsign: string): void {
  sim.world.tows = sim.world.tows.filter((t) => t.callsign !== callsign);
}

/** Tugs that arrive this tick hook up: the tow track, and the aircraft under tow. Before anything moves. */
export function towDecide(sim: Sim): void {
  for (const tow of sim.world.tows) {
    if (tow.phase !== 'coming' || sim.world.tick < tow.dueTick) continue;
    const ac = aircraftOf(sim, tow.callsign);
    const plan = planTow(sim.index, ac);
    if ('refused' in plan) throw new Error(`${ac.callsign}: the tug can't tow it now (${plan.refused}), though it could when called`);
    if (plan.junction !== tow.junction) throw new Error(`${ac.callsign}: towed clear of ${plan.junction}, not ${tow.junction} as when called`);
    const track = buildTrack(sim.index, plan.nodes, plan.edges);
    const s = (track.nodeAt[plan.prefixEdges] ?? 0) + ac.s;
    Object.assign(ac, { track, s, v: 0, motion: 'controller', status: 'under-tow', blockedBy: null, stoppedSince: null });
    Object.assign(tow, { phase: 'towing', stopAt: s - plan.backM });
    emit(sim, { tick: sim.world.tick, type: 'tow-started', callsign: ac.callsign, junction: junctionName(sim.index, tow.junction) });
  }
}

/**
 * Each tow's swept ground, built once when it starts (its track and stop don't change). Derived
 * from the world, not state, as traffic.ts's push cache is.
 */
const sweepCache = new WeakMap<Aircraft, { track: Track; stopAt: number; stretches: { near: number; far: number; hull: [number, number][] }[] }>();

/** The stretches of ground `ac` has still to sweep on its tow, back to `stopAt`; each whole while the nose is in it. */
export function towSweep(ac: Aircraft, stopAt: number): { near: number; far: number; hull: [number, number][] }[] {
  let cached = sweepCache.get(ac);
  if (!cached || cached.track !== ac.track || cached.stopAt !== stopAt) {
    cached = { track: ac.track, stopAt, stretches: sweptStretches(ac, ac.s, stopAt) };
    sweepCache.set(ac, cached);
  }
  const { stretches } = cached;
  return stretches.filter((x) => Math.min(x.near, x.far) < ac.s || x.far === stopAt);
}

/** Moves the aircraft under tow, after movement.ts and the ramp have moved theirs; finishes the tows that are done. */
export function towMove(sim: Sim): void {
  for (const tow of [...sim.world.tows]) {
    if (tow.phase !== 'towing') continue;
    if (tow.stopAt === null) throw new Error(`${tow.callsign}: towing with nowhere to stop`);
    const ac = aircraftOf(sim, tow.callsign);
    const stop = Math.min(ac.s, Math.max(tow.stopAt, blockedAt(sim, ac, tow.stopAt)));
    const vMax = Math.min(PUSH_SPEED_MPS, safeSpeed(ac.s - stop, 0, PUSH_DECEL_MPS2));
    let v = Math.min(ac.v + PUSH_ACCEL_MPS2 * TICK_S, vMax);
    v = Math.max(v, ac.v - PUSH_DECEL_MPS2 * TICK_S, 0);
    let s = ac.s - v * TICK_S;
    if (s <= stop + STOP_SNAP_M && v <= PUSH_DECEL_MPS2 * TICK_S) [s, v] = [stop, 0];
    [ac.s, ac.v] = [Math.max(s, stop), v];
    if (ac.s !== tow.stopAt || ac.v !== 0) continue;
    Object.assign(ac, { motion: 'taxi', status: 'idle', blockedBy: null });
    dropTow(sim, ac.callsign);
    emit(sim, { tick: sim.world.tick, type: 'tow-finished', callsign: ac.callsign, junction: junctionName(sim.index, tow.junction) });
  }
}

/**
 * How far back `ac` can go before its swept ground meets another aircraft on the ground: SPACING_M
 * short of the nearer end of the first stretch that does (so it may be where it is: it waits).
 * `stopAt` if nothing is in the way.
 */
function blockedAt(sim: Sim, ac: Aircraft, stopAt: number): number {
  const others = sim.world.aircraft.filter((o) => o !== ac && !o.airborne && o.status !== 'on-final').map((o) => footprintOf(o));
  for (const stretch of towSweep(ac, stopAt)) {
    if (others.some((f) => polygonsOverlap(stretch.hull, f))) return stretch.near + SPACING_M;
  }
  return stopAt;
}

type TowPlan =
  | {
      /** The tow track, nose-forward: the way back's far end first, up to the node at or ahead of the nose. */
      nodes: NodeId[];
      edges: EdgeId[];
      /** How many of `edges` come before the aircraft's own track. */
      prefixEdges: number;
      /** How far back the nose goes, meters. */
      backM: number;
      junction: NodeId;
    }
  | { refused: string };

/** Where a tug would take `ac` now, and the track to get there; or why it can't (the header). */
export function planTow(index: AirportIndex, ac: Aircraft): TowPlan {
  const { track, s } = ac;
  const place = placeOf(track, s);
  // The node at or ahead of the nose, and the nodes behind it on its own track, nearest first,
  // each with its distance behind the nose.
  const ahead = place.kind === 'node' ? place.i : place.i + 1;
  const behind: { node: NodeId; back: number; via: Edge | null }[] = [];
  for (let j = place.i; j >= 0; j--) {
    const node = track.nodes[j];
    const at = track.nodeAt[j];
    if (node === undefined || at === undefined) throw new Error(`${ac.callsign}: track node ${j} is missing`);
    // The edge the tail goes back onto from this node: the track's next one back, if any.
    const backEdge = j > 0 ? track.edges[j - 1] : undefined;
    behind.push({ node, back: s - at, via: backEdge === undefined ? null : edgeOf(index, backEdge) });
  }
  if (behind.length === 0) return { refused: 'no way behind it' };
  const reach = ac.wingspanM / 2 + SPACING_M;
  const prefix: Edge[] = [];
  let limit = Infinity;
  // Walk back past the track's start as far as needed, along the straightest open way.
  const extend = (): boolean => {
    const last = behind[behind.length - 1];
    if (last === undefined || last.via !== null) throw new Error('extend: the way back is still on the track');
    const from = prefix.length > 0 ? prefix[prefix.length - 1] : edgeOf(index, firstEdge(track, ac));
    if (from === undefined) throw new Error('extend: no edge to come back along');
    const next = straightestBack(index, last.node, from);
    if (next === null) return false;
    prefix.push(next);
    last.via = next;
    behind.push({ node: otherEnd(next, last.node), back: last.back + edgeLength(index, next), via: null });
    return true;
  };
  // The way back ends where it would take any part off the taxiways (onto a ramp lane or a
  // runway), or past a runway's hold line toward it.
  const passable = (node: NodeId, via: Edge): boolean => via.kind === 'taxiway' && !holdsTowardRunway(index, node, via.id);
  let rampLane = false;
  let junction: { node: NodeId; back: number } | null = null;
  for (let k = 0; ; k++) {
    const here = behind[k];
    if (here === undefined) throw new Error('planTow: walked off the way back');
    if (junction === null && isJunction(index, here.node)) junction = { node: here.node, back: here.back };
    const need = junction === null ? MAX_TOW_M + ac.lengthM : junction.back + reach + ac.lengthM;
    if (here.back >= need) break;
    if (junction === null && here.back > MAX_TOW_M) break;
    if (here.via === null && !(track.edges.length > 0 && extend())) {
      limit = here.back;
      break;
    }
    const via = here.via;
    if (via === null) throw new Error('planTow: no way back from a node');
    if (!passable(here.node, via)) {
      limit = here.back;
      rampLane = via.kind === 'rampLane';
      break;
    }
  }
  const needed = junction === null ? Infinity : junction.back + reach + ac.lengthM;
  if (rampLane && needed > limit) return { refused: 'its way back is a ramp lane: tugs work taxiways only' };
  if (junction === null && limit !== Infinity) return { refused: 'no junction behind it before the way back ends (a dead end, a ramp lane, or a runway or its hold line)' };
  if (junction === null || junction.back + reach > MAX_TOW_M) return { refused: `no junction within ${MAX_TOW_M} m behind it` };
  const backM = junction.back + reach;
  if (backM + ac.lengthM > limit) return { refused: `no room behind it to tow clear of ${junctionName(index, junction.node)}` };
  const extNodes = behind.slice(behind.length - prefix.length).map((b) => b.node);
  return {
    nodes: [...[...extNodes].reverse(), ...track.nodes.slice(0, ahead + 1)],
    edges: [...[...prefix].reverse().map((e) => e.id), ...track.edges.slice(0, ahead)],
    prefixEdges: prefix.length,
    backM,
    junction: junction.node,
  };
}

/** A node with a way off the line through it: three or more open taxiway or ramp-lane edges. */
function isJunction(index: AirportIndex, node: NodeId): boolean {
  return edgesAt(index, node).filter((e) => e.kind !== 'runway' && !e.closed).length >= 3;
}

/** A runway hold line at `node`, facing along `edge` toward its runway. */
function holdsTowardRunway(index: AirportIndex, node: NodeId, edge: EdgeId): boolean {
  return index.airport.holdShorts.some((h) => h.node === node && h.towardEdge === edge && h.runways.length > 0);
}

/**
 * Backing out of `node` the way `from` came into it (from its far end): the open taxiway that
 * turns least, if within MAX_TURN_DEG and not past a runway hold line; null if none.
 */
function straightestBack(index: AirportIndex, node: NodeId, from: Edge): Edge | null {
  const into = towardNode(index, from, node);
  let best: { edge: Edge; deg: number } | null = null;
  for (const e of edgesAt(index, node)) {
    if (e === from || e.kind !== 'taxiway' || e.closed || holdsTowardRunway(index, node, e.id)) continue;
    const out = awayFromNode(index, e, node);
    const deg = (Math.acos(Math.max(-1, Math.min(1, into[0] * out[0] + into[1] * out[1]))) * 180) / Math.PI;
    if (deg <= MAX_TURN_DEG && (best === null || deg < best.deg)) best = { edge: e, deg };
  }
  return best?.edge ?? null;
}

/** The unit direction `edge` arrives at `node` in. */
function towardNode(index: AirportIndex, edge: Edge, node: NodeId): [number, number] {
  const line = edgePolyline(index, edge);
  if (edge.from === node) line.reverse();
  return unit(line[line.length - 2], line[line.length - 1]);
}

/** The unit direction `edge` leaves `node` in. */
function awayFromNode(index: AirportIndex, edge: Edge, node: NodeId): [number, number] {
  const line = edgePolyline(index, edge);
  if (edge.to === node) line.reverse();
  return unit(line[0], line[1]);
}

function unit(a: [number, number] | undefined, b: [number, number] | undefined): [number, number] {
  if (!a || !b) throw new Error('tow: an edge with fewer than two points');
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const n = Math.hypot(dx, dy);
  if (n === 0) throw new Error('tow: an edge with no length');
  return [dx / n, dy / n];
}

function firstEdge(track: Track, ac: Aircraft): EdgeId {
  const e = track.edges[0];
  if (e === undefined) throw new Error(`${ac.callsign}: a track with no edges`);
  return e;
}

function edgeOf(index: AirportIndex, id: EdgeId): Edge {
  const e = index.edges.get(id);
  if (!e) throw new Error(`tow: no edge ${id}`);
  return e;
}

function aircraftOf(sim: Sim, callsign: string): Aircraft {
  const ac = sim.world.aircraft.find((a) => a.callsign === callsign);
  if (!ac) throw new Error(`tow: no aircraft ${callsign}`);
  return ac;
}
