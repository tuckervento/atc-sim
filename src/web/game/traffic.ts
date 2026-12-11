// Interim traffic for the browser session (PLAN 1.13), until Phase 3's traffic generator: the
// sim's arrival streams (tower, one per landing runway end) and departure streams (ramp, one per
// terminal), with made-up but plausible flights. Pure and deterministic from the seed: flight n
// of a stream is always the same flight.
//
// Generic over the airport data: runway ends from the default configuration, terminals and their
// airlines from the data. The rates come from the configuration's peak in the data, at a level
// (`levelTraffic`, below; 3A.3).
//
// - Airline: one of the terminal's airlines that FLEETS knows and that flies a type that can
//   depart from it, at random (seeded). An arrival's terminal: one with traffic, at random.
// - Type: one of that airline's FLEETS types that can depart from the terminal, at random.
// - Callsign: the airline's ICAO code and a flight number 100–9999. Numbers are a seeded
//   permutation of the flights of all streams together, so no two flights share one (until the
//   streams' and the turnarounds' numbers meet, below).
// - A turned-around flight (an arrival the ramp parked, departing again; ramp.ts,
//   "Turnarounds"): its inbound's airline and a number from the other end of the same
//   permutation, counting down. So it shares a number with no stream's flight and no other
//   turnaround until the two counts meet. A stream's flight n takes index n × streams + stream,
//   so at KJFK's peak (7 streams, the busiest 31R at 25 an hour) the streams use up about 175
//   indices an hour and turnarounds about 32: they meet after about 48 hours.

import { configurationIdOf } from '../../airport/graph.ts';
import type { Airport, PeakTraffic, Terminal, TerminalId } from '../../airport/types.ts';
import { isAircraftType } from '../../sim/aircraft-types.ts';
import { departurePlanFor, TURNAROUND_NARROWBODY_S, TURNAROUND_WIDEBODY_S, WIDEBODY_SPAN_M } from '../../sim/ramp.ts';
import { AIRCRAFT_TYPES, canDepartFrom, type AircraftTypeCode, type ArrivalStream, type DepartureStream, type Sim, type WarmStartTerminal } from '../../sim/sim.ts';
import type { TrafficManagerOptions } from '../../sim/traffic-manager.ts';

export interface TrafficRates {
  /** Arrivals an hour to each runway end that lands in the configuration. */
  arrivalsPerHourPerRunway: number;
  /** Departures an hour from each terminal. */
  departuresPerHourPerTerminal: number;
}

export interface Traffic {
  arrivals: ArrivalStream[];
  departures: DepartureStream[];
  /** Terminals with no traffic, and why: shown to the player, so a quiet terminal isn't a mystery. */
  skipped: SkippedTerminal[];
  /** The callsign of the `n`th arrival to turn around into a departure (0, 1, …): for the sim's TurnaroundOptions.callsign. */
  turnaroundCallsign: (n: number, inbound: { callsign: string; airline: string | null }) => string;
  /** The destination of the `n`th to turn around, one of its airline's DESTINATIONS: for TurnaroundOptions.destination. */
  turnaroundDestination: (n: number, inbound: { callsign: string; airline: string | null }) => string;
}

export interface SkippedTerminal {
  terminal: string;
  reason: string;
}

/**
 * Types each airline flies here, from the sim's AIRCRAFT_TYPES. Made up but plausible: from my
 * own knowledge of the airlines' fleets, not checked against schedules. An airline not listed
 * isn't used.
 */
export const FLEETS: Readonly<Record<string, readonly AircraftTypeCode[]>> = {
  // Terminal 1
  AFR: ['B77W', 'A359'],
  DLH: ['A333', 'A359'],
  KAL: ['B77W', 'B789'],
  THY: ['B77W', 'A359'],
  SWR: ['A333', 'B77W'],
  CCA: ['B77W'],
  EVA: ['B77W'],
  LOT: ['B789'],
  TAP: ['A321', 'A333'],
  SAS: ['A333'],
  ITY: ['A333'],
  AUA: ['B763'],
  // Terminal 4
  DAL: ['A320', 'A321', 'B739', 'B763', 'A333', 'A359'],
  UAE: ['B77W', 'A388'],
  KLM: ['B789', 'B77W'],
  VIR: ['A333', 'B789'],
  SIA: ['A359'],
  ETD: ['B789'],
  AMX: ['B738', 'B789'],
  WJA: ['B738'],
  CAL: ['A359'],
  AIC: ['B77W'],
  // Terminal 5
  JBU: ['A320', 'A321', 'E175'],
  // Terminal 7
  ANA: ['B77W', 'B789'],
  EIN: ['A321', 'A333'],
  ICE: ['B738'],
  // Terminal 8
  AAL: ['A321', 'B738', 'B789', 'B77W'],
  BAW: ['B77W', 'B789'],
  ASA: ['B739', 'B738'],
  IBE: ['A321', 'A333'],
  JAL: ['B77W', 'B789'],
  QTR: ['B77W', 'A359'],
  CPA: ['B77W', 'A359'],
  FIN: ['A333', 'A359'],
};

/**
 * Where each FLEETS airline flies from here (3B.1): city codes as ground stops name them (3B.5),
 * each one citySpoken knows. Made up but plausible, like FLEETS: hubs and a few routes from my own
 * knowledge, not checked against schedules.
 */
export const DESTINATIONS: Readonly<Record<string, readonly string[]>> = {
  AFR: ['CDG'],
  DLH: ['FRA', 'MUC'],
  KAL: ['ICN'],
  THY: ['IST'],
  SWR: ['ZRH'],
  CCA: ['PEK'],
  EVA: ['TPE'],
  LOT: ['WAW'],
  TAP: ['LIS'],
  SAS: ['CPH', 'ARN'],
  ITY: ['FCO'],
  AUA: ['VIE'],
  DAL: ['ATL', 'LAX', 'SFO', 'SEA', 'MCO', 'FLL', 'LAS', 'DEN', 'PHX', 'MIA', 'BOS', 'MSP', 'DTW', 'SLC'],
  UAE: ['DXB'],
  KLM: ['AMS'],
  VIR: ['LHR', 'MAN'],
  SIA: ['SIN', 'FRA'],
  ETD: ['AUH'],
  AMX: ['MEX'],
  WJA: ['YYZ'],
  CAL: ['TPE'],
  AIC: ['DEL'],
  JBU: ['BOS', 'FLL', 'MCO', 'LAX', 'SFO', 'LAS', 'SJU', 'TPA', 'BUF'],
  ANA: ['HND'],
  EIN: ['DUB', 'SNN'],
  ICE: ['KEF'],
  AAL: ['DFW', 'ORD', 'CLT', 'MIA', 'LAX', 'PHX', 'DCA'],
  BAW: ['LHR'],
  ASA: ['SEA', 'PDX', 'SFO'],
  IBE: ['MAD'],
  JAL: ['HND'],
  QTR: ['DOH'],
  CPA: ['HKG'],
  FIN: ['HEL'],
};

/** Flight numbers run FIRST_FLIGHT_NUMBER … FIRST_FLIGHT_NUMBER + NUMBERS - 1. */
const FIRST_FLIGHT_NUMBER = 100;
const NUMBERS = 9900;
/**
 * Coprime with NUMBERS, so m → m × NUMBER_STEP mod NUMBERS is a permutation. Chosen by search so
 * that no k × NUMBER_STEP for k ≤ 60 is within 162 of a multiple of NUMBERS: flights a few apart
 * in the interleave never get near-identical numbers (7919 gave 9355 and 9360).
 */
const NUMBER_STEP = 2759;

/**
 * Whether a departure of `type` can leave from some gate of `terminal`: it fits a stand and the
 * ramp can push it back. The sim's ramp knows; the session asks it (session.ts).
 */
export type CanDepart = (terminal: string, type: AircraftTypeCode) => boolean;

/**
 * The streams for `airport`'s default configuration. Each flight's type can depart from its
 * terminal (`canDepart`), for arrivals too: ramp only gives an arrival a gate it can leave again.
 * Otherwise a departure stream would retry a flight no gate takes, forever, and an arrival would
 * wait at the ramp entrance forever.
 */
export function trafficFor(airport: Airport, seed: number, rates: TrafficRates, canDepart: CanDepart): Traffic {
  const configId = configurationIdOf(airport);
  const config = airport.configurations.find((c) => c.id === configId);
  const landing = (config?.runways ?? []).filter((r) => r.roles.includes('arrivals')).map((r) => r.end);
  const streamCount = landing.length + airport.terminals.length;
  const numberAt = (m: number) => FIRST_FLIGHT_NUMBER + ((m * NUMBER_STEP + (hash(seed, 0, 0, 0) % NUMBERS)) % NUMBERS);
  const callsign = (stream: number, n: number, airline: string) => `${airline}${numberAt(n * streamCount + stream)}`;
  const turnaroundCallsign = (n: number, inbound: { callsign: string; airline: string | null }) => {
    // Every flight of this traffic has an airline; one without isn't ours.
    if (inbound.airline === null) throw new Error(`${inbound.callsign}: a turnaround with no airline`);
    return `${inbound.airline}${numberAt(NUMBERS - 1 - n)}`;
  };
  const turnaroundDestination = (n: number, inbound: { callsign: string; airline: string | null }) => {
    if (inbound.airline === null) throw new Error(`${inbound.callsign}: a turnaround with no airline`);
    return destinationOf(inbound.airline, hash(seed, -1, n, 4));
  };

  const served: Served[] = [];
  const skipped: SkippedTerminal[] = [];
  airport.terminals.forEach((terminal, t) => {
    const operators = operatorsAt(terminal, canDepart);
    if ('skip' in operators) skipped.push({ terminal: terminal.id, reason: operators.skip });
    else served.push({ terminal, stream: landing.length + t, operators });
  });
  /** Flight n of `stream`, at `at`: one of its operators, and one of that operator's types. */
  const flightAt = (at: Served, stream: number, n: number) => {
    const { airline, types } = pick(at.operators, hash(seed, stream, n, 1));
    return { callsign: callsign(stream, n, airline), type: pick(types, hash(seed, stream, n, 2)), terminal: at.terminal.id, airline, destination: destinationOf(airline, hash(seed, stream, n, 4)) };
  };

  // With no terminal to go to, there are no arrivals (`skipped` says why).
  const landingTo = served.length === 0 ? [] : landing;
  // Departures first: boarding, pushback and the ramp take minutes before a check-in; an arrival
  // calls about two minutes after it's spawned.
  const start = (k: number) => firstAtS(k, served.length + landingTo.length);
  const departures = served.map(
    (at, k): DepartureStream => ({
      perHour: rates.departuresPerHourPerTerminal,
      flight: (n) => flightAt(at, at.stream, n),
      firstAtS: start(k),
    }),
  );
  const arrivals = landingTo.map(
    (runwayEnd, stream): ArrivalStream => ({
      runwayEnd,
      perHour: rates.arrivalsPerHourPerRunway,
      flight: (n) => flightAt(pick(served, hash(seed, stream, n, 3)), stream, n),
      firstAtS: start(served.length + stream),
    }),
  );
  return { arrivals, departures, skipped, turnaroundCallsign, turnaroundDestination };
}

/** One of `airline`'s DESTINATIONS, by `h`. Throws for an airline with none: FLEETS and DESTINATIONS must list the same airlines. */
function destinationOf(airline: string, h: number): string {
  const list = DESTINATIONS[airline];
  if (!list || list.length === 0) throw new Error(`traffic: ${airline} has no DESTINATIONS`);
  return pick(list, h);
}

/** The first FIRST_SPREAD_S of a session, after FIRST_AT_S: when stream k of `count` starts. */
const FIRST_AT_S = 10;
const FIRST_SPREAD_S = 170;

function firstAtS(k: number, count: number): number {
  return FIRST_AT_S + Math.round((k * FIRST_SPREAD_S) / count);
}

/** A terminal that has traffic: its stream number (for callsigns), and who flies what from it. */
interface Served {
  terminal: Terminal;
  stream: number;
  operators: { airline: string; types: AircraftTypeCode[] }[];
}

/**
 * The terminal's airlines that FLEETS knows, each with the types of its fleet that can depart
 * from the terminal; airlines left with none are left out. Or why the terminal has no traffic.
 */
function operatorsAt(terminal: Terminal, canDepart: CanDepart): Served['operators'] | { skip: string } {
  const known = terminal.airlines.filter((a) => Object.hasOwn(FLEETS, a));
  if (known.length === 0) return { skip: `no airline of its (${terminal.airlines.join(', ') || 'none in the data'}) has a fleet in FLEETS` };
  const operators = known
    .map((airline) => ({ airline, types: (FLEETS[airline] ?? []).filter((type) => canDepart(terminal.id, type)) }))
    .filter((o) => o.types.length > 0);
  if (operators.length === 0) return { skip: 'none of its airlines’ types can push back from a gate there' };
  return operators;
}

function pick<T>(items: readonly T[], h: number): T {
  const item = items[h % items.length];
  if (item === undefined) throw new Error('traffic: pick from an empty list');
  return item;
}

/** A 32-bit hash of four integers (murmur3's finalizer over a running mix), as an unsigned int. */
function hash(a: number, b: number, c: number, d: number): number {
  let h = 0x9e3779b9;
  for (const v of [a, b, c, d]) {
    h = Math.imul(h ^ (v | 0), 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return h >>> 0;
}

// ---- Traffic levels (Phase 3, 3A.3) ---------------------------------------------------------
//
// A configuration's peak is airport data (`peakTraffic`); a level is a fraction of it (Q,
// 2026-12-06). A level means the same traffic in the game as in the soak:
// - Departures an hour include turnarounds: of a level's departures, `turnaroundShare` × its
//   arrivals come from parked arrivals departing again (ramp.ts, TURNAROUND_DEPART_SHARE in the
//   game; 0 in the soak, which tows every arrival), and the departure streams make up the rest,
//   the same from each terminal with traffic.
// - Each arrival's terminal is weighted by what its gates can hold (Q's F1, 1.14): its usable
//   gates over its mean time at the gate, so every terminal fills to the same share. Picked
//   uniformly, T1 and T7 would need 141% and 107% of their gates at the peak. An arrival's airline
//   and type are the ones a flight from that terminal would have; its number is its own stream's,
//   so callsigns stay unique. (Moved from the soak's traffic, unchanged.)

/** A level's fraction of the peak (Q, 2026-12-06). */
export const TRAFFIC_LEVELS = { light: 0.25, moderate: 0.5, busy: 0.75, peak: 1 } as const;
export type TrafficLevel = keyof typeof TRAFFIC_LEVELS;
/**
 * The share of departures with a release time, by level (3B.1, PRD §4.4: "mechanics are
 * [Proposal]"). Mine, for Q to judge at playtest B.
 */
export const RELEASE_SHARE: Readonly<Record<TrafficLevel, number>> = { light: 0.1, moderate: 0.2, busy: 0.3, peak: 0.4 };
/** A release's late offset past the expected taxi-out, seconds (release.ts): up to 15 minutes. Mine, as RELEASE_SHARE. */
export const RELEASE_LATE_S = [0, 15 * 60] as const;
/**
 * How often the traffic manager (traffic-manager.ts, 3B.5) gives a departure a new release time, by
 * level: at busy and peak, none below (PRD §8.5). Mine, as RELEASE_SHARE.
 */
export const NEW_RELEASE_EVERY_S: Readonly<Record<TrafficLevel, readonly [number, number] | null>> = { light: null, moderate: null, busy: [15 * 60, 25 * 60], peak: [8 * 60, 13 * 60] };
/** How often it issues a ground stop, for a player who asked for them (Q: "hard mode", and not often): about one an hour. Mine. */
export const GROUND_STOP_EVERY_S = [40 * 60, 80 * 60] as const;
/** How long a ground stop lasts, and how far off a new release time is. Mine. */
export const RESTRICTION_S = [8 * 60, 15 * 60] as const;

/** The session's traffic manager: new release times by `level`, and ground stops if the player chose them. null: neither. */
export function trafficManagerFor(level: TrafficLevel, groundStops: boolean): TrafficManagerOptions | null {
  const releaseEveryS = NEW_RELEASE_EVERY_S[level];
  if (releaseEveryS === null && !groundStops) return null;
  return { releaseEveryS, stopEveryS: groundStops ? GROUND_STOP_EVERY_S : null, delayS: RESTRICTION_S };
}
/** The game's level until the setup screen (3A.4) chooses one (Q). */
export const DEFAULT_LEVEL: TrafficLevel = 'moderate';

/** The configuration's peak traffic (its default one when none is given), or null: the airport has no live traffic. */
export function peakTrafficOf(airport: Airport, configId: string | undefined = configurationIdOf(airport)): PeakTraffic | null {
  return airport.configurations.find((c) => c.id === configId)?.peakTraffic ?? null;
}

/** `rates` times `fraction`, every stream alike. */
export function scaleRates(rates: PeakTraffic, fraction: number): PeakTraffic {
  const arrivalsPerHour = Object.fromEntries(Object.entries(rates.arrivalsPerHour).map(([end, n]) => [end, n * fraction]));
  return { arrivalsPerHour, departuresPerHour: rates.departuresPerHour * fraction };
}

/** The rates of `level`: its fraction of `peak`. */
export function levelRates(peak: PeakTraffic, level: TrafficLevel): PeakTraffic {
  return scaleRates(peak, TRAFFIC_LEVELS[level]);
}

export interface TerminalLoad {
  terminal: TerminalId;
  /** Its types, by share of its flights. */
  mix: ReadonlyMap<AircraftTypeCode, number>;
  /** Its gates that some type of its mix can use, and how many each type can. */
  usableGates: number;
  gatesByType: ReadonlyMap<AircraftTypeCode, number>;
  /** Mean time at a gate over its mix, seconds. */
  meanGateS: number;
  /** Its share of the arrivals. */
  share: number;
}

export interface LevelTraffic {
  arrivals: ArrivalStream[];
  departures: DepartureStream[];
  skipped: SkippedTerminal[];
  turnaroundCallsign: Traffic['turnaroundCallsign'];
  turnaroundDestination: Traffic['turnaroundDestination'];
  terminals: TerminalLoad[];
}

/** How many of each terminal's flights are sampled for its type mix. */
const MIX_SAMPLE = 2000;

/** A type's mean time at the gate (the ramp's default turnaround), seconds. */
export function meanGateS(type: AircraftTypeCode): number {
  const [lo, hi] = AIRCRAFT_TYPES[type].wingspanM >= WIDEBODY_SPAN_M ? TURNAROUND_WIDEBODY_S : TURNAROUND_NARROWBODY_S;
  return (lo + hi) / 2;
}

/**
 * `airport`'s traffic for `seed` at `rates` (a level's, `levelRates`): arrival streams at their
 * runway ends' rates, to terminals by gate share; departure streams carrying what turnarounds
 * (`turnaroundShare` of arrivals) don't. `sim0`: a sim of the airport, for which gates each type can use.
 */
export function levelTraffic(airport: Airport, seed: number, rates: PeakTraffic, sim0: Sim, turnaroundShare: number): LevelTraffic {
  const base = trafficFor(airport, seed, { arrivalsPerHourPerRunway: 0, departuresPerHourPerTerminal: 0 }, (terminal, type) => canDepartFrom(sim0, terminal, type));
  const arrivalsPerHour = base.arrivals.reduce((sum, a) => sum + (rates.arrivalsPerHour[a.runwayEnd] ?? 0), 0);
  const fromStreams = Math.max(0, rates.departuresPerHour - turnaroundShare * arrivalsPerHour);
  const departures = base.departures.map((d) => ({ ...d, perHour: fromStreams / base.departures.length }));
  const terminals = base.departures.map((d) => load(airport, sim0, d));
  const total = terminals.reduce((sum, t) => sum + t.usableGates / t.meanGateS, 0);
  for (const t of terminals) t.share = t.usableGates / t.meanGateS / total;
  const arrivals = base.arrivals.map((a, i): ArrivalStream => {
    const perHour = rates.arrivalsPerHour[a.runwayEnd];
    if (perHour === undefined) throw new Error(`traffic: no arrival rate for ${a.runwayEnd}`);
    return {
      ...a,
      perHour,
      flight: (n) => {
        const own = a.flight(n);
        if (!own.airline) throw new Error(`traffic: arrival ${own.callsign} has no airline`);
        const like = departures[pickShare(terminals, unit(seed, i, n))]?.flight(n);
        if (!like?.airline) throw new Error(`traffic: no flight to model arrival ${own.callsign} on`);
        return { callsign: `${like.airline}${own.callsign.slice(own.airline.length)}`, type: like.type, terminal: like.terminal, airline: like.airline };
      },
    };
  });
  return { arrivals, departures, skipped: base.skipped, turnaroundCallsign: base.turnaroundCallsign, turnaroundDestination: base.turnaroundDestination, terminals };
}

function load(airport: Airport, sim0: Sim, stream: DepartureStream): TerminalLoad {
  const counts = new Map<AircraftTypeCode, number>();
  let terminal: TerminalId | null = null;
  for (let n = 0; n < MIX_SAMPLE; n++) {
    const f = stream.flight(n);
    terminal = f.terminal;
    if (!isAircraftType(f.type)) throw new Error(`traffic: ${f.callsign} has an unknown type ${f.type}`);
    counts.set(f.type, (counts.get(f.type) ?? 0) + 1);
  }
  if (terminal === null) throw new Error('traffic: an empty departure stream');
  const mix = new Map<AircraftTypeCode, number>([...counts].map(([type, c]) => [type, c / MIX_SAMPLE]));
  const gates = airport.gates.filter((g) => g.terminal === terminal);
  const fits = (gate: string, type: AircraftTypeCode) => !('unable' in departurePlanFor(sim0, gate, type));
  const gatesByType = new Map<AircraftTypeCode, number>([...mix.keys()].map((type) => [type, gates.filter((g) => fits(g.id, type)).length]));
  const usableGates = gates.filter((g) => [...mix.keys()].some((type) => fits(g.id, type))).length;
  const meanGate = [...mix].reduce((sum, [type, p]) => sum + p * meanGateS(type), 0);
  return { terminal, mix, usableGates, gatesByType, meanGateS: meanGate, share: 0 };
}

/** The index of the terminal `u` (in [0, 1)) falls to, by share. */
function pickShare(terminals: readonly TerminalLoad[], u: number): number {
  let acc = 0;
  for (let i = 0; i < terminals.length; i++) {
    acc += terminals[i]?.share ?? 0;
    if (u < acc) return i;
  }
  return terminals.length - 1;
}

/** A number in [0, 1) from three integers: a 32-bit mix (murmur3's finalizer), deterministic. */
function unit(a: number, b: number, c: number): number {
  let h = 0x2545f491;
  for (const v of [a, b, c]) {
    h = Math.imul(h ^ (v | 0), 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return (h >>> 0) / 2 ** 32;
}

// ---- Warm start (Phase 3, 3A.10) ------------------------------------------------------------
//
// A session opens as if its level's traffic had already been running (Q, 2026-12-06): each
// terminal's gates hold about its steady-state number of aircraft, by Little's law its arrivals an
// hour × its mean time at a gate (`TerminalLoad`), rounded. The sim parks them, passing over a
// flight with no gate free for the next, and stops short at a full terminal, saying so (ramp.ts,
// "Warm start"); it draws each one's time left. At most WARM_MAX_FILL of a terminal's usable gates are
// filled, leaving the rest for arrivals (Q). A terminal's candidates are flights from its
// departure stream (the same mix as its arrivals), each accepted with probability
// meanGateS(type) / the longest: caught at a given moment, a long stay is the likelier, so the
// widebodies are more of what's parked than of what flies. The session names the parked ones
// from the turnarounds' countdown, ahead of the turnarounds (session.ts).

/** Each terminal's warm start: how many to park, and its candidates (the sim's WarmStartTerminal). */
export function warmStartTerminals(traffic: LevelTraffic, rates: PeakTraffic, seed: number): WarmStartTerminal[] {
  const arrivalsPerHour = traffic.arrivals.reduce((sum, a) => sum + (rates.arrivalsPerHour[a.runwayEnd] ?? 0), 0);
  return traffic.terminals.map((load, i): WarmStartTerminal => {
    const stream = traffic.departures[i];
    if (!stream) throw new Error(`traffic: no departure stream for ${load.terminal}`);
    const longest = Math.max(...[...load.mix.keys()].map(meanGateS));
    // The accepted flights so far, and the stream index the next try is at.
    const accepted: { type: AircraftTypeCode; airline: string }[] = [];
    let next = 0;
    const candidate = (m: number) => {
      while (accepted.length <= m) {
        if (next >= (m + 1) * WARM_TRIES) throw new Error(`traffic: warm start at ${load.terminal} accepted ${accepted.length} flights in ${next} tries`);
        const like = stream.flight(next);
        const u = unit(seed, -1 - i, next);
        next += 1;
        if (!like.airline || !isAircraftType(like.type)) throw new Error(`traffic: ${like.callsign} has no airline or an unknown type`);
        if (u < meanGateS(like.type) / longest) accepted.push({ type: like.type, airline: like.airline });
      }
      const flight = accepted[m];
      if (!flight) throw new Error(`traffic: warm start candidate ${m} missing`);
      return flight;
    };
    // Steady state, capped so arrivals find gates (Q, 3A.10): an airport whose traffic is more
    // than its gates hold (TEST) would otherwise open with its terminals full.
    const steady = Math.round((arrivalsPerHour * load.share * load.meanGateS) / 3600);
    return { terminal: load.terminal, count: Math.min(steady, Math.floor(load.usableGates * WARM_MAX_FILL)), candidate };
  });
}

/** Warm start fills at most this share of a terminal's usable gates, leaving the rest for arrivals (Q, 3A.10; the value is mine, for playtest A). */
export const WARM_MAX_FILL = 0.5;
/** Tries per accepted candidate before the sampling gives up: acceptance is at least the shortest stay over the longest (35–60 against 75–120 min: about 0.49). */
const WARM_TRIES = 50;
