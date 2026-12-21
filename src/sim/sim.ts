// The simulation core's public API (PLAN 1.9): create a sim on an airport with a seed, add
// aircraft, apply commands, step fixed ticks (as many as wanted, faster than real time), read
// state, drain events. Headless and deterministic: no clock, no timers, and all randomness
// from the seeded RNG (PRD §8.2, §9.3).
//
//   const sim = createSim(indexAirport(airport), { seed: 1 });
//   addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
//   applyCommand(sim, command);            // a Command from commands.ts, e.g. via parseTerse
//   step(sim, 600);                        // one simulated minute at TICK_HZ = 10
//   getAircraft(sim, 'DAL4').status;       // 'taxiing'
//   drainEvents(sim);                      // what happened since the last drain
//
// The simulated tower (tower.ts, PLAN 1.10) runs the airport's runway configuration. Arrivals
// come from streams in the options or from addAircraft on final:
//   createSim(index, { seed: 1, arrivals: [{ runwayEnd: '31L', perHour: 15, flight: (n) => ({ callsign: `AAL${n + 1}`, type: 'A321' }) }] });
//   addAircraft(sim, { callsign: 'UAE202', type: 'A388', at: { kind: 'final', runwayEnd: '31R', distanceM: 9000 } });
//
// The simulated ramp (ramp.ts, PLAN 1.11) owns the gates and ramp lanes. Departures come from
// streams in the options or from addAircraft at a gate; they push back and call ground at the
// ramp edge (`check-in`). Arrivals handed to ramp at a ramp entrance go to a gate (`arrived-at-gate`):
//   createSim(index, { seed: 1, departures: [{ perHour: 12, flight: (n) => ({ callsign: `JBU${n + 1}`, type: 'A320', terminal: 'T1' }) }] });
//   addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'gate', gate: 'T1-1' } });
//   getGate(sim, 'T1-1').occupant;         // 'DAL4'
// An arrival the ramp has parked turns around after a while (ramp.ts, "Turnarounds"): it leaves
// again as a new departure from its gate (`turnaround`, with the new callsign), or is towed to a
// hangar and removed (`towed-to-hangar`). `turnaround: false` in the options turns that off.
//
// Rule checks and score (rules.ts, score.ts, PLAN 1.12) run every tick. A collision ends the
// session; a gridlock is logged and the session runs on (3A.8). The counters are plain data for
// the live display and the end report:
//   getSession(sim);                       // { state: 'running' }, or { state: 'ended', tick, cause }
//   getScore(sim).combined.peakPerHour;    // the best 15 minutes, per hour
//   getUnauthorizedCrossings(sim);         // [{ tick, callsign, holdShort, runways }]
//   getGridlocks(sim);                     // [{ tick, aircraft, sinceTick, origin }]
//   getTows(sim);                          // [{ tick, callsign }]: tugs the player called (tow.ts)

import { edgePolyline, otherEnd, type AirportIndex } from '../airport/graph.ts';
import type { EdgeId, GateId, NodeId, Point, RunwayEndDesignator, TerminalId } from '../airport/types.ts';
import { AIRCRAFT_TYPES, isAircraftType } from './aircraft-types.ts';
import type { Taxi } from './commands.ts';
import { bodyAxisOf } from './footprint.ts';
import { atisAdvance, initialAtis } from './atis.ts';
import { initialMistakes } from './mistakes.ts';
import { hashOf } from './hash.ts';
import { KNOT_MPS, moveTaxiing, PILOT_SPEED_SPREAD, TAXI_SPEED_KT, updateRunways } from './movement.ts';
import { APPROACH_SPEED_MPS, designators, dropAircraft, FINAL_SPAWN_M, finalOfArrival, initialTowerState, placeOnFinal, recallable, towerDecide, towerMove, towerSetup, towerSpawns, type TowerOptions } from './tower.ts';
import { departureDemand, METER_PER_END, meterCapacity, type OutPerEnd } from './metering.ts';
import { groundStopOf, initialTrafficManager, trafficManagerDecide, type TrafficManagerOptions } from './traffic-manager.ts';
import { dropTow, towDecide, towMove } from './tow.ts';
import { adoptAtGate, gateOccupant, initialRampState, placeAtGate, rampDecide, rampDrop, rampMove, rampSetup, rampSpawns, rampTurnarounds, startWarmTurnaround, WARM_FULL_MISSES, warmStartAt, type RampOptions, type WarmStart } from './ramp.ts';
import { checkRules, initialRulesState } from './rules.ts';
import { initialScore, recordScore, scoreView, type ScoreView } from './score.ts';
import { dropMovement, initialReservations, updateReservations } from './reservations.ts';
import { checkStillHolding } from './still-holding.ts';
import { trackStopped, waitingOf } from './waiting.ts';
import { accountDelays, dropDelay } from './delay.ts';
import { occupancyOf } from './traffic.ts';
import { runwayAreas, runwaysOccupied } from './occupancy.ts';
import { createRng, nextInRange } from './rng.ts';
import type { RoutePath, RouteStart } from './route.ts';
import { buildTrack, placeOf, pointOf, type Track } from './track.ts';
import type { MissedWindows } from './release.ts';
import { emit, type Advisories, type Aircraft, type AircraftDelay, type AircraftStatus, type Controller, type CrossingClearance, type GateHold, type Gridlock, type LateLaunch, type MissedRelease, type Role, type Session, type Sim, type SimEvent, type UnauthorizedCrossing, type UncaughtMistake } from './world.ts';

export { AIRCRAFT_TYPES, type AircraftTypeCode } from './aircraft-types.ts';
export { applyCommand } from './apply.ts';
import { routeStartOf as trackRouteStart } from './apply.ts';
export { footprintOf, footprintsOverlap, polygonsOverlap } from './footprint.ts';
export { GRIDLOCK_S } from './rules.ts';
export { PEAK_WINDOW_S, type Rates, type ScoreView } from './score.ts';
export { TICK_HZ, TICK_S } from './movement.ts';
export { canDepartFrom, entrancesFor, gateOpenFor, gatesFor, type EntranceView } from './ramp.ts';
export { needsOf, needsPlayer, type Need, type NeedReason } from './delay.ts';
export { waitingOf, type Waiting, type WaitReason } from './waiting.ts';
export { occupiedSegments, trackAhead } from './paths.ts';
export type { DepartureHold } from './world.ts';
export type { DepartureFlight, DepartureStream, RampOptions, TurnaroundInbound, TurnaroundOptions, WarmStart, WarmStartFlight, WarmStartTerminal } from './ramp.ts';
export type { ArrivalFlight, ArrivalStream, TowerOptions } from './tower.ts';
export type { Advisories, AircraftDelay, AircraftStatus, Controller, CrossingClearance, DelayCause, Gridlock, Motion, Role, RuleOrigin, RuleParty, Session, SessionEndCause, Sim, SimEvent, UnauthorizedCrossing, UncaughtMistake } from './world.ts';

export interface SimOptions extends TowerOptions, RampOptions {
  /** Seeds the RNG. The same seed and the same commands give the same session. */
  seed: number;
  /** Ground stops and new release times (traffic-manager.ts, 3B.5). Default none. */
  trafficManager?: TrafficManagerOptions;
  /** Hand off with nothing said (`autoHandoff`, 3B.9): a setup choice. Default off. */
  autoHandoffs?: boolean;
  /** What a missed release window costs (release.ts, 3B.11): a dev switch. Default strict. */
  missedWindows?: MissedWindows;
  /** Departures out for each departing end before ramp holds the rest at their gates (metering.ts): a dev switch (playtest-2026-12-20 4). Default METER_PER_END. */
  outPerEnd?: OutPerEnd;
  /** The chance, 0 to 1, that a pilot gets a taxi or the ATIS letter wrong (mistakes.ts, 3C.2). Default 0: never. */
  mistakes?: number;
  /** The ATIS letter (atis.ts, 3C.1). Default on; off: none, and check-ins carry none. The game has it only with pilots' mistakes (Q, 3C.2). */
  atis?: boolean;
}

/**
 * A new sim. The tower (tower.ts) runs the configuration in `options` (default: the airport's
 * default), and spawns the arrival streams in it (default: none). Throws for an unknown
 * configuration, or a stream for a runway end that takes no arrivals or none it can land on.
 */
export function createSim(index: AirportIndex, options: SimOptions): Sim {
  const areas = runwayAreas(index);
  const tower = towerSetup(index, areas, options);
  const ramp = rampSetup(index, options);
  const world = {
    tick: 0,
    rng: createRng(options.seed),
    aircraft: [],
    tower: initialTowerState(tower),
    ramp: initialRampState(ramp, options.seed),
    session: { state: 'running' } as const,
    rules: initialRulesState(),
    score: initialScore(),
    reservations: initialReservations(),
    tows: [],
    trafficManager: initialTrafficManager(options.trafficManager ?? null, options.seed),
    atis: options.atis === false ? null : initialAtis(options.seed),
    mistakes: initialMistakes(options.mistakes ?? 0, options.seed),
  };
  const sim: Sim = { index, world, events: [], runwayAreas: areas, tower, ramp, trafficManager: options.trafficManager ?? null, autoHandoffs: options.autoHandoffs ?? false, missedWindows: options.missedWindows ?? 'strict', outPerEnd: options.outPerEnd ?? METER_PER_END, mistakes: options.mistakes ?? 0 };
  if (options.warmStart) warmStart(sim, options.warmStart);
  return sim;
}

/**
 * Parks the warm start's aircraft (ramp.ts, "Warm start"), at tick 0, each partway through its
 * turnaround: per terminal, its candidates in order, each with no gate free passed over, until
 * `count` are parked, or WARM_FULL_MISSES in a row find none (the terminal is full: a
 * `warm-start-short` event says how many it parked).
 */
function warmStart(sim: Sim, warm: WarmStart): void {
  let k = 0;
  for (const { terminal, count, candidate } of warm.terminals) {
    let parked = 0;
    let misses = 0;
    for (let m = 0; parked < count; m++) {
      const flight = { ...candidate(m), terminal };
      const at = warmStartAt(sim, flight);
      if (at === null) {
        misses += 1;
        if (misses < WARM_FULL_MISSES) continue;
        emit(sim, { type: 'warm-start-short', tick: sim.world.tick, callsign: null, terminal, wanted: count, parked });
        break;
      }
      misses = 0;
      const callsign = warm.callsign(k, flight);
      k += 1;
      addAircraft(sim, { callsign, type: flight.type, airline: flight.airline, role: 'arrival', at: { kind: 'gate', gate: at.gate } });
      startWarmTurnaround(sim, callsign, at.turnaround);
      parked += 1;
    }
  }
}

/** Where a new aircraft appears. */
export type SpawnPosition =
  /**
   * Stopped at `node`, nose on it, having arrived along `arrivedVia` (its body lies along that
   * edge). null: no heading, e.g. parked on a pad spot; its body is then just the node.
   */
  | { kind: 'node'; node: NodeId; arrivedVia: EdgeId | null }
  /** On `edge`, heading away from `from`, nose `distanceM` along it. */
  | { kind: 'edge'; edge: EdgeId; from: NodeId; distanceM: number }
  /**
   * On final for `runwayEnd`, `distanceM` before its landing threshold, at the approach speed
   * (tower.ts). An arrival under tower: its role defaults to 'arrival', and `controller` and
   * `speedMps` can't be given. Throws if the runway end takes no arrivals in the configuration.
   */
  | { kind: 'final'; runwayEnd: RunwayEndDesignator; distanceM: number }
  /**
   * Parked at `gate`, nose on the gate node, under ramp (ramp.ts). A departure (the default
   * role) boards, then asks to push; an arrival stays parked. Its terminal defaults to the
   * gate's. `controller` and `speedMps` can't be given. Throws if the gate is taken or can't
   * take this type.
   */
  | { kind: 'gate'; gate: GateId };

export interface AircraftSpec {
  callsign: string;
  /** An ICAO type designator in AIRCRAFT_TYPES. */
  type: string;
  at: SpawnPosition;
  /** Its terminal, for a taxi to "the ramp". Default null. */
  terminal?: TerminalId | null;
  /** Default 'departure'. */
  role?: Role;
  /** ICAO airline designator, e.g. "DAL", for "the company hangar". Default null. */
  airline?: string | null;
  /** A departure's destination, a city code ("ATL"). Default null. */
  destination?: string | null;
  /**
   * Default 'ground' ('tower' on final, 'ramp' at a gate). 'ramp' aircraft take no player
   * transmissions; one added anywhere but a gate stays where it's put (ramp.ts has no plan for
   * it). Tower takes ground aircraft only by handoff.
   */
  controller?: 'ground' | 'ramp';
  /** Initial speed, m/s. Default 0. */
  speedMps?: number;
  /**
   * This pilot's straight-line taxi speed. Default: TAXI_SPEED_KT ± PILOT_SPEED_SPREAD, from the
   * RNG. The RNG is drawn either way, so setting one aircraft's speed doesn't shift the others'.
   */
  taxiSpeedKt?: number;
}

/**
 * Adds an aircraft. Throws for a duplicate callsign, an unknown type, or a position that isn't
 * on the airport: those are the caller's bugs.
 */
export function addAircraft(sim: Sim, spec: AircraftSpec): void {
  if (sim.world.aircraft.some((a) => a.callsign === spec.callsign)) throw new Error(`aircraft ${spec.callsign} already exists`);
  if (!isAircraftType(spec.type)) throw new Error(`${spec.callsign}: unknown aircraft type "${spec.type}"`);
  const { lengthM, wingspanM } = AIRCRAFT_TYPES[spec.type];
  const onFinal = spec.at.kind === 'final';
  if (onFinal && (spec.controller !== undefined || spec.speedMps !== undefined)) {
    throw new Error(`${spec.callsign}: an arrival on final is tower's, at the approach speed; don't give controller or speedMps`);
  }
  const atGate = spec.at.kind === 'gate' ? placeAtGate(sim, spec.callsign, spec.at.gate, spec.type, spec.role ?? 'departure') : null;
  if (atGate && (spec.controller !== undefined || spec.speedMps !== undefined)) {
    throw new Error(`${spec.callsign}: an aircraft at a gate is ramp's, parked; don't give controller or speedMps`);
  }
  if (atGate && spec.terminal != null && spec.terminal !== atGate.terminal) {
    throw new Error(`${spec.callsign}: gate ${spec.at.kind === 'gate' ? spec.at.gate : ''} is at ${atGate.terminal}, not ${spec.terminal}`);
  }
  const { track, s } =
    spec.at.kind === 'final' ? placeOnFinal(sim, spec.callsign, spec.at.runwayEnd, spec.at.distanceM, lengthM) : (atGate ?? spawnTrack(sim.index, spec));
  const factor = nextInRange(sim.world.rng, 1 - PILOT_SPEED_SPREAD, 1 + PILOT_SPEED_SPREAD);
  const cruiseKt = spec.taxiSpeedKt ?? TAXI_SPEED_KT * factor;
  const advisories: Advisories = {
    handoff: null,
    atis: null,
    groundStop: null,
    releaseTime: null,
    holdForRelease: false,
    expectDelayMinutes: null,
  };
  const aircraft: Aircraft = {
    callsign: spec.callsign,
    type: spec.type,
    lengthM,
    wingspanM,
    role: spec.role ?? (onFinal ? 'arrival' : 'departure'),
    airline: spec.airline ?? null,
    destination: spec.destination ?? null,
    release: null,
    controller: onFinal ? 'tower' : atGate ? 'ramp' : (spec.controller ?? 'ground'),
    // The ramp moves its own; one with no gate stays where it was put.
    motion: onFinal || atGate || spec.controller === 'ramp' ? 'controller' : 'taxi',
    airborne: onFinal,
    terminal: atGate?.terminal ?? spec.terminal ?? null,
    cruiseMps: cruiseKt * KNOT_MPS,
    track,
    s,
    v: onFinal ? APPROACH_SPEED_MPS : (spec.speedMps ?? 0),
    clearance: null,
    crossings: [],
    holdPosition: false,
    refusedTaxi: null,
    misheard: null,
    mistakes: [],
    status: onFinal ? 'on-final' : atGate ? 'parked' : 'idle',
    blockedBy: null,
    runways: [],
    advisories,
    awaitingHandoffSince: null,
    stoppedSince: null,
  };
  aircraft.runways = runwaysOccupied(sim.runwayAreas, aircraft);
  sim.world.aircraft.push(aircraft);
  if (spec.at.kind === 'gate') adoptAtGate(sim, spec.callsign, spec.at.gate, aircraft.role);
}

function spawnTrack(index: AirportIndex, spec: AircraftSpec): { track: Track; s: number } {
  const at = spec.at;
  if (at.kind === 'final' || at.kind === 'gate') throw new Error(`spawnTrack: a ${at.kind} position is placed by its controller`);
  const edgeOf = (id: EdgeId) => {
    const edge = index.edges.get(id);
    if (!edge) throw new Error(`${spec.callsign}: unknown edge "${id}"`);
    return edge;
  };
  if (at.kind === 'node') {
    if (!index.nodes.has(at.node)) throw new Error(`${spec.callsign}: unknown node "${at.node}"`);
    if (at.arrivedVia === null) return { track: buildTrack(index, [at.node], []), s: 0 };
    const edge = edgeOf(at.arrivedVia);
    const track = buildTrack(index, [otherEnd(edge, at.node), at.node], [edge.id]);
    return { track, s: track.lengthM };
  }
  const edge = edgeOf(at.edge);
  const track = buildTrack(index, [at.from, otherEnd(edge, at.from)], [edge.id]);
  if (!(at.distanceM >= 0 && at.distanceM <= track.lengthM)) {
    throw new Error(`${spec.callsign}: distance ${at.distanceM} is off edge "${edge.id}" (0–${track.lengthM} m)`);
  }
  return { track, s: at.distanceM };
}

/**
 * Advances `ticks` fixed ticks (default 1). After the session has ended (`getSession`), the sim
 * still advances: aircraft keep moving and events keep coming, but the rules and the score no
 * longer count anything, so what they hold is the session as it ended. A caller that wants the
 * session over (the browser app) stops stepping.
 */
export function step(sim: Sim, ticks = 1): void {
  if (!Number.isInteger(ticks) || ticks < 0) throw new Error(`step: ticks must be a whole number ≥ 0, got ${ticks}`);
  for (let i = 0; i < ticks; i++) advance(sim);
}

/**
 * Removes an aircraft from the sim, and everything tower and ramp hold about it (a test's or a
 * later task's sink, e.g. an arrival the ramp has parked): its gate is free. Throws if there's none.
 */
export function removeAircraft(sim: Sim, callsign: string): void {
  if (!sim.world.aircraft.some((a) => a.callsign === callsign)) throw new Error(`no aircraft ${callsign}`);
  dropAircraft(sim, callsign);
  rampDrop(sim, callsign);
  dropMovement(sim, callsign);
  dropTow(sim, callsign);
  dropDelay(sim, callsign);
}

/**
 * One tick, in this order (world.ts, "Controllers"):
 * 1. The tick count goes up. Events of this tick carry the new count.
 * 2. The controllers decide, on the state as the last tick left it: the tower's arrival streams
 *    spawn, then the tower decides (towerDecide); the reservations give back what movements have
 *    left and grant them more ahead (updateReservations); parked arrivals due to turn around do
 *    (rampTurnarounds: towed and removed, or removed and added back as a departure); the ramp's
 *    departure streams spawn at gates, then the ramp decides (rampDecide).
 * 3. Every body's place is taken (traffic.ts): the start of this tick's movement.
 * 4. Aircraft that taxi move (movement.ts), each planning from those places. That includes the
 *    ramp's on ramp lanes.
 * 5. Aircraft a controller moves itself are moved by it, from the same places: tower's (towerMove,
 *    which removes the departures that have left), then the ramp's pushbacks (rampMove, which also
 *    hands departures to ground at the ramp edge and parks arrivals at their gates).
 * 6. Each aircraft's runway areas are updated (crossed-runway events). Then each aircraft
 *    waiting at its departure hold with no handoff to tower is timed, and calls after 30 s
 *    (still-holding.ts): an event only.
 * 7. While the session is running: the tick's scoring points are counted (score.ts), then the
 *    rules (rules.ts) check the state the tick left, with the events it emitted. A lift-off or
 *    a gate arrival in the tick a collision ends the session still counts.
 */
function advance(sim: Sim): void {
  const firstEvent = sim.events.length;
  sim.world.tick += 1;
  for (const flight of towerSpawns(sim)) {
    const { runwayEnd, callsign, type, airline, terminal } = flight;
    addAircraft(sim, { callsign, type, airline: airline ?? null, terminal: terminal ?? null, at: { kind: 'final', runwayEnd, distanceM: FINAL_SPAWN_M } });
  }
  trafficManagerDecide(sim);
  atisAdvance(sim);
  if (sim.autoHandoffs) autoHandoff(sim);
  towerDecide(sim);
  updateReservations(sim);
  for (const due of rampTurnarounds(sim)) {
    removeAircraft(sim, due.callsign);
    if (due.kind === 'tow') {
      emit(sim, { type: 'towed-to-hangar', tick: sim.world.tick, callsign: due.callsign, gate: due.gate });
      continue;
    }
    addAircraft(sim, { callsign: due.newCallsign, type: due.type, airline: due.airline, destination: due.destination, role: 'departure', at: { kind: 'gate', gate: due.gate } });
    emit(sim, { type: 'turnaround', tick: sim.world.tick, callsign: due.callsign, gate: due.gate, newCallsign: due.newCallsign });
  }
  for (const { callsign, type, airline, destination, gate } of rampSpawns(sim)) addAircraft(sim, { callsign, type, airline: airline ?? null, destination: destination ?? null, at: { kind: 'gate', gate } });
  rampDecide(sim);
  towDecide(sim);
  const occupancy = occupancyOf(sim);
  moveTaxiing(sim, occupancy);
  towerMove(sim, occupancy);
  rampMove(sim);
  towMove(sim);
  updateRunways(sim);
  checkStillHolding(sim);
  trackStopped(sim);
  if (sim.world.session.state === 'running') accountDelays(sim);
  const events = sim.events.slice(firstEvent);
  if (sim.world.session.state === 'running') recordScore(sim.world.score, events);
  checkRules(sim, events);
}

/**
 * Automatic handoffs (3B.9; Q, playtest B: "it should happen automatically when things are in the
 * right place"): each of ground's aircraft stopped where tower or ramp would take it if handed off
 * (waiting.ts: its departure hold, its ramp entrance) is handed off, with nothing said, as if the
 * player had just said "monitor". Before the controllers decide, so they take it this tick.
 */
function autoHandoff(sim: Sim): void {
  for (const ac of sim.world.aircraft) {
    if (ac.controller !== 'ground') continue;
    const w = waitingOf(sim, ac.callsign);
    if (w?.kind === 'handoff') ac.advisories.handoff = { mode: 'monitor', facility: w.facility, frequency: null, tick: sim.world.tick };
  }
}

/**
 * A fingerprint of the whole simulation state (the world: tick, RNG, every aircraft, tower and
 * ramp, the session, the rules' records and the score), for determinism checks. Events and the
 * airport aren't state, so they're not in it.
 */
export function stateHash(sim: Sim): string {
  return hashOf(sim.world);
}

/** A gate, and the aircraft holding it: parked there, pushing from it, or an arrival assigned to it. */
export interface GateView {
  id: GateId;
  terminal: TerminalId;
  occupant: string | null;
}

/** The gate `id`. Throws if there's none. */
export function getGate(sim: Sim, id: GateId): GateView {
  const gate = sim.index.airport.gates.find((g) => g.id === id);
  if (!gate) throw new Error(`no gate ${id}`);
  return { id, terminal: gate.terminal, occupant: gateOccupant(sim, id) };
}

/**
 * Whether the session is running, or how and when it ended (rules.ts): plain data, the sim's own
 * object, so don't change it.
 */
export function getSession(sim: Sim): Readonly<Session> {
  return sim.world.session;
}

/**
 * The counters (score.ts): totals, average and peak rates, for departures, arrivals and both. As
 * of now while the session runs; once it has ended, as of the tick it ended.
 */
/** The score as of now, or as of the session's end; the averages since `fromTick` (default the start). */
export function getScore(sim: Sim, fromTick = 0): ScoreView {
  const session = sim.world.session;
  return scoreView(sim.world.score, session.state === 'ended' ? session.tick : sim.world.tick, fromTick);
}

/** Every unauthorized runway crossing so far, oldest first (rules.ts). The sim's own records: don't change them. */
export function getUnauthorizedCrossings(sim: Sim): readonly Readonly<UnauthorizedCrossing>[] {
  return sim.world.rules.unauthorizedCrossings;
}

/** Every gridlock logged so far, oldest first (rules.ts). The sim's own records: don't change them. */
export function getGridlocks(sim: Sim): readonly Readonly<Gridlock>[] {
  return sim.world.rules.gridlocks;
}

/** Every tug the player has called, oldest first (tow.ts, 3A.8). The sim's own records: don't change them. */
export function getTows(sim: Sim): readonly Readonly<{ tick: number; callsign: string }>[] {
  return sim.world.rules.tows;
}

/** Every pilot mistake the player didn't catch, in the order counted (mistakes.ts, 3C.3). The sim's own records: don't change them. */
export function getUncaughtMistakes(sim: Sim): readonly Readonly<UncaughtMistake>[] {
  return sim.world.rules.uncaughtMistakes;
}

/**
 * Ramp's metering at a glance (metering.ts, 3A.15): the departures out of their gates and not yet
 * airborne, the number metering lets be out, and whether ramp is holding departures at their gates now.
 */
export function gateMetering(sim: Sim): { out: number; limit: number; holding: boolean } {
  return { out: departureDemand(sim).length, limit: meterCapacity(sim), holding: sim.world.ramp.metering !== null };
}

/** Every metering gate hold, oldest first (metering.ts, 3B.4). The sim's own records: don't change them. */
export function getGateHolds(sim: Sim): readonly Readonly<GateHold>[] {
  return sim.world.rules.gateHolds;
}

/** Every launch inside the grace past a release window's close (`late` mode, 3B.11), oldest first. The sim's own records: don't change them. */
export function getLateLaunches(sim: Sim): readonly Readonly<LateLaunch>[] {
  return sim.world.rules.lateLaunches;
}

/** Every missed release window, oldest first (release.ts, 3B.2). The sim's own records: don't change them. */
export function getMissedReleases(sim: Sim): readonly Readonly<MissedRelease>[] {
  return sim.world.rules.missedReleases;
}

/** Each aircraft's delay so far, the player's and the system's (delay.ts, 3B.6). The sim's own records: don't change them. */
export function getDelays(sim: Sim): readonly Readonly<AircraftDelay>[] {
  return sim.world.rules.delays;
}

/** Takes every event since the last drain, oldest first. */
export function drainEvents(sim: Sim): SimEvent[] {
  return sim.events.splice(0);
}

/** Where an aircraft's nose is on the graph. */
export type Location =
  /** Exactly at `node`, arrived along `arrivedVia` (null: no heading). */
  | { kind: 'node'; node: NodeId; arrivedVia: EdgeId | null }
  /** Inside `edge`, moving from `from` to `to`, `distanceM` from `from`. */
  | { kind: 'edge'; edge: EdgeId; from: NodeId; to: NodeId; distanceM: number };

/**
 * A picture of one aircraft at the moment it's taken, for tests, the renderer and the later
 * tasks. The clearance's taxi, start and path are the sim's own objects: don't change them.
 */
export interface AircraftView {
  callsign: string;
  type: string;
  lengthM: number;
  wingspanM: number;
  role: Role;
  airline: string | null;
  /** A departure's destination, a city code ("ATL"). null: none given. */
  destination: string | null;
  /** A departure's release time (release.ts), drawn at check-in. null: none. */
  release: { tick: number } | null;
  /** Held by a ground stop for its destination (traffic-manager.ts, 3B.5). */
  groundStopped: boolean;
  /** It couldn't go now whatever the player did: a release not open yet, a ground stop, no gate (delay.ts, 3B.6). As of the last second. */
  cantGo: boolean;
  /** Its terminal: a departure's, or the one an arrival is bound for. null: none known. */
  terminal: TerminalId | null;
  controller: Controller;
  /** Tower's, waiting at the front of its line: a taxi from ground takes it back (tower.ts `recallable`, 3B.3). */
  recallable: boolean;
  /** On final or after takeoff (world.ts). */
  airborne: boolean;
  /**
   * On final (status 'on-final'): the runway end, and how far it is from the landing threshold.
   * null otherwise.
   */
  final: { runwayEnd: RunwayEndDesignator; distanceM: number } | null;
  status: AircraftStatus;
  speedMps: number;
  /** Before the runway's end on final, off the graph: the runway end's node, with no heading. */
  location: Location;
  /** The nose, in the airport's local frame. */
  nose: Point;
  /** The track's direction at the nose, degrees clockwise from north. null: no heading (parked on a node with no edge). */
  headingDeg: number | null;
  /**
   * The body's heading: along its axis from the main gear to the nose (footprint.ts
   * `bodyAxisOf`), which the footprint lies along and the map draws along. The same as
   * `headingDeg` on a straight; between the legs' headings through a bend. null with it.
   */
  bodyHeadingDeg: number | null;
  /**
   * The taxi clearance and its path. `distanceM`: how far the nose is along the path from
   * its first node; negative while still on the edge it was on when the clearance came.
   */
  clearance: { taxi: Taxi; start: RouteStart; path: RoutePath; distanceM: number } | null;
  crossings: CrossingClearance[];
  holdPosition: boolean;
  blockedBy: string | null;
  advisories: Advisories;
}

/** The aircraft with `callsign`. Throws if there's none. */
/**
 * Where a new clearance for `callsign` would start now: the node its nose is at, or the node
 * ahead if it's mid-edge, with the edge it arrived along (apply.ts's own `routeStartOf`, which
 * every clearance uses). For drawing a route from where the aircraft is (3A.2).
 *
 * @throws Error for a callsign that isn't in the sim.
 */
export function routeStartOf(sim: Sim, callsign: string): RouteStart {
  const ac = sim.world.aircraft.find((a) => a.callsign === callsign);
  if (!ac) throw new Error(`no aircraft ${callsign}`);
  return trackRouteStart(ac).start;
}

export function getAircraft(sim: Sim, callsign: string): AircraftView {
  const ac = sim.world.aircraft.find((a) => a.callsign === callsign);
  if (!ac) throw new Error(`no aircraft ${callsign}`);
  return view(sim, ac);
}

/** The player's exit priorities for tower (P.19), per runway end, in the order first set. A copy. */
export function exitPriorities(sim: Sim): { runwayEnd: string; exits: string[] }[] {
  return sim.world.tower.exitPriorities.map((p) => ({ runwayEnd: p.runwayEnd, exits: [...p.exits] }));
}

/** A crossing the player asked tower for (`crossingRequests`): asked, held by tower (with why), or approved and not yet used. */
export interface CrossingRequestView {
  callsign: string;
  /** As tower says them (the end in use, else the first end). Empty for a request tower will answer "unable". */
  runways: string[];
  state: 'requested' | 'held' | 'approved';
  /** Tower's reason while held; null otherwise. */
  reason: string | null;
}

/**
 * Tower's open crossing requests, then its approvals not yet used (3A.6: the strips and the status
 * bar), each in the order tower keeps them. Read only.
 */
export function crossingRequests(sim: Sim): CrossingRequestView[] {
  const tower = sim.world.tower;
  const requests = tower.requests.map((r): CrossingRequestView => ({
    callsign: r.callsign,
    runways: 'unable' in r.target ? [] : designators(sim, r.target.runways),
    state: r.held ? 'held' : 'requested',
    reason: r.held ? r.reason : null,
  }));
  const approvals = tower.approvals
    .filter((a) => !a.entered)
    .map((a): CrossingRequestView => ({ callsign: a.callsign, runways: designators(sim, a.runways), state: 'approved', reason: null }));
  return [...requests, ...approvals];
}

/** A committed arrival's way out, for the map (`committedExits`). */
export interface CommittedExitView {
  callsign: string;
  runwayEnd: string;
  /** The exit's spoken name; null for an unnamed exit. */
  exitName: string | null;
  /** The recorded way out (exit-guards.ts), each edge as a polyline. */
  lines: Point[][];
  /** The junction it ends at; null at a dead end. */
  junction: Point | null;
  /** Where tower will stop its nose, while tower still moves it; null after. */
  stop: Point | null;
}

/**
 * Every committed arrival's way out (Q, 2026-11-21: "a way for the player to see which exits are
 * going to be used by an incoming arrival"): from tower's commit, about 20 s before touchdown,
 * until the arrival has left it. Keeping it clear is the player's job; nothing holds traffic for
 * it (exit-guards.ts). In commit order.
 */
export function committedExits(sim: Sim): CommittedExitView[] {
  return sim.world.tower.exitGuards.map((guard) => {
    // Tower's own entry for it, while tower still moves it (it's dropped on the call to ground).
    const arrival = sim.world.tower.arrivals.find((a) => a.callsign === guard.callsign);
    const ac = sim.world.aircraft.find((a) => a.callsign === guard.callsign);
    if (!ac) throw new Error(`committed exit for ${guard.callsign}, which is gone`);
    const lines = guard.edges.map((id) => {
      const edge = sim.index.edges.get(id);
      if (!edge) throw new Error(`${guard.callsign}'s way out: unknown edge "${id}"`);
      return edgePolyline(sim.index, edge);
    });
    const node = guard.junction === null ? undefined : sim.index.nodes.get(guard.junction);
    if (guard.junction !== null && !node) throw new Error(`${guard.callsign}'s way out: unknown junction "${guard.junction}"`);
    const exit = arrival?.exit ?? null;
    return {
      callsign: guard.callsign,
      runwayEnd: guard.runwayEnd,
      exitName: guard.exit,
      lines,
      junction: node ? [node.x, node.y] : null,
      stop: exit ? pointOf(ac.track, exit.stopAt).point : null,
    };
  });
}

/** Every aircraft, in the order added. */
export function listAircraft(sim: Sim): AircraftView[] {
  return sim.world.aircraft.map((ac) => view(sim, ac));
}

function view(sim: Sim, ac: Aircraft): AircraftView {
  const { point, headingDeg } = noseOf(ac);
  const clearance = ac.clearance;
  return {
    callsign: ac.callsign,
    type: ac.type,
    lengthM: ac.lengthM,
    wingspanM: ac.wingspanM,
    role: ac.role,
    airline: ac.airline,
    destination: ac.destination,
    release: ac.release && { ...ac.release },
    groundStopped: groundStopOf(sim, ac) !== null,
    cantGo: sim.world.rules.cantGo.includes(ac.callsign),
    terminal: ac.terminal,
    controller: ac.controller,
    recallable: recallable(sim, ac),
    airborne: ac.airborne,
    final: finalOf(sim, ac),
    status: ac.status,
    speedMps: ac.v,
    location: locationOf(ac),
    nose: point,
    headingDeg,
    bodyHeadingDeg: bodyAxisOf(ac.track, ac.s, ac.lengthM).headingDeg,
    clearance: clearance && {
      taxi: clearance.taxi,
      start: clearance.start,
      path: clearance.path,
      distanceM: ac.s - valueAt(ac.track.nodeAt, clearance.pathOffset),
    },
    // Copies: the sim changes these in place. The clearance's parts it only ever replaces.
    crossings: ac.crossings.map((c) => ({ ...c, runways: [...c.runways] })),
    holdPosition: ac.holdPosition,
    blockedBy: ac.blockedBy,
    advisories: { ...ac.advisories },
  };
}

/** The nose and heading. Before the track's start (on final), straight back along its first segment. */
function noseOf(ac: Aircraft): { point: Point; headingDeg: number | null } {
  const at = pointOf(ac.track, ac.s);
  if (ac.s >= 0 || at.headingDeg === null) return at;
  const rad = (at.headingDeg * Math.PI) / 180;
  return { point: [at.point[0] + Math.sin(rad) * ac.s, at.point[1] + Math.cos(rad) * ac.s], headingDeg: at.headingDeg };
}

function finalOf(sim: Sim, ac: Aircraft): AircraftView['final'] {
  if (ac.status !== 'on-final') return null;
  const final = finalOfArrival(sim, ac.callsign);
  if (final === null) throw new Error(`${ac.callsign}: on final, but tower has no record of it`);
  return final;
}

function locationOf(ac: Aircraft): Location {
  const track = ac.track;
  const place = placeOf(track, ac.s);
  if (place.kind === 'node') {
    const node = track.nodes[place.i];
    if (node === undefined) throw new Error(`${ac.callsign}: track node ${place.i} is missing`);
    return { kind: 'node', node, arrivedVia: place.i > 0 ? (track.edges[place.i - 1] ?? null) : null };
  }
  const [edge, from, to] = [track.edges[place.i], track.nodes[place.i], track.nodes[place.i + 1]];
  if (edge === undefined || from === undefined || to === undefined) throw new Error(`${ac.callsign}: track edge ${place.i} is missing`);
  return { kind: 'edge', edge, from, to, distanceM: ac.s - valueAt(track.nodeAt, place.i) };
}

function valueAt(values: number[], i: number): number {
  const value = values[i];
  if (value === undefined) throw new Error(`index ${i} out of range`);
  return value;
}
