// The simulated ramp (PLAN 1.11, reworked in cycle 9; PRD §8.3, §4.2–4.3). It owns the gates and
// the ramp lanes:
// - Gates: which aircraft holds each (world.ramp.aircraft): parked there, pushing from it, an
//   arrival assigned to it, or a departure that will swing its tail into it (`swingInto`).
// - Departures: added at a gate (addAircraft, or a departure stream, SimOptions.departures), they
//   board, then push back (the only backward motion in the sim), taxi over ramp lanes to a ramp
//   edge serving their terminal, and call ground there (`check-in`, with the taxilane's name).
// - Arrivals: a ground aircraft handed to ramp ("monitor ramp") and stopped at a ramp entrance at
//   the end of its taxi there gets a free gate at its terminal, preferring its airline's. Once it
//   can get its whole body off the entrance, ramp takes it (`ramp-accepted`) and taxis it in; at
//   the gate it emits `arrived-at-gate` (1.12's arrival scoring point) and parks, until its
//   turnaround (below).
// It decides at the start of each tick, after the tower and after the reservations have been
// brought up to date, and moves its pushbacks after movement.ts has moved the taxiing aircraft
// (sim.ts, `advance`; world.ts, "Controllers"). Its ramp-lane taxiing is movement.ts's (motion
// 'taxi'), on a track the ramp made, with no clearance, so see-and-avoid and turn speeds apply.
//
// Moving: every movement goes through reservations.ts. A departure's pushback and taxi-out are
// one movement of two legs (the push backward, then the taxi forward); an arrival's taxi-in is
// one leg. The ramp asks for each to start (`admit`) and the reservations grant it a stretch at
// a time, ahead of its nose, and take back what it has left behind (that module's header has the
// rules, and why they can't deadlock). The pushback stops at the end of what it holds; movement.ts
// stops a taxiing one there. So the ramp itself no longer holds whole paths:
// - A departure asks to push once it has boarded; it starts when the reservations admit it.
// - An arrival at its entrance is taken only when it can be granted, at once, enough to get its
//   whole body off the entrance (PRD §4.3: until then "the arrival waits on the player's
//   taxiway", still ground's). After that it's ramp's, and may wait inside for a lane to clear.
// - A parked aircraft is a reservation for good (`reserveParked`): nothing is granted into it,
//   and nothing is admitted whose way it's in. An arrival's assigned gate is held the same way
//   from the moment it's assigned (`<callsign> gate`), until the arrival itself is admitted.
//
// Priority (Q, cycle 9: "arriving plane should take priority unless the pushback is opening a
// gate for the incoming plane"). A departure asking to push yields (reservations.ts, "Priority")
// to each arrival taxiing in that was taken in no later than the tick the departure was ready:
// it doesn't start while such an arrival's way ahead crosses its push or taxi-out. The
// exception is a departure whose way goes through where the arrival will park: it's leaving
// the arrival's gate, so it goes first.
// - At the ramp the exception can't arise today: an arrival is only given a gate no departure
//   holds (a departure holds its gate until it checks in). An arrival waiting for a gate to come
//   free isn't taken in, so there's nothing to yield to: the pushback that frees one goes as before.
// - Not yielded to: arrivals taken in after the departure was ready (so it's held only until a
//   known few have passed, never starved by a stream of later ones), and arrivals waiting at an
//   entrance, still ground's.
// - Nor does a departure push out by an entrance a ground arrival is cleared to, on its way or
//   waiting there (1.14, C3 seed 1: at T5's F, a "both" entrance, an arrival waiting to be taken
//   in and a departure taxiing out to it blocked each other, and neither can back out). It takes
//   another of its plans that leaves by another entrance, if one's stand to swing into is free;
//   else it waits at its gate until the arrival has gone in. At any entrance, since every one
//   takes both (Q, 1.13b).
//
// Which gates it uses. A gate takes a type if:
// - its stand fits: the tail, parked, farther from the lane junction than its half-span
//   (see-and-avoid, traffic.ts, counts a junction a body's wing may be over as occupied, so a
//   parked aircraft never blocks the lane);
// - it has a pushback (below), so a departure can leave and an arrival could;
// - and, when it's to be used, its parked footprint (footprint.ts, grown by the reservations'
//   margin) is clear of everything held: aircraft parked at neighbouring gates, assigned gates,
//   and movements. The reservations hold a parked footprint's convex hull (the cross's outline,
//   wingtip to nose to tailplane). At KJFK some neighbouring stands are closer than two of
//   those, so those gates can't both be used at once (of 58 T4 gates an E175 can use, 52 can be
//   filled together; 46 with cycle 9's first span × length footprints).
// At KJFK an A320 can use 147 of the 184 gates (1.11: 123), a B77W 73 (58), measured with this
// code. Of the 37 an A320 can't: 29 stands are too short for it, 7 gate nodes are on a lane
// rather than at the end of a lead-in (the data), and 1 (T7's g1011144702) has no pushback
// within MAX_PUSH_M and MAX_TURN_DEG.
//
// Pushback. A gate's stand is its lead-in: the unnamed ramp-lane chain from the gate node back to
// the lane junction. The push is planned once per gate and type, as a search by the distance the
// nose is pushed: out of the stand tail-first, on along lanes if it must, until it can stop with
// its nose on a node and its tail swung onto something with room for its whole body, facing a
// forward way out. The tail may swing:
// - onto a ramp lane (a "lane" plan, preferred whenever one exists);
// - into another gate's stand, if that stand is long enough (a "swing" plan). The departure
//   claims that stand from when it's added at its gate until it has left, so it's free when it
//   pushes; a gate whose only plans swing into taken stands can't take a departure then.
// Facing a way out means: on lanes forward to a ramp edge serving its terminal; or the nose
// is on that ramp edge already, facing out onto the taxiway (no taxi-out). Among plans of a kind,
// the shortest push wins, then the shortest taxi-out.
// Nothing of a pushback is ever on a taxiway: not the nose, not the tail's swing (Q, 2026-11-16,
// after the 1.13 run: "back up and turn the tail away from the exit until the nose is pointing
// the right way"), so every departure leaves the ramp nose first. Before, a push could run out
// past a ramp edge onto the taxiway, or swing the tail onto one; ANA8115 was left backwards on
// VA that way. A stand with no way out inside the ramp is unusable (the data adds lanes where a
// stand needs room: KJFK.overrides.json, PLAN 1.13b).
//
// Not handled:
// - "No gate free": the arrival waits at the entrance, ground's, and nothing is said (the pilot's
//   "no gate yet" call is Phase 3). At a ramp handoff used both ways, such an arrival blocks the
//   departures that would free a gate: the player has to move it.
// - "monitor ramp" to an aircraft not cleared to a ramp entrance is unable (apply.ts, 3B.9). One
//   cleared there is taken only once it stops there. An aircraft whose own terminal the entrance
//   doesn't serve isn't taken.
// - Metering, release times and gate-availability delays (Phase 3); tugs and towing.
// - Fairness: an older request that's refused doesn't stop a younger one whose way is free,
//   except by arrival priority (above).
// - A parked arrival whose footprint is in a wider aircraft's way, at a short stand, keeps that
//   one from being admitted until it turns around or is towed (below), or is removed.
//
// Turnarounds (cycle 10; Q: parked arrivals "either depart again, or go to the hangar
// (despawn)"). An arrival the ramp parks at its gate (`arrived-at-gate`) draws, from the
// turnarounds' own generator (world.ramp.turnarounds, seeded from the session's seed so it
// doesn't shift the main one's draws), a time at the gate and what it does then:
// - Depart again: the same aircraft, type and airline as a new flight. sim.ts removes the arrival
//   (removeAircraft: its gate, its reservation and everything held about it go) and adds the
//   departure at the same gate under a new callsign (`turnaround`, with it). It's an ordinary
//   departure from there: it boards (PUSH_READY_S), asks to push, taxis out and checks in. The
//   score counted the arrival under its callsign at the gate, and counts the departure under the
//   new one at takeoff: two flights, each once, and no callsign changes on a live aircraft, so
//   nothing keyed by callsign (tower, ramp, reservations, rules, score) needs to follow a rename.
//   While it couldn't push back now (every stand its pushback swings into is taken), it waits,
//   parked, and goes once one is free. Its callsign is drawn when it goes.
// - Towed to a hangar: removed (removeAircraft), its gate free (`towed-to-hangar`). No tow is
//   drawn moving: Phase 3's tugs would.
// Only arrivals the ramp parked turn around. One added parked (addAircraft at a gate, role
// arrival) stays for good: tests use them as fillers. `RampOptions.turnaround: false` turns it
// off. New callsigns come from `TurnaroundOptions.callsign`; the app's traffic passes its own,
// from its flight-number permutation (src/web/game/traffic.ts), so they're unique in a session.
// The default is the inbound's number plus one, for tests.
//
// Turnaround values (options, TurnaroundOptions):
// - TURNAROUND_NARROWBODY_S 30–60 min and TURNAROUND_WIDEBODY_S 50–90 min at the gate (Q, 3A.18; were
//   35–60 and 75–120, mine). Drawn evenly by default; the game draws them toward the short end at
//   busy and peak (`shape: 'short'`, `drawGateTimeS`: a normal centred a quarter of the way in,
//   spread a fifth of the span, redrawn outside it; the curve is mine).
// - WIDEBODY_SPAN_M 36: a widebody has a wingspan of 36 m or more, ICAO aerodrome reference code D
//   and up (codes: C is 24 m up to 36 m, D 36 m up to 52 m). The span, not the type, because it's
//   what the sim has for every type: every narrowbody it knows spans 35.8 m or less (A320 family,
//   737s, E175) and every widebody 47.6 m or more (B763 up), so any threshold between gives the
//   same split; 36 is the code boundary.
// - TURNAROUND_DEPART_SHARE 0.8: 80% depart again, 20% towed. Mine: most aircraft at a hub gate
//   leave again on their next flight; the rest are parked overnight or for maintenance.
//   TURNAROUND_WIDEBODY_DEPART_SHARE 2/3 for widebodies (Q, 3A.18: 1 in 3 towed): JFK tows long
//   turnarounds off their stands.
//
// Values [Builder] (PRD §8.3: "behavior details are [Proposal]"), with their basis. "Mine" means
// my own reasoning, not a source.
// - PUSH_READY_S 30–90 s, uniform from the seeded RNG: from being added at the gate, boarded, to
//   asking to push. Mine: short, so sessions and tests move; Phase 3's metering holds longer.
// - PUSH_SPEED_MPS 1.5 (about 3 kt), PUSH_ACCEL_MPS2 and PUSH_DECEL_MPS2 0.3: a pushback is about
//   walking pace (the wing walker walks beside it), starting and stopping gently. Mine, from that
//   common description; no figure checked.
// - PUSH_SETTLE_S 30: stopped after the push, the tug disconnects and the crew gets the all-clear
//   before taxiing. Mine. Engine start happens during the push, so it isn't added.
// - Push distance: no fixed value; MAX_PUSH_M 400 only bounds the search.
// - RAMP_TAXI_KT 10: ramp-lane taxi speed on a straight, half movement.ts's 20 kt, since ramps are
//   congested and close to stands; a pilot set slower keeps their own speed. Mine.
// - MAX_TURN_DEG 135: the sharpest turn at a node a ramp route or a tail swing takes. Mine:
//   sharper is close to reversing.
// - DEPARTURE_JITTER 0.15: a departure stream's spacing varies ±15%, as tower's arrival streams.

import { edgeLength, edgePolyline, edgesAt, otherEnd, type AirportIndex } from '../airport/graph.ts';
import type { Airport, Edge, EdgeId, Gate, GateId, NodeId, Point, RampHandoff, RampHandoffId, TerminalId } from '../airport/types.ts';
import { AIRCRAFT_TYPES, isAircraftType, type AircraftTypeCode } from './aircraft-types.ts';
import { DECEL_MPS2, KNOT_MPS, safeSpeed, STOP_SNAP_M, TICK_HZ, TICK_S } from './movement.ts';
import { admit, dropMovement, finishMovement, holdsEnd, parkedBlocksWay, parkedConflict, parkedInTheWay, reserveParked, reservedStop, SEGMENT_M, setLeg, type Leg, type MovementSpec, type ParkedSpec } from './reservations.ts';
import { drawRelease, expectedTaxiOutS, type ReleaseOptions } from './release.ts';
import { createRng, nextFloat, nextInRange, type Rng } from './rng.ts';
import { meterDepartures } from './metering.ts';
import { reportedLetter } from './mistakes.ts';
import { nodeAt } from './stops.ts';
import { groundStopOf } from './traffic-manager.ts';
import { buildTrack, placeOf, type Track } from './track.ts';
import { emit, type Aircraft, type RampAircraft, type RampState, type Sim } from './world.ts';

/** A departure waits this long at its gate, from when it's added, before it asks to push. */
export const PUSH_READY_S: readonly [min: number, max: number] = [30, 90];
/** A departure stream's spacing varies by this fraction either way, from the seeded RNG. */
export const DEPARTURE_JITTER = 0.15;
/** Turnaround time at the gate, seconds, for a narrowbody and a widebody (the header's "Turnarounds"; Q, 3A.18). */
export const TURNAROUND_NARROWBODY_S: readonly [min: number, max: number] = [30 * 60, 60 * 60];
export const TURNAROUND_WIDEBODY_S: readonly [min: number, max: number] = [50 * 60, 90 * 60];
/** A widebody, for its turnaround time: a wingspan of this or more, meters (ICAO aerodrome code D and up). */
export const WIDEBODY_SPAN_M = 36;
/** The share of parked arrivals that depart again; the rest are towed to a hangar. */
export const TURNAROUND_DEPART_SHARE = 0.8;
/** A widebody's: more are towed off their stands, as JFK does with long turnarounds (Q, 3A.18: 1 in 3). */
export const TURNAROUND_WIDEBODY_DEPART_SHARE = 2 / 3;
/** Mixed into the session's seed for the turnarounds' own generator. Any fixed value: it only has to differ from 0. */
const TURNAROUND_SEED_MIX = 0x7a3a0d17;
/** Mixed into the session's seed for release times' generator (release.ts). */
const RELEASE_SEED_MIX = 0x4e1ea5e5;
/** Pushback: the tug's top speed backward, and its acceleration and braking. */
export const PUSH_SPEED_MPS = 1.5;
export const PUSH_ACCEL_MPS2 = 0.3;
export const PUSH_DECEL_MPS2 = 0.3;
/** Stopped after the push, the tug disconnects for this long before the aircraft taxis. */
export const PUSH_SETTLE_S = 30;
/** The ramp's taxi speed on a straight, knots: a pilot faster than this slows to it on the ramp. */
export const RAMP_TAXI_KT = 10;
/** The sharpest turn a ramp route, or a pushed tail, takes at a node, degrees. */
export const MAX_TURN_DEG = 135;
/** The longest pushback the ramp plans, gate to the nose's stop, meters. */
export const MAX_PUSH_M = 400;
/** How far ahead a push asks to hold: its stopping distance, and two segments. */
const PUSH_LOOKAHEAD_M = PUSH_SPEED_MPS ** 2 / (2 * PUSH_DECEL_MPS2) + 2 * SEGMENT_M;

/** How far ahead a ramp taxi asks to hold: its stopping distance at its ramp speed (movement.ts's braking), and two segments. */
function taxiLookahead(cruiseMps: number): number {
  const v = Math.min(cruiseMps, RAMP_TAXI_KT * KNOT_MPS);
  return (v * v) / (2 * DECEL_MPS2) + 2 * SEGMENT_M;
}

// ---------------------------------------------------------------------------------------------
// Setup: derived from the airport and the options, not state

/** The flight a departure stream spawns next. Callsigns and the rest come from the caller. */
export interface DepartureFlight {
  callsign: string;
  type: string;
  /** It's spawned at a free gate of this terminal. */
  terminal: TerminalId;
  airline?: string | null;
  /** Its destination, a city code ("ATL"). Default null. */
  destination?: string | null;
}

/** Departures the ramp spawns at gates of their terminal, at a set rate (interim, until Phase 3's traffic). */
export interface DepartureStream {
  perHour: number;
  /** Flight number n (0, 1, …). It must be deterministic: the same n always gives the same flight. */
  flight: (n: number) => DepartureFlight;
  /** When the first one is spawned, seconds from the start. Default 0. */
  firstAtS?: number;
}

export interface RampOptions {
  departures?: DepartureStream[];
  /** Parked arrivals turn around or are towed (the header's "Turnarounds"). Default: on, with the defaults there. false: they stay parked for good. */
  turnaround?: TurnaroundOptions | false;
  /** Aircraft parked at gates at tick 0, partway through their turnarounds (the header's "Warm start"). Default none. Needs turnarounds on. */
  warmStart?: WarmStart;
  /** Release times for a share of departures, drawn at check-in (release.ts). Default none. */
  releases?: ReleaseOptions;
}

/**
 * Warm start (the header's "Warm start"): per terminal, how many to park and the flights to park,
 * in order; one with no gate free is passed over for the next. `callsign` names the `k`th parked
 * (0, 1, … over every terminal), once it has a gate.
 */
export interface WarmStart {
  terminals: WarmStartTerminal[];
  callsign: (k: number, flight: WarmStartFlight) => string;
}

export interface WarmStartTerminal {
  terminal: TerminalId;
  count: number;
  /** The `m`th flight to try (0, 1, …), with no end: deterministic, the same m the same flight. */
  candidate: (m: number) => { type: string; airline: string | null };
}

/** A warm-start flight to park: a candidate at its terminal. */
export interface WarmStartFlight {
  type: string;
  airline: string | null;
  terminal: TerminalId;
}

/** A terminal is taken as full when this many warm-start candidates in a row find no gate free there. */
export const WARM_FULL_MISSES = 50;

/** How parked arrivals turn around (the header's "Turnarounds"). Each field defaults as there. */
export interface TurnaroundOptions {
  /** Time at the gate for a narrowbody (wingspan under WIDEBODY_SPAN_M), seconds: drawn uniformly from [min, max]. */
  narrowbodyS?: readonly [min: number, max: number];
  /** Time at the gate for a widebody (wingspan WIDEBODY_SPAN_M or more), seconds. */
  widebodyS?: readonly [min: number, max: number];
  /** The share of arrivals that depart again, 0–1; the rest are towed to a hangar. A widebody's is `widebodyDepartShare`. */
  departShare?: number;
  /** A widebody's share that depart again. Default: `departShare` if that's given, else TURNAROUND_WIDEBODY_DEPART_SHARE. */
  widebodyDepartShare?: number;
  /** How times at the gate are drawn (`drawGateTimeS`): evenly across the span, or toward its shorter end (busy and peak; Q, 3A.18). Default even. */
  shape?: GateTimeShape;
  /**
   * The new flight's callsign, for the `n`th arrival to turn into a departure (0, 1, …). It must
   * be unique in the session: no other aircraft may hold it then (addAircraft throws), and the
   * caller's own flights shouldn't use it. Default: the inbound's flight number plus one, its
   * airline's usual pairing (DAL401 in, DAL402 out); for a callsign that isn't letters then a
   * number, it throws.
   */
  callsign?: (n: number, inbound: TurnaroundInbound) => string;
  /** The new flight's destination, for the `n`th to turn into a departure, as `callsign`. Default null. */
  destination?: (n: number, inbound: TurnaroundInbound) => string | null;
}

/** The arrival that's turning around, for TurnaroundOptions.callsign. */
export interface TurnaroundInbound {
  callsign: string;
  type: AircraftTypeCode;
  airline: string | null;
  gate: GateId;
}

interface Turnaround {
  narrowbodyS: readonly [number, number];
  widebodyS: readonly [number, number];
  departShare: number;
  widebodyDepartShare: number;
  shape: GateTimeShape;
  callsign: (n: number, inbound: TurnaroundInbound) => string;
  destination: (n: number, inbound: TurnaroundInbound) => string | null;
}

/**
 * A gate's stand: its lead-in, from the junction where it leaves a ramp lane (`nodes[0]`) to
 * the gate node (last). It's the unnamed ramp-lane chain back from the gate node, through
 * nodes with no other edge.
 */
export interface Stand {
  gate: Gate;
  nodes: NodeId[];
  edges: EdgeId[];
  lengthM: number;
}

export interface RampSetup {
  /** By gate id: its stand, or why the ramp can't use the gate. */
  readonly stands: ReadonlyMap<GateId, Stand | { unusable: string }>;
  /** Every stand's edges: ramp routes never use another gate's stand (a pushed tail may swing into one). */
  readonly standEdges: ReadonlySet<EdgeId>;
  /** Stands by the edge they start with at their junction. */
  readonly standsByFirstEdge: ReadonlyMap<EdgeId, Stand>;
  readonly handoffNodes: ReadonlySet<NodeId>;
  /** Pushback plans by `<gate>|<type>`, most preferred first, worked out when first needed. */
  readonly plans: Map<string, DeparturePlan[] | { unable: string }>;
  /** Ways in by `<entrance node>|<edge arrived along>|<gate>`, worked out when first needed. */
  readonly arrivalWays: Map<string, Way | null>;
  readonly streams: readonly DepartureStream[];
  /** Each plan's tracks, by `<gate>|<type>|<plan index>`. */
  readonly departureTracks: Map<string, { plan: DeparturePlan; push: Track; out: Track }>;
  /** A waiting arrival's way in, by its record (wayInFor). Not state: derived from it. */
  readonly waysIn: WeakMap<RampAircraft, { track: Track; s: number }>;
  /** canDepartFrom's answers, by `<terminal>|<type>`. */
  readonly canDepart: Map<string, boolean>;
  /** Whether a plan's way out is blocked by an aircraft parked at another gate, by `<gate>|<type>|<plan>|<parked gate>|<parked type>` (keepsWaysOut). */
  readonly waysOutBlocked: Map<string, boolean>;
  /** Whether a way in from an entrance's stub is blocked by an aircraft parked at a gate, by `<entrance>|<stub>|<type>|<gate>|<parked gate>|<parked type>` (keepsEntrancesOpen). */
  readonly waysInBlocked: Map<string, boolean>;
  /** How parked arrivals turn around. null: they don't (RampOptions.turnaround false). */
  readonly turnaround: Turnaround | null;
  /** Release times. null: none (RampOptions.releases absent). */
  readonly releases: ReleaseOptions | null;
}

export function rampSetup(index: AirportIndex, options: RampOptions): RampSetup {
  const streams = options.departures ?? [];
  for (const stream of streams) {
    if (!(stream.perHour > 0)) throw new Error(`departure stream: perHour must be > 0, got ${stream.perHour}`);
  }
  const stands = new Map<GateId, Stand | { unusable: string }>();
  for (const gate of index.airport.gates) stands.set(gate.id, standOf(index, gate));
  const standEdges = new Set<EdgeId>();
  const standsByFirstEdge = new Map<EdgeId, Stand>();
  for (const stand of stands.values()) {
    if ('unusable' in stand) continue;
    for (const e of stand.edges) standEdges.add(e);
    const first = stand.edges[0];
    if (first !== undefined) standsByFirstEdge.set(first, stand);
  }
  const handoffNodes = new Set(index.airport.rampHandoffs.map((h) => h.node));
  const turnaround = turnaroundOf(options.turnaround);
  const releases = releasesOf(options.releases);
  const { plans, arrivalWays, departureTracks, canDepart, waysOutBlocked, waysInBlocked } = geometryOf(index.airport);
  return { stands, standEdges, standsByFirstEdge, handoffNodes, plans, arrivalWays, streams, departureTracks, waysIn: new WeakMap(), canDepart, waysOutBlocked, waysInBlocked, turnaround, releases };
}

/** The release options, checked, or null for none. Throws for a share or late offsets that make no sense. */
function releasesOf(options: ReleaseOptions | undefined): ReleaseOptions | null {
  if (options === undefined) return null;
  const { share, lateS } = options;
  if (!(share >= 0 && share <= 1)) throw new Error(`releases share: expected 0–1, got ${share}`);
  if (!(lateS[0] >= 0 && lateS[1] >= lateS[0])) throw new Error(`releases lateS: expected 0 ≤ min ≤ max seconds, got [${lateS[0]}, ${lateS[1]}]`);
  return options;
}

/**
 * The ramp's caches of pure geometry, by airport: pushback plans, their tracks, ways in, which
 * types can depart from a terminal, which ways out a parked aircraft blocks, and gate sizes. Each
 * depends only on the airport (its stands and lanes, found from it alone) and AIRCRAFT_TYPES,
 * never on the options or the state, so every sim of the airport shares them (3A.10: a
 * warm-started session otherwise worked them all out again, cold). Nothing may change what it
 * gets from them (departureTracks' tracks are copied before use).
 */
interface RampGeometry {
  plans: Map<string, DeparturePlan[] | { unable: string }>;
  arrivalWays: Map<string, Way | null>;
  departureTracks: Map<string, { plan: DeparturePlan; push: Track; out: Track }>;
  canDepart: Map<string, boolean>;
  waysOutBlocked: Map<string, boolean>;
  waysInBlocked: Map<string, boolean>;
  gateSizes: Map<GateId, number>;
}

const GEOMETRY = new WeakMap<Airport, RampGeometry>();

function geometryOf(airport: Airport): RampGeometry {
  let geometry = GEOMETRY.get(airport);
  if (!geometry) {
    geometry = { plans: new Map(), arrivalWays: new Map(), departureTracks: new Map(), canDepart: new Map(), waysOutBlocked: new Map(), waysInBlocked: new Map(), gateSizes: new Map() };
    GEOMETRY.set(airport, geometry);
  }
  return geometry;
}

/** The turnaround settings, defaults filled in, or null for off. Throws for a span or share that makes no sense. */
function turnaroundOf(options: TurnaroundOptions | false | undefined): Turnaround | null {
  if (options === false) return null;
  const t: Turnaround = {
    narrowbodyS: options?.narrowbodyS ?? TURNAROUND_NARROWBODY_S,
    widebodyS: options?.widebodyS ?? TURNAROUND_WIDEBODY_S,
    departShare: options?.departShare ?? TURNAROUND_DEPART_SHARE,
    widebodyDepartShare: options?.widebodyDepartShare ?? options?.departShare ?? TURNAROUND_WIDEBODY_DEPART_SHARE,
    shape: options?.shape ?? 'even',
    callsign: options?.callsign ?? nextFlightNumber,
    destination: options?.destination ?? (() => null),
  };
  for (const [name, [lo, hi]] of [['narrowbodyS', t.narrowbodyS], ['widebodyS', t.widebodyS]] as const) {
    if (!(lo >= 0 && hi >= lo)) throw new Error(`turnaround ${name}: expected 0 ≤ min ≤ max seconds, got [${lo}, ${hi}]`);
  }
  for (const [name, share] of [['departShare', t.departShare], ['widebodyDepartShare', t.widebodyDepartShare]] as const) {
    if (!(share >= 0 && share <= 1)) throw new Error(`turnaround ${name}: expected 0–1, got ${share}`);
  }
  return t;
}

/** The default new callsign: the inbound's flight number plus one, "DAL401" → "DAL402". */
function nextFlightNumber(_n: number, inbound: TurnaroundInbound): string {
  const m = /^([A-Z]+)([0-9]+)$/.exec(inbound.callsign);
  if (!m) throw new Error(`${inbound.callsign}: the default turnaround callsign needs letters then a flight number; give RampOptions.turnaround.callsign`);
  return `${m[1]}${Number(m[2]) + 1}`;
}

/** `seed`: the session's, for the turnarounds' own generator. */
export function initialRampState(setup: RampSetup, seed: number): RampState {
  return {
    streams: setup.streams.map((s) => ({ nextTick: Math.round((s.firstAtS ?? 0) * TICK_HZ), count: 0 })),
    aircraft: [],
    turnarounds: { rng: createRng((seed ^ TURNAROUND_SEED_MIX) | 0), turned: 0 },
    releaseRng: createRng((seed ^ RELEASE_SEED_MIX) | 0),
    waiting: [],
    closedNoted: [],
    metering: null,
  };
}

/**
 * The departure due now, if any, with the gate it's spawned at, for sim.ts to add (it builds
 * aircraft): a free gate of its terminal that it fits, can push from now, and whose parked
 * footprint is clear of everything held, preferring its airline's, at random (seeded). With
 * none free, it stays due. At most one a tick, so two can't be given gates too close together.
 */
export function rampSpawns(sim: Sim): (DepartureFlight & { gate: GateId })[] {
  for (let i = 0; i < sim.ramp.streams.length; i++) {
    const stream = sim.ramp.streams[i];
    const state = sim.world.ramp.streams[i];
    if (!stream || !state) throw new Error(`no state for departure stream ${i}`);
    if (sim.world.tick < state.nextTick) continue;
    const flight = stream.flight(state.count);
    if (!isAircraftType(flight.type)) throw new Error(`${flight.callsign}: unknown aircraft type "${flight.type}"`);
    const type = flight.type;
    const terminal = sim.index.airport.terminals.find((t) => t.id === flight.terminal);
    if (!terminal) throw new Error(`${flight.callsign}: no terminal ${flight.terminal}`);
    const free = sim.index.airport.gates.filter(
      (g) => g.terminal === terminal.id && gateOccupant(sim, g.id) === null && choosePlan(sim, g.id, type) !== null && parkedConflict(sim, parkedAt(sim, flight.callsign, g.id, type)) === null,
    );
    // Not where it or a neighbour that will push back couldn't both leave (3A.19): its own way out
    // clear of what's parked next door, departures too, and each neighbour's kept (keepsWaysOut).
    // Asked lazily (pickGate): they're the costly tests.
    const gate = pickGate(sim, free, terminal.airlines, flight.airline ?? null, (g) => choosePlan(sim, g.id, type, true) !== null && keepsWaysOut(sim, g.id, type));
    if (gate === null) continue;
    state.count += 1;
    const intervalS = (3600 / stream.perHour) * nextInRange(sim.world.rng, 1 - DEPARTURE_JITTER, 1 + DEPARTURE_JITTER);
    state.nextTick = sim.world.tick + Math.round(intervalS * TICK_HZ);
    return [{ ...flight, gate }];
  }
  return [];
}

/**
 * Among `free` that `passes`, those `airline` uses (the gate's airlines, else
 * `terminalAirlines`), if any; of those, the smallest (gateSize: best fit, Q, 3A.10, so a
 * narrowbody doesn't take a gate a widebody needs); one of those at random (seeded).
 *
 * `passes` is a costly test, asked lazily: only of the gates in the smallest size tier still in
 * question, tier by tier, until one passes (3A.10: warm start's own-way-out test took ~1 s a
 * session asked of every gate). The pick is the same as filtering `free` by it first.
 */
function pickGate(sim: Sim, free: Gate[], terminalAirlines: string[], airline: string | null, passes: (g: Gate) => boolean = () => true): GateId | null {
  const theirs = airline === null ? [] : free.filter((g) => (g.airlines ?? terminalAirlines).includes(airline));
  const pool = smallestPassing(sim, theirs, passes) ?? smallestPassing(sim, free, passes) ?? [];
  if (pool.length <= 1) return pool[0]?.id ?? null;
  const pick = pool[Math.floor(nextFloat(sim.world.rng) * pool.length)];
  if (!pick) throw new Error('gate pick out of range');
  return pick.id;
}

/** The gates of the smallest size (gateSize) among `gates` with one that `passes`, in their order, each passing; null if none passes. */
function smallestPassing(sim: Sim, gates: Gate[], passes: (g: Gate) => boolean): Gate[] | null {
  const sizes = [...new Set(gates.map((g) => gateSize(sim, g.id)))].sort((a, b) => a - b);
  for (const size of sizes) {
    const tier = gates.filter((g) => gateSize(sim, g.id) === size && passes(g));
    if (tier.length > 0) return tier;
  }
  return null;
}

/**
 * A gate's size, for best fit: the wingspan of the widest type (of AIRCRAFT_TYPES) it can take,
 * its stand fitting and a pushback planned (departurePlansFor), meters; 0 for none. Airports grade
 * stands by the code letter of the largest aircraft they take; this is that, by the sim's own
 * test. Cached by airport (RampGeometry): the geometry never changes.
 */
function gateSize(sim: Sim, gateId: GateId): number {
  const sizes = geometryOf(sim.index.airport).gateSizes;
  const known = sizes.get(gateId);
  if (known !== undefined) return known;
  let size = 0;
  for (const type of Object.keys(AIRCRAFT_TYPES)) {
    if (!isAircraftType(type) || 'unable' in departurePlansFor(sim, gateId, type)) continue;
    size = Math.max(size, AIRCRAFT_TYPES[type].wingspanM);
  }
  sizes.set(gateId, size);
  return size;
}


function standOf(index: AirportIndex, gate: Gate): Stand | { unusable: string } {
  const handoffs = new Set(index.airport.rampHandoffs.map((h) => h.node));
  const at = edgesAt(index, gate.node);
  const first = at[0];
  if (at.length !== 1 || !first) return { unusable: `gate ${gate.id}'s node ${gate.node} has ${at.length} edges, not one lead-in` };
  if (first.kind !== 'rampLane' || first.closed) return { unusable: `gate ${gate.id}'s lead-in ${first.id} isn't an open ramp lane` };
  const nodes = [gate.node];
  const edges: EdgeId[] = [];
  let via = first;
  let node = otherEnd(via, gate.node);
  let lengthM = edgeLength(index, via);
  edges.push(via.id);
  nodes.push(node);
  for (;;) {
    const others = edgesAt(index, node).filter((e) => e.id !== via.id);
    const next = others[0];
    if (others.length !== 1 || !next || next.kind !== 'rampLane' || next.name !== undefined || next.closed || handoffs.has(node)) break;
    via = next;
    node = otherEnd(next, node);
    lengthM += edgeLength(index, next);
    edges.push(next.id);
    nodes.push(node);
  }
  return { gate, nodes: nodes.reverse(), edges: edges.reverse(), lengthM };
}

// ---------------------------------------------------------------------------------------------
// Gates

/** The stand of `gateId`, or throws why the ramp can't use it. */
function usableStand(sim: Sim, gateId: GateId): Stand {
  const stand = sim.ramp.stands.get(gateId);
  if (!stand) throw new Error(`no gate ${gateId} at ${sim.index.airport.id}`);
  if ('unusable' in stand) throw new Error(stand.unusable);
  return stand;
}

/** What a `type` parked at `gateId` holds, as the reservations see it, under the name `id`. */
function parkedAt(sim: Sim, id: string, gateId: GateId, type: AircraftTypeCode): ParkedSpec {
  const stand = usableStand(sim, gateId);
  const { lengthM, wingspanM } = AIRCRAFT_TYPES[type];
  return { id, nodes: stand.nodes, edges: stand.edges, s: stand.lengthM, lengthM, wingspanM };
}

/** The reservation that holds an arrival's assigned gate until the arrival itself is admitted. */
function gateHoldId(callsign: string): string {
  return `${callsign} gate`;
}

/**
 * Where an aircraft parked at `gateId` is: nose on the gate node, its body back along the
 * stand. Throws if the gate is unknown or taken, can't park it, its parked footprint isn't
 * clear (a neighbour too close, or a movement), or for a departure, if it can't push from there
 * now (departurePlansFor, choosePlan).
 */
export function placeAtGate(sim: Sim, callsign: string, gateId: GateId, type: AircraftTypeCode, role: 'departure' | 'arrival'): { track: Track; s: number; terminal: TerminalId } {
  const stand = usableStand(sim, gateId);
  const holder = gateOccupant(sim, gateId);
  if (holder !== null) throw new Error(`${callsign}: gate ${gateId} is taken by ${holder}`);
  const fit = standFit(stand, type);
  if (fit !== null) throw new Error(`${callsign}: ${fit}`);
  if (role === 'departure') {
    const plans = departurePlansFor(sim, gateId, type);
    if ('unable' in plans) throw new Error(`${callsign}: ${plans.unable}`);
    if (choosePlan(sim, gateId, type) === null) {
      // A plan whose swing stand is free failed only on its way out: say who blocks it.
      const blocker = plans.map((p, k) => (p.swing === null || gateOccupant(sim, p.swing) === null ? wayOutBlocker(sim, gateId, type, k) : null)).find((r) => r !== null);
      if (blocker) throw new Error(`${callsign}: gate ${gateId} can't push back now: its way out is blocked by ${blocker.callsign} parked at ${blocker.gate}`);
      const into = plans.map((p) => p.swing).filter((g) => g !== null);
      throw new Error(`${callsign}: gate ${gateId} can't push back now: its pushback swings into ${into.join(' or ')}, taken`);
    }
  }
  const blocker = parkedConflict(sim, parkedAt(sim, callsign, gateId, type));
  if (blocker !== null) throw new Error(`${callsign}: gate ${gateId} is blocked: parked there, a ${type} would be too close to ${blocker}`);
  return { track: buildTrack(sim.index, stand.nodes, stand.edges), s: stand.lengthM, terminal: stand.gate.terminal };
}

/**
 * Why `type` can't park on `stand`, or null. Parked, its tail must be farther from the lane
 * junction than its half-span, so see-and-avoid (traffic.ts) doesn't count the junction as
 * occupied: a parked aircraft never blocks the lane.
 */
function standFit(stand: Stand, type: AircraftTypeCode): string | null {
  const { lengthM, wingspanM } = AIRCRAFT_TYPES[type];
  const clear = stand.lengthM - lengthM;
  if (clear > wingspanM / 2) return null;
  const junction = stand.nodes[0];
  return `gate ${stand.gate.id} is too short for a ${type}: its tail would be ${clear.toFixed(1)} m from the lane at ${junction}, inside its half-span ${(wingspanM / 2).toFixed(1)} m`;
}

/**
 * Takes on an aircraft just added at a gate (placeAtGate): it's held there, parked; a departure
 * picks its pushback (claiming the stand it will swing into, if any), boards, then asks to push.
 */
export function adoptAtGate(sim: Sim, callsign: string, gateId: GateId, role: 'departure' | 'arrival'): void {
  const ac = aircraftOf(sim, callsign);
  const tick = sim.world.tick;
  const [lo, hi] = PUSH_READY_S;
  const readyTick = role === 'departure' ? tick + Math.round(nextInRange(sim.world.rng, lo, hi) * TICK_HZ) : null;
  // The plan clear of departures next door too, if there is one (3A.19); else any it can use now.
  const plan = role === 'departure' ? (choosePlan(sim, gateId, ac.type, true) ?? choosePlan(sim, gateId, ac.type)) : null;
  if (role === 'departure' && plan === null) throw new Error(`${callsign}: no pushback from ${gateId} now`);
  const plans = plan === null ? null : departurePlansFor(sim, gateId, ac.type);
  const swingInto = plans && !('unable' in plans) && plan !== null ? (plans[plan]?.swing ?? null) : null;
  const blocker = reserveParked(sim, parkedAt(sim, callsign, gateId, ac.type));
  if (blocker !== null) throw new Error(`${callsign}: parked at ${gateId}, in the way of ${blocker}`);
  sim.world.ramp.aircraft.push({ callsign, phase: role === 'departure' ? 'at-gate' : 'parked', gate: gateId, since: tick, readyTick, rampHandoff: null, pushTo: null, plan, swingInto, pushBlocker: null, pilotCruiseMps: null, turnaround: null });
}

/** Forgets an aircraft that's leaving the sim: its gate, the stand it claimed, and its gate hold are free, and it's no longer waiting for one. */
export function rampDrop(sim: Sim, callsign: string): void {
  sim.world.ramp.aircraft = sim.world.ramp.aircraft.filter((r) => r.callsign !== callsign);
  sim.world.ramp.waiting = sim.world.ramp.waiting.filter((w) => w.callsign !== callsign);
  sim.world.ramp.closedNoted = sim.world.ramp.closedNoted.filter((n) => n.callsign !== callsign);
  dropMovement(sim, gateHoldId(callsign));
}

/** The aircraft holding `gateId` (parked, pushing from it, assigned to it, or to swing its tail into it), or null. */
export function gateOccupant(sim: Sim, gateId: GateId): string | null {
  return sim.world.ramp.aircraft.find((r) => r.gate === gateId || r.swingInto === gateId)?.callsign ?? null;
}

/**
 * The plan a `type` departing `gateId` would use now: the first (most preferred) whose stand to
 * swing into, if any, is free, and that no arrival at another gate blocks (wayOutBlocker); with
 * `departures`, that no departure at its gate next door blocks either (3A.19). Its index, or null:
 * none now (or no plans at all).
 */
function choosePlan(sim: Sim, gateId: GateId, type: AircraftTypeCode, departures = false): number | null {
  const plans = departurePlansFor(sim, gateId, type);
  if ('unable' in plans) return null;
  const i = plans.findIndex((p, k) => (p.swing === null || gateOccupant(sim, p.swing) === null) && wayOutBlocker(sim, gateId, type, k, departures) === null);
  return i < 0 ? null : i;
}

/**
 * The arrival at another gate (assigned to it, taxiing in, or parked), whose parked footprint
 * blocks plan `k` of a `type` departing `gateId`, or null. 1.14 F3 (0.75, seeds 1 and 7): the
 * departure streams placed departures at gates whose only way out an arrival parked next door
 * already blocked, and they waited there until it left (one for 88 min). Departures next door
 * aren't counted unless `departures`: they're leaving (ramp-safety's T2 TD test pushes two side by
 * side). With it, one at its gate (boarding or ready) is (3A.19): one held there, by metering or by
 * a departure it blocks in turn, kept another's only way out shut for up to 110 min in the soak.
 */
function wayOutBlocker(sim: Sim, gateId: GateId, type: AircraftTypeCode, k: number, departures = false): RampAircraft | null {
  for (const r of sim.world.ramp.aircraft) {
    const atGate = r.phase === 'called' || r.phase === 'taxi-in' || r.phase === 'parked' || (departures && (r.phase === 'at-gate' || r.phase === 'ready'));
    if (r.gate === gateId || !atGate) continue;
    if (planBlockedByParked(sim, gateId, type, k, r.gate, aircraftOf(sim, r.callsign).type)) return r;
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Planning: pushbacks and ramp routes

/** A chain of edges from `nodes[0]`: one more node than edges. */
interface Way {
  nodes: NodeId[];
  edges: EdgeId[];
  lengthM: number;
}

/**
 * A departure's way out, for one gate and type:
 * - `push`: the pushback track, nose-forward: the tail's way, the push point, then back along
 *   the way it's pushed to the gate. It's pushed from the end to `pushTo`.
 * - `out`: the taxi-out track: the same start up to the push point, then on to the ramp edge.
 *   It ends at the push point if there's no taxi-out (the push ends with the nose on the ramp edge).
 * - `swing`: the gate whose stand the tail swings into, if any.
 */
export interface DeparturePlan {
  push: Way;
  out: Way;
  pushTo: number;
  rampHandoff: RampHandoffId;
  swing: GateId | null;
}

/** The most preferred way out for a `type` departing `gate` (departurePlansFor), or why there's none. */
export function departurePlanFor(sim: Sim, gate: GateId, type: AircraftTypeCode): DeparturePlan | { unable: string } {
  const plans = departurePlansFor(sim, gate, type);
  if ('unable' in plans) return plans;
  const first = plans[0];
  if (!first) throw new Error(`gate ${gate}: an empty plan list`);
  return first;
}

/**
 * Whether a `type` can depart from `terminal` at all: some gate of it fits the type and has a
 * pushback (departurePlanFor). That's a question about the airport, not the moment: the answer is
 * the same on an empty airport and a full one (a stream's departure then waits for a gate). For
 * traffic that only flies what can leave (the app's, 1.13). Throws for an unknown terminal.
 * Cached, by terminal and type.
 */
export function canDepartFrom(sim: Sim, terminal: TerminalId, type: AircraftTypeCode): boolean {
  const key = `${terminal}|${type}`;
  const known = sim.ramp.canDepart.get(key);
  if (known !== undefined) return known;
  if (!sim.index.airport.terminals.some((t) => t.id === terminal)) throw new Error(`no terminal ${terminal} at ${sim.index.airport.id}`);
  const can = sim.index.airport.gates.some((g) => g.terminal === terminal && !('unable' in departurePlanFor(sim, g.id, type)));
  sim.ramp.canDepart.set(key, can);
  return can;
}

/**
 * The ways out for a `type` departing `gate`, most preferred first: the lane plan if there is
 * one (then it's the only one); else the swing plans, shortest push first. Or why there's none: the gate can't be used, the type doesn't fit its stand, or no
 * pushback works. Throws for an unknown gate. Cached.
 */
export function departurePlansFor(sim: Sim, gate: GateId, type: AircraftTypeCode): DeparturePlan[] | { unable: string } {
  const key = `${gate}|${type}`;
  const cached = sim.ramp.plans.get(key);
  if (cached) return cached;
  const stand = sim.ramp.stands.get(gate);
  if (!stand) throw new Error(`no gate ${gate} at ${sim.index.airport.id}`);
  const fit = 'unusable' in stand ? stand.unusable : standFit(stand, type);
  // Out the exits marked for departures (or both) if it can; otherwise any serving the terminal
  // (Q, 2026-11-16: every entrance accessible by all). Arrivals come in at the arrival-marked ones,
  // so sending departures there too would meet them head-on in the lane.
  const serves = (h: RampHandoff) => h.terminals === undefined || (stand !== undefined && !('unusable' in stand) && h.terminals.includes(stand.gate.terminal));
  const all = sim.index.airport.rampHandoffs.filter(serves);
  const preferred = all.filter((h) => h.use !== 'arrivals');
  let plans: DeparturePlan[] | { unable: string } = fit !== null ? { unable: fit } : planDeparture(sim, gate, type, preferred);
  if (fit === null && 'unable' in plans && preferred.length < all.length) {
    const fallback = planDeparture(sim, gate, type, all);
    if (!('unable' in fallback)) plans = fallback;
  }
  sim.ramp.plans.set(key, plans);
  return plans;
}

/**
 * The search (the header's "Pushback"): Dijkstra over where the nose has been pushed to and
 * along which edge, by push distance. At each node, every tail swing that has room is tried,
 * with its way out; the best plan of each kind is kept. It stops at the first lane plan.
 */
function planDeparture(sim: Sim, gateId: GateId, type: AircraftTypeCode, exits: RampHandoff[]): DeparturePlan[] | { unable: string } {
  const index = sim.index;
  const stand = usableStand(sim, gateId);
  const { lengthM } = AIRCRAFT_TYPES[type];
  if (exits.length === 0) return { unable: `no ramp edge serves ${stand.gate.terminal}` };
  const goals = new Set(exits.map((h) => h.node));
  const exitAt = (n: NodeId) => exits.find((h) => h.node === n) ?? null;
  const laneOk = (e: Edge) => e.kind === 'rampLane' && !e.closed && !sim.ramp.standEdges.has(e.id);
  const groundOk = (e: Edge) => e.kind === 'taxiway' && !e.closed && !sim.runwayAreas.has(e.id);
  const turnOk = (node: NodeId, from: Edge, to: Edge) => turnAt(index, node, from, to) <= MAX_TURN_DEG;
  /** Facing out onto a taxiway at `node`, having arrived along `along`. */
  const facesGround = (node: NodeId, along: Edge, except: EdgeId | null) => edgesAt(index, node).some((e) => e.id !== along.id && e.id !== except && groundOk(e) && turnOk(node, along, e));
  const junction = stand.nodes[0];
  const standFirst = stand.edges[0];
  if (junction === undefined || standFirst === undefined) throw new Error(`gate ${gateId}: an empty stand`);

  interface Label {
    node: NodeId;
    /** The edge the nose was pushed along into `node`. */
    via: Edge;
    dist: number;
    /** Backward from the gate: nodes from the gate to `node`, and their edges. */
    nodes: NodeId[];
    edges: EdgeId[];
  }
  type Kind = 'lane' | GateId;
  const best = new Map<Kind, { plan: DeparturePlan; dist: number; outM: number }>();
  const offer = (label: Label, tail: Way, out: Way, handoff: RampHandoffId, swing: GateId | null) => {
    const kind: Kind = swing ?? 'lane';
    const held = best.get(kind);
    if (held && (held.dist < label.dist || (held.dist === label.dist && held.outM <= out.lengthM))) return;
    const tailNodes = [...tail.nodes].reverse();
    const tailEdges = [...tail.edges].reverse();
    const back = [...label.nodes].reverse();
    const backEdges = [...label.edges].reverse();
    const plan: DeparturePlan = {
      push: { nodes: [...tailNodes, ...back.slice(1)], edges: [...tailEdges, ...backEdges], lengthM: tail.lengthM + label.dist },
      out: { nodes: [...tailNodes, ...out.nodes.slice(1)], edges: [...tailEdges, ...out.edges], lengthM: tail.lengthM + out.lengthM },
      pushTo: tail.lengthM,
      rampHandoff: handoff,
      swing,
    };
    best.set(kind, { plan, dist: label.dist, outM: out.lengthM });
  };
  /** The way out from `node`, the tail along `tail`: none needed at a ramp edge facing out; else forward over lanes. */
  const wayOut = (node: NodeId, tail: Edge): { out: Way; handoff: RampHandoffId } | null => {
    const here = exitAt(node);
    if (here && facesGround(node, tail, null)) return { out: { nodes: [node], edges: [], lengthM: 0 }, handoff: here.id };
    const out = forwardWay(index, node, tail, laneOk, (n) => goals.has(n));
    const handoff = out && exitAt(out.nodes.at(-1) ?? '');
    return out && handoff ? { out, handoff: handoff.id } : null;
  };

  const queue: Label[] = [{ node: junction, via: edgeOf(index, standFirst), dist: stand.lengthM, nodes: [...stand.nodes].reverse(), edges: [...stand.edges].reverse() }];
  const settled = new Set<string>();
  while (queue.length > 0) {
    const label = queue.reduce((a, b) => (b.dist < a.dist ? b : a));
    queue.splice(queue.indexOf(label), 1);
    if (best.has('lane')) break;
    const key = `${label.node}|${label.via.id}`;
    if (settled.has(key)) continue;
    settled.add(key);
    const node = label.node;
    // Stop the push here, the tail swung onto one of these?
    for (const t of edgesAt(index, node)) {
      if (t.id === label.via.id || !turnOk(node, label.via, t)) continue;
      const into = sim.ramp.standsByFirstEdge.get(t.id);
      if (into && into.gate.id !== gateId && into.nodes[0] === node) {
        if (into.lengthM < lengthM) continue;
        const way = wayOut(node, t);
        if (way) offer(label, { nodes: into.nodes, edges: into.edges, lengthM: into.lengthM }, way.out, way.handoff, into.gate.id);
        continue;
      }
      if (laneOk(t)) {
        const tail = tailWay(sim, node, t, lengthM, laneOk);
        const way = tail && wayOut(node, t);
        if (tail && way) offer(label, tail, way.out, way.handoff, null);
      }
    }
    // Push on.
    for (const e of edgesAt(index, node)) {
      if (e.id === label.via.id || label.edges.includes(e.id) || !turnOk(node, label.via, e)) continue;
      const len = edgeLength(index, e);
      const dist = label.dist + len;
      if (dist > MAX_PUSH_M) continue;
      const to = otherEnd(e, node);
      // Never through a ramp handoff: past one is the taxiway.
      if (!sim.ramp.handoffNodes.has(node) && laneOk(e)) queue.push({ node: to, via: e, dist, nodes: [...label.nodes, to], edges: [...label.edges, e.id] });
    }
  }
  const lane = best.get('lane');
  if (lane) return [lane.plan];
  const swings = [...best.entries()].filter(([k]) => k !== 'lane').map(([, v]) => v);
  swings.sort((a, b) => a.dist - b.dist || a.outM - b.outM);
  const plans = swings.map((s) => s.plan);
  if (plans.length > 0) return plans;
  return { unable: `gate ${gateId} has no pushback for a ${type} that ends facing a way to a ramp edge for ${stand.gate.terminal} (within ${MAX_PUSH_M} m, turns up to ${MAX_TURN_DEG}°)` };
}

/**
 * Where a pushed tail goes from `node`: onto `first`, then on along the straightest edges that
 * pass `ok`, until it has the aircraft's length. Outward from `node`. It never passes a ramp
 * handoff (past one is the taxiway). null: the edges run out first.
 */
function tailWay(sim: Sim, node: NodeId, first: Edge, lengthM: number, ok: (e: Edge) => boolean): Way | null {
  const index = sim.index;
  const way: Way = { nodes: [node], edges: [first.id], lengthM: edgeLength(index, first) };
  let at = otherEnd(first, node);
  let via = first;
  way.nodes.push(at);
  while (way.lengthM < lengthM) {
    if (way.edges.length > 50) return null;
    if (sim.ramp.handoffNodes.has(at)) return null;
    let next: Edge | null = null;
    let sharpest = Infinity;
    for (const e of edgesAt(index, at)) {
      if (e.id === via.id || !ok(e) || way.edges.includes(e.id)) continue;
      const turn = turnAt(index, at, via, e);
      if (turn <= MAX_TURN_DEG && turn < sharpest) [next, sharpest] = [e, turn];
    }
    if (next === null) return null;
    way.edges.push(next.id);
    way.lengthM += edgeLength(index, next);
    at = otherEnd(next, at);
    via = next;
    way.nodes.push(at);
  }
  return way;
}

/**
 * The shortest way forward from `start`, having arrived along `arrived`, over edges that pass
 * `edgeOk`, to a node that passes `isGoal`: never back along the edge just travelled, never
 * along an edge twice, never turning more than MAX_TURN_DEG. Dijkstra by length over (node,
 * edge arrived along); ties go to the label queued first, so it's deterministic. null: none.
 */
function forwardWay(index: AirportIndex, start: NodeId, arrived: Edge, edgeOk: (e: Edge) => boolean, isGoal: (n: NodeId) => boolean): Way | null {
  interface Label {
    node: NodeId;
    via: Edge;
    way: Way;
  }
  const queue: Label[] = [{ node: start, via: arrived, way: { nodes: [start], edges: [], lengthM: 0 } }];
  const settled = new Set<string>();
  while (queue.length > 0) {
    const label = queue.reduce((a, b) => (b.way.lengthM < a.way.lengthM ? b : a));
    queue.splice(queue.indexOf(label), 1);
    const key = `${label.node}|${label.via.id}`;
    if (settled.has(key)) continue;
    settled.add(key);
    if (label.node !== start && isGoal(label.node)) return label.way;
    for (const e of edgesAt(index, label.node)) {
      if (e.id === label.via.id || !edgeOk(e) || label.way.edges.includes(e.id)) continue;
      if (turnAt(index, label.node, label.via, e) > MAX_TURN_DEG) continue;
      const to = otherEnd(e, label.node);
      const way = { nodes: [...label.way.nodes, to], edges: [...label.way.edges, e.id], lengthM: label.way.lengthM + edgeLength(index, e) };
      queue.push({ node: to, via: e, way });
    }
  }
  return null;
}

/** How far the direction turns at `node`, arriving along `from` and leaving along `to`: 0–180°. */
function turnAt(index: AirportIndex, node: NodeId, from: Edge, to: Edge): number {
  const a = direction(index, from, node, 'in');
  const b = direction(index, to, node, 'out');
  if (a === null || b === null) return 0;
  return Math.abs((Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]) * 180) / Math.PI);
}

/** The unit direction of `edge` arriving at (`in`) or leaving (`out`) `node`. null: no length there. */
function direction(index: AirportIndex, edge: Edge, node: NodeId, end: 'in' | 'out'): Point | null {
  const line = edgePolyline(index, edge);
  if (edge.to === node) line.reverse(); // now from `node` outward
  // The first vertex away from the node that isn't on it (a zero-length edge has none).
  const p = line[0];
  const q = line.find((v) => p !== undefined && (v[0] !== p[0] || v[1] !== p[1]));
  if (!p || !q) return null;
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const out: Point = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
  return end === 'out' ? out : [-out[0], -out[1]];
}

function edgeOf(index: AirportIndex, id: EdgeId): Edge {
  const edge = index.edges.get(id);
  if (!edge) throw new Error(`no edge ${id}`);
  return edge;
}

// ---------------------------------------------------------------------------------------------
// The ramp's decisions, each tick

/**
 * The ramp's decisions for this tick, on the state the last tick left (and the reservations
 * brought up to date): departures that have boarded ask to push; then waiting aircraft, oldest
 * first, ask the reservations to start.
 */
export function rampDecide(sim: Sim): void {
  const ramp = sim.world.ramp;
  const tick = sim.world.tick;
  // Boarded departures ask to push, as metering releases them (metering.ts, 3B.4), but for those bound
  // where the traffic manager has stopped departures (3B.5): they stay at their gates.
  const due = ramp.aircraft.filter((r) => r.phase === 'at-gate' && r.readyTick !== null && tick >= r.readyTick && !groundStopOf(sim, aircraftOf(sim, r.callsign)));
  for (const r of meterDepartures(sim, due)) [r.phase, r.since] = ['ready', tick];
  for (const r of ramp.aircraft) {
    if (r.phase === 'pushed' && tick >= r.since + PUSH_SETTLE_S * TICK_HZ) startTaxiOut(sim, r);
  }
  callArrivals(sim);
  noteClosedEntrances(sim);
  // Oldest first (a stable sort keeps the record order for ties).
  const waiting = sim.world.ramp.aircraft.filter((r) => r.phase === 'ready' || r.phase === 'called').sort((a, b) => a.since - b.since);
  for (const r of waiting) {
    const ac = aircraftOf(sim, r.callsign);
    if (r.phase === 'ready') startPushback(sim, r, ac);
    else startTaxiIn(sim, r, ac);
  }
}

/**
 * Arrivals at a ramp entrance, handed to ramp: each is assigned a gate, held for it, and waits,
 * still ground's, until it can be taken in. One with no gate free isn't taken: it waits where it
 * is, ground's, with nothing said (the "no gate yet" call is Phase 3). One that's no longer
 * waiting there (the player moved it) gives its gate back.
 */
function callArrivals(sim: Sim): void {
  const ramp = sim.world.ramp;
  ramp.aircraft = ramp.aircraft.filter((r) => {
    if (r.phase !== 'called' || entranceOf(sim, aircraftOf(sim, r.callsign))?.id === r.rampHandoff) return true;
    dropMovement(sim, gateHoldId(r.callsign));
    return false;
  });
  const known = new Set(ramp.aircraft.map((r) => r.callsign));
  const stillWaiting: RampState['waiting'] = [];
  for (const ac of sim.world.aircraft) {
    if (known.has(ac.callsign)) continue;
    const handoff = entranceOf(sim, ac);
    if (handoff === null) continue;
    const gate = assignGate(sim, ac, handoff);
    if (gate === null) {
      // Ramp says so: when it first waits, and again for each new handoff to ramp while it does.
      const asked = ac.advisories.handoff?.tick ?? -1;
      const told = ramp.waiting.find((w) => w.callsign === ac.callsign);
      if (told?.answered !== asked) emit(sim, { type: 'ramp-waiting', tick: sim.world.tick, callsign: ac.callsign, rampHandoff: handoff.id, terminal: terminalOf(sim, ac)?.id ?? null });
      stillWaiting.push({ callsign: ac.callsign, answered: asked });
      continue;
    }
    const blocker = reserveParked(sim, parkedAt(sim, gateHoldId(ac.callsign), gate, ac.type));
    if (blocker !== null) throw new Error(`${ac.callsign}: gate ${gate} was free, but holding it is in the way of ${blocker}`);
    ramp.aircraft.push({ callsign: ac.callsign, phase: 'called', gate, since: sim.world.tick, readyTick: null, rampHandoff: handoff.id, pushTo: null, plan: null, swingInto: null, pushBlocker: null, pilotCruiseMps: null, turnaround: null });
  }
  ramp.waiting = stillWaiting;
}

/**
 * Once a second: each arrival ground has cleared to a ramp entrance (on its way, or there and not
 * yet handed to ramp: a handed-off one gets `ramp-waiting`) whose entrance no longer has a gate it
 * could be given (gatesFor's test) is told so once, `ramp-entrance-closed`, with the entrances
 * that still have one, while it can still be rerouted. Told again only after the entrance had one
 * again, or for a new entrance. Any closing counts: a gate's footprint shutting the way in, or the
 * last gate taken. 3A.11 (playtest A: NC shut on BAW9506 with nothing said).
 */
function noteClosedEntrances(sim: Sim): void {
  if (sim.world.tick % TICK_HZ !== 0) return;
  const ramp = sim.world.ramp;
  const skip = new Set([...ramp.aircraft.map((r) => r.callsign), ...ramp.waiting.map((w) => w.callsign)]);
  const noted: RampState['closedNoted'] = [];
  for (const ac of sim.world.aircraft) {
    if (ac.controller !== 'ground' || ac.role !== 'arrival' || skip.has(ac.callsign)) continue;
    const d = ac.clearance?.path.destination;
    if (d?.kind !== 'ramp') continue;
    // Cleared to an entrance that doesn't serve its terminal: ramp won't take it there at all (entranceOf), a different matter.
    const terminal = terminalOf(sim, ac);
    const handoff = sim.index.airport.rampHandoffs.find((h) => h.id === d.rampHandoff);
    if (!terminal || !handoff || (handoff.terminals !== undefined && !handoff.terminals.includes(terminal.id))) continue;
    if (gatesFor(sim, ac.callsign, d.rampHandoff).length > 0) continue;
    const told = { callsign: ac.callsign, rampHandoff: d.rampHandoff };
    noted.push(told);
    if (ramp.closedNoted.some((n) => n.callsign === told.callsign && n.rampHandoff === told.rampHandoff)) continue;
    const entrances = entrancesFor(sim, ac.callsign);
    const entrance = entrances.find((e) => e.id === d.rampHandoff);
    if (!entrance) throw new Error(`${ac.callsign}: cleared to ramp entrance ${d.rampHandoff}, which doesn't serve its terminal`);
    const others = entrances.filter((e) => e.id !== d.rampHandoff && e.gates.length > 0).map((e) => e.name);
    emit(sim, { type: 'ramp-entrance-closed', tick: sim.world.tick, callsign: ac.callsign, rampHandoff: d.rampHandoff, entrance: entrance.name, terminal: terminal.id, others });
  }
  ramp.closedNoted = noted;
}

/**
 * The ramp entrance `ac` is waiting at for ramp: ground's, handed off to ramp, stopped at the end
 * of a taxi to the entrance. Its own terminal, if known, must be one the entrance serves. null:
 * it isn't.
 */
function entranceOf(sim: Sim, ac: Aircraft): RampHandoff | null {
  if (ac.controller !== 'ground' || ac.motion !== 'taxi' || ac.advisories.handoff?.facility !== 'ramp' || ac.v !== 0) return null;
  const clearance = ac.clearance;
  const destination = clearance?.path.destination;
  if (!clearance || destination?.kind !== 'ramp') return null;
  if (ac.s !== nodeAt(ac.track, clearance.pathOffset + clearance.path.nodes.length - 1)) return null;
  const handoff = sim.index.airport.rampHandoffs.find((h) => h.id === destination.rampHandoff);
  if (!handoff) throw new Error(`${ac.callsign}: at unknown ramp entrance ${destination.rampHandoff}`);
  if (ac.terminal !== null && handoff.terminals !== undefined && !handoff.terminals.includes(ac.terminal)) return null;
  return handoff;
}

/**
 * A free gate for `ac` at its terminal (else the entrance's), that it fits and can leave again,
 * reachable from `handoff` over ramp lanes, whose parked footprint for it is clear of everything
 * held. Among them, those its airline uses (the gate's airlines, or its terminal's), if any; one
 * of those at random (seeded). null: none free.
 */
function assignGate(sim: Sim, ac: Aircraft, handoff: RampHandoff): GateId | null {
  const terminal = terminalOf(sim, ac);
  if (!terminal) return null;
  const place = placeOf(ac.track, ac.s);
  if (place.kind !== 'node' || nodeOf(ac.track, place.i) !== handoff.node) throw new Error(`${ac.callsign}: given a gate away from its entrance ${handoff.id}`);
  const [trail, arrived] = [trailOf(ac, place.i), arrivedEdge(sim, ac)];
  const free = acceptableGates(sim, ac, terminal.id, trail, arrived);
  if (free.length === 0) return null;
  // Preferred: a gate that leaves each arrival ground has cleared to an entrance a gate from it;
  // failing that, any (a refusal would leave `ac` waiting at its entrance, as likely in their way).
  // Untested: KJFK's geometry never reaches the fallback (3A.11: at T8 only 31C shuts NC, and a
  // B738 at NC always has a gate that passes), so it guards other airports' geometry (Q, option 1).
  // Before that, one it can get to past the others waiting at entrances (3B.7): one it can't is a jam.
  const [keepsOpen, getsBy] = [keepsEntrancesOpen(sim, ac, terminal.id), getsByEntrances(sim, ac, handoff, trail, arrived)];
  const pick = (passes: (g: Gate) => boolean) => pickGate(sim, free, terminal.airlines, ac.airline, passes);
  return pick((g) => keepsOpen(g) && getsBy(g)) ?? pick(getsBy) ?? pick(keepsOpen) ?? pick(() => true);
}

/**
 * Whether `ac`'s way in from entrance `handoff` to a gate stays clear of every other arrival stopped
 * at the other entrance ground has cleared it to (on its way there, or there): 3B.7 (the peak
 * soak's seeds 1 and 2, T4). Its body there is in the way of one going past, which then stops in its
 * own way in, and neither moves: the reservations can't grant either.
 */
function getsByEntrances(sim: Sim, ac: Aircraft, handoff: RampHandoff, trail: { nodes: NodeId[]; edges: EdgeId[] }, arrived: Edge): (g: Gate) => boolean {
  const stopped: ParkedSpec[] = [];
  for (const other of sim.world.aircraft) {
    if (other === ac || other.controller !== 'ground' || other.role !== 'arrival') continue;
    const d = other.clearance?.path.destination;
    if (!other.clearance || d?.kind !== 'ramp' || d.rampHandoff === handoff.id) continue;
    const end = other.clearance.pathOffset + other.clearance.path.nodes.length - 1;
    const from = placeOf(other.track, Math.max(0, nodeAt(other.track, end) - other.lengthM)).i;
    const { nodes, edges } = other.track;
    stopped.push({ id: `${other.callsign} entrance`, nodes: nodes.slice(from, end + 1), edges: edges.slice(from, end), s: nodeAt(other.track, end) - nodeAt(other.track, from), lengthM: other.lengthM, wingspanM: other.wingspanM });
  }
  if (stopped.length === 0) return () => true;
  return (g) => {
    const spec = wayInSpec(sim, ac, trail, arrived, g.id, ac.cruiseMps);
    return spec !== null && !stopped.some((p) => parkedBlocksWay(sim, p, spec));
  };
}

/**
 * Whether `ac` (of `terminal`), parked at a gate, leaves each other arrival that ground has
 * cleared to an entrance serving `terminal` (on its way, or waiting there; not yet ramp's) a gate
 * from that entrance: of the gates it could be given from there now (gatesFor's test, from the
 * entrance's stub) other than this one, at least one whose way in `ac` parked here doesn't block.
 * One whose only gate is this one isn't protected: that's a gate taken, and it waits for another,
 * as any arrival does. 3A.11 (playtest A, seed 123): ramp gave AAL1067 31C after BAW9506 was
 * cleared to NC; a B738 parked at 31C shuts NC to every gate a B789 fits, and BAW9506 couldn't
 * turn around. The ramp's own arrivals taxiing in are protected in acceptableGates.
 */
function keepsEntrancesOpen(sim: Sim, ac: Aircraft, terminal: TerminalId): (g: Gate) => boolean {
  const taken = new Set(sim.world.ramp.aircraft.map((r) => r.callsign));
  const bound: { key: string; ways: { gate: GateId; spec: MovementSpec }[] }[] = [];
  for (const other of sim.world.aircraft) {
    if (other === ac || other.controller !== 'ground' || taken.has(other.callsign)) continue;
    const d = other.clearance?.path.destination;
    if (d?.kind !== 'ramp') continue;
    const handoff = sim.index.airport.rampHandoffs.find((h) => h.id === d.rampHandoff);
    if (!handoff) throw new Error(`${other.callsign}: cleared to unknown ramp entrance ${d.rampHandoff}`);
    if (handoff.terminals !== undefined && !handoff.terminals.includes(terminal)) continue;
    const otherTerminal = terminalOf(sim, other);
    if (!otherTerminal) continue;
    for (const stub of edgesAt(sim.index, handoff.node)) {
      if (stub.kind !== 'taxiway') continue;
      const trail = { nodes: [otherEnd(stub, handoff.node), handoff.node], edges: [stub.id] };
      const ways = acceptableGates(sim, other, otherTerminal.id, trail, stub).flatMap((g) => {
        // At the ramp's taxi speed (taxiLookahead caps any pilot's there), so it's geometry: cacheable.
        const spec = wayInSpec(sim, other, trail, stub, g.id, Infinity);
        return spec === null ? [] : [{ gate: g.id, spec }];
      });
      if (ways.length > 0) bound.push({ key: `${handoff.id}|${stub.id}|${other.type}`, ways });
    }
  }
  if (bound.length === 0) return () => true;
  return (g) =>
    bound.every(({ key, ways }) => {
      const others = ways.filter((w) => w.gate !== g.id);
      return others.length === 0 || others.some((w) => !wayInBlocked(sim, `${key}|${w.gate}|${g.id}|${ac.type}`, () => parkedBlocksWay(sim, parkedAt(sim, `${ac.callsign} parked`, g.id, ac.type), w.spec)));
    });
}

/** `blocked()` (parkedBlocksWay for a way in from an entrance's stub), cached by `key`: entrance, stub, type, gate, parked gate, parked type. The geometry never changes. */
function wayInBlocked(sim: Sim, key: string, blocked: () => boolean): boolean {
  const cached = sim.ramp.waysInBlocked.get(key);
  if (cached !== undefined) return cached;
  const answer = blocked();
  sim.ramp.waysInBlocked.set(key, answer);
  return answer;
}

/** `ac`'s way in to `gateId` along `trail` (arrived along `arrived`), as a movement that stays: null if there's none. */
function wayInSpec(sim: Sim, ac: Aircraft, trail: { nodes: NodeId[]; edges: EdgeId[] }, arrived: Edge, gateId: GateId, cruiseMps: number): MovementSpec | null {
  const wayIn = wayInTrack(sim, trail, arrived, gateId);
  if (wayIn === null) return null;
  const leg: Leg = { nodes: wayIn.track.nodes, edges: wayIn.track.edges, from: wayIn.s, to: wayIn.track.lengthM, seeAndAvoid: true, lookaheadM: taxiLookahead(cruiseMps) };
  return { id: ac.callsign, lengthM: ac.lengthM, wingspanM: ac.wingspanM, legs: [leg], stays: true };
}

/** The terminal an arrival is for: its own, else the ramp its clearance goes to. */
function terminalOf(sim: Sim, ac: Aircraft) {
  const destination = ac.clearance?.path.destination;
  const terminalId = ac.terminal ?? (destination?.kind === 'ramp' ? destination.terminal : null);
  return sim.index.airport.terminals.find((t) => t.id === terminalId);
}

/** The edges holding an aircraft's body, up to the node its nose is on (track index `i`). */
function trailOf(ac: Aircraft, i: number): { nodes: NodeId[]; edges: EdgeId[] } {
  const t0 = Math.min(placeOf(ac.track, Math.max(0, ac.s - ac.lengthM)).i, i);
  return { nodes: ac.track.nodes.slice(t0, i + 1), edges: ac.track.edges.slice(t0, i) };
}

/**
 * The gates `ac` could be given at `terminal`, coming in with its body along `trail` (which ends
 * at the entrance, arrived along `arrived`): free, it fits and can leave again, reachable over ramp
 * lanes, its way in clear of everything parked for good (it could never get past that; seed 666,
 * EVA1126) and of everything that will be: an arrival still taxiing in has no gate hold and isn't
 * parked yet, but its parked footprint (parkedBlocksWay) would shut the way in once it is (1.14,
 * soak seed 9: CPA6089 was given a gate, then CPA5278 parked at the next one and ramp took it
 * back, leaving it stuck at the entrance); its parked footprint clear, and, parked there, it
 * leaves every occupied gate a way out (keepsWaysOut). The ramp's own test, for assignGate and
 * gatesFor. (`called` arrivals count through their gate hold.)
 */
function acceptableGates(sim: Sim, ac: Aircraft, terminal: TerminalId, trail: { nodes: NodeId[]; edges: EdgeId[] }, arrived: Edge): Gate[] {
  return sim.index.airport.gates.filter((g) => acceptableGate(sim, ac, terminal, trail, arrived, g));
}

/** acceptableGates' test of one gate. */
function acceptableGate(sim: Sim, ac: Aircraft, terminal: TerminalId, trail: { nodes: NodeId[]; edges: EdgeId[] }, arrived: Edge, g: Gate): boolean {
  if (g.terminal !== terminal || gateOccupant(sim, g.id) !== null || 'unable' in departurePlansFor(sim, g.id, ac.type)) return false;
  const spec = wayInSpec(sim, ac, trail, arrived, g.id, ac.cruiseMps);
  if (spec === null) return false;
  if (parkedInTheWay(sim, spec, [gateHoldId(ac.callsign)]) !== null) return false;
  if (parkedConflict(sim, parkedAt(sim, gateHoldId(ac.callsign), g.id, ac.type)) !== null) return false;
  for (const r of sim.world.ramp.aircraft) {
    if (r.phase !== 'taxi-in' || r.callsign === ac.callsign) continue;
    if (parkedBlocksWay(sim, parkedAt(sim, `${r.callsign} parked`, r.gate, aircraftOf(sim, r.callsign).type), spec)) return false;
  }
  return keepsWaysOut(sim, g.id, ac.type);
}

/**
 * Whether a `type` parked at `gateId` leaves every gate whose aircraft will push back under power
 * (willPushBack) at least one way out: a pushback plan, not swinging into `gateId`, whose push and
 * taxi-out it isn't in the way of (reservations' parkedBlocksWay). Others aren't protected: an
 * empty gate (an arrival later assigned to one whose way in this blocks is refused by the way-in
 * test above), or one whose aircraft will be towed (Q, 2026-11-20: only those that will push back). Q, 2026-11-19 (1.14 soak seed 1: a B77W parked at g974788090 held
 * T8's TA way out shut for the B77Ws at g1011515857 and g1011515859 until it was towed). Cached
 * by gate, type and plan: the geometry never changes.
 */
function keepsWaysOut(sim: Sim, gateId: GateId, type: AircraftTypeCode): boolean {
  for (const r of sim.world.ramp.aircraft) {
    if (r.gate === gateId || !willPushBack(sim, r)) continue;
    const other = aircraftOf(sim, r.callsign);
    const plans = departurePlansFor(sim, r.gate, other.type);
    if ('unable' in plans) continue;
    const open = plans.some((p, i) => p.swing !== gateId && !planBlockedByParked(sim, r.gate, other.type, i, gateId, type));
    if (!open) return false;
  }
  return true;
}

/**
 * Whether plan `i` of a `type` departing `gate` (its push and taxi-out) is blocked by a
 * `parkedType` parked at `parkedGate` (reservations' parkedBlocksWay). Both ways round use it:
 * keepsWaysOut (a gate being given away, against the ways out of the aircraft already there) and
 * choosePlan (a departure's own ways out, against what's parked). Cached by gate, type, plan,
 * parked gate and parked type: the geometry never changes. The taxi-out's lookahead is at the ramp's
 * taxi speed (RAMP_TAXI_KT), not the pilot's: a pilot's is 20 kt ± 10%, always faster, so that's
 * what the ramp uses anyway; only an aircraft given a taxiSpeedKt under 10 kt would differ.
 */
function planBlockedByParked(sim: Sim, gate: GateId, type: AircraftTypeCode, i: number, parkedGate: GateId, parkedType: AircraftTypeCode): boolean {
  const key = `${gate}|${type}|${i}|${parkedGate}|${parkedType}`;
  const cached = sim.ramp.waysOutBlocked.get(key);
  if (cached !== undefined) return cached;
  const { plan, push, out } = departureTracks(sim, gate, type, i);
  const legs: Leg[] = [
    { nodes: push.nodes, edges: push.edges, from: push.lengthM, to: plan.pushTo, seeAndAvoid: false, lookaheadM: PUSH_LOOKAHEAD_M },
    { nodes: out.nodes, edges: out.edges, from: plan.pushTo, to: out.lengthM, seeAndAvoid: true, lookaheadM: taxiLookahead(Infinity) },
  ];
  const { lengthM, wingspanM } = AIRCRAFT_TYPES[type];
  const blocked = parkedBlocksWay(sim, parkedAt(sim, `${parkedGate} parked`, parkedGate, parkedType), { id: `${gate} departing`, lengthM, wingspanM, legs, stays: false });
  sim.ramp.waysOutBlocked.set(key, blocked);
  return blocked;
}

/**
 * Whether the aircraft holding `r`'s gate will leave it under power, so needs a way out: a
 * departure at its gate (boarding or ready), a parked arrival whose turnaround is to depart, or an
 * arrival on its way to the gate while turnarounds of its size can depart (it hasn't drawn one yet). Not a
 * towed arrival, nor one parked for good (added parked, or with turnarounds off).
 */
function willPushBack(sim: Sim, r: RampAircraft): boolean {
  switch (r.phase) {
    case 'at-gate':
    case 'ready':
      return true;
    case 'parked':
      return r.turnaround?.then === 'depart';
    case 'called':
    case 'taxi-in': {
      // No turnaround drawn yet: whether its size can depart again (3A.18: a widebody's share is its own).
      const t = sim.ramp.turnaround;
      if (t === null) return false;
      return (aircraftOf(sim, r.callsign).wingspanM >= WIDEBODY_SPAN_M ? t.widebodyDepartShare : t.departShare) > 0;
    }
    default:
      return false;
  }
}

/**
 * The gates the ramp could give arrival `callsign` now, from any ramp entrance serving its
 * terminal (Q, 2026-11-16: "any entrance serving the terminal is fine"), or only from
 * `rampHandoff` if given (1.14: T8's S reaches no B77W stand, though NC does), by the ramp's own
 * test (acceptableGates); or, once it has one, that gate. Sorted. Empty for a departure, or with
 * no terminal.
 */
export function gatesFor(sim: Sim, callsign: string, rampHandoff?: RampHandoffId): GateId[] {
  const ac = aircraftOf(sim, callsign);
  if (ac.role !== 'arrival') return [];
  const own = sim.world.ramp.aircraft.find((r) => r.callsign === callsign);
  if (own) return [own.gate];
  const terminal = terminalOf(sim, ac);
  if (!terminal) return [];
  const found = new Set<GateId>();
  for (const { handoff, trail, stub } of waysIn(sim, terminal.id)) {
    if (rampHandoff !== undefined && handoff.id !== rampHandoff) continue;
    for (const g of acceptableGates(sim, ac, terminal.id, trail, stub)) found.add(g.id);
  }
  return [...found].sort();
}

/** The ways into each ramp entrance serving `terminal`: from the taxiway side, along the entrance's stub. */
function waysIn(sim: Sim, terminal: TerminalId): { handoff: RampHandoff; trail: { nodes: NodeId[]; edges: EdgeId[] }; stub: Edge }[] {
  return sim.index.airport.rampHandoffs
    .filter((h) => h.terminals === undefined || h.terminals.includes(terminal))
    .flatMap((h) =>
      edgesAt(sim.index, h.node)
        .filter((stub) => stub.kind === 'taxiway')
        .map((stub) => ({ handoff: h, trail: { nodes: [otherEnd(stub, h.node), h.node], edges: [stub.id] }, stub })),
    );
}

/**
 * Whether ramp could give arrival `callsign` a gate now, at any entrance serving its terminal: what
 * `entrancesFor` says, without listing the gates. It stops at the first it finds, so it's cheap to
 * ask of every arrival each second or so (delay.ts, the strips), where the full lists are not.
 * null where there's nothing to ask: a departure, an arrival ramp has already given one, or one
 * with no terminal or no entrance to it.
 */
export function gateOpenFor(sim: Sim, callsign: string): boolean | null {
  const ac = aircraftOf(sim, callsign);
  if (ac.role !== 'arrival' || sim.world.ramp.aircraft.some((r) => r.callsign === callsign)) return null;
  const terminal = terminalOf(sim, ac);
  if (!terminal) return null;
  const ways = waysIn(sim, terminal.id);
  if (ways.length === 0) return null;
  return ways.some(({ trail, stub }) => sim.index.airport.gates.some((g) => acceptableGate(sim, ac, terminal.id, trail, stub, g)));
}

/** A ramp entrance an arrival could be routed to, and the gates it could be given from there. */
export interface EntranceView {
  id: RampHandoffId;
  name: string;
  /** By the ramp's own test (`gatesFor` from this entrance); empty: none for it now. */
  gates: GateId[];
}

/**
 * Each ramp entrance serving arrival `callsign`'s terminal, in the airport's order, with the
 * gates it could be given from there now (playtest P.7; Q, 2026-11-23: "i should know this before
 * i start routing the aircraft over; maybe highlight entrances for possible gates"). Empty for a
 * departure, with no terminal, or once ramp has taken it (a gate assigned).
 */
export function entrancesFor(sim: Sim, callsign: string): EntranceView[] {
  const ac = aircraftOf(sim, callsign);
  if (ac.role !== 'arrival') return [];
  if (sim.world.ramp.aircraft.some((r) => r.callsign === callsign)) return [];
  const terminal = terminalOf(sim, ac);
  if (!terminal) return [];
  return sim.index.airport.rampHandoffs
    .filter((h) => h.terminals === undefined || h.terminals.includes(terminal.id))
    .map((h) => ({ id: h.id, name: h.name, gates: gatesFor(sim, callsign, h.id) }));
}

/** The edge `ac` arrived along at the node its nose is on. Throws if it's mid-edge or has no heading. */
function arrivedEdge(sim: Sim, ac: Aircraft): Edge {
  const place = placeOf(ac.track, ac.s);
  const id = place.kind === 'node' ? ac.track.edges[place.i - 1] : undefined;
  if (id === undefined) throw new Error(`${ac.callsign}: not stopped on a node it arrived at along an edge`);
  return edgeOf(sim.index, id);
}

/**
 * The way from ramp entrance node `from`, having arrived along `arrived`, to gate `gateId`: over
 * open ramp lanes, into no stand but its own. Cached. null: none.
 */
function arrivalWay(sim: Sim, from: NodeId, arrived: Edge, gateId: GateId): Way | null {
  const key = `${from}|${arrived.id}|${gateId}`;
  const cached = sim.ramp.arrivalWays.get(key);
  if (cached !== undefined) return cached;
  const stand = usableStand(sim, gateId);
  const own = new Set(stand.edges);
  const ok = (e: Edge) => e.kind === 'rampLane' && !e.closed && (own.has(e.id) || !sim.ramp.standEdges.has(e.id));
  const way = forwardWay(sim.index, from, arrived, ok, (n) => n === stand.gate.node);
  sim.ramp.arrivalWays.set(key, way);
  return way;
}

/**
 * A waiting arrival's track in: its trail (the edge holding its tail) up to the entrance, then the
 * way to its gate; and where its nose is on it. Worked out once per wait: while it waits it
 * doesn't move, and a new wait is a new record.
 */
function wayInFor(sim: Sim, r: RampAircraft, ac: Aircraft): { track: Track; s: number } {
  const cached = sim.ramp.waysIn.get(r);
  if (cached) return cached;
  const place = placeOf(ac.track, ac.s);
  if (place.kind !== 'node') throw new Error(`${ac.callsign}: waiting at a ramp entrance, but not on a node`);
  const wayIn = wayInTrack(sim, trailOf(ac, place.i), arrivedEdge(sim, ac), r.gate);
  if (wayIn === null) throw new Error(`${ac.callsign}: assigned gate ${r.gate} with no way to it`);
  sim.ramp.waysIn.set(r, wayIn);
  return wayIn;
}

/** A way in to `gateId`: `trail` (ending at the entrance, arrived along `arrived`), then on to the gate; the nose at the entrance. null: no way. */
function wayInTrack(sim: Sim, trail: { nodes: NodeId[]; edges: EdgeId[] }, arrived: Edge, gateId: GateId): { track: Track; s: number } | null {
  const from = trail.nodes.at(-1);
  if (from === undefined) throw new Error('an empty trail');
  const way = arrivalWay(sim, from, arrived, gateId);
  if (way === null) return null;
  const track = buildTrack(sim.index, [...trail.nodes, ...way.nodes.slice(1)], [...trail.edges, ...way.edges]);
  return { track, s: nodeAt(track, trail.nodes.length - 1) };
}

/**
 * Takes the arrival in, if the reservations admit it with enough granted at once to get its
 * whole body off the entrance: then it's ramp's, taxiing to its gate (movement.ts moves it).
 */
function startTaxiIn(sim: Sim, r: RampAircraft, ac: Aircraft): void {
  const { track, s } = wayInFor(sim, r, ac);
  const leg: Leg = { nodes: track.nodes, edges: track.edges, from: s, to: track.lengthM, seeAndAvoid: true, lookaheadM: taxiLookahead(ac.cruiseMps) };
  const spec = { id: ac.callsign, lengthM: ac.lengthM, wingspanM: ac.wingspanM, legs: [leg], stays: true };
  // Its own gate hold gives way to the movement that ends there.
  dropMovement(sim, gateHoldId(r.callsign));
  if (admit(sim, spec, Math.min(ac.lengthM, track.lengthM - s)) !== null) {
    // Something has since parked for good across its way in: it would wait forever. It gives the
    // gate back (its hold stays dropped) and is given another (or none) next time (callArrivals).
    if (parkedInTheWay(sim, spec, [gateHoldId(r.callsign)]) !== null) {
      sim.world.ramp.aircraft = sim.world.ramp.aircraft.filter((x) => x !== r);
      sim.ramp.waysIn.delete(r);
      return;
    }
    const blocker = reserveParked(sim, parkedAt(sim, gateHoldId(r.callsign), r.gate, ac.type));
    if (blocker !== null) throw new Error(`${ac.callsign}: its gate hold at ${r.gate} came back in the way of ${blocker}`);
    return;
  }
  Object.assign(r, { phase: 'taxi-in', since: sim.world.tick, pilotCruiseMps: ac.cruiseMps });
  Object.assign(ac, {
    controller: 'ramp',
    track,
    s,
    clearance: null,
    crossings: [],
    holdPosition: false,
    refusedTaxi: null,
    status: 'taxiing',
    blockedBy: null,
    cruiseMps: Math.min(ac.cruiseMps, RAMP_TAXI_KT * KNOT_MPS),
  });
  const rampHandoff = r.rampHandoff;
  if (rampHandoff === null) throw new Error(`${ac.callsign}: taken in at no ramp entrance`);
  emit(sim, { type: 'ramp-accepted', tick: sim.world.tick, callsign: ac.callsign, rampHandoff, gate: r.gate });
}

/**
 * A departure asking to push starts if the reservations admit its pushback and taxi-out, and it
 * isn't leaving by an entrance a ground arrival is cleared to (`arrivalBound`): then it takes
 * another of its plans that doesn't, if one's stand to swing into is free, or waits at the gate.
 */
function startPushback(sim: Sim, r: RampAircraft, ac: Aircraft): void {
  if (r.plan === null) throw new Error(`${ac.callsign}: asking to push with no plan`);
  const plans = departurePlansFor(sim, r.gate, ac.type);
  if ('unable' in plans) throw new Error(`${ac.callsign}: asking to push from ${r.gate}: ${plans.unable}`);
  // A plan it may take instead of its own: its swing stand free (or already its claim), its entrance not arrival-bound.
  const takeable = (p: DeparturePlan) => !arrivalBound(sim, p.rampHandoff) && (p.swing === null || p.swing === r.swingInto || gateOccupant(sim, p.swing) === null);
  if (arrivalBound(sim, plans[r.plan]?.rampHandoff ?? null)) {
    const other = plans.findIndex(takeable);
    if (other < 0) return;
    Object.assign(r, { plan: other, swingInto: plans[other]?.swing ?? null });
  }
  if (r.plan === null) throw new Error(`${ac.callsign}: no plan`);
  // Arrivals taxiing in, taken in no later than this one was ready, go first (the header's "Priority").
  const yieldTo = sim.world.ramp.aircraft.filter((a) => a.phase === 'taxi-in' && a.since <= r.since).map((a) => a.callsign);
  let blocker = admitPush(sim, r, ac, r.plan, yieldTo);
  // Something parked in its way won't move soon: another plan whose way is clear, if it has one (3A.19).
  if (blocker !== null && staysPut(sim, blocker)) {
    const other = plans.findIndex((p, i) => i !== r.plan && takeable(p) && admitPush(sim, r, ac, i, yieldTo) === null);
    if (other >= 0) {
      Object.assign(r, { plan: other, swingInto: plans[other]?.swing ?? null });
      blocker = null;
    }
  }
  r.pushBlocker = blocker === null ? null : blocker.replace(/ gate$/, '');
  if (blocker !== null) return;
  const { plan, push } = departureTracks(sim, r.gate, ac.type, r.plan);
  Object.assign(r, { phase: 'pushback', since: sim.world.tick, pushTo: plan.pushTo, rampHandoff: plan.rampHandoff });
  Object.assign(ac, { track: copyTrack(push), s: push.lengthM, v: 0, status: 'pushing-back' });
  emit(sim, { type: 'pushback', tick: sim.world.tick, callsign: ac.callsign, gate: r.gate });
}

/** Asks the reservations to start `r`'s push and taxi-out by plan `i` (admit): null if admitted (and reserved), else the blocker's id. */
function admitPush(sim: Sim, r: RampAircraft, ac: Aircraft, i: number, yieldTo: readonly string[]): string | null {
  const { plan, push, out } = departureTracks(sim, r.gate, ac.type, i);
  const legs: Leg[] = [
    { nodes: push.nodes, edges: push.edges, from: push.lengthM, to: plan.pushTo, seeAndAvoid: false, lookaheadM: PUSH_LOOKAHEAD_M },
    { nodes: out.nodes, edges: out.edges, from: plan.pushTo, to: out.lengthM, seeAndAvoid: true, lookaheadM: taxiLookahead(ac.cruiseMps) },
  ];
  return admit(sim, { id: ac.callsign, lengthM: ac.lengthM, wingspanM: ac.wingspanM, legs, stays: false }, 0, yieldTo);
}

/** Whether reservation `id` is something parked (an aircraft at its gate, or a gate held for one): done, and staying. */
function staysPut(sim: Sim, id: string): boolean {
  const m = sim.world.reservations.movements.find((x) => x.id === id);
  return m !== undefined && m.done && m.stays;
}

/**
 * Whether a ground arrival is cleared to ramp entrance `handoff` (its clearance ends there): on
 * its way, or waiting there to be taken in. A departure leaving by it would meet that arrival
 * on the entrance's stub, and neither can back out (1.14, C3 seed 1 at T5's F, a "both"
 * entrance; any entrance, since every one takes both: Q, 1.13b).
 */
function arrivalBound(sim: Sim, handoff: RampHandoffId | null): boolean {
  if (handoff === null) return false;
  return sim.world.aircraft.some((a) => {
    const d = a.controller === 'ground' ? a.clearance?.path.destination : undefined;
    return d?.kind === 'ramp' && d.rampHandoff === handoff;
  });
}

/** A departure plan's tracks. Cached; don't change them. */
export function departureTracks(sim: Sim, gate: GateId, type: AircraftTypeCode, i: number): { plan: DeparturePlan; push: Track; out: Track } {
  const key = `${gate}|${type}|${i}`;
  const cached = sim.ramp.departureTracks.get(key);
  if (cached) return cached;
  const plans = departurePlansFor(sim, gate, type);
  const plan = 'unable' in plans ? undefined : plans[i];
  if (!plan) throw new Error(`a ${type} at ${gate}: no plan ${i}`);
  const tracks = { plan, push: buildTrack(sim.index, plan.push.nodes, plan.push.edges), out: buildTrack(sim.index, plan.out.nodes, plan.out.edges) };
  sim.ramp.departureTracks.set(key, tracks);
  return tracks;
}

/** A track of its own, so the state never shares the cache's. */
function copyTrack(track: Track): Track {
  return {
    nodes: [...track.nodes],
    edges: [...track.edges],
    nodeAt: [...track.nodeAt],
    points: track.points.map(([x, y]) => [x, y]),
    pointAt: [...track.pointAt],
    bends: track.bends.map((b) => ({ ...b })),
    lengthM: track.lengthM,
  };
}

/** The tug's gone: it taxis forward from the push point to the ramp edge (movement.ts moves it). */
function startTaxiOut(sim: Sim, r: RampAircraft): void {
  const ac = aircraftOf(sim, r.callsign);
  if (r.plan === null) throw new Error(`${ac.callsign}: taxiing out with no plan`);
  const { plan, out } = departureTracks(sim, r.gate, ac.type, r.plan);
  // The taxi-out track shares the push track up to the push point, so the nose keeps its place.
  setLeg(sim, ac.callsign, 1);
  Object.assign(r, { phase: 'taxi-out', since: sim.world.tick, pushTo: null, pilotCruiseMps: ac.cruiseMps });
  Object.assign(ac, { track: copyTrack(out), s: plan.pushTo, v: 0, motion: 'taxi', status: 'taxiing', cruiseMps: Math.min(ac.cruiseMps, RAMP_TAXI_KT * KNOT_MPS) });
}

// ---------------------------------------------------------------------------------------------
// Turnarounds

/** When a just-parked arrival's turnaround is due, and what it does then, from the turnarounds' generator. null: they're off. */
function drawTurnaround(sim: Sim, ac: Aircraft): RampAircraft['turnaround'] {
  const t = sim.ramp.turnaround;
  if (t === null) return null;
  const rng = sim.world.ramp.turnarounds.rng;
  const wide = ac.wingspanM >= WIDEBODY_SPAN_M;
  const atGateS = drawGateTimeS(rng, wide ? t.widebodyS : t.narrowbodyS, t.shape);
  const then = nextFloat(rng) < (wide ? t.widebodyDepartShare : t.departShare) ? 'depart' : 'tow';
  return { tick: sim.world.tick + Math.round(atGateS * TICK_HZ), then };
}

/** How a turnaround's time at the gate is drawn: evenly across its span, or toward its shorter end (`drawGateTimeS`). */
export type GateTimeShape = 'even' | 'short';

/**
 * The short curve (Q, 3A.18: "a normal distribution focused on the shorter end" at busy and peak):
 * a normal centred this far into the span, with this spread, redrawn when outside it. Mine.
 */
const SHORT_CENTRE = 1 / 4;
const SHORT_SPREAD = 1 / 5;

/** A time at the gate in `span`, seconds, drawn from `rng` evenly or on the short curve. */
export function drawGateTimeS(rng: Rng, span: readonly [min: number, max: number], shape: GateTimeShape): number {
  const [lo, hi] = span;
  if (shape === 'even' || hi === lo) return nextInRange(rng, lo, hi);
  const [mean, sd] = [lo + (hi - lo) * SHORT_CENTRE, (hi - lo) * SHORT_SPREAD];
  for (;;) {
    // Box–Muller: 1 − u keeps the logarithm finite.
    const z = Math.sqrt(-2 * Math.log(1 - nextFloat(rng))) * Math.cos(2 * Math.PI * nextFloat(rng));
    const s = mean + sd * z;
    if (s >= lo && s <= hi) return s;
  }
}

/** The mean of `drawGateTimeS` over `span`, seconds: the middle, or the cut-off normal's mean. */
export function gateTimeMeanS(span: readonly [min: number, max: number], shape: GateTimeShape): number {
  const [lo, hi] = span;
  if (shape === 'even' || hi === lo) return (lo + hi) / 2;
  const [mean, sd] = [lo + (hi - lo) * SHORT_CENTRE, (hi - lo) * SHORT_SPREAD];
  const [a, b] = [(lo - mean) / sd, (hi - mean) / sd];
  const pdf = (x: number) => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
  return mean + (sd * (pdf(a) - pdf(b))) / (normalCdf(b) - normalCdf(a));
}

/** The standard normal's distribution function (Abramowitz and Stegun 7.1.26, error under 1.5e-7). */
function normalCdf(x: number): number {
  const t = 1 / (1 + 0.3275911 * (Math.abs(x) / Math.SQRT2));
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-(x * x) / 2);
  return x >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}

/**
 * A warm-start aircraft's turnaround (the header's "Warm start"): what's left of its time at the
 * gate, as in steady operation, and what it does then. Caught partway, an aircraft's whole time at
 * the gate is length-biased (a long stay is more likely to be under way at a given moment): drawn
 * with density ∝ T on [min, max]. Its time left is then uniform over that: r = v·T.
 */
export function warmTurnaroundDraw(rng: Rng, span: readonly [min: number, max: number], departShare: number, shape: GateTimeShape = 'even'): { remainingS: number; then: 'depart' | 'tow' } {
  const [lo, hi] = span;
  // Length-biased: evenly, in closed form; on the curve, a draw kept with chance T / max.
  let totalS = shape === 'even' ? Math.sqrt(lo * lo + nextFloat(rng) * (hi * hi - lo * lo)) : drawGateTimeS(rng, span, shape);
  while (shape !== 'even' && nextFloat(rng) * hi > totalS) totalS = drawGateTimeS(rng, span, shape);
  const remainingS = nextFloat(rng) * totalS;
  const then = nextFloat(rng) < departShare ? 'depart' : 'tow';
  return { remainingS, then };
}

/**
 * Where a warm-start flight parks, and its turnaround (the header's "Warm start"), for sim.ts to
 * add it there (addAircraft, as an arrival) and then start the turnaround (startWarmTurnaround).
 * Its turnaround is drawn first, from the turnarounds' generator, so the gate is chosen knowing
 * whether it will push back. The gate: free, at its terminal, one the type can leave, its parked
 * footprint clear, leaving every aircraft that will push back a way out (keepsWaysOut), and, if
 * this one will, a way out of its own now (choosePlan); by pickGate (its airline's, best fit).
 * The ramp's own tests for an arrival's gate (acceptableGates) but the way in: it's already
 * there. null: no gate free for it. Throws if turnarounds are off, or for an unknown type or
 * terminal.
 */
export function warmStartAt(sim: Sim, flight: WarmStartFlight): { gate: GateId; turnaround: { tick: number; then: 'depart' | 'tow' } } | null {
  const t = sim.ramp.turnaround;
  if (t === null) throw new Error(`warm start needs turnarounds (RampOptions.turnaround isn't false)`);
  if (!isAircraftType(flight.type)) throw new Error(`warm start: unknown aircraft type "${flight.type}"`);
  const type = flight.type;
  const terminal = sim.index.airport.terminals.find((x) => x.id === flight.terminal);
  if (!terminal) throw new Error(`warm start: no terminal ${flight.terminal}`);
  const wide = AIRCRAFT_TYPES[type].wingspanM >= WIDEBODY_SPAN_M;
  const { remainingS, then } = warmTurnaroundDraw(sim.world.ramp.turnarounds.rng, wide ? t.widebodyS : t.narrowbodyS, wide ? t.widebodyDepartShare : t.departShare, t.shape);
  const free = sim.index.airport.gates.filter(
    (g) =>
      g.terminal === terminal.id &&
      gateOccupant(sim, g.id) === null &&
      !('unable' in departurePlansFor(sim, g.id, type)) &&
      parkedConflict(sim, parkedAt(sim, 'warm start', g.id, type)) === null &&
      keepsWaysOut(sim, g.id, type),
  );
  // Its own way out, if it will push back: asked lazily (pickGate), it's the costly test.
  const gate = pickGate(sim, free, terminal.airlines, flight.airline, (g) => then === 'tow' || choosePlan(sim, g.id, type) !== null);
  if (gate === null) return null;
  return { gate, turnaround: { tick: sim.world.tick + Math.round(remainingS * TICK_HZ), then } };
}

/** Starts a warm-start aircraft's turnaround (warmStartAt), just added parked at its gate. */
export function startWarmTurnaround(sim: Sim, callsign: string, turnaround: { tick: number; then: 'depart' | 'tow' }): void {
  const r = sim.world.ramp.aircraft.find((x) => x.callsign === callsign);
  if (!r || r.phase !== 'parked') throw new Error(`${callsign}: not parked at a gate, so no warm-start turnaround`);
  r.turnaround = turnaround;
}

/** A turnaround due now, for sim.ts to carry out (it adds and removes aircraft). */
export type TurnaroundDue =
  | { kind: 'tow'; callsign: string; gate: GateId }
  | { kind: 'depart'; callsign: string; gate: GateId; newCallsign: string; type: AircraftTypeCode; airline: string | null; destination: string | null };

/**
 * The parked arrivals whose turnaround is due this tick, oldest record first: each to be towed
 * (removed), or to leave the sim as an arrival and be added back at its gate as the departure
 * `newCallsign`. One due to depart waits, parked, while it couldn't push back now: the stand its
 * pushback swings into is taken (choosePlan). Its new callsign is drawn when it goes.
 */
export function rampTurnarounds(sim: Sim): TurnaroundDue[] {
  const t = sim.ramp.turnaround;
  if (t === null) return [];
  const due: TurnaroundDue[] = [];
  for (const r of sim.world.ramp.aircraft) {
    if (r.phase !== 'parked' || r.turnaround === null || sim.world.tick < r.turnaround.tick) continue;
    if (r.turnaround.then === 'tow') {
      due.push({ kind: 'tow', callsign: r.callsign, gate: r.gate });
      continue;
    }
    const ac = aircraftOf(sim, r.callsign);
    if (choosePlan(sim, r.gate, ac.type) === null) continue;
    // Its own reservation is left out of this check (the same id): as a departure it holds the same footprint.
    const blocker = parkedConflict(sim, parkedAt(sim, r.callsign, r.gate, ac.type));
    if (blocker !== null) throw new Error(`${r.callsign}: parked at ${r.gate}, but parking there again is in the way of ${blocker}`);
    const turned = sim.world.ramp.turnarounds;
    const inbound = { callsign: r.callsign, type: ac.type, airline: ac.airline, gate: r.gate };
    const newCallsign = t.callsign(turned.turned, inbound);
    const destination = t.destination(turned.turned, inbound);
    turned.turned += 1;
    due.push({ kind: 'depart', callsign: r.callsign, gate: r.gate, newCallsign, type: ac.type, airline: ac.airline, destination });
  }
  return due;
}

// ---------------------------------------------------------------------------------------------
// Moving the ramp's aircraft

/**
 * Moves the aircraft the ramp moves itself (motion 'controller'): pushbacks, as far as their
 * reservation goes. Then, after movement.ts has moved the ones taxiing, hands departures stopped
 * at the ramp edge to ground, and parks arrivals at their gates.
 */
export function rampMove(sim: Sim): void {
  const ramp = sim.world.ramp;
  for (const r of [...ramp.aircraft]) {
    if (r.phase === 'taxi-out' || r.phase === 'taxi-in') {
      const ac = aircraftOf(sim, r.callsign);
      if (ac.v !== 0 || ac.s !== ac.track.lengthM || !holdsEnd(sim, ac.callsign)) continue;
      if (r.phase === 'taxi-out') checkIn(sim, r, ac);
      else park(sim, r, ac);
    }
    if (r.phase !== 'pushback') continue;
    const ac = aircraftOf(sim, r.callsign);
    const pushTo = r.pushTo;
    if (pushTo === null) throw new Error(`${ac.callsign}: pushing back with nowhere to stop`);
    const stopAt = Math.max(pushTo, reservedStop(sim, ac)?.at ?? pushTo);
    const vMax = Math.min(PUSH_SPEED_MPS, safeSpeed(ac.s - stopAt, 0, PUSH_DECEL_MPS2));
    let v = Math.min(ac.v + PUSH_ACCEL_MPS2 * TICK_S, vMax);
    v = Math.max(v, ac.v - PUSH_DECEL_MPS2 * TICK_S, 0);
    let s = ac.s - v * TICK_S;
    if (s <= stopAt + STOP_SNAP_M && v <= PUSH_DECEL_MPS2 * TICK_S) [s, v] = [stopAt, 0];
    [ac.s, ac.v] = [Math.max(s, stopAt), v];
    if (ac.s === pushTo && ac.v === 0) [r.phase, r.since] = ['pushed', sim.world.tick];
  }
}

/** At its gate: parked, holding the gate for good. "Arrived at gate" is the arrival's scoring point. */
function park(sim: Sim, r: RampAircraft, ac: Aircraft): void {
  finishMovement(sim, ac.callsign);
  Object.assign(ac, { motion: 'controller', status: 'parked', cruiseMps: r.pilotCruiseMps ?? ac.cruiseMps, blockedBy: null });
  Object.assign(r, { phase: 'parked', since: sim.world.tick, pilotCruiseMps: null, turnaround: drawTurnaround(sim, ac) });
  emit(sim, { type: 'arrived-at-gate', tick: sim.world.tick, callsign: ac.callsign, gate: r.gate });
}

/** At the ramp edge: the pilot calls ground. It's ground's, and off the ramp's books (its reservation lets go once it's clear). */
function checkIn(sim: Sim, r: RampAircraft, ac: Aircraft): void {
  const handoff = sim.index.airport.rampHandoffs.find((h) => h.id === r.rampHandoff);
  if (!handoff) throw new Error(`${ac.callsign}: checking in at unknown ramp edge ${r.rampHandoff}`);
  finishMovement(sim, ac.callsign);
  Object.assign(ac, { controller: 'ground', status: 'idle', cruiseMps: r.pilotCruiseMps ?? ac.cruiseMps, blockedBy: null });
  sim.world.ramp.aircraft = sim.world.ramp.aircraft.filter((x) => x !== r);
  // What the player told it (C9) over the current letter (atis.ts), which a pilot may have missed (mistakes.ts). None without ATIS.
  const current = sim.world.atis?.letter ?? null;
  const atis = ac.advisories.atis?.letter ?? (current === null ? null : reportedLetter(sim, current));
  // An old one of the pilot's own, for the player to catch (3C.3); what the player told it isn't the pilot's mistake.
  if (ac.advisories.atis === null && current !== null && atis !== null && atis !== current) ac.mistakes.push({ kind: 'atis', said: current, heard: atis });
  const releases = sim.ramp.releases;
  if (releases !== null && ac.role === 'departure') {
    const tick = drawRelease(sim.world.ramp.releaseRng, releases.share, sim.world.tick, expectedTaxiOutS(sim, handoff.node), releases.lateS);
    // Not over one the traffic manager gave it on the ramp (3B.5). Drawn either way, so later draws don't move.
    if (ac.release === null && tick !== null) ac.release = { tick };
  }
  emit(sim, { type: 'check-in', tick: sim.world.tick, callsign: ac.callsign, rampHandoff: handoff.id, taxilane: handoff.name, atis, release: ac.release });
}

function nodeOf(track: Track, i: number): NodeId {
  const node = track.nodes[i];
  if (node === undefined) throw new Error(`track node ${i} is out of range`);
  return node;
}

function aircraftOf(sim: Sim, callsign: string): Aircraft {
  const ac = sim.world.aircraft.find((a) => a.callsign === callsign);
  if (!ac) throw new Error(`ramp: no aircraft ${callsign}`);
  return ac;
}
