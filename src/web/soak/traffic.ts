// The soak's traffic (PLAN 1.14): the app's made-up flights (game/traffic.ts, `trafficFor`), at
// 1.14a's peak instead of the app's modest rates.
// - Arrivals: per runway end (PEAK: 15 an hour to 31L, 25 to 31R; Q's split).
// - Departures: PEAK's 41 an hour, the same from each terminal with traffic.
// - Every arrival is towed to a hangar after its turnaround (Q: departShare 0), so departures are
//   the streams alone, at the peak from the start, and gates come free again.
// - Each arrival's terminal is weighted by what its gates can hold (Q's F1), not picked
//   uniformly as `trafficFor` does: by its usable gates over its mean time at the gate, so every
//   terminal fills to the same share. Uniformly, T1 and T7 would need 141% and 107% of their
//   gates at the default turnaround times. An arrival's airline and type are the ones a flight
//   from that terminal would have; its number is its own stream's, so callsigns stay unique.

import type { Airport, TerminalId } from '../../airport/types.ts';
import { isAircraftType } from '../../sim/aircraft-types.ts';
import { departurePlanFor, TURNAROUND_NARROWBODY_S, TURNAROUND_WIDEBODY_S, WIDEBODY_SPAN_M } from '../../sim/ramp.ts';
import { AIRCRAFT_TYPES, canDepartFrom, type AircraftTypeCode, type ArrivalStream, type DepartureStream, type Sim, type TurnaroundOptions } from '../../sim/sim.ts';
import { trafficFor } from '../game/traffic.ts';

export interface SoakRates {
  /** Arrivals an hour by runway end. */
  arrivalsPerHour: Readonly<Record<string, number>>;
  /** Departures an hour in all. */
  departuresPerHour: number;
}

/** 1.14a's peak: the FAA's 81 operations an hour at the 31s. */
export const PEAK: SoakRates = { arrivalsPerHour: { '31L': 15, '31R': 25 }, departuresPerHour: 41 };

/** `rates` times `load`, every stream alike (the soak at 0.75 of the peak, 1.14; the sweep's loads). */
export function scaledRates(rates: SoakRates, load: number): SoakRates {
  const arrivalsPerHour = Object.fromEntries(Object.entries(rates.arrivalsPerHour).map(([end, n]) => [end, n * load]));
  return { arrivalsPerHour, departuresPerHour: rates.departuresPerHour * load };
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

export interface SoakTraffic {
  arrivals: ArrivalStream[];
  departures: DepartureStream[];
  turnaround: TurnaroundOptions;
  terminals: TerminalLoad[];
}

/** How many of each terminal's flights are sampled for its type mix. */
const MIX_SAMPLE = 2000;

/** A type's mean time at the gate (the ramp's default turnaround), seconds. */
export function meanGateS(type: AircraftTypeCode): number {
  const [lo, hi] = AIRCRAFT_TYPES[type].wingspanM >= WIDEBODY_SPAN_M ? TURNAROUND_WIDEBODY_S : TURNAROUND_NARROWBODY_S;
  return (lo + hi) / 2;
}

/** `airport`'s soak traffic for `seed` at `rates`. `sim0`: a sim of the airport, for which gates each type can use. */
export function soakTraffic(airport: Airport, seed: number, rates: SoakRates, sim0: Sim): SoakTraffic {
  const base = trafficFor(airport, seed, { arrivalsPerHourPerRunway: 0, departuresPerHourPerTerminal: 0 }, (terminal, type) => canDepartFrom(sim0, terminal, type));
  const departures = base.departures.map((d) => ({ ...d, perHour: rates.departuresPerHour / base.departures.length }));
  const terminals = base.departures.map((d) => load(airport, sim0, d));
  const total = terminals.reduce((sum, t) => sum + t.usableGates / t.meanGateS, 0);
  for (const t of terminals) t.share = t.usableGates / t.meanGateS / total;
  const arrivals = base.arrivals.map((a, i): ArrivalStream => {
    const perHour = rates.arrivalsPerHour[a.runwayEnd];
    if (perHour === undefined) throw new Error(`soak: no arrival rate for ${a.runwayEnd}`);
    return {
      ...a,
      perHour,
      flight: (n) => {
        const own = a.flight(n);
        if (!own.airline) throw new Error(`soak: arrival ${own.callsign} has no airline`);
        const like = departures[pickShare(terminals, unit(seed, i, n))]?.flight(n);
        if (!like?.airline) throw new Error(`soak: no flight to model arrival ${own.callsign} on`);
        return { callsign: `${like.airline}${own.callsign.slice(own.airline.length)}`, type: like.type, terminal: like.terminal, airline: like.airline };
      },
    };
  });
  return { arrivals, departures, turnaround: { departShare: 0 }, terminals };
}

function load(airport: Airport, sim0: Sim, stream: DepartureStream): TerminalLoad {
  const counts = new Map<AircraftTypeCode, number>();
  let terminal: TerminalId | null = null;
  for (let n = 0; n < MIX_SAMPLE; n++) {
    const f = stream.flight(n);
    terminal = f.terminal;
    if (!isAircraftType(f.type)) throw new Error(`soak: ${f.callsign} has an unknown type ${f.type}`);
    counts.set(f.type, (counts.get(f.type) ?? 0) + 1);
  }
  if (terminal === null) throw new Error('soak: an empty departure stream');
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
