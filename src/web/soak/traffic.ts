// The soak's traffic (PLAN 1.14): the game's traffic at a level (game/traffic.ts, `levelTraffic`;
// 3A.3), with no turnarounds.
// - Its rates: the configuration's peak from the airport data (KJFK's 31s: 15 arrivals an hour to
//   31L, 25 to 31R, Q's split; 41 departures, 1.14a's FAA peak), scaled by the load (the soak at
//   0.75, 1.14; the sweep's loads).
// - Every arrival is towed to a hangar after its turnaround (Q: departShare 0), so departures are
//   the streams alone, at the rate from the start, and gates come free again.
// - Arrivals go to terminals by gate share, as the game's do (levelTraffic, Q's F1).

import type { Airport, PeakTraffic } from '../../airport/types.ts';
import type { ArrivalStream, DepartureStream, Sim, TurnaroundOptions } from '../../sim/sim.ts';
import { levelTraffic, peakTrafficOf, scaleRates, type TerminalLoad } from '../game/traffic.ts';

export { meanGateS, type TerminalLoad } from '../game/traffic.ts';

/** Arrivals an hour by runway end, and departures an hour in all: a configuration's `peakTraffic` shape. */
export type SoakRates = PeakTraffic;

/** `airport`'s peak, from its default configuration's data. Throws for an airport with none: the soak needs traffic. */
export function peakRates(airport: Airport): SoakRates {
  const peak = peakTrafficOf(airport);
  if (!peak) throw new Error(`soak: ${airport.id}'s default configuration has no peakTraffic in its data`);
  return peak;
}

/** `rates` times `load`, every stream alike (the soak at 0.75 of the peak, 1.14; the sweep's loads). */
export function scaledRates(rates: SoakRates, load: number): SoakRates {
  return scaleRates(rates, load);
}

export interface SoakTraffic {
  arrivals: ArrivalStream[];
  departures: DepartureStream[];
  turnaround: TurnaroundOptions;
  terminals: TerminalLoad[];
}

/** `airport`'s soak traffic for `seed` at `rates`. `sim0`: a sim of the airport, for which gates each type can use. */
export function soakTraffic(airport: Airport, seed: number, rates: SoakRates, sim0: Sim): SoakTraffic {
  // The soak runs at the peak: times at the gate toward the short end, as the game's busy and peak (3A.18).
  const { arrivals, departures, terminals } = levelTraffic(airport, seed, rates, sim0, { departShare: 0, widebodyDepartShare: 0, shape: 'short' });
  return { arrivals, departures, turnaround: { departShare: 0, shape: 'short' }, terminals };
}
