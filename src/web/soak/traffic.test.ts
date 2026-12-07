// The soak's traffic (PLAN 1.14): KJFK at 1.14a's peak, with every arrival towed and each
// arrival's terminal weighted by its gates (Q's F1), checked against the gates before any run.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { indexAirport } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import { createSim } from '../../sim/sim.ts';
import { meanGateS, peakRates, scaledRates, soakTraffic } from './traffic.ts';

const airport = loadAirport(kjfkBase, kjfkOverrides);
const sim0 = createSim(indexAirport(airport), { seed: 1 });
/** The 31s' peak, from KJFK's data (3A.3; it was the constant PEAK). */
const PEAK = peakRates(airport);

describe('the soak traffic at KJFK (1.14)', () => {
  it('runs at the peak: 15 arrivals an hour to 31L, 25 to 31R, 41 departures an hour over the terminals, every arrival towed', () => {
    const t = soakTraffic(airport, 1, PEAK, sim0);
    expect(Object.fromEntries(t.arrivals.map((a) => [a.runwayEnd, a.perHour]))).toEqual({ '31L': 15, '31R': 25 });
    expect(t.departures.reduce((sum, d) => sum + d.perHour, 0)).toBeCloseTo(41, 9);
    expect(t.turnaround).toMatchObject({ departShare: 0 });
  });

  it('gives every flight of 3 hours (with 30% to spare) its own callsign, arrivals and departures together', () => {
    const t = soakTraffic(airport, 1, PEAK, sim0);
    const callsigns = [...t.arrivals, ...t.departures].flatMap((s) => Array.from({ length: Math.ceil(s.perHour * 3 * 1.3) }, (_, n) => s.flight(n).callsign));
    expect(new Set(callsigns).size).toBe(callsigns.length);
  });

  it("sends arrivals to each terminal by its share (its gates over its mean time at one: Q's F1), each with its airline's callsign", () => {
    const t = soakTraffic(airport, 1, PEAK, sim0);
    const N = 4000;
    const counts = new Map<string, number>();
    for (const stream of t.arrivals) {
      for (let n = 0; n < N; n++) {
        const f = stream.flight(n);
        expect(f.callsign.startsWith(f.airline ?? '?'), f.callsign).toBe(true);
        counts.set(f.terminal ?? '?', (counts.get(f.terminal ?? '?') ?? 0) + 1);
      }
    }
    for (const load of t.terminals) expect((counts.get(load.terminal) ?? 0) / (N * t.arrivals.length), load.terminal).toBeCloseTo(load.share, 1);
  });

  it('capacity guard: at each terminal, expected gate demand (arrivals × mean time at a gate) is at most 70% of its usable gates, overall and for each type', () => {
    const t = soakTraffic(airport, 1, PEAK, sim0);
    const arrivalsPerHour = t.arrivals.reduce((sum, a) => sum + a.perHour, 0);
    const lines: string[] = [];
    for (const load of t.terminals) {
      const perHour = arrivalsPerHour * load.share;
      const demand = (perHour * load.meanGateS) / 3600;
      lines.push(`${load.terminal}: ${perHour.toFixed(1)} arrivals/h, ${demand.toFixed(1)} of ${load.usableGates} usable gates (${Math.round((100 * demand) / load.usableGates)}%)`);
      expect(demand, load.terminal).toBeLessThanOrEqual(0.7 * load.usableGates);
      for (const [type, p] of load.mix) {
        const typeDemand = (perHour * p * meanGateS(type)) / 3600;
        expect(typeDemand, `${load.terminal} ${type}`).toBeLessThanOrEqual(0.7 * (load.gatesByType.get(type) ?? 0));
      }
    }
    console.info(`KJFK soak gate demand at ${arrivalsPerHour} arrivals an hour:\n${lines.join('\n')}`);
  });
});

describe('scaledRates (the soak at a fraction of the peak; 1.14 gates at 0.75, Q)', () => {
  it('0.75 of the peak: 11.25 and 18.75 arrivals an hour on 31L and 31R, 30.75 departures', () => {
    expect(scaledRates(PEAK, 0.75)).toEqual({ arrivalsPerHour: { '31L': 11.25, '31R': 18.75 }, departuresPerHour: 30.75 });
  });
});
