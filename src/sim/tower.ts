// The simulated tower (PLAN 1.10, PRD §8.4, §4.2–4.5). It owns the runways in the session's
// configuration. Crossings of the others are ground's: the player's `cross` alone, no request and
// never unauthorized (`needsTower`; crossings 3, Q 2026-12-18), unless the way across passes
// through the area of one it owns.
// - Arrivals: spawned on final (SimOptions.arrivals, or addAircraft at a 'final' position),
//   cleared to land at the decision point if the runway is clear (else they go around), sent
//   to a configured exit, and handed to ground with "clear of … at …" once stopped clear.
// - Departures: taken at the departure line's front hold once handed off ("monitor tower"),
//   lined up, launched with spacing, and removed once past the runway's far end.
// - Crossing requests: answered after a beat, approved if the crossing is clear, else held,
//   with a callback when it clears: no traffic on final within CROSSING_WINDOW_S, and no movement on the runway that can
//   still reach it (the runway rule, below). Current approvals are kept for 1.12's checks, and each keeps
//   its crosser's room beyond the runway until the crosser is clear (crossing-room.ts; crossings 2,
//   Q 2026-12-18). A crossing held only for runway traffic and the runway's departures take turns
//   (1.14): one departure may still line up after the crossing is held; once one has rolled, the
//   next waits until the crossing is done. One held for room or crossing traffic doesn't (it may be
//   waiting on those departures), but one that had room keeps its turn for CROSSING_TURN_S after
//   losing it: usually it's only someone taxiing past (playtest-2026-12-20 1).
// - Several asked for together (crossings 4; Q, 2026-12-18) are answered as one set: all approved,
//   each with its own approval (lapse, entry and the unauthorized check stay per aircraft), or all
//   held, with the callback once all can go. Room is counted for all: those going out the same way
//   cross one behind another, each one's room reaching past the ones ahead (crossing-room.ts). One
//   that tower can't give a crossing on its own gets its own unable and the rest go on. A set whose
//   hold lines are for different runways, or two at one runway node from opposite sides (head-on:
//   never approvable together), is unable for all.
// It decides at the start of each tick and moves its own aircraft after movement.ts has moved
// the taxiing ones (sim.ts, `advance`; world.ts, "Controllers").
//
// The runway rule. Tower's own movements are an arrival from clearance to land until its body
// is clear of the runway, and a departure from line-up until lift-off. A movement starts only
// when no other ground aircraft is in its runway's area (occupancy.ts) and no other movement
// depends on it: they share a runway, or one's path passes through the other's runway's area
// (an intersection). A takeoff that starts past the intersection, so that none of its path touches
// the other runway's area (KJFK's 31L from K, with 4L/22R), doesn't depend on it (runway-configs
// 2.2). Judged on the arrival's track from its tail on, an arrival past an intersection, or sent to an exit short of it,
// no longer depends on that runway.
//
// A crossing of a runway waits while tower's movement on it can reach the crossing (`crossingBlocked`). A departure counts
// until it lifts off. A landing counts until it can't reach the crossing any more (playtest-2026-12-20 2; Q, 2026-12-20: a
// landing should release a crossing as a takeoff does), the intersection rule above applied along the centerline, since
// a crossing lies inside the arrival's own runway's area. It can't once it has landed and either:
// - its tail is past the crossing's last point on its centerline by the crosser's half-span plus SPACING_M, or
// - its nose has left the centerline at its exit, and that exit's node is short of the crossing's first point by its own
//   half-span more (its wing as it turns).
// The crossing's points are the nodes of the crosser's way across that are on the centerline (`wayAcross`). One with
// none (only through the area beside an intersection) counts until the arrival is clear, as before. Until 2026-12-21
// every landing counted until clear: a crossing at KJFK's KE, 98 m inside 31L's threshold, waited out the whole rollout
// behind an arrival that had touched down past it.
//
// The exceptions are same-runway separation from FAA Order JO 7110.65BB (faa.gov's HTML
// edition, chapter 3 sections 9 and 10, read 2026-11-15; which change it carries wasn't
// checked), for a departure and other traffic using the same runway end. Every aircraft in AIRCRAFT_TYPES is Category III (3-9-6 note: "all other aircraft"), so
// the distances are 6,000 ft.
// - Line up and wait (LUAW, 3-9-4): "when takeoff clearances cannot be issued because of
//   traffic", a departure lines up behind traffic from its end that is past its line-up spot (its
//   tail past the departure's nose stop): a departure on its takeoff roll, or an arrival that has
//   landed and is rolling out. Behind a landing aircraft is 3-9-4c2(b): allowed at facilities
//   with safety logic in full core alert, unless the weather is below ceiling 800 ft or
//   visibility 2 miles. Tower applies it at every airport, as if each had that system in VMC;
//   JFK has ASDE-X (from memory, not re-checked). Only one departure lines up or waits at a
//   time on a runway end (3-9-4: no simultaneous LUAW on one runway between sunrise and sunset
//   unless the local assist/local monitor position is staffed). 7110.65 letters its
//   subparagraphs in its stylesheet, so letters here are counted from the HTML's lists; 3-10-6's
//   own reference to "3-10-5e2" agrees with that count.
// - Takeoff roll (3-9-6): not until a departure ahead is airborne 6,000 ft ahead or past the
//   runway's end (3-9-6a), nor until an arrival ahead is clear of the runway (3-9-6b); and the
//   spacing below.
// - Landing clearance (3-10-5e1, as at a facility without safety logic: stricter than e2): never
//   with a departure lining up or waiting on the runway. A departure from its end on its roll,
//   or airborne, is no bar if, by tower's prediction, it will be airborne 6,000 ft past the
//   threshold, or past the runway's end, when the arrival crosses the threshold (3-10-3b;
//   anticipating separation, 3-10-6). Once rolling, the prediction is exact.
// - So a departure lines up only if, by tower's estimate, it rolls DEPARTURE_MARGIN_S before
//   the next arrival's decision point on its end, and reaches that 6,000 ft point
//   DEPARTURE_MARGIN_S before the arrival's threshold. The estimate includes the wait for an
//   arrival ahead to be clear, from that arrival's own rollout run forward with no traffic.
// - Arrivals on an intersecting runway it depends on keep the older, conservative rule: the
//   departure lifts off DEPARTURE_MARGIN_S before their decision point (3-10-4's
//   intersecting-runway rules aren't modelled).
// - Release windows (3B.2; release.ts): a departure with a release time lines up only if its roll
//   by this estimate falls inside its window; one that would roll after the close, or whose window
//   closes while it waits (checkReleases, every tick), gets a new time (retimeRelease). What that
//   costs is a dev switch (SimOptions.missedWindows, 3B.11): `strict` as described; `late`: a miss
//   tower causes (its aircraft, not the player's, by delay.ts) is not re-timed until
//   RELEASE_LATE_GRACE_S past the close, and a line-up in that grace is recorded
//   (`rules.lateLaunches`, 'release-late'), not a miss; `short`: the new time is
//   RELEASE_RETIME_SHORT_S on (release.ts).
// - Interleave: while departures wait, an arrival stream holds its next arrival until a
//   departure has rolled behind the last one (with none still on final), so there's at least one
//   takeoff between landings, and often two.
//
// Values [Builder] (PRD §8.4: "within 'feels like JFK'"), with their basis. "Mine" means my own
// reasoning, not a source.
// - TOWER_BEAT_S 3: the pause before tower answers a crossing request (Q: "after a beat").
//   Mine: a natural pause; the radio scheduler (Phase 2) adds any wait for the frequency.
// - APPROACH_SPEED_KT 135, one speed for every type, held to touchdown. Mine: typical final
//   approach speeds of the jets in AIRCRAFT_TYPES are about 125–150 kt.
// - FINAL_SPAWN_M 5 NM before the threshold (133 s out), so a spawn never lands inside a
//   departure's or a crossing's window (both are shorter). Mine.
// - DECISION_S 20: tower clears an arrival to land, or sends it around, 20 s (0.75 NM) before
//   the threshold. Mine: about where a go-around decision is still comfortable.
// - TOUCHDOWN_M 300 past the threshold: the aiming-point marking is about 1,000 ft in on long
//   runways (FAA AC 150/5340-1, from memory, not re-checked).
// - Rollout (playtest P.18; Q, 2026-11-23, picked from investigations/rollout-model.md): from
//   touchdown, brake at BRAKE_MPS2 3.0 (about autobrake MED) down to ROLLOUT_KT 100, hold that,
//   then brake at 3.0 again to reach the exit's speed at the exit (harder, up to
//   ROLLOUT_DECEL_MAX_MPS2 3.5, only where an exit needs it). Q: "the initial slowdown to a
//   realistic fast speed, then the main portion …, then the final piece is a braking length of a
//   fixed negative acceleration". It replaced one constant braking from touchdown to the exit;
//   KJFK's exits clear about 0–4 s sooner. The lead-off's own limits still apply in rolloutStep
//   (its bends, and a stopping reserve: able to stop by stopAt at LEADOFF_DECEL_MPS2), so a near
//   exit (31R D1, U1790) brakes at the 3.5 maximum from touchdown.
// - Which exits: tower picks at random (seeded) among the clear exits that the old constant
//   braking would reach at ROLLOUT_DECEL_MIN_MPS2 1.2 to 3.5 (requiredMps2); if none, the nearest
//   clear one beyond. An exit needing more than 3.5 is never used. Farther exits are left out of
//   that default pool because they're slow: on 31L, PC to PF take about 74–84 s from threshold to
//   clear, against 49–58 s for MC to PA, and the next arrival's decision point comes 80 s after
//   the last one's threshold. (TEST's 36 takes F, 1,300 m in, since Q had 18/36 lengthened.)
//   That draw is only the fallback where the configuration gives an exit order (3A.13, Q:
//   "hard code the correct preferences"; KJFK's 31s): tower takes the order's first clear exit
//   it can stop for, as with the player's list (P.19), which comes first.
// - EXIT_SPEEDS_KT: 40 kt through an exit turning 30° or less off the centerline, 30 kt at
//   45°, 10 kt at 90°, linear between; sharper than 90° uses movement.ts's taxi turn speeds.
//   Mine: rapid exits are taken at about 30–50 kt, right-angle turn-offs at taxi-turn speed.
// - LEADOFF_DECEL_MPS2 1.5 (movement.ts's hard taxi braking) to stop on the exit, its tail
//   CLEAR_MARGIN_M 10 past the exit's hold line (or the end of the runway's area if none).
// - Line-up at up to LINEUP_SPEED_KT 10 with movement.ts's taxi acceleration, braking and turn
//   speeds, stopping with the nose LINEUP_MARGIN_M 5 past the point where the whole body is on
//   the centerline. ROLL_DELAY_S 5 from lined up to brake release. Mine.
// - Takeoff: 2.0 m/s² to lift-off at 150 kt (about 39 s, 1,500 m); heavies 1.6 m/s² to 165 kt
//   (about 53 s, 2,250 m). Mine: typical jet takeoff rolls are 30–50 s.
// - DEPARTURE_SPACING_S 60 between takeoff rolls on a runway, or more for wake. Mine for the
//   60: 3-9-6a alone would allow about 43 s (the leader 6,000 ft down at 2.0 m/s²), and line-up
//   behind a roll already makes it about 45 s. Wake (Q, 2026-11-17; wake.ts): the radar minima
//   that 3-9-6 allows in lieu of its 2- and 3-minute intervals, as a time. A follower rolls once
//   the leader will be the minimum ahead of it when it lifts off, by tower's takeoff model, with
//   the leader held at its lift-off speed once airborne (mine: conservative, since jets
//   accelerate after lift-off). B738 behind B77W (5 NM): 114.6 s; B77W behind B77W (3 NM): 65.5 s.
// - SAME_RUNWAY_CAT_III_M 6,000 ft (1,829 m): 3-9-6a and 3-10-3b, either aircraft Category III.
// - MIN_ARRIVAL_SPACING_S 100 between arrivals on final for one runway: about 3.75 NM at
//   135 kt. Mine: JFK runs about 3–4 NM; less, and a slow exit sends the next one around.
// - Arrival streams: one every 3600/perHour s, ±ARRIVAL_JITTER 15% from the seeded RNG, never
//   closer than MIN_ARRIVAL_SPACING_S. Each is due on the stream's schedule, so one held back
//   (spacing, the interleave) doesn't push the rest back (1.14a). Interim until Phase 3's traffic
//   generator.
// - CROSSING_WINDOW_S 70: an arrival within 70 s of its threshold holds a crossing of its
//   runway (Q, 2026-12-21; 80 until then). 20 s of it is the decision point, where a crosser still on
//   the runway sends the arrival around; the other 50 s are for the player to pass the clearance on and
//   the crosser to clear. From approval to clear, with the clearance passed on at once, took 25-34 s at
//   the median and 33-64 s at the 95th percentile, by run (KJFK 22s, 4s-31L and 4s-4L, seeds 1-3, 120
//   min each, at the peak). In those nine runs, by how late the clearance was passed on, go-arounds
//   (every one in the 22s, a crosser still on 22R) and the mean crossing wait:
//     at once: 80 s 0, 49 s; 70 s 0, 48 s; 60 s 0, 45 s
//     10 s:    80 s 0, 56 s; 70 s 1, 50 s; 60 s 5, 43 s
//     15 s:    80 s 0, 55 s; 70 s 2, 52 s
//   The soak's bot passes it on at once, so it doesn't show what a shorter window costs a player.
// - CROSSING_TURN_S 30: how long a held crossing keeps its turn after its room beyond goes
//   (playtest-2026-12-20 1; Q, 2026-12-20). Judged at that instant alone, someone taxiing past lost it
//   the turn: in 22L-22R seeds 1 and 2 (120 min) 18 departures lined up past a crossing due its turn,
//   each 0.1 s after it last had room, and one crossing waited 369 s. Of 956 gaps in a held crossing's
//   room there and in 4s-31L, each was 4.5 s or less (someone passing) or 9.7 s or more. At 10 s three
//   departures still got past in those four runs; at 30 none, and 60 or no limit changed nothing more.
//   It has a limit because the room can fill with a line waiting on the very departure held back
//   (4s-31L's K4 line, investigations/crossing-room.md): then the departure goes after 30 s.
// - A landing's margins past a crossing (the runway rule; playtest-2026-12-20 2): the crosser's half-span plus SPACING_M
//   (traffic.ts's 20 m), the gap see-and-avoid keeps at an occupied junction, so the crosser never stops for the
//   arrival's tail; the arrival's own half-span more past its exit. Mine: about 38 m for an A320 crossing, 60 m for an
//   A388.
// - DEPARTURE_MARGIN_S 15: the margin on tower's line-up estimates (the runway rule above). Mine.
//   Measured on KJFK 31L and TEST 27 with a full queue, 15 and 30 arrivals an hour, seeds 1–3:
//   lift-off is never later than the estimate (at most 3.4 s earlier).
// - APPROVAL_TIMEOUT_S 60: an approval not used within a minute is cancelled, unless the aircraft
//   can no longer stop short of its hold line (3A.14). Past the line, it's used. Mine.

import { edgeLength, edgePolyline, edgesAt, otherEnd, type AirportIndex } from '../airport/graph.ts';
import type { ConfigurationId, Edge, EdgeId, HoldShort, HoldShortId, NodeId, Point, RunwayConfiguration, RunwayEndDesignator, RunwayExit, RunwayExitId, RunwayId } from '../airport/types.ts';
import type { AircraftTypeCode } from './aircraft-types.ts';
import { MAX_DECEL_MPS2 } from './braking.ts';
import { guardWayOut, roomBeforeGuards, updateExitGuards, wayOutEnding } from './exit-guards.ts';
import { ACCEL_MPS2, DECEL_MPS2, KNOT_MPS, LOOKAHEAD_M, safeSpeed, STOP_SNAP_M, TICK_HZ, TICK_S, turnSpeedMps } from './movement.ts';
import { missIsPlayers } from './delay.ts';
import { RELEASE_LATE_GRACE_S, releaseWindow, retimeRelease } from './release.ts';
import { groundStopOf } from './traffic-manager.ts';
import { bodySpans } from './occupancy.ts';
import { roomOf, type Room } from './crossing-room.ts';
import { nextFloat, nextInRange } from './rng.ts';
import { nodeAt } from './stops.ts';
import { buildTrack, placeOf, type Track } from './track.ts';
import { occupancyOf, SPACING_M, trafficStop, withoutAircraft, withRooms, type Occupancy } from './traffic.ts';
import { wakeMinimumM } from './wake.ts';
import {
  emit,
  type Aircraft,
  type CrossingApproval,
  type CrossingRequestState,
  type CrossingTarget,
  type DepartureHold,
  type PlannedExit,
  type Sim,
  type TowerArrival,
  type TowerDeparture,
  type TowerState,
} from './world.ts';

export const TOWER_BEAT_S = 3;
export const APPROACH_SPEED_KT = 135;
export const FINAL_SPAWN_M = 5 * 1852;
export const DECISION_S = 20;
export const TOUCHDOWN_M = 300;
export const ROLLOUT_DECEL_MIN_MPS2 = 1.2;
export const ROLLOUT_DECEL_MAX_MPS2 = 3.5;
/**
 * The new rollout's braking from touchdown down to the rollout speed (playtest P.18): about
 * Airbus autobrake MED (3 m/s², from memory, as the header's LO and MED), harder only when an
 * exit needs it (up to ROLLOUT_DECEL_MAX_MPS2).
 */
export const BRAKE_MPS2 = 3.0;
/**
 * The runway rollout speed (playtest P.18; Q, 2026-11-23, picked 100 kt from
 * investigations/rollout-model.md): after the first braking, an arrival holds this until it
 * brakes for its exit.
 */
export const ROLLOUT_KT = 100;
export const EXIT_SPEEDS_KT: readonly (readonly [deg: number, kt: number])[] = [
  [30, 40],
  [45, 30],
  [90, 10],
];
export const LEADOFF_DECEL_MPS2 = MAX_DECEL_MPS2;
export const CLEAR_MARGIN_M = 10;
export const LINEUP_SPEED_KT = 10;
export const LINEUP_MARGIN_M = 5;
export const ROLL_DELAY_S = 5;
export const TAKEOFF = {
  normal: { accelMps2: 2.0, liftoffKt: 150 },
  heavy: { accelMps2: 1.6, liftoffKt: 165 },
} as const;
/** FAA weight class Heavy or Super (7360.1K): the types in AIRCRAFT_TYPES over 300,000 lb maximum takeoff weight, for takeoff performance. */
export const HEAVY_TYPES: readonly string[] = ['B763', 'B789', 'A333', 'A359', 'B77W', 'A388'];
export const DEPARTURE_SPACING_S = 60;
export const MIN_ARRIVAL_SPACING_S = 100;
export const ARRIVAL_JITTER = 0.15;
export const CROSSING_WINDOW_S = 70;
export const CROSSING_TURN_S = 30;
export const DEPARTURE_MARGIN_S = 15;
export const APPROVAL_TIMEOUT_S = 60;
/** Travel to spare, seconds, when tower judges whether an aircraft can still stop short of a hold it's approved past (cannotStopShort). Mine. */
const COMMIT_MARGIN_S = 1;
/** 6,000 ft: same-runway separation when either aircraft is Category III (7110.65 3-9-6a, 3-10-3b). */
export const SAME_RUNWAY_CAT_III_M = 6000 * 0.3048;

const APPROACH_MPS = APPROACH_SPEED_KT * KNOT_MPS;
/** An arrival on final flies this speed, m/s. */
export const APPROACH_SPEED_MPS = APPROACH_MPS;
const LINEUP_MPS = LINEUP_SPEED_KT * KNOT_MPS;
/** How far past the runway's area a lead-off looks for the exit's hold line. */
const HOLD_SEARCH_M = 400;
/** The most edges a walk off or onto a runway takes. */
const WALK_EDGES = 30;
/** Sharpest turn a lead-off or a walk ahead takes, degrees. */
const WALK_MAX_TURN_DEG = 120;

// ---------------------------------------------------------------------------------------------
// Setup: derived from the airport and the options, not state

/** The flight a stream spawns next. Callsigns and the rest come from the caller. */
export interface ArrivalFlight {
  callsign: string;
  type: string;
  airline?: string | null;
  terminal?: string | null;
}

/** Arrivals the tower spawns on final for one runway end, at a set rate. */
export interface ArrivalStream {
  runwayEnd: RunwayEndDesignator;
  perHour: number;
  /** Flight number n (0, 1, …). It must be deterministic: the same n always gives the same flight. */
  flight: (n: number) => ArrivalFlight;
  /** When the first one is spawned, seconds from the start. Default 0. */
  firstAtS?: number;
}

export interface TowerOptions {
  /** An id in the airport's configurations. Default its defaultConfiguration, else its first. */
  configuration?: ConfigurationId;
  arrivals?: ArrivalStream[];
  /** The runway rollout speed, knots (playtest P.18). Default ROLLOUT_KT; for measuring others. */
  rolloutKt?: number;
}

/** One runway end in use. */
export interface RunwayEndSetup {
  end: RunwayEndDesignator;
  runway: RunwayId;
  arrivals: boolean;
  departures: boolean;
  /** Arrivals aren't held for waiting departures (RunwayUse.arrivalPriority). */
  arrivalPriority: boolean;
  /** The centerline from this end's node to the other end's, with distances along it. */
  nodes: NodeId[];
  edges: EdgeId[];
  nodeAt: number[];
  /** Distance from the end's node to the landing threshold. */
  thresholdM: number;
  /** The exits tower sends arrivals to. */
  exits: RunwayExit[];
  /** The configuration's default exit order (RunwayUse.exitOrder), some of `exits`; [] = none. */
  exitOrder: RunwayExit[];
  /** Every runway whose area the centerline passes through, sorted. */
  areas: RunwayId[];
}

export interface TowerSetup {
  configuration: RunwayConfiguration | null;
  ends: ReadonlyMap<RunwayEndDesignator, RunwayEndSetup>;
  streams: readonly ArrivalStream[];
  /** The runway rollout speed (TowerOptions.rolloutKt, default ROLLOUT_KT), m/s. */
  rolloutMps: number;
}

export function towerSetup(index: AirportIndex, areas: ReadonlyMap<EdgeId, RunwayId[]>, options: TowerOptions): TowerSetup {
  const airport = index.airport;
  const id = options.configuration ?? airport.defaultConfiguration ?? airport.configurations[0]?.id;
  const configuration = id === undefined ? null : (airport.configurations.find((c) => c.id === id) ?? null);
  if (id !== undefined && configuration === null) throw new Error(`no runway configuration "${id}" at ${airport.id}`);
  const ends = new Map<RunwayEndDesignator, RunwayEndSetup>();
  for (const use of configuration?.runways ?? []) {
    const ref = index.runwayEnds.get(use.end);
    if (!ref) throw new Error(`configuration ${id}: no runway end ${use.end}`);
    const runway = ref.runway.id;
    const other = ref.runway.ends[ref.index === 0 ? 1 : 0];
    const { nodes, edges } = centerline(index, runway, ref.end.node, other.node);
    const track = buildTrack(index, nodes, edges);
    const arrivals = use.roles.includes('arrivals');
    const exits = arrivals
      ? index.airport.runwayExits.filter((x) => x.runwayEnd === use.end && (use.arrivalExits === undefined || use.arrivalExits.includes(x.id)))
      : [];
    const exitOrder = (use.exitOrder ?? []).map((xid) => {
      const x = exits.find((e) => e.id === xid);
      if (!x) throw new Error(`configuration ${id}: runway ${use.end}'s exitOrder lists ${xid}, which isn't an exit tower uses there (${exits.map((e) => e.id).join(', ') || 'none'})`);
      return x;
    });
    const runwaysIn = new Set<RunwayId>(edges.flatMap((e) => areas.get(e) ?? []));
    ends.set(use.end, {
      end: use.end,
      runway,
      arrivals,
      departures: use.roles.includes('departures'),
      arrivalPriority: use.arrivalPriority === true,
      nodes,
      edges,
      nodeAt: track.nodeAt,
      thresholdM: ref.end.displacedThresholdM ?? 0,
      exits,
      exitOrder,
      areas: [...runwaysIn].sort(),
    });
  }
  const streams = options.arrivals ?? [];
  for (const stream of streams) {
    const end = ends.get(stream.runwayEnd);
    if (!end?.arrivals) throw new Error(`arrival stream: runway ${stream.runwayEnd} doesn't take arrivals in configuration ${id}`);
    if (!(stream.perHour > 0)) throw new Error(`arrival stream ${stream.runwayEnd}: perHour must be > 0, got ${stream.perHour}`);
    // Braking alone (no lead-off yet): fail now, not on the first spawn.
    if (!end.exits.some((x) => rolloutTo(index, end, x, 0) !== null)) throw new Error(unreachableExits(index, end));
  }
  const rolloutKt = options.rolloutKt ?? ROLLOUT_KT;
  if (!(rolloutKt > 0)) throw new Error(`rolloutKt must be a positive number of knots, got ${rolloutKt}`);
  return { configuration, ends, streams, rolloutMps: rolloutKt * KNOT_MPS };
}

export function initialTowerState(setup: TowerSetup): TowerState {
  return {
    streams: setup.streams.map((s) => ({
      runwayEnd: s.runwayEnd,
      nextTick: Math.round((s.firstAtS ?? 0) * TICK_HZ),
      count: 0,
      departureSinceArrival: true,
    })),
    arrivals: [],
    departures: [],
    requests: [],
    approvals: [],
    rolls: [],
    exitGuards: [],
    exitPriorities: [],
  };
}

/** The centerline of `runway` from node `from` to node `to`. Throws if it doesn't run through. */
function centerline(index: AirportIndex, runway: RunwayId, from: NodeId, to: NodeId): { nodes: NodeId[]; edges: EdgeId[] } {
  const nodes = [from];
  const edges: EdgeId[] = [];
  let at = from;
  while (at !== to) {
    const next = edgesAt(index, at).find((e) => e.kind === 'runway' && e.runway === runway && e.id !== edges.at(-1));
    if (!next) throw new Error(`runway ${runway}: its centerline stops at ${at}, short of ${to}`);
    edges.push(next.id);
    at = otherEnd(next, at);
    nodes.push(at);
  }
  return { nodes, edges };
}

// ---------------------------------------------------------------------------------------------
// Arrivals on final

/** Where an arrival starts on final: its track (the whole centerline) and nose position. */
export function placeOnFinal(sim: Sim, callsign: string, runwayEnd: string, distanceM: number, lengthM: number): { track: Track; s: number } {
  const end = sim.tower.ends.get(runwayEnd);
  if (!end?.arrivals) throw new Error(`${callsign}: runway ${runwayEnd} doesn't take arrivals in this configuration`);
  if (!(distanceM >= 0)) throw new Error(`${callsign}: distance on final must be ≥ 0, got ${distanceM}`);
  if (!end.exits.some((x) => rolloutTo(sim.index, end, x, lengthM) !== null)) throw new Error(`${callsign}: ${unreachableExits(sim.index, end)}`);
  const track = buildTrack(sim.index, end.nodes, end.edges);
  sim.world.tower.arrivals.push({ callsign, runwayEnd, committed: false, exit: null, clear: false });
  return { track, s: end.thresholdM - distanceM };
}

function unreachableExits(index: AirportIndex, end: RunwayEndSetup): string {
  const touchdownAt = end.thresholdM + TOUCHDOWN_M;
  const needs = end.exits.map((x) => {
    const at = end.nodeAt[end.nodes.indexOf(x.node)] ?? NaN;
    const v = exitSpeedKt(exitTurn(index, end, x)) * KNOT_MPS;
    return `${x.id} at ${Math.round(at - end.thresholdM)} m past the threshold needs ${((APPROACH_MPS ** 2 - v ** 2) / (2 * (at - touchdownAt))).toFixed(1)} m/s²`;
  });
  return `no configured exit of runway ${end.end} can be reached braking at most ${ROLLOUT_DECEL_MAX_MPS2} m/s² from touchdown ${TOUCHDOWN_M} m past the threshold (${needs.join('; ') || 'none configured'})`;
}

/** Each stream's arrivals due now, for sim.ts to add (it builds aircraft). Advances the streams. */
export function towerSpawns(sim: Sim): (ArrivalFlight & { runwayEnd: RunwayEndDesignator })[] {
  const tower = sim.world.tower;
  const due: (ArrivalFlight & { runwayEnd: RunwayEndDesignator })[] = [];
  sim.tower.streams.forEach((stream, i) => {
    const state = tower.streams[i];
    if (!state) throw new Error(`no state for arrival stream ${i}`);
    if (sim.world.tick < state.nextTick || !canSpawn(sim, state.runwayEnd, state.departureSinceArrival)) return;
    due.push({ ...stream.flight(state.count), runwayEnd: state.runwayEnd });
    state.count += 1;
    state.departureSinceArrival = false;
    const intervalS = Math.max(MIN_ARRIVAL_SPACING_S, (3600 / stream.perHour) * nextInRange(sim.world.rng, 1 - ARRIVAL_JITTER, 1 + ARRIVAL_JITTER));
    // From when it was due, not when it came: a held arrival doesn't push the rest back (1.14a).
    state.nextTick += Math.round(intervalS * TICK_HZ);
  });
  return due;
}

function canSpawn(sim: Sim, runwayEnd: RunwayEndDesignator, departureSinceArrival: boolean): boolean {
  const end = setupOf(sim, runwayEnd);
  // Spacing on final behind the last one.
  for (const a of sim.world.tower.arrivals) {
    if (a.runwayEnd !== runwayEnd || a.committed) continue;
    if (FINAL_SPAWN_M - toThreshold(sim, a) < MIN_ARRIVAL_SPACING_S * APPROACH_MPS) return false;
  }
  // Interleave: a waiting departure gets its turn first, unless arrivals have priority here.
  if (end.departures && !end.arrivalPriority && !departureSinceArrival) {
    const waiting = sim.world.tower.departures.some((d) => d.runwayEnd === runwayEnd && ['arrived', 'holding-short', 'lining-up', 'lined-up'].includes(aircraftOf(sim, d.callsign).status));
    if (waiting) return false;
  }
  // A departure already lining up or rolling must leave this one its separation (departureFits).
  const thresholdTick = sim.world.tick + Math.round((FINAL_SPAWN_M / APPROACH_MPS) * TICK_HZ);
  for (const d of sim.world.tower.departures) {
    if (d.airborneByTick === null) continue;
    if (!fits(sim, runwayEnd, thresholdTick, departureTimes(sim, d), DEPARTURE_MARGIN_S)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------------------------
// The tower's decisions, each tick

/** Tower's decisions for this tick, on the state the last tick left. */
export function towerDecide(sim: Sim): void {
  updateExitGuards(sim);
  trackApprovals(sim);
  for (const arrival of [...sim.world.tower.arrivals]) {
    if (!arrival.committed) decideLanding(sim, arrival);
  }
  checkReleases(sim);
  acceptDepartures(sim);
  decideDepartures(sim);
  answerRequests(sim);
}

/** Tower's committed departures: lining up or later. Their release windows are no longer checked. */
const COMMITTED: ReadonlySet<Aircraft['status']> = new Set(['lining-up', 'lined-up', 'taking-off']);

/**
 * A departure whose release window has closed before tower lined it up missed it, wherever it is
 * (PRD §4.3: always detected): taxiing, in line, or at the front. It gets a new, later time
 * (retimeRelease). One tower has lined up is committed and rolls (lineUp checks the window first).
 */
function checkReleases(sim: Sim): void {
  for (const ac of sim.world.aircraft) {
    if (ac.release === null || ac.airborne || COMMITTED.has(ac.status)) continue;
    // Under a ground stop, its window closing isn't a miss (3B.5): it gets a new time when that lifts.
    if (groundStopOf(sim, ac)) continue;
    if (sim.world.tick > releaseWindow(ac.release).closesTick && !mayLaunchLate(sim, ac, null)) retimeRelease(sim, ac, null);
  }
}

/**
 * `late` mode (release.ts, 3B.11): whether `ac`, past its window's close, may still be launched
 * with its roll at `rollStart`, tower's estimate, or now if it has none (null): tower's own aircraft
 * (not the player's: a ground aircraft's miss is re-timed as ever), the miss isn't the player's
 * (delay.ts), and that is within RELEASE_LATE_GRACE_S of the close. Always false in `strict` and `short`.
 */
function mayLaunchLate(sim: Sim, ac: Aircraft, rollStart: number | null): boolean {
  if (sim.missedWindows !== 'late' || ac.release === null || ac.controller !== 'tower') return false;
  if ((rollStart ?? sim.world.tick) > releaseWindow(ac.release).closesTick + RELEASE_LATE_GRACE_S * TICK_HZ) return false;
  return !missIsPlayers(sim, ac, rollStart);
}

/** Approvals: entered, used up (body off every runway), or cancelled unused after the timeout. */
function trackApprovals(sim: Sim): void {
  const tower = sim.world.tower;
  tower.approvals = tower.approvals.filter((approval) => {
    const ac = sim.world.aircraft.find((a) => a.callsign === approval.callsign);
    if (!ac) return false;
    const inside = ac.runways.some((r) => approval.runways.includes(r));
    if (inside) {
      approval.entered = true;
      return true;
    }
    if (approval.entered) return false;
    // Past its hold line (3A.14): in use while its route still runs into the runway's area, so never
    // cancelled (tower's protection of a crossing under way); used, and dropped, once nothing ahead
    // does, as a route that passes a hold line and never enters the area (KJFK's 13L/31R on the way
    // to 4L).
    if (holdLineLeftM(ac, approval) < 0) return runwayAreaAhead(sim, ac, approval.runways);
    if (sim.world.tick - approval.tick >= APPROVAL_TIMEOUT_S * TICK_HZ && !cannotStopShort(ac, approval)) {
      cancelApproval(sim, approval, 'not used');
      return false;
    }
    return true;
  });
}

/** Whether `ac`'s track, from its nose on, runs through any of `runways`' areas. */
function runwayAreaAhead(sim: Sim, ac: Aircraft, runways: readonly RunwayId[]): boolean {
  for (let i = placeOf(ac.track, ac.s).i; i < ac.track.edges.length; i++) {
    const e = ac.track.edges[i];
    if (e !== undefined && (sim.runwayAreas.get(e) ?? []).some((r) => runways.includes(r))) return true;
  }
  return false;
}

/** How far `ac`'s nose is short of `approval`'s hold line along its route, meters: negative once past it; Infinity if the hold isn't on its route. */
function holdLineLeftM(ac: Aircraft, approval: CrossingApproval): number {
  const c = ac.clearance;
  const hold = c?.path.holdShorts.find((h) => h.id === approval.holdShort);
  if (!c || !hold) return Infinity;
  return nodeAt(ac.track, hold.index + c.pathOffset) - ac.s;
}

/**
 * Whether `ac`, moving, can no longer stop short of `approval`'s hold line braking at DECEL_MPS2
 * with COMMIT_MARGIN_S of travel to spare (3A.14). Tower doesn't cancel such an approval: the
 * aircraft would roll onto the runway without one (the 4s' unauthorized crossings,
 * investigations/3a14-4s-crossings.md). Stopped at the line it can: that's the wait the timeout is for.
 */
function cannotStopShort(ac: Aircraft, approval: CrossingApproval): boolean {
  const left = holdLineLeftM(ac, approval);
  return ac.v > 0 && left >= 0 && left <= ac.v ** 2 / (2 * DECEL_MPS2) + ac.v * COMMIT_MARGIN_S;
}

function cancelApproval(sim: Sim, approval: CrossingApproval, reason: string): void {
  const { runways } = approval;
  emit(sim, { type: 'crossing-cancelled', tick: sim.world.tick, callsign: approval.callsign, runways, designators: designators(sim, runways), reason });
}

/**
 * The player's exit priorities for `runwayEnd` (P.19): `names` in priority order, `[]` clears.
 * Each name must be the spoken name of an exit tower uses on that end in this configuration
 * (unnamed exits can't be listed); a name used by two exits (31R's D) covers both, nearer first.
 * Anything else changes nothing, and says why.
 */
export function setExitPriorities(sim: Sim, runwayEnd: string, names: string[]): void {
  const tick = sim.world.tick;
  const unable = (reason: string) => emit(sim, { tick, type: 'exit-priorities-unable', callsign: null, runwayEnd, reason });
  const end = sim.tower.ends.get(runwayEnd);
  const arrivalEnds = [...sim.tower.ends.values()].filter((e) => e.arrivals).map((e) => e.end);
  if (!end?.arrivals) return unable(`runway ${runwayEnd} isn't landing arrivals now (landing: ${arrivalEnds.join(', ') || 'none'})`);
  const named = [...new Set(end.exits.flatMap((x) => (x.taxiway === undefined ? [] : [x.taxiway])))];
  const unknown = names.filter((n) => !named.includes(n));
  if (unknown.length > 0) return unable(`runway ${runwayEnd} has no exit ${unknown.join(', ')} (its exits: ${named.join(', ')})`);
  const twice = names.find((n, i) => names.indexOf(n) !== i);
  if (twice !== undefined) return unable(`exit ${twice} is listed twice`);
  const tower = sim.world.tower;
  const set = tower.exitPriorities.find((p) => p.runwayEnd === runwayEnd);
  if (names.length === 0) tower.exitPriorities = tower.exitPriorities.filter((p) => p !== set);
  else if (set) set.exits = [...names];
  else tower.exitPriorities.push({ runwayEnd, exits: [...names] });
  emit(sim, { tick, type: 'exit-priorities', callsign: null, runwayEnd, exits: [...names] });
}

/** At the decision point: cleared to land, with an exit, or go around. */
function decideLanding(sim: Sim, arrival: TowerArrival): void {
  if (toThreshold(sim, arrival) / APPROACH_MPS > DECISION_S) return;
  const ac = aircraftOf(sim, arrival.callsign);
  const end = setupOf(sim, arrival.runwayEnd);
  const blocked = landingBlocked(sim, ac, end);
  if (blocked !== null) return goAround(sim, ac, arrival, blocked);
  // Clear over its whole way out (exit-guards.ts): someone in the taxiway beyond the exit would meet it head-on.
  const clear = end.exits.flatMap((x): (ExitPlan & { wayOut: { edges: EdgeId[]; junction: NodeId | null } })[] => {
    const plan = planExit(sim.index, sim.runwayAreas, end, x, ac.lengthM, sim.tower.rolloutMps);
    if (plan === null) return [];
    const out = wayOutEnding(sim.index, plan.nodes, plan.edges);
    return leadOffClear(sim, ac, out.edges) ? [{ ...plan, wayOut: out }] : [];
  });
  // The exits it can make braking between the limits; failing those, the nearest beyond them.
  const inRange = clear.filter((p) => p.requiredMps2 >= ROLLOUT_DECEL_MIN_MPS2);
  const nearest = clear.reduce<(ExitPlan & { wayOut: { edges: EdgeId[]; junction: NodeId | null } }) | null>((best, p) => (best === null || p.planned.nodeAt < best.planned.nodeAt ? p : best), null);
  const options = inRange.length > 0 ? inRange : nearest === null ? [] : [nearest];
  if (options.length === 0) return goAround(sim, ac, arrival, 'no exit clear');
  // Drawn even when a listed exit is taken, so setting a list doesn't shift later draws.
  const draw = nextFloat(sim.world.rng);
  // The player's list (P.19): its first exit that's usable and clear, any distance in (no 1.2 m/s² floor).
  const listed = sim.world.tower.exitPriorities.find((p) => p.runwayEnd === end.end)?.exits ?? [];
  const preferred = listed
    .map((name) => clear.filter((p) => p.exit.taxiway === name).sort((a, b) => a.planned.nodeAt - b.planned.nodeAt)[0])
    .find((p) => p !== undefined);
  // Failing that, the configuration's default order (3A.13), the same way.
  const byDefault = end.exitOrder.map((x) => clear.find((p) => p.exit.id === x.id)).find((p) => p !== undefined);
  const pick = preferred ?? byDefault ?? options[Math.floor(draw * options.length)];
  if (!pick) throw new Error('exit pick out of range');
  const i = end.nodes.indexOf(pick.exit.node);
  ac.track = buildTrack(sim.index, [...end.nodes.slice(0, i + 1), ...pick.nodes.slice(1)], [...end.edges.slice(0, i), ...pick.edges]);
  arrival.committed = true;
  arrival.exit = pick.planned;
  guardWayOut(sim, ac.callsign, arrival.runwayEnd, pick.planned.taxiway, pick.wayOut);
  // Approvals it would land over, not yet used: withdrawn.
  sim.world.tower.approvals = sim.world.tower.approvals.filter((a) => {
    if (a.entered || !a.areas.includes(end.runway)) return true;
    cancelApproval(sim, a, 'landing traffic');
    return false;
  });
}

/** Why an arrival can't land now, or null. */
function landingBlocked(sim: Sim, ac: Aircraft, end: RunwayEndSetup): string | null {
  // A departure from this end on its roll, or airborne, is no bar if it will be airborne 6,000 ft
  // past the threshold by the time this one crosses it (7110.65 3-10-3b, anticipated: 3-10-6).
  // One lining up or waiting is (3-10-5e1): it's still a movement below.
  const inS = (end.thresholdM - ac.s) / APPROACH_MPS;
  const departing = sim.world.tower.departures.flatMap((d) => {
    const dac = aircraftOf(sim, d.callsign);
    return d.runwayEnd === end.end && (dac.status === 'taking-off' || dac.status === 'airborne') ? [dac] : [];
  });
  const late = departing.find((dac) => thresholdClearS(end, dac) > inS);
  if (late) return `${late.callsign} departing`;
  const ahead = departing.map((dac) => dac.callsign);
  const onRunway = groundAircraftOn(sim, end.runway, ac.callsign, ahead);
  if (onRunway) return `${onRunway} on the runway`;
  const crossing = sim.world.tower.approvals.find((a) => a.entered && a.areas.includes(end.runway));
  if (crossing) return `${crossing.callsign} crossing`;
  const movement = activeMovements(sim).find((m) => m.callsign !== ac.callsign && !ahead.includes(m.callsign) && dependent({ runway: end.runway, areas: end.areas, takeoffAreas: null }, m));
  if (movement) return `${movement.callsign} on the runway`;
  return null;
}

function goAround(sim: Sim, ac: Aircraft, arrival: TowerArrival, reason: string): void {
  // Back on final, behind every other arrival on final for this runway end.
  let distance = FINAL_SPAWN_M;
  for (const other of sim.world.tower.arrivals) {
    if (other === arrival || other.runwayEnd !== arrival.runwayEnd || other.committed) continue;
    distance = Math.max(distance, toThreshold(sim, other) + MIN_ARRIVAL_SPACING_S * APPROACH_MPS);
  }
  ac.s = setupOf(sim, arrival.runwayEnd).thresholdM - distance;
  emit(sim, { type: 'go-around', tick: sim.world.tick, callsign: ac.callsign, runwayEnd: arrival.runwayEnd, reason });
}

/** Ground departures handed to tower and stopped at their departure line's front hold. */
function acceptDepartures(sim: Sim): void {
  const tower = sim.world.tower;
  for (const ac of sim.world.aircraft) {
    if (ac.controller !== 'ground' || ac.motion !== 'taxi' || ac.advisories.handoff?.facility !== 'tower' || ac.v !== 0) continue;
    const clearance = ac.clearance;
    const destination = clearance?.path.destination;
    if (!clearance || destination?.kind !== 'runway' || !sim.tower.ends.get(destination.runwayEnd)?.departures) continue;
    if (ac.s !== nodeAt(ac.track, clearance.pathOffset + clearance.path.nodes.length - 1)) continue;
    ac.controller = 'tower';
    tower.departures.push({ callsign: ac.callsign, runwayEnd: destination.runwayEnd, acceptedTick: sim.world.tick, lineupAt: null, linedUpTick: null, airborneByTick: null, hold: null });
    emit(sim, { type: 'tower-accepted', tick: sim.world.tick, callsign: ac.callsign, runwayEnd: destination.runwayEnd });
  }
}

/**
 * Whether a taxi from ground can take `ac` back from tower (Q, 3B.3): a departure tower has
 * accepted and not begun to line up. Nothing else reaches it: it's on tower's frequency.
 */
export function recallable(sim: Sim, ac: Aircraft): boolean {
  return ac.controller === 'tower' && sim.world.tower.departures.some((d) => d.callsign === ac.callsign && d.lineupAt === null);
}

/** Tower gives a departure back to ground (`recallable`), its handoff with it: to be tower's again, it's handed off again. */
export function recallDeparture(sim: Sim, ac: Aircraft): void {
  sim.world.tower.departures = sim.world.tower.departures.filter((d) => d.callsign !== ac.callsign);
  ac.controller = 'ground';
  ac.advisories.handoff = null;
}

function decideDepartures(sim: Sim): void {
  // Each runway end's first waiting departure: the only one that may line up, unless it's waiting out
  // its release or a ground stop (below).
  const heads = new Map<RunwayEndDesignator, string>();
  for (const d of [...sim.world.tower.departures]) {
    const ac = aircraftOf(sim, d.callsign);
    if (ac.status === 'lined-up') {
      startRoll(sim, ac, d);
      continue;
    }
    if (d.lineupAt !== null) continue;
    const head = heads.get(d.runwayEnd);
    if (head !== undefined) {
      d.hold = { kind: 'behind', callsign: head };
      continue;
    }
    if (sim.world.tick < d.acceptedTick + TOWER_BEAT_S * TICK_HZ) {
      heads.set(d.runwayEnd, d.callsign);
      d.hold = { kind: 'beat' };
      continue;
    }
    lineUp(sim, ac, d);
    // Waiting out its release window or a ground stop, it lets the next one go (3B.10): one tower has
    // taken on another line for this end (KJFK's 31L: Z, JA, JB). A line can't be passed in, and
    // tower takes only the plane at its front, so a single line is as before.
    if (d.lineupAt === null && (d.hold?.kind === 'release' || d.hold?.kind === 'ground-stop')) continue;
    heads.set(d.runwayEnd, d.callsign);
  }
}

function lineUp(sim: Sim, ac: Aircraft, d: TowerDeparture): void {
  // The traffic manager has stopped departures for where it's bound (3B.5): not until it lifts.
  const stop = groundStopOf(sim, ac);
  if (stop) {
    d.hold = { kind: 'ground-stop', destination: stop.destination };
    return;
  }
  const end = setupOf(sim, d.runwayEnd);
  const destination = ac.clearance?.path.destination;
  if (destination?.kind !== 'runway') throw new Error(`${ac.callsign}: a waiting departure has no runway clearance`);
  const hold = sim.index.airport.holdShorts.find((h) => h.id === destination.holdShort);
  if (!hold) throw new Error(`${ac.callsign}: no hold ${destination.holdShort}`);
  const onto = walkToRunway(sim.index, hold, end.runway);
  const entry = end.nodes.indexOf(onto.nodes.at(-1) ?? '');
  if (entry < 0) throw new Error(`${ac.callsign}: hold ${hold.id} leads onto runway ${end.runway} away from its centerline`);
  const pathEdges = [...onto.edges, ...end.edges.slice(entry)];
  // Line up and wait behind traffic from this end that is past the spot (7110.65 3-9-4): a
  // departure on its takeoff roll, or a landed arrival rolling out.
  const lineupCenterlineAt = (end.nodeAt[entry] ?? NaN) + ac.lengthM + LINEUP_MARGIN_M;
  // (An arrival's track starts at the runway end's node, so its `s` is its centerline distance.)
  const place = placeOf(ac.track, ac.s);
  if (place.kind !== 'node') throw new Error(`${ac.callsign}: a waiting departure isn't on a node`);
  const t0 = Math.min(placeOf(ac.track, Math.max(0, ac.s - ac.lengthM)).i, place.i);
  const trackEdges = [...ac.track.edges.slice(t0, place.i), ...pathEdges];
  const path: RunwayPath = { runway: end.runway, areas: areasOf(sim, pathEdges), takeoffAreas: areasOf(sim, trackEdges) };
  const passed = [
    ...rollingAhead(sim, d).filter((a) => centerlineAt(end, a) - a.lengthM >= lineupCenterlineAt),
    ...rollingOut(sim, d.runwayEnd).filter((a) => a.s - a.lengthM >= lineupCenterlineAt),
  ].map((a) => a.callsign);
  const blocked = departureBlocked(sim, ac, end, path, 'line-up', passed);
  if (blocked !== null) {
    d.hold = blocked;
    return;
  }

  const track = buildTrack(
    sim.index,
    [...ac.track.nodes.slice(t0, place.i + 1), ...onto.nodes.slice(1), ...end.nodes.slice(entry + 1)],
    trackEdges,
  );
  const s = nodeAt(track, place.i - t0);
  const lineupAt = nodeAt(track, place.i - t0 + onto.edges.length) + ac.lengthM + LINEUP_MARGIN_M;
  if (lineupAt >= track.lengthM) throw new Error(`${ac.callsign}: runway ${end.end} is too short to line up on`);

  // Estimated lift-off: line up, the pause, any wait for spacing or for an arrival ahead to be
  // clear (3-9-6b; startRoll sees it the tick after), then the roll.
  const perf = takeoffOf(ac);
  const lineupS = 1.1 * travelTime(lineupAt - s, LINEUP_MPS, ACCEL_MPS2, DECEL_MPS2);
  const arrivalsClear = sim.world.tower.arrivals.filter((a) => passed.includes(a.callsign)).map((a) => predictedClearTick(sim, aircraftOf(sim, a.callsign), a) + 1);
  const rollStart = Math.max(sim.world.tick + (lineupS + ROLL_DELAY_S) * TICK_HZ, spacingTick(sim, end.runway, ac), ...arrivalsClear);
  const airborneBy = Math.ceil(rollStart + (perf.liftoffMps / perf.accelMps2) * TICK_HZ);
  const clearBy = rollStart + thresholdClearFromS(end, perf, lineupCenterlineAt, 0) * TICK_HZ;
  // Only inside its release window (3B.2; PRD §4.4), by this estimate of its roll: early, it holds
  // at the front, and the line behind it waits.
  if (ac.release !== null) {
    const window = releaseWindow(ac.release);
    if (rollStart < window.opensTick) {
      d.hold = { kind: 'release', opensTick: window.opensTick };
      return;
    }
    // It would roll after the window closes: that's a miss now, and it waits for the new time
    // (unless `late` lets tower launch it a little late: mayLaunchLate).
    if (rollStart > window.closesTick && !mayLaunchLate(sim, ac, rollStart)) {
      retimeRelease(sim, ac, rollStart);
      d.hold = { kind: 'release', opensTick: releaseWindow(ac.release).opensTick };
      return;
    }
  }
  for (const a of sim.world.tower.arrivals) {
    if (!a.committed && !departureFits(sim, a, d.runwayEnd, path, rollStart, airborneBy, clearBy)) {
      d.hold = { kind: 'arrival', callsign: a.callsign };
      return;
    }
  }

  d.hold = null;
  // Lined up past the close, inside the grace (`late`): not a miss, recorded for a report to come.
  if (ac.release !== null && rollStart > releaseWindow(ac.release).closesTick) {
    const late = { tick: sim.world.tick, callsign: ac.callsign, releaseTick: ac.release.tick, pastCloseS: (rollStart - releaseWindow(ac.release).closesTick) / TICK_HZ };
    sim.world.rules.lateLaunches.push(late);
    emit(sim, { type: 'release-late', ...late });
  }
  Object.assign(ac, { track, s, clearance: null, crossings: [], holdPosition: false, refusedTaxi: null, motion: 'controller', status: 'lining-up', blockedBy: null });
  d.lineupAt = lineupAt;
  d.airborneByTick = airborneBy;
  emit(sim, { type: 'lining-up', tick: sim.world.tick, callsign: ac.callsign, runwayEnd: d.runwayEnd });
}

/** Why a departure can't line up or roll now, along `path`, or null. */
function departureBlocked(sim: Sim, ac: Aircraft, end: RunwayEndSetup, path: RunwayPath, start: 'line-up' | 'roll', passed: readonly string[] = []): DepartureHold | null {
  // `passed`: traffic ahead it may line up and wait behind (lineUp). Rolling, nothing is passed:
  // a departure ahead is in the way until airborne (3-9-6a), an arrival until clear (3-9-6b).
  const d = sim.world.tower.departures.find((x) => x.callsign === ac.callsign);
  const onRunway = groundAircraftOn(sim, end.runway, ac.callsign, passed);
  if (onRunway) return { kind: 'runway-occupied', callsign: onRunway };
  const movement = activeMovements(sim).find((m) => m.callsign !== ac.callsign && !passed.includes(m.callsign) && dependent(path, m));
  if (movement) return { kind: 'runway-occupied', callsign: movement.callsign };
  if (start === 'roll' && d) {
    // Airborne ahead: at least the Category III distance (7110.65 3-9-6a).
    const at = centerlineAt(end, ac);
    const close = departuresAhead(sim, d).find((a) => a.airborne && centerlineAt(end, a) - at < SAME_RUNWAY_CAT_III_M);
    if (close) return { kind: 'too-close-ahead', callsign: close.callsign };
  }
  if (sim.world.tower.approvals.some((a) => a.areas.includes(end.runway))) return { kind: 'crossing-approved' };
  // A held crossing and the departures take turns (1.14; Q, 2026-11-17): it goes before a
  // departure that hasn't started to line up once one has rolled on this runway since it was held,
  // and not before. Otherwise each could wait out the other: at JFK's peak, 31R's gaps are too few
  // for crossings that always come first or always come last. One already on the runway goes first.
  // Only a crossing that runway traffic alone holds takes a turn (crossings 2; Q, 2026-12-18): one with no room beyond,
  // or crossing traffic, can be waiting on these very departures (4s-31L's K4 line, moving up only as 31L's go). It keeps
  // the turn for CROSSING_TURN_S after that was last so (`turnTick`, set in answerSet).
  const lastRoll = sim.world.tower.rolls.find((r) => r.runway === end.runway)?.tick ?? -1;
  if (start === 'line-up' && sim.world.tower.requests.some((r) => r.held && 'areas' in r.target && r.target.areas.includes(end.runway) && lastRoll >= r.answerTick && r.turnTick !== null && sim.world.tick - r.turnTick <= CROSSING_TURN_S * TICK_HZ)) return { kind: 'crossing-waiting' };
  return null;
}

/** Whether only runway traffic holds the crossing of `crossers` (crossingBlocked's later checks pass): room beyond, no crossing traffic. */
function onlyRunwayTraffic(sim: Sim, crossers: readonly Crosser[]): boolean {
  return crossers.every((c) => !crossingTraffic(sim, c.target, c.callsign)) && roomBeyond(sim, crossers);
}

/** Another aircraft approved to cross at the same runway node from another hold line: head-on there. */
function crossingTraffic(sim: Sim, target: CrossingTarget, callsign: string): boolean {
  return sim.world.tower.approvals.some((a) => a.callsign !== callsign && a.runwayNode === target.runwayNode && a.holdShort !== target.holdShort);
}

function startRoll(sim: Sim, ac: Aircraft, d: TowerDeparture): void {
  const end = setupOf(sim, d.runwayEnd);
  if (d.linedUpTick === null || sim.world.tick < d.linedUpTick + ROLL_DELAY_S * TICK_HZ) {
    d.hold = { kind: 'rolling' };
    return;
  }
  const spacing = spacingTick(sim, end.runway, ac);
  if (sim.world.tick < spacing) {
    d.hold = { kind: 'spacing', untilTick: spacing };
    return;
  }
  // lineUp let it line up by an estimate of its roll; never roll before the window opens (3B.2).
  const opens = ac.release === null ? null : releaseWindow(ac.release).opensTick;
  if (opens !== null && sim.world.tick < opens) {
    d.hold = { kind: 'release', opensTick: opens };
    return;
  }
  const path: RunwayPath = { runway: end.runway, areas: movementAreas(sim, ac), takeoffAreas: areasOf(sim, ac.track.edges) };
  const blocked = departureBlocked(sim, ac, end, path, 'roll');
  if (blocked !== null) {
    d.hold = blocked;
    return;
  }
  // Rolling now, it must leave each arrival its separation (departureFits, with no margin: from
  // here the roll is certain); if not, it waits (and that one goes around).
  const perf = takeoffOf(ac);
  const airborneTick = sim.world.tick + (perf.liftoffMps / perf.accelMps2) * TICK_HZ;
  const clearTick = sim.world.tick + thresholdClearS(end, ac) * TICK_HZ;
  for (const a of sim.world.tower.arrivals) {
    if (!a.committed && !departureFits(sim, a, d.runwayEnd, path, sim.world.tick, airborneTick, clearTick, 0)) {
      d.hold = { kind: 'arrival', callsign: a.callsign };
      return;
    }
  }
  d.hold = null;
  ac.status = 'taking-off';
  const rolls = sim.world.tower.rolls.filter((r) => r.runway !== end.runway);
  sim.world.tower.rolls = [...rolls, { runway: end.runway, tick: sim.world.tick, type: ac.type }];
  // It counts for the interleave only behind the last arrival: with none still on final here.
  // (One rolling ahead of an arrival on final leaves no takeoff between that one and the next.)
  const onFinal = sim.world.tower.arrivals.some((a) => a.runwayEnd === d.runwayEnd && aircraftOf(sim, a.callsign).airborne);
  for (const stream of sim.world.tower.streams) {
    if (stream.runwayEnd === d.runwayEnd && !onFinal) stream.departureSinceArrival = true;
  }
  emit(sim, { type: 'takeoff-roll', tick: sim.world.tick, callsign: ac.callsign, runwayEnd: d.runwayEnd });
}

/**
 * Whether a departure from `runwayEnd` (along `path`) rolling at tick
 * `rollStart`, airborne by `airborneBy` and 6,000 ft past the threshold by `clearBy`, leaves
 * arrival `a` its separation, with `marginS` to spare on tower's estimates:
 * - Landing on the same end: rolling before its landing clearance (7110.65 3-10-5e1), and
 *   airborne 6,000 ft past the threshold, or past the runway's end, before it crosses the
 *   threshold (3-10-3b).
 * - Landing on another runway it depends on (an intersection): airborne before its decision
 *   point. The intersecting-runway rules (3-10-4) aren't modelled, so this stays conservative.
 */
function departureFits(sim: Sim, a: TowerArrival, runwayEnd: RunwayEndDesignator, path: RunwayPath, rollStart: number, airborneBy: number, clearBy: number, marginS = DEPARTURE_MARGIN_S): boolean {
  const thresholdTick = sim.world.tick + (toThreshold(sim, a) / APPROACH_MPS) * TICK_HZ;
  return fits(sim, a.runwayEnd, thresholdTick, { runwayEnd, ...path, rollStart, airborneBy, clearBy }, marginS);
}

interface DepartureTimes extends RunwayPath {
  runwayEnd: RunwayEndDesignator;
  /** Ticks: the roll starts, it lifts off, it's 6,000 ft past the threshold (thresholdClearS). */
  rollStart: number;
  airborneBy: number;
  clearBy: number;
}

/** departureFits, for an arrival on `arrivalEnd` crossing its threshold at `thresholdTick`. */
function fits(sim: Sim, arrivalEnd: RunwayEndDesignator, thresholdTick: number, dep: DepartureTimes, marginS: number): boolean {
  const ae = setupOf(sim, arrivalEnd);
  if (!dependent(dep, { runway: ae.runway, areas: ae.areas, takeoffAreas: null })) return true;
  const decisionTick = thresholdTick - DECISION_S * TICK_HZ;
  const margin = marginS * TICK_HZ;
  if (arrivalEnd === dep.runwayEnd) return dep.rollStart + margin <= decisionTick && dep.clearBy + margin <= thresholdTick;
  return dep.airborneBy + margin <= decisionTick;
}

/** Tower's estimates for a departure lining up, lined up or rolling (airborneByTick set). */
function departureTimes(sim: Sim, d: TowerDeparture): DepartureTimes {
  const ac = aircraftOf(sim, d.callsign);
  const end = setupOf(sim, d.runwayEnd);
  const perf = takeoffOf(ac);
  if (d.airborneByTick === null || d.lineupAt === null) throw new Error(`${d.callsign}: no line-up estimate`);
  const base = { runwayEnd: d.runwayEnd, runway: end.runway, areas: end.areas, takeoffAreas: areasOf(sim, ac.track.edges) };
  if (ac.status === 'taking-off' || ac.status === 'airborne') {
    const now = sim.world.tick;
    return { ...base, rollStart: now, airborneBy: now + Math.max(0, (perf.liftoffMps - ac.v) / perf.accelMps2) * TICK_HZ, clearBy: now + thresholdClearS(end, ac) * TICK_HZ };
  }
  const rollStart = d.airborneByTick - (perf.liftoffMps / perf.accelMps2) * TICK_HZ;
  const lineupCenterlineAt = (end.nodeAt.at(-1) ?? NaN) - (ac.track.lengthM - d.lineupAt);
  return { ...base, rollStart, airborneBy: d.airborneByTick, clearBy: rollStart + thresholdClearFromS(end, perf, lineupCenterlineAt, 0) * TICK_HZ };
}

/**
 * Seconds until departure `ac` (from `end`) is airborne and 6,000 ft past the landing threshold,
 * or past the runway's end if that's nearer (7110.65 3-10-3b): from its place and speed now.
 */
function thresholdClearS(end: RunwayEndSetup, ac: Aircraft): number {
  return thresholdClearFromS(end, takeoffOf(ac), centerlineAt(end, ac), ac.v);
}

/** The same, for a departure at centerline distance `at` doing `v` (at or past lift-off speed: airborne). */
function thresholdClearFromS(end: RunwayEndSetup, perf: { accelMps2: number; liftoffMps: number }, at: number, v: number): number {
  const liftoff = Math.max(0, (perf.liftoffMps - v) / perf.accelMps2);
  return Math.max(liftoff, timeToReach(v, perf.accelMps2, Math.max(0, thresholdTarget(end) - at)));
}

/** Where a departure counts as clear for an arrival on `end` (3-10-3b): the nearer of 6,000 ft past the threshold and the runway's end. */
function thresholdTarget(end: RunwayEndSetup): number {
  return Math.min(end.thresholdM + SAME_RUNWAY_CAT_III_M, end.nodeAt.at(-1) ?? NaN);
}

/** Seconds to cover `d` from speed `v`, accelerating at `a`. */
function timeToReach(v: number, a: number, d: number): number {
  return (-v + Math.sqrt(v * v + 2 * a * d)) / a;
}

/** The first tick `ac`'s takeoff roll may start on `runway`, for spacing and wake behind the last one. */
function spacingTick(sim: Sim, runway: RunwayId, ac: Aircraft): number {
  const last = sim.world.tower.rolls.find((r) => r.runway === runway);
  if (!last) return 0;
  return last.tick + Math.ceil(Math.max(DEPARTURE_SPACING_S, wakeIntervalS(last.type, ac.type)) * TICK_HZ);
}

/**
 * Seconds from `leader`'s roll to `follower`'s so that the leader is its wake minimum ahead when
 * the follower lifts off (wake.ts): both from the same spot, the leader held at its lift-off
 * speed once airborne. 0 with no minimum.
 */
export function wakeIntervalS(leader: AircraftTypeCode, follower: AircraftTypeCode): number {
  const minimumM = wakeMinimumM(leader, follower);
  if (minimumM === null) return 0;
  const [l, f] = [takeoffOfType(leader), takeoffOfType(follower)];
  const liftoff = (p: { accelMps2: number; liftoffMps: number }) => ({ s: p.liftoffMps / p.accelMps2, m: (p.liftoffMps * p.liftoffMps) / (2 * p.accelMps2) });
  const [lo, fo] = [liftoff(l), liftoff(f)];
  return (minimumM - (lo.m - fo.m)) / l.liftoffMps + lo.s - fo.s;
}

// ---------------------------------------------------------------------------------------------
// Crossing requests

/**
 * Records the player's crossing request (PRD §4.5) for tower to answer after a beat, for each of `acs`, asked for
 * together (crossings 4): for `runway` (a designator), or each one's next runway crossing on its route, or the next
 * runway ahead if it has no route. A new request replaces the aircraft's unanswered or held one.
 */
export function requestCrossing(sim: Sim, acs: readonly Aircraft[], runway: string | null): void {
  const tower = sim.world.tower;
  const group = acs.map((ac) => ac.callsign);
  tower.requests = tower.requests.filter((r) => !group.includes(r.callsign));
  for (const ac of acs) {
    tower.requests.push({
      callsign: ac.callsign,
      tick: sim.world.tick,
      answerTick: sim.world.tick + TOWER_BEAT_S * TICK_HZ,
      held: false,
      reason: null,
      turnTick: null,
      target: crossingTarget(sim, ac, runway),
      group: [...group],
    });
  }
}

/** One of a crossing request's set (crossings 4): an aircraft and where it's asked for. */
interface Crosser {
  callsign: string;
  target: CrossingTarget;
}

/** The requests answered with `request` as one set (crossings 4): asked together, and not asked for again since. */
function setOf(sim: Sim, request: CrossingRequestState): CrossingRequestState[] {
  const key = request.group.join(' ');
  return sim.world.tower.requests.filter((r) => r.tick === request.tick && r.group.join(' ') === key);
}

function answerRequests(sim: Sim): void {
  const tower = sim.world.tower;
  const answered = new Set<CrossingRequestState>();
  for (const request of [...tower.requests]) {
    if (answered.has(request) || sim.world.tick < request.answerTick) continue;
    const set = setOf(sim, request);
    set.forEach((r) => answered.add(r));
    answerSet(sim, set);
  }
}

/** Tower's answer to one set of requests asked for together (the header, "Crossing requests"). */
function answerSet(sim: Sim, set: readonly CrossingRequestState[]): void {
  const tower = sim.world.tower;
  const tick = sim.world.tick;
  const drop = (request: CrossingRequestState) => {
    tower.requests = tower.requests.filter((r) => r !== request);
  };
  // Each on its own first: one gone is dropped, one tower can't give a crossing gets its own unable.
  const members: (Crosser & { request: CrossingRequestState })[] = [];
  for (const request of set) {
    const ac = sim.world.aircraft.find((a) => a.callsign === request.callsign);
    if (!ac) {
      drop(request);
      continue;
    }
    const target = request.target;
    if ('unable' in target || ac.controller !== 'ground') {
      const reason = 'unable' in target ? target.unable : `${ac.callsign} isn't on ground's frequency`;
      emit(sim, { tick, callsign: ac.callsign, type: 'crossing-unable', reason, group: [ac.callsign] });
      drop(request);
      continue;
    }
    members.push({ callsign: ac.callsign, target, request });
  }
  if (members.length === 0) return;
  const group = members.map((m) => m.callsign);
  const notOne = notOneSet(sim, members);
  if (notOne !== null) {
    for (const m of members) {
      emit(sim, { tick, callsign: m.callsign, type: 'crossing-unable', reason: notOne, group: [...group] });
      drop(m.request);
    }
    return;
  }
  // One already approved at that hold keeps its approval, and is told again.
  const toApprove = members.filter((m) => !tower.approvals.some((a) => a.callsign === m.callsign && a.holdShort === m.target.holdShort));
  const blocked = toApprove.length === 0 ? null : crossingBlocked(sim, toApprove);
  if (blocked === null) {
    const ahead = aheadOf(sim, toApprove);
    const approved = toApprove.map((m) => m.callsign);
    for (const m of toApprove) tower.approvals.push({ ...m.target, callsign: m.callsign, tick, entered: false, group: [...approved], aheadM: aheadOfOne(ahead, m.callsign) });
    for (const m of members) {
      const { runways, taxiway, holdShort } = m.target;
      emit(sim, { tick, callsign: m.callsign, type: 'crossing-approved', runways, designators: designators(sim, runways), taxiway, holdShort, group: [...group] });
      drop(m.request);
    }
    return;
  }
  const due = onlyRunwayTraffic(sim, members);
  for (const m of members) {
    if (due) m.request.turnTick = tick;
    // Kept up to date while held, for the player's panel (waiting.ts); the call is made once.
    m.request.reason = blocked;
    if (!m.request.held) {
      m.request.held = true;
      const { runways } = m.target;
      emit(sim, { tick, callsign: m.callsign, type: 'crossing-held', runways, designators: designators(sim, runways), reason: blocked, group: [...group] });
    }
  }
}

/**
 * Why `members` can't be answered as one set, or null (crossings 4; Q, 2026-12-18): their hold lines are for different
 * runways, or two of them meet at one runway node from different hold lines (head-on), which tower could never approve
 * together.
 */
function notOneSet(sim: Sim, members: readonly Crosser[]): string | null {
  const key = (t: CrossingTarget) => [...t.runways].sort().join(' ');
  const said = (t: CrossingTarget) => designators(sim, t.runways).join(' and ');
  const first = members[0];
  if (first && members.some((m) => key(m.target) !== key(first.target))) {
    return `not the same runway: ${members.map((m) => `${m.callsign} ${said(m.target)}`).join(', ')}`;
  }
  for (const [i, a] of members.entries()) {
    const b = members.slice(i + 1).find((m) => m.target.runwayNode === a.target.runwayNode && m.target.holdShort !== a.target.holdShort);
    if (b) return `${a.callsign} and ${b.callsign} meet head-on at ${said(a.target)}; ask one at a time`;
  }
  return null;
}

/** Why the crossing of `crossers`, asked for together (one, or a set: crossings 4), can't be approved now, or null. */
function crossingBlocked(sim: Sim, crossers: readonly Crosser[]): string | null {
  const movements = activeMovements(sim);
  for (const crosser of crossers) {
    for (const m of movements) {
      if (!crosser.target.areas.includes(m.runway)) continue;
      if (m.kind === 'departure') return 'departing traffic';
      if (landingCanReach(sim, m.callsign, crosser)) return 'landing traffic';
    }
  }
  for (const { target } of crossers) {
    for (const a of sim.world.tower.arrivals) {
      if (a.committed) continue;
      if (target.areas.includes(setupOf(sim, a.runwayEnd).runway) && toThreshold(sim, a) / APPROACH_MPS <= CROSSING_WINDOW_S) return 'traffic on final';
    }
  }
  if (crossers.some((c) => crossingTraffic(sim, c.target, c.callsign))) return 'crossing traffic';
  if (!roomBeyond(sim, crossers)) return 'no room beyond the runway';
  return null;
}

/**
 * Whether landing arrival `callsign` can still reach `crosser`'s crossing (playtest-2026-12-20 2; the header, "The runway
 * rule"). It can't once it has landed and either its tail is past the crossing's last point on its centerline by the
 * crosser's half-span plus SPACING_M, or its nose has left the centerline at an exit short of the crossing's first point
 * by its own half-span more. A crossing with no point on its centerline (only through its area beside an intersection)
 * it can always reach, until clear.
 */
function landingCanReach(sim: Sim, callsign: string, crosser: Crosser): boolean {
  const arrival = sim.world.tower.arrivals.find((a) => a.callsign === callsign);
  if (!arrival) throw new Error(`${callsign}: a landing movement that isn't tower's arrival`);
  const ac = aircraftOf(sim, callsign);
  const exit = arrival.exit;
  if (ac.airborne || !exit) return true;
  const end = setupOf(sim, arrival.runwayEnd);
  // end.nodeAt is the arrival's own track frame up to its exit: the same centerline, built the same way (decideLanding).
  const points = wayAcross(sim, crosser).flatMap((n) => {
    const at = end.nodeAt[end.nodes.indexOf(n)];
    return at === undefined ? [] : [at];
  });
  if (points.length === 0) return true;
  const other = aircraftOf(sim, crosser.callsign);
  const gap = other.wingspanM / 2 + SPACING_M;
  const passed = ac.s - ac.lengthM >= Math.max(...points) + gap;
  const turnedOff = ac.s > exit.nodeAt && exit.nodeAt + ac.wingspanM / 2 + gap <= Math.min(...points);
  return !passed && !turnedOff;
}

/**
 * The nodes of `crosser`'s way across: on its route from the hold line, every node of the edges in a runway area (walked
 * as `roomFor` walks it). With no route, or the hold not on it, only the target's runway node.
 */
function wayAcross(sim: Sim, crosser: Crosser): NodeId[] {
  const path = aircraftOf(sim, crosser.callsign).clearance?.path;
  const hold = path?.holdShorts.find((h) => h.id === crosser.target.holdShort);
  if (!path || !hold) return [crosser.target.runwayNode];
  const nodes: NodeId[] = [];
  let inside = false;
  for (let j = hold.index; j < path.edges.length; j++) {
    const inArea = sim.runwayAreas.has(path.edges[j] ?? '');
    if (inArea) inside = true;
    else if (inside) break;
    if (!inArea) continue;
    const [a, b] = [path.nodes[j], path.nodes[j + 1]];
    if (a === undefined || b === undefined) throw new Error(`${crosser.callsign}: route edge ${j} has no nodes`);
    nodes.push(a, b);
  }
  return nodes;
}

/**
 * How much farther each crosser's room reaches for those of `crossers` ahead of it (crossings 4; crossing-room.ts): ones
 * whose rooms begin on the same edge out of the areas cross one behind another, nearest that edge first (ties by
 * callsign), each adding its length and SPACING_M for those behind. 0 for the first, and for one that shares no way out.
 */
function aheadOf(sim: Sim, crossers: readonly Crosser[]): Map<string, number> {
  const ahead = new Map<string, number>(crossers.map((c) => [c.callsign, 0]));
  const lines = new Map<EdgeId, { ac: Aircraft; toExitM: number }[]>();
  for (const { callsign, target } of crossers) {
    const ac = aircraftOf(sim, callsign);
    const room = roomOf(sim.index, sim.runwayAreas, ac, target.holdShort, SPACING_M, 0, [callsign]);
    const first = room?.spans[0]?.edge;
    if (!room || first === undefined) continue;
    const line = lines.get(first) ?? [];
    line.push({ ac, toExitM: room.exitS - ac.s });
    lines.set(first, line);
  }
  for (const line of lines.values()) {
    line.sort((a, b) => a.toExitM - b.toExitM || (a.ac.callsign < b.ac.callsign ? -1 : 1));
    let sum = 0;
    for (const { ac } of line) {
      ahead.set(ac.callsign, sum);
      sum += ac.lengthM + SPACING_M;
    }
  }
  return ahead;
}

function aheadOfOne(ahead: ReadonlyMap<string, number>, callsign: string): number {
  const m = ahead.get(callsign);
  if (m === undefined) throw new Error(`tower: no room reach for ${callsign}`);
  return m;
}

/**
 * Whether the crossing aircraft has somewhere to stop once across (1.10's question 5), and tower can
 * keep it (crossings 2): see-and-avoid (traffic.ts), with it set at its hold line, wouldn't stop it
 * before its tail is clear of the runways' protected areas, against every body and the other approved
 * crossings' rooms; no committed arrival's way out it would meet with its body still on the runway
 * (exit-guards.ts, 1.14a); and no one taxiing couldn't stop short of its room (`overrunsRoom`).
 * Otherwise it could cross and stop on the runway, which jams it (safe, but stuck). Until 2026-12-18
 * it looked only at bodies on the route's own edges and nodes, and missed ones beside them that
 * see-and-avoid stops for (4s-31L seeds 1 and 2: a K4-line plane by K/K4; investigations/crossing-room.md).
 * With no route there's nothing to look along, so it's true. For a set asked for together (crossings 4), each needs its
 * room reaching past the ones ahead of it (`aheadOf`), with its group mates set aside (they cross ahead of it).
 */
function roomBeyond(sim: Sim, crossers: readonly Crosser[]): boolean {
  const group = crossers.map((c) => c.callsign);
  const ahead = aheadOf(sim, crossers);
  let occupancy: Occupancy | null = null;
  const rooms: Room[] = [];
  for (const { callsign, target } of crossers) {
    const room = roomFor(sim, callsign, target, aheadOfOne(ahead, callsign), group, () => (occupancy ??= occupancyOf(sim)));
    if (room === false) return false;
    if (room !== null) rooms.push(room);
  }
  return occupancy === null || rooms.length === 0 || !overrunsRoom(sim, occupancy, rooms);
}

/**
 * One crosser's part of `roomBeyond`: false where it would stop on the runway; else its room, or null where none is
 * needed (no route, or its way on from the hold enters no area).
 */
function roomFor(sim: Sim, callsign: string, target: CrossingTarget, aheadM: number, group: readonly string[], occupancyNow: () => Occupancy): Room | null | false {
  const ac = sim.world.aircraft.find((a) => a.callsign === callsign);
  const path = ac?.clearance?.path;
  const hold = path?.holdShorts.find((h) => h.id === target.holdShort);
  if (!ac || !path || !hold) return null;
  // Past the protected areas: on from the hold, through the area, to the first edge out of it.
  let j = hold.index;
  let inside = false;
  for (; j < path.edges.length; j++) {
    const inArea = sim.runwayAreas.has(path.edges[j] ?? '');
    if (inArea) inside = true;
    else if (inside) break;
  }
  if (!inside) return null;
  // Nor meet a committed arrival's way out so soon that it would stop on the runway (exit-guards.ts).
  if (!roomBeforeGuards(sim, ac, path, hold.index, j)) return false;
  const room = roomOf(sim.index, sim.runwayAreas, ac, target.holdShort, SPACING_M, aheadM, group);
  if (!room) return null;
  // What see-and-avoid would stop it for, set at its hold line: every rule it would cross under (crossings 2; the
  // 4s-31L strands were bodies beside the room, by K/K4, that a look along the route's own edges missed).
  if (!ac.clearance) throw new Error(`${callsign}: a route with no clearance`);
  const holdS = nodeAt(ac.track, hold.index + ac.clearance.pathOffset);
  const placed = { ...ac, s: Math.max(ac.s, holdS), v: 0 };
  const occupancy = occupancyNow();
  const mates = group.filter((c) => c !== callsign);
  const seen = mates.length === 0 ? occupancy : withoutAircraft(occupancy, mates);
  const stop = trafficStop(sim.index, seen, placed, room.endS + SPACING_M - placed.s);
  if (stop !== null && stop.at < room.clearAtS) return false;
  return room;
}

/**
 * Whether an aircraft taxiing now couldn't stop for `rooms` if tower approved them (crossings 2): see-and-avoid, with the
 * rooms added, would stop it nearer than it can stop braking at DECEL_MPS2. It would run on into a room. Only those
 * whose track ahead (within LOOKAHEAD_M) touches a room are asked, and none of the rooms' group (crossings 4); tower's
 * own movements and the reservations' don't stop for rooms (traffic.ts).
 */
function overrunsRoom(sim: Sim, occupancy: Occupancy, rooms: readonly Room[]): boolean {
  const group = new Set(rooms.flatMap((r) => r.group));
  const spans = rooms.flatMap((r) => r.spans.map((sp) => ({ sp, callsign: r.callsign })));
  const edges = new Set(spans.map(({ sp }) => sp.edge));
  const nodes = new Set(spans.flatMap(({ sp, callsign }) => {
    const edge = sim.index.edges.get(sp.edge);
    if (!edge) throw new Error(`room of ${callsign}: unknown edge "${sp.edge}"`);
    return [edge.from, edge.to];
  }));
  let added: Occupancy | null = null;
  for (const ac of sim.world.aircraft) {
    if (group.has(ac.callsign) || ac.airborne || ac.v === 0 || ac.motion !== 'taxi' || occupancy.reserved.has(ac.callsign)) continue;
    const { edges: trackEdges, nodes: trackNodes, nodeAt: trackAt } = ac.track;
    let touches = false;
    for (let i = placeOf(ac.track, ac.s).i; i < trackEdges.length; i++) {
      const start = trackAt[i];
      if (start === undefined || start > ac.s + LOOKAHEAD_M) break;
      if (edges.has(trackEdges[i] ?? '') || nodes.has(trackNodes[i + 1] ?? '')) {
        touches = true;
        break;
      }
    }
    if (!touches) continue;
    added ??= withRooms(occupancy, rooms);
    const stop = trafficStop(sim.index, added, ac, LOOKAHEAD_M);
    if (stop !== null && group.has(stop.behind) && stop.at - ac.s < ac.v ** 2 / (2 * DECEL_MPS2)) return true;
  }
  return false;
}

/**
 * Where the request is for: the next runway hold line on the route whose crossing tower owns (`needsTower`), or
 * straight ahead. A request for only crossings that are ground's is unable, and says so. The bot asks it too, to find
 * who else is coming up to the crossing it asks for (bot.ts, "Crossings").
 */
export function crossingTarget(sim: Sim, ac: Aircraft, runway: string | null): CrossingTarget | { unable: string } {
  if (ac.controller !== 'ground') return { unable: `${ac.callsign} isn't on ground's frequency` };
  let only: RunwayId | null = null;
  if (runway !== null) {
    const ref = sim.index.runwayEnds.get(runway);
    if (!ref) return { unable: `no runway ${runway} at ${sim.index.airport.id}` };
    only = ref.runway.id;
  }
  const wanted = (h: HoldShort) => h.kind === 'runway' && (only === null || h.runways.includes(only));
  const what = only === null ? 'runway crossing' : `crossing of runway ${runway}`;
  // Along the route: its runway hold lines at or ahead of the nose, but only crossings tower owns (crossings 3).
  const clearance = ac.clearance;
  if (clearance) {
    const { path, pathOffset } = clearance;
    let unused: CrossingTarget | null = null;
    for (const passed of path.holdShorts) {
      if (passed.kind !== 'runway' || nodeAt(ac.track, passed.index + pathOffset) < ac.s) continue;
      const hold = sim.index.airport.holdShorts.find((h) => h.id === passed.id);
      if (!hold || !wanted(hold)) continue;
      const target = targetAt(sim, hold, path.nodes.slice(passed.index), path.edges.slice(passed.index));
      if (needsTower(sim, target)) return target;
      unused ??= target;
    }
    return { unable: unused === null ? `no ${what} on ${ac.callsign}'s route` : notInUse(sim, unused) };
  }
  // No route: straight ahead from the node at (or ahead of) the nose.
  const place = placeOf(ac.track, ac.s);
  const i = place.kind === 'node' ? place.i : place.i + 1;
  const start = ac.track.nodes[i];
  const arrived = i > 0 ? sim.index.edges.get(ac.track.edges[i - 1] ?? '') : undefined;
  if (start === undefined || !arrived) return { unable: `${ac.callsign} has no route and no heading` };
  const ahead = walkAhead(sim.index, start, arrived, (node, next) => sim.index.airport.holdShorts.find((h) => h.node === node && h.towardEdge === next.id && wanted(h)) !== undefined);
  if (ahead === null) return { unable: `no ${what} ahead of ${ac.callsign}` };
  const hold = sim.index.airport.holdShorts.find((h) => h.node === ahead.nodes[0] && h.towardEdge === ahead.edges[0] && wanted(h));
  if (!hold) throw new Error('walkAhead stopped at no hold');
  // With no route to follow, it doesn't look past the first one.
  const target = targetAt(sim, hold, ahead.nodes, ahead.edges);
  return needsTower(sim, target) ? target : { unable: notInUse(sim, target) };
}

/** Tower's unable for a crossing that's ground's (crossings 3). */
function notInUse(sim: Sim, target: CrossingTarget): string {
  const names = designators(sim, target.runways);
  return names.length === 1 ? `runway ${names[0]} isn't in use: no approval needed` : `runways ${names.join(', ')} aren't in use: no approval needed`;
}

/**
 * Whether a crossing is tower's to approve (crossings 3; Q, 2026-12-18): its way across passes through the area of a
 * runway the session's configuration uses. Tower owns those; the rest are ground's, so the player's `cross` is all a
 * pilot needs there (it still stops at the hold line for one: 7110.65 3-7-2). With no configuration, none is used.
 */
export function needsTower(sim: Sim, target: CrossingTarget): boolean {
  return target.areas.some((r) => [...sim.tower.ends.values()].some((e) => e.runway === r));
}

/**
 * The crossing at runway hold line `holdShort` on `ac`'s route: the last time the route passes it at or behind the
 * nose, so it's the one the aircraft is at (waiting.ts) or has just passed (rules.ts, the same tick). Throws if it has
 * no route, or the route has no such hold there.
 */
export function crossingOnRoute(sim: Sim, ac: Aircraft, holdShort: HoldShortId): CrossingTarget {
  const clearance = ac.clearance;
  if (!clearance) throw new Error(`${ac.callsign}: no route, so no crossing at ${holdShort} on it`);
  const { path, pathOffset } = clearance;
  const passed = path.holdShorts.filter((h) => h.id === holdShort && nodeAt(ac.track, h.index + pathOffset) <= ac.s).at(-1);
  const hold = sim.index.airport.holdShorts.find((h) => h.id === holdShort);
  if (!passed || !hold) throw new Error(`${ac.callsign}: its route doesn't reach hold line ${holdShort} by its nose`);
  return targetAt(sim, hold, path.nodes.slice(passed.index), path.edges.slice(passed.index));
}

/** The target for `hold`, given the way on from it (nodes[0] is the hold's node). */
function targetAt(sim: Sim, hold: HoldShort, nodes: NodeId[], edges: EdgeId[]): CrossingTarget {
  // The hold's own runways, and every runway whose area the way across passes through. A hold
  // line may stand a few edges short of the area (most of JFK's do), so skip up to it.
  const areas = new Set<RunwayId>(hold.runways);
  let inside = false;
  for (const e of edges) {
    const runways = sim.runwayAreas.get(e);
    if (!runways) {
      if (inside) break;
      continue;
    }
    inside = true;
    runways.forEach((r) => areas.add(r));
  }
  // Without a route, the way on may stop at the runway: the runway node is then the last one.
  const onRunway = (n: NodeId) => edgesAt(sim.index, n).some((e) => e.kind === 'runway' && e.runway !== undefined && hold.runways.includes(e.runway));
  const runwayNode = nodes.slice(1).find(onRunway) ?? nodes.at(-1) ?? hold.node;
  const toward = sim.index.edges.get(hold.towardEdge);
  return { runways: [...hold.runways], holdShort: hold.id, node: hold.node, runwayNode, taxiway: toward?.name ?? null, areas: [...areas].sort() };
}

// ---------------------------------------------------------------------------------------------
// Moving tower's aircraft

/**
 * Moves the aircraft tower moves itself (motion 'controller'), planning from `occupancy`, the
 * start-of-tick places. Hands stopped, clear arrivals to ground and removes departed aircraft.
 */
export function towerMove(sim: Sim, occupancy: Occupancy): void {
  const gone: string[] = [];
  for (const ac of [...sim.world.aircraft]) {
    if (ac.controller !== 'tower' || ac.motion !== 'controller') continue;
    const arrival = sim.world.tower.arrivals.find((a) => a.callsign === ac.callsign);
    if (arrival) {
      moveArrival(sim, occupancy, ac, arrival);
      continue;
    }
    const departure = sim.world.tower.departures.find((d) => d.callsign === ac.callsign);
    if (!departure) throw new Error(`${ac.callsign}: tower moves it, but has no record of it`);
    if (moveDeparture(sim, ac, departure)) gone.push(ac.callsign);
  }
  for (const callsign of gone) dropAircraft(sim, callsign);
}

function moveArrival(sim: Sim, occupancy: Occupancy, ac: Aircraft, arrival: TowerArrival): void {
  const end = setupOf(sim, arrival.runwayEnd);
  const touchdownAt = end.thresholdM + TOUCHDOWN_M;
  const exit = arrival.exit;
  if (!arrival.committed || !exit) {
    if (ac.s + APPROACH_MPS * TICK_S >= end.thresholdM) throw new Error(`${ac.callsign}: reached the threshold without a landing clearance`);
    ac.v = APPROACH_MPS;
    ac.s += APPROACH_MPS * TICK_S;
    return;
  }
  let stopAt = exit.stopAt;
  const traffic = trafficStop(sim.index, occupancy, ac, LOOKAHEAD_M);
  if (traffic !== null && traffic.at < stopAt) stopAt = traffic.at;
  ac.blockedBy = traffic !== null && traffic.at < exit.stopAt ? traffic.behind : null;
  [ac.s, ac.v] = rolloutStep(ac.track, ac.s, ac.v, ac.airborne, exit, stopAt);

  const base = { tick: sim.world.tick, callsign: ac.callsign, runwayEnd: arrival.runwayEnd };
  if (ac.airborne && ac.s >= touchdownAt) {
    ac.airborne = false;
    ac.status = 'landing';
    emit(sim, { ...base, type: 'landed' });
  }
  if (!arrival.clear && ac.s - ac.lengthM >= exit.clearAt) {
    arrival.clear = true;
    ac.status = 'taxiing';
  }
  if (arrival.clear && ac.v === 0) {
    // Stopped clear of the runway: the pilot calls ground.
    Object.assign(ac, { controller: 'ground', motion: 'taxi', status: 'idle' });
    sim.world.tower.arrivals = sim.world.tower.arrivals.filter((a) => a !== arrival);
    emit(sim, { ...base, type: 'clear-of-runway', exit: exit.taxiway, exitId: exit.id });
  }
}

/** The rollout's speed limit at `s0` on the centerline, before the exit node (playtest P.18). */
function rolloutLimit(exit: PlannedExit, s0: number): number {
  const { touchdownAt, rolloutMps, brakeMps2 } = exit.rollout;
  const braking = s0 <= touchdownAt ? APPROACH_MPS : Math.sqrt(Math.max(0, APPROACH_MPS ** 2 - 2 * brakeMps2 * (s0 - touchdownAt)));
  return Math.min(Math.max(rolloutMps, braking), safeSpeed(exit.nodeAt - s0, exit.speedMps, brakeMps2));
}

/**
 * One tick of an arrival's rollout and lead-off, from nose `s` at speed `v`: braking to `exit`,
 * slowing for the bends past its first edge, and stopping by `stopAt`. Returns the new [s, v].
 */
function rolloutStep(track: Track, s0: number, v0: number, airborne: boolean, exit: PlannedExit, stopAt: number): [s: number, v: number] {
  let vMax = s0 >= exit.nodeAt ? exit.speedMps : rolloutLimit(exit, s0);
  for (const bend of track.bends) {
    if (bend.at <= Math.max(s0, exit.edgeEndAt)) continue;
    if (bend.at > s0 + LOOKAHEAD_M) break;
    vMax = Math.min(vMax, safeSpeed(bend.at - s0, turnSpeedMps(bend.deflectionDeg), LEADOFF_DECEL_MPS2));
  }
  vMax = Math.min(vMax, safeSpeed(stopAt - s0, 0, LEADOFF_DECEL_MPS2));

  let v: number;
  if (airborne) {
    v = v0; // no braking in the air
  } else {
    v = Math.min(v0 + ACCEL_MPS2 * TICK_S, vMax);
    v = Math.max(v, v0 - ROLLOUT_DECEL_MAX_MPS2 * TICK_S, 0);
  }
  let s = s0 + v * TICK_S;
  if (s >= stopAt - STOP_SNAP_M && v <= LEADOFF_DECEL_MPS2 * TICK_S) {
    s = Math.max(s0, Math.min(s, stopAt));
    if (s >= stopAt - STOP_SNAP_M) [s, v] = [stopAt, 0];
  }
  return [s, v];
}

/**
 * For measuring (playtest P.18, tools/rollout-occupancy.ts): a lone arrival `lengthM` long landing
 * on `runwayEnd` and taking exit `exitId`, flown from the threshold with this sim's rollout model
 * (TowerOptions.rolloutKt): seconds from the threshold to the exit node and to clear, and the
 * braking the exit needs. null: the exit can't be planned (too close, or its lead-off runs out).
 */
export function rolloutOccupancy(sim: Sim, runwayEnd: RunwayEndDesignator, exitId: RunwayExitId, lengthM: number): { requiredMps2: number; toExitS: number; toClearS: number } | null {
  const end = setupOf(sim, runwayEnd);
  const x = end.exits.find((e) => e.id === exitId);
  if (!x) throw new Error(`no exit ${exitId} on runway end ${runwayEnd}`);
  const plan = planExit(sim.index, sim.runwayAreas, end, x, lengthM, sim.tower.rolloutMps);
  if (plan === null) return null;
  const i = end.nodes.indexOf(x.node);
  const track = buildTrack(sim.index, [...end.nodes.slice(0, i + 1), ...plan.nodes.slice(1)], [...end.edges.slice(0, i), ...plan.edges]);
  const exit = plan.planned;
  const touchdownAt = end.thresholdM + TOUCHDOWN_M;
  let [s, v, airborne, ticks] = [end.thresholdM, APPROACH_MPS, true, 0];
  let toExit: number | null = null;
  while (s - lengthM < exit.clearAt) {
    [s, v] = rolloutStep(track, s, v, airborne, exit, exit.stopAt);
    if (airborne && s >= touchdownAt) airborne = false;
    ticks += 1;
    if (toExit === null && s >= exit.nodeAt) toExit = ticks;
    if (v === 0 && s - lengthM < exit.clearAt) throw new Error(`${exitId}: the rollout stops short of clear`);
  }
  return { requiredMps2: plan.requiredMps2, toExitS: (toExit ?? ticks) / TICK_HZ, toClearS: ticks / TICK_HZ };
}

/**
 * The tick an arrival rolling out will be clear (its tail past the exit's clear point), running
 * its rollout forward with no traffic in its way. Traffic can only make it later.
 */
function predictedClearTick(sim: Sim, ac: Aircraft, arrival: TowerArrival): number {
  const exit = arrival.exit;
  if (!exit) throw new Error(`${ac.callsign}: rolling out with no exit`);
  const touchdownAt = setupOf(sim, arrival.runwayEnd).thresholdM + TOUCHDOWN_M;
  let [s, v, airborne, tick] = [ac.s, ac.v, ac.airborne, sim.world.tick];
  while (s - ac.lengthM < exit.clearAt) {
    [s, v] = rolloutStep(ac.track, s, v, airborne, exit, exit.stopAt);
    if (airborne && s >= touchdownAt) airborne = false;
    tick += 1;
    if (v === 0 && s - ac.lengthM < exit.clearAt) throw new Error(`${ac.callsign}: its rollout stops short of clear`);
  }
  return tick;
}

/** Moves a departure one tick. Returns true when it has left (past the runway's far end). */
function moveDeparture(sim: Sim, ac: Aircraft, d: TowerDeparture): boolean {
  const base = { tick: sim.world.tick, callsign: ac.callsign, runwayEnd: d.runwayEnd };
  if (ac.status === 'lined-up') return false;
  if (ac.status === 'lining-up') {
    const lineupAt = d.lineupAt;
    if (lineupAt === null) throw new Error(`${ac.callsign}: lining up with nowhere to stop`);
    let vMax = Math.min(LINEUP_MPS, safeSpeed(lineupAt - ac.s, 0));
    for (const bend of ac.track.bends) {
      if (bend.at < ac.s) continue;
      if (bend.at > ac.s + LOOKAHEAD_M) break;
      vMax = Math.min(vMax, safeSpeed(bend.at - ac.s, turnSpeedMps(bend.deflectionDeg)));
    }
    let v = Math.min(ac.v + ACCEL_MPS2 * TICK_S, vMax);
    v = Math.max(v, ac.v - MAX_DECEL_MPS2 * TICK_S, 0);
    let s = ac.s + v * TICK_S;
    if (s >= lineupAt - STOP_SNAP_M && v <= MAX_DECEL_MPS2 * TICK_S) [s, v] = [lineupAt, 0];
    [ac.s, ac.v] = [Math.min(s, lineupAt), v];
    if (ac.s === lineupAt && ac.v === 0) {
      ac.status = 'lined-up';
      d.linedUpTick = sim.world.tick;
    }
    return false;
  }
  if (ac.status !== 'taking-off' && ac.status !== 'airborne') throw new Error(`${ac.callsign}: tower moving a departure that is ${ac.status}`);
  const perf = takeoffOf(ac);
  ac.v += perf.accelMps2 * TICK_S;
  ac.s += ac.v * TICK_S;
  if (ac.status === 'taking-off' && ac.v >= perf.liftoffMps) {
    ac.airborne = true;
    ac.status = 'airborne';
    emit(sim, { ...base, type: 'took-off' });
  }
  if (ac.s >= ac.track.lengthM) {
    ac.s = ac.track.lengthM;
    emit(sim, { ...base, type: 'departed' });
    return true;
  }
  return false;
}

/** Removes an aircraft and everything tower holds about it. */
export function dropAircraft(sim: Sim, callsign: string): void {
  const tower = sim.world.tower;
  sim.world.aircraft = sim.world.aircraft.filter((a) => a.callsign !== callsign);
  tower.arrivals = tower.arrivals.filter((a) => a.callsign !== callsign);
  tower.departures = tower.departures.filter((d) => d.callsign !== callsign);
  tower.requests = tower.requests.filter((r) => r.callsign !== callsign);
  tower.approvals = tower.approvals.filter((a) => a.callsign !== callsign);
  tower.exitGuards = tower.exitGuards.filter((g) => g.callsign !== callsign);
}

/** The runway end an arrival is landing on, and its distance from the threshold. null: not tower's arrival. */
export function finalOfArrival(sim: Sim, callsign: string): { runwayEnd: RunwayEndDesignator; distanceM: number } | null {
  const arrival = sim.world.tower.arrivals.find((a) => a.callsign === callsign);
  return arrival ? { runwayEnd: arrival.runwayEnd, distanceM: toThreshold(sim, arrival) } : null;
}

// ---------------------------------------------------------------------------------------------
// Movements and runways

/** A movement's way along its runway, for what it depends on (`dependent`). */
interface RunwayPath {
  runway: RunwayId;
  /** Every runway whose area the rest of its runway path passes through. */
  areas: RunwayId[];
  /** A departure's: every runway whose area any of its way touches, from its tail at the hold line to the far end. null: an arrival. */
  takeoffAreas: RunwayId[] | null;
}

interface Movement extends RunwayPath {
  callsign: string;
  kind: 'arrival' | 'departure';
}

/** Tower's movements now: arrivals cleared to land and not yet clear, departures from line-up to lift-off. */
function activeMovements(sim: Sim): Movement[] {
  const movements: Movement[] = [];
  for (const a of sim.world.tower.arrivals) {
    if (!a.committed || a.clear) continue;
    movements.push({ callsign: a.callsign, kind: 'arrival', runway: setupOf(sim, a.runwayEnd).runway, areas: movementAreas(sim, aircraftOf(sim, a.callsign)), takeoffAreas: null });
  }
  for (const d of sim.world.tower.departures) {
    const ac = aircraftOf(sim, d.callsign);
    if (!['lining-up', 'lined-up', 'taking-off'].includes(ac.status)) continue;
    movements.push({ callsign: d.callsign, kind: 'departure', runway: setupOf(sim, d.runwayEnd).runway, areas: movementAreas(sim, ac), takeoffAreas: areasOf(sim, ac.track.edges) });
  }
  return movements;
}

/** The runways whose areas the rest of an aircraft's track passes through, from its tail. */
function movementAreas(sim: Sim, ac: Aircraft): RunwayId[] {
  const first = bodySpans(ac)[0]?.i ?? placeOf(ac.track, Math.max(ac.s, 0)).i;
  return areasOf(sim, ac.track.edges.slice(first));
}

/** The runways whose areas `edges` are in, sorted. */
function areasOf(sim: Sim, edges: readonly EdgeId[]): RunwayId[] {
  return [...new Set(edges.flatMap((e) => sim.runwayAreas.get(e) ?? []))].sort();
}

/**
 * Two movements depend on each other: one runway, or one's path through the other's runway's area,
 * unless one is a takeoff that starts past where the runways meet (runway-configs 2.2). It's judged on
 * the takeoff's whole way, not what's left of it: one that has rolled through the intersection still
 * counts until it lifts off.
 */
function dependent(a: RunwayPath, b: RunwayPath): boolean {
  if (a.runway === b.runway) return true;
  if (startsPast(a, b.runway) || startsPast(b, a.runway)) return false;
  return a.areas.includes(b.runway) || b.areas.includes(a.runway);
}

/** `path` is a takeoff none of whose way touches `runway`'s area. */
function startsPast(path: RunwayPath, runway: RunwayId): boolean {
  return path.takeoffAreas !== null && !path.takeoffAreas.includes(runway);
}

/** A ground aircraft (other than `except` and `ignore`) whose body is in `runway`'s area, or null. */
function groundAircraftOn(sim: Sim, runway: RunwayId, except: string, ignore: readonly string[] = []): string | null {
  return sim.world.aircraft.find((a) => a.callsign !== except && !ignore.includes(a.callsign) && !a.airborne && a.runways.includes(runway))?.callsign ?? null;
}

/** The other departures from `d`'s runway end that have started their takeoff roll: on the roll or airborne. */
function departuresAhead(sim: Sim, d: TowerDeparture): Aircraft[] {
  return sim.world.tower.departures.flatMap((x) => {
    if (x === d || x.runwayEnd !== d.runwayEnd) return [];
    const ac = aircraftOf(sim, x.callsign);
    return ac.status === 'taking-off' || ac.status === 'airborne' ? [ac] : [];
  });
}

/** Arrivals on `runwayEnd` cleared to land, landed, and not yet clear: rolling out. */
function rollingOut(sim: Sim, runwayEnd: RunwayEndDesignator): Aircraft[] {
  return sim.world.tower.arrivals.flatMap((a) => {
    if (a.runwayEnd !== runwayEnd || !a.committed || a.clear) return [];
    const ac = aircraftOf(sim, a.callsign);
    return ac.airborne ? [] : [ac];
  });
}

/** Of those, the ones still on the ground, on the roll. */
function rollingAhead(sim: Sim, d: TowerDeparture): Aircraft[] {
  return departuresAhead(sim, d).filter((a) => !a.airborne);
}

/**
 * Where a departure's nose is along its runway end's centerline (`nodeAt`'s distances): its
 * track ends with the centerline, at the far end.
 */
function centerlineAt(end: RunwayEndSetup, ac: Aircraft): number {
  return (end.nodeAt.at(-1) ?? NaN) - (ac.track.lengthM - ac.s);
}

/** How the runways are said: the end in use in the configuration, else the first end. */
export function designators(sim: Sim, runways: RunwayId[]): string[] {
  return runways.map((id) => {
    const inUse = [...sim.tower.ends.values()].find((e) => e.runway === id);
    return inUse?.end ?? sim.index.runways.get(id)?.ends[0].designator ?? id;
  });
}

// ---------------------------------------------------------------------------------------------
// Exits and lead-offs

interface ExitPlan {
  exit: RunwayExit;
  planned: PlannedExit;
  /** The braking it would take to make the exit, before the minimum is applied. */
  requiredMps2: number;
  /** The lead-off from the exit's centerline node: the exit edge, then on until the stop. */
  nodes: NodeId[];
  edges: EdgeId[];
}

/** The braking to reach exit `x` at `speedMps`, from touchdown. null: more than the maximum. */
function rolloutTo(
  index: AirportIndex,
  end: RunwayEndSetup,
  x: RunwayExit,
  maxStopM: number,
): { nodeAt: number; speedMps: number; requiredMps2: number } | null {
  const i = end.nodes.indexOf(x.node);
  const at = end.nodeAt[i];
  if (i < 0 || at === undefined) throw new Error(`exit ${x.id} isn't on runway ${end.runway}'s centerline`);
  const touchdownAt = end.thresholdM + TOUCHDOWN_M;
  if (at <= touchdownAt) return null;
  let speedMps = exitSpeedKt(exitTurn(index, end, x)) * KNOT_MPS;
  if (maxStopM > 0) speedMps = Math.min(speedMps, Math.sqrt(2 * LEADOFF_DECEL_MPS2 * maxStopM));
  const decel = (APPROACH_MPS ** 2 - speedMps ** 2) / (2 * (at - touchdownAt));
  if (decel > ROLLOUT_DECEL_MAX_MPS2) return null;
  return { nodeAt: at, speedMps, requiredMps2: decel };
}

/**
 * The plan for exit `x` for an aircraft `lengthM` long: the lead-off to a stop with its tail
 * past the exit's hold line, and the rollout to it. null: it can't be reached braking at the
 * maximum, or the lead-off runs out (or onto a runway) before the aircraft is clear.
 */
function planExit(index: AirportIndex, areas: ReadonlyMap<EdgeId, RunwayId[]>, end: RunwayEndSetup, x: RunwayExit, lengthM: number, rolloutMps: number): ExitPlan | null {
  const first = index.edges.get(x.edge);
  const i = end.nodes.indexOf(x.node);
  const at = end.nodeAt[i];
  if (!first || at === undefined || i < 0) throw new Error(`exit ${x.id}: unknown edge or node`);
  const nodes = [x.node, otherEnd(first, x.node)];
  const edges = [first.id];
  let endAt = at + edgeLength(index, first);
  const edgeEndAt = endAt;
  let areaEnd = (areas.get(first.id) ?? []).includes(end.runway) ? endAt : at;
  let holdAt: number | null = null;
  // Its clear point: the exit's own (RunwayExit.clearOf, 3A.14) or the first hold line protecting the runway.
  const holdHere = (node: NodeId, via: EdgeId) =>
    x.clearOf !== undefined
      ? node === x.clearOf
      : index.airport.holdShorts.some((h) => h.kind === 'runway' && h.node === node && h.towardEdge === via && h.runways.includes(end.runway));
  if (holdHere(nodes[1] ?? '', first.id)) holdAt = endAt;
  let previous: Edge = first;
  for (let k = 0; ; k++) {
    const clearAt = holdAt ?? areaEnd;
    const stopAt = clearAt + lengthM + CLEAR_MARGIN_M;
    if ((holdAt !== null || endAt - areaEnd >= HOLD_SEARCH_M) && endAt >= stopAt) {
      const rollout = rolloutTo(index, end, x, stopAt - at);
      if (rollout === null) return null;
      return {
        exit: x,
        planned: {
          id: x.id,
          taxiway: x.taxiway ?? null,
          nodeAt: at,
          edgeEndAt,
          clearAt,
          stopAt,
          speedMps: rollout.speedMps,
          // Brake at BRAKE_MPS2 (harder only if the exit needs it), hold the rollout speed (or the exit's own speed, if faster).
          rollout: { touchdownAt: end.thresholdM + TOUCHDOWN_M, rolloutMps: Math.max(rolloutMps, rollout.speedMps), brakeMps2: Math.max(BRAKE_MPS2, rollout.requiredMps2) },
        },
        requiredMps2: rollout.requiredMps2,
        nodes,
        edges,
      };
    }
    if (k >= WALK_EDGES) return null;
    const node = nodes.at(-1) ?? '';
    const candidates = edgesAt(index, node).filter((e) => e.id !== previous.id && e.kind === 'taxiway' && !e.closed && !areas.has(e.id));
    const named = x.taxiway === undefined ? [] : candidates.filter((e) => e.name === x.taxiway);
    const next = straightest(index, node, previous, named.length > 0 ? named : candidates);
    if (!next) return null;
    edges.push(next.id);
    nodes.push(otherEnd(next, node));
    endAt += edgeLength(index, next);
    if (holdAt === null && holdHere(nodes.at(-1) ?? '', next.id)) holdAt = endAt;
    previous = next;
  }
}

/** No other ground aircraft's body (or its parked node), or its route still ahead, uses the lead-off. */
function leadOffClear(sim: Sim, ac: Aircraft, leadOff: EdgeId[]): boolean {
  const edges = new Set(leadOff);
  const nodes = new Set(leadOff.flatMap((id) => {
    const edge = sim.index.edges.get(id);
    return edge ? [edge.from, edge.to] : [];
  }));
  for (const other of sim.world.aircraft) {
    if (other === ac || other.airborne) continue;
    const spans = bodySpans(other);
    if (spans.some(({ i }) => edges.has(other.track.edges[i] ?? ''))) return false;
    const place = placeOf(other.track, other.s);
    if (spans.length === 0 && nodes.has(other.track.nodes[place.i] ?? '')) return false;
    if (other.clearance && other.track.edges.slice(place.i).some((e) => edges.has(e))) return false;
  }
  return true;
}

/** The turn from the centerline into exit `x`, degrees: its first edge's chord against the runway. */
function exitTurn(index: AirportIndex, end: RunwayEndSetup, x: RunwayExit): number {
  const i = end.nodes.indexOf(x.node);
  const before = end.nodes[i - 1];
  const after = end.nodes[i + 1];
  const edge = index.edges.get(x.edge);
  if (!edge) throw new Error(`exit ${x.id}: unknown edge ${x.edge}`);
  const [a, b] = before !== undefined ? [before, x.node] : [x.node, after ?? x.node];
  return turnBetween(pointOfNode(index, a), pointOfNode(index, b), pointOfNode(index, x.node), pointOfNode(index, otherEnd(edge, x.node)));
}

/** EXIT_SPEEDS_KT at `deg`; sharper than its last point, the taxi turn speed (no faster). */
export function exitSpeedKt(deg: number): number {
  const first = EXIT_SPEEDS_KT[0];
  const last = EXIT_SPEEDS_KT.at(-1);
  if (!first || !last) throw new Error('EXIT_SPEEDS_KT is empty');
  if (deg <= first[0]) return first[1];
  for (let k = 1; k < EXIT_SPEEDS_KT.length; k++) {
    const [d0, v0] = EXIT_SPEEDS_KT[k - 1] ?? first;
    const [d1, v1] = EXIT_SPEEDS_KT[k] ?? last;
    if (deg <= d1) return v0 + ((v1 - v0) * (deg - d0)) / (d1 - d0);
  }
  return Math.min(last[1], turnSpeedMps(deg) / KNOT_MPS);
}

// ---------------------------------------------------------------------------------------------
// Walking the graph

/** From a hold line, onto its runway's centerline: `nodes` ends on the centerline. */
function walkToRunway(index: AirportIndex, hold: HoldShort, runway: RunwayId): { nodes: NodeId[]; edges: EdgeId[] } {
  const toward = index.edges.get(hold.towardEdge);
  if (!toward) throw new Error(`hold ${hold.id}: unknown edge ${hold.towardEdge}`);
  const nodes = [hold.node, otherEnd(toward, hold.node)];
  const edges = [toward.id];
  let previous = toward;
  const onRunway = (n: NodeId) => edgesAt(index, n).some((e) => e.kind === 'runway' && e.runway === runway);
  while (!onRunway(nodes.at(-1) ?? '')) {
    const node = nodes.at(-1) ?? '';
    const next = straightest(index, node, previous, edgesAt(index, node).filter((e) => e.id !== previous.id && e.kind !== 'runway' && !e.closed));
    if (!next || edges.length >= WALK_EDGES) throw new Error(`hold ${hold.id} doesn't lead onto runway ${runway}`);
    edges.push(next.id);
    nodes.push(otherEnd(next, node));
    previous = next;
  }
  return { nodes, edges };
}

/**
 * Straight ahead from `start` (arrived along `arrived`): the straightest open taxiway edge at
 * each node, until `stop(node, next)` says so, then on through the runway's area. null if it
 * runs out first. The result starts at the stopping node.
 */
function walkAhead(index: AirportIndex, start: NodeId, arrived: Edge, stop: (node: NodeId, next: Edge) => boolean): { nodes: NodeId[]; edges: EdgeId[] } | null {
  let node = start;
  let previous = arrived;
  let found: { nodes: NodeId[]; edges: EdgeId[] } | null = null;
  for (let k = 0; k < 4 * WALK_EDGES; k++) {
    const next = straightest(index, node, previous, edgesAt(index, node).filter((e) => e.id !== previous.id && e.kind !== 'rampLane' && !e.closed));
    if (!next) return found;
    if (found === null && stop(node, next)) found = { nodes: [node], edges: [] };
    if (found !== null) {
      found.edges.push(next.id);
      found.nodes.push(otherEnd(next, node));
      // Far enough: past the runway, onto edges in no runway's area.
      if (found.edges.length > 1 && next.kind !== 'runway' && !edgesAt(index, otherEnd(next, node)).some((e) => e.kind === 'runway')) return found;
    } else if (next.kind === 'runway') {
      return null;
    }
    node = otherEnd(next, node);
    previous = next;
  }
  return found;
}

/** Of `edges` leaving `node`, the one that turns least from `previous`; null if none within WALK_MAX_TURN_DEG. */
function straightest(index: AirportIndex, node: NodeId, previous: Edge, edges: Edge[]): Edge | null {
  const inLine = edgePolyline(index, previous);
  if (previous.to !== node) inLine.reverse();
  const [p, q] = [inLine.at(-2), inLine.at(-1)];
  if (!p || !q) throw new Error(`edge ${previous.id} has no extent`);
  let best: Edge | null = null;
  let bestTurn = WALK_MAX_TURN_DEG;
  for (const e of edges) {
    const out = edgePolyline(index, e);
    if (e.from !== node) out.reverse();
    const [a, b] = [out[0], out[1]];
    if (!a || !b) continue;
    const turn = turnBetween(p, q, a, b);
    if (turn <= bestTurn) [best, bestTurn] = [e, turn];
  }
  return best;
}

/** The angle between direction p→q and direction a→b, 0–180°. */
function turnBetween(p: Point, q: Point, a: Point, b: Point): number {
  const [ux, uy] = [q[0] - p[0], q[1] - p[1]];
  const [vx, vy] = [b[0] - a[0], b[1] - a[1]];
  return Math.abs((Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy) * 180) / Math.PI);
}

function pointOfNode(index: AirportIndex, id: NodeId): Point {
  const node = index.nodes.get(id);
  if (!node) throw new Error(`unknown node ${id}`);
  return [node.x, node.y];
}

// ---------------------------------------------------------------------------------------------
// Small helpers

function takeoffOf(ac: Aircraft): { accelMps2: number; liftoffMps: number } {
  return takeoffOfType(ac.type);
}

function takeoffOfType(type: AircraftTypeCode): { accelMps2: number; liftoffMps: number } {
  const perf = HEAVY_TYPES.includes(type) ? TAKEOFF.heavy : TAKEOFF.normal;
  return { accelMps2: perf.accelMps2, liftoffMps: perf.liftoffKt * KNOT_MPS };
}

/** Seconds to cover `d` from a stop to a stop: accelerating at `a` to at most `vMax`, braking at `b`. */
function travelTime(d: number, vMax: number, a: number, b: number): number {
  const ramps = (vMax * vMax) / (2 * a) + (vMax * vMax) / (2 * b);
  if (d <= ramps) {
    const peak = Math.sqrt((2 * a * b * d) / (a + b));
    return peak / a + peak / b;
  }
  return vMax / a + vMax / b + (d - ramps) / vMax;
}

/** How far an arrival is from its landing threshold (negative past it). */
function toThreshold(sim: Sim, arrival: TowerArrival): number {
  return setupOf(sim, arrival.runwayEnd).thresholdM - aircraftOf(sim, arrival.callsign).s;
}

function setupOf(sim: Sim, runwayEnd: RunwayEndDesignator): RunwayEndSetup {
  const end = sim.tower.ends.get(runwayEnd);
  if (!end) throw new Error(`runway ${runwayEnd} isn't in use`);
  return end;
}

function aircraftOf(sim: Sim, callsign: string): Aircraft {
  const ac = sim.world.aircraft.find((a) => a.callsign === callsign);
  if (!ac) throw new Error(`tower: no aircraft ${callsign}`);
  return ac;
}
