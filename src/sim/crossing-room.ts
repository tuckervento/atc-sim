// An approved crossing's room (crossings task 2; Q, 2026-12-18; investigations/crossing-room.md). Tower approves a
// runway crossing only where the crosser has room to stop once across (tower.ts, `roomBeyond`), and from then until
// the crosser is clear, the room is kept: other aircraft stop short of it (traffic.ts, "The crossing room").
//
// Why it's kept. Checked only at approval, the room could fill before the crosser got there, and the crosser stopped
// with its body on the runway, holding that runway's takeoffs, which held the queue that was in the way (4s-31L at the
// peak, the K4 line beyond 31L at K). It's a pilot rule about something only tower knows: the kind of rule Q dropped
// for arrivals' ways out on 2026-11-21 (exit-guards.ts, rule 7). Q chose it here knowing that.
//
// The room, on the crosser's route past the hold line it was approved at:
// - from the first edge out of the protected areas (the route walked as `roomBeyond` walks it) to `clearAtS`, where
//   its tail is clear (the area's end plus its length), plus `spacingM`, the spacing a follower keeps;
// - then on through any junction (3 or more edges) that the crosser's stop would otherwise be pulled back from by
//   see-and-avoid's box rule (traffic.ts, `clearOfJunctions`: a stop never leaves the wings over a junction it hasn't
//   reached): one within the crosser's half-span plus `spacingM` of the room's end takes the end to that far past it,
//   and again for the next.
// - It ends where the route does, if sooner.
// Asked for together (crossings 4; tower.ts, "Crossing requests"), crossers whose rooms begin on the same edge out of the
// areas go one behind another: each one's room reaches `aheadM` farther, the lengths plus spacing of those of its group
// nearer that edge, so one room covers the whole line. A crosser doesn't stop for its group's rooms (traffic.ts), only
// for their bodies. Not handled: two of a group from different hold lines whose rooms meet farther on, not on their
// first edge. Each keeps its own room, not counted together.
//
// It lasts as long as the approval: until the crosser's body has been on the runway and is off it (used), or the
// approval is cancelled or lapses (tower.ts, `trackApprovals`). Derived every tick from the approvals and the
// crosser's route; it isn't state. If the player reroutes the crosser, the room follows the new route.

import { edgesAt, type AirportIndex } from '../airport/graph.ts';
import type { EdgeId, RunwayId } from '../airport/types.ts';
import { nodeAt } from './stops.ts';
import type { Aircraft, Sim } from './world.ts';

/** Part of a room on one edge, in the edge's own frame: meters from `edge.from`, u0 < u1. */
export interface RoomSpan {
  edge: EdgeId;
  u0: number;
  u1: number;
  /** The edge's length, as the crosser's track measures it. */
  edgeLengthM: number;
}

export interface Room {
  /** The crosser. */
  callsign: string;
  /** Its group: the crossers approved with it, itself included (crossings 4). */
  group: readonly string[];
  wingspanM: number;
  /** Along the crosser's track: where it leaves the protected areas, where its tail is clear of them, and the room's end. */
  exitS: number;
  clearAtS: number;
  endS: number;
  spans: RoomSpan[];
}

/**
 * `ac`'s room past hold line `holdShortId` on its route (the header), keeping `spacingM` (traffic.ts's SPACING_M), and
 * `aheadM` more for those of `group` crossing ahead of it. null: no route, the hold isn't on it, or its way on from
 * there enters no protected area.
 */
export function roomOf(index: AirportIndex, runwayAreas: ReadonlyMap<EdgeId, RunwayId[]>, ac: Aircraft, holdShortId: string, spacingM: number, aheadM: number, group: readonly string[]): Room | null {
  const c = ac.clearance;
  const hold = c?.path.holdShorts.find((h) => h.id === holdShortId);
  if (!c || !hold) return null;
  const { path, pathOffset } = c;
  // Past the protected areas: on from the hold, through the area, to the first edge out of it.
  let j = hold.index;
  let inside = false;
  for (; j < path.edges.length; j++) {
    const inArea = runwayAreas.has(path.edges[j] ?? '');
    if (inArea) inside = true;
    else if (inside) break;
  }
  if (!inside) return null;
  const track = ac.track;
  const first = j + pathOffset;
  if (first >= track.nodes.length) return null;
  const exitS = nodeAt(track, first);
  const clearAtS = exitS + aheadM + ac.lengthM;
  const reach = ac.wingspanM / 2 + spacingM;
  let endS = clearAtS + spacingM;
  for (let i = first + 1; i < track.nodes.length; i++) {
    const [node, s] = [track.nodes[i], nodeAt(track, i)];
    if (node === undefined) throw new Error(`${ac.callsign}: track node ${i} is missing`);
    if (s - reach >= endS) break;
    if (edgesAt(index, node).length >= 3) endS = Math.max(endS, s + reach);
  }
  endS = Math.min(endS, track.lengthM);
  const spans: RoomSpan[] = [];
  for (let i = first; i < track.edges.length; i++) {
    const [id, from, start, end] = [track.edges[i], track.nodes[i], track.nodeAt[i], track.nodeAt[i + 1]];
    if (id === undefined || from === undefined || start === undefined || end === undefined) throw new Error(`${ac.callsign}: track edge ${i} is missing`);
    if (start >= endS) break;
    const edge = index.edges.get(id);
    if (!edge) throw new Error(`${ac.callsign}: unknown edge "${id}"`);
    const len = end - start;
    const [a, b] = [Math.max(exitS, start) - start, Math.min(endS, end) - start];
    if (b <= a) continue;
    const [u0, u1] = edge.from === from ? [a, b] : [len - b, len - a];
    spans.push({ edge: id, u0, u1, edgeLengthM: len });
  }
  return { callsign: ac.callsign, group, wingspanM: ac.wingspanM, exitS, clearAtS, endS, spans };
}

/** The room of every crossing tower has approved and the crosser hasn't yet used (the header). */
export function crossingRooms(sim: Sim, spacingM: number): Room[] {
  const rooms: Room[] = [];
  for (const approval of sim.world.tower.approvals) {
    const ac = sim.world.aircraft.find((a) => a.callsign === approval.callsign);
    if (!ac || ac.airborne) continue;
    const room = roomOf(sim.index, sim.runwayAreas, ac, approval.holdShort, spacingM, approval.aheadM, approval.group);
    if (room) rooms.push(room);
  }
  return rooms;
}

/** Whether `room` covers some of `edge` between u0 and u1 (the edge's frame). */
export function roomCovers(room: Room, edge: EdgeId, u0: number, u1: number): boolean {
  return room.spans.some((sp) => sp.edge === edge && sp.u0 < u1 && u0 < sp.u1);
}
