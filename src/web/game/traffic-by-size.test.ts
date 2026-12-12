// Arrivals by aircraft size (3A.18; Q, seed 12345: "a miserable T8 experience - there are so many
// gates, but none of these wide bodies can fit"): each terminal gets widebodies by the widebody
// stands it can fill at once, and narrowbodies by its narrowbody stands.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { indexAirport } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import { AIRCRAFT_TYPES, createSim } from '../../sim/sim.ts';
import { WIDEBODY_SPAN_M } from '../../sim/ramp.ts';
import { levelRates, levelTraffic, levelTurnaround, peakTrafficOf, type TrafficLevel } from './traffic.ts';

const KJFK = loadAirport(kjfkBase, kjfkOverrides);

/** Each terminal's arrivals at `level`, sampled: per size, how many an hour, and of what it can hold at once how much is in use on average. */
function use(level: TrafficLevel) {
  const peak = peakTrafficOf(KJFK);
  if (!peak) throw new Error('no peak');
  const rates = levelRates(peak, level);
  const traffic = levelTraffic(KJFK, 12345, rates, createSim(indexAirport(KJFK), { seed: 1 }), levelTurnaround(level));
  const counts = new Map<string, { wide: number; narrow: number }>();
  let n = 0;
  for (const stream of traffic.arrivals) {
    for (let k = 0; k < 3000; k++) {
      const f = stream.flight(k);
      const c = counts.get(f.terminal ?? '') ?? { wide: 0, narrow: 0 };
      if (AIRCRAFT_TYPES[f.type as keyof typeof AIRCRAFT_TYPES].wingspanM >= WIDEBODY_SPAN_M) c.wide += 1;
      else c.narrow += 1;
      counts.set(f.terminal ?? '', c);
      n += 1;
    }
  }
  const perHour = Object.values(rates.arrivalsPerHour).reduce((a, b) => a + b, 0);
  return traffic.terminals.map((t) => {
    const c = counts.get(t.terminal) ?? { wide: 0, narrow: 0 };
    const [wide, narrow] = [(c.wide / n) * perHour, (c.narrow / n) * perHour];
    return {
      terminal: t.terminal,
      wide,
      narrow,
      wideUse: t.atOnce.wide === 0 ? 0 : (wide * t.gateTimeS.wide) / 3600 / t.atOnce.wide,
      narrowUse: t.atOnce.narrow === 0 ? 0 : (narrow * t.gateTimeS.narrow) / 3600 / t.atOnce.narrow,
    };
  });
}

describe('arrivals by size (3A.18)', () => {
  it('at busy, no terminal uses over 70% of the widebody or narrowbody stands it can fill at once, on average', () => {
    const busy = use('busy');
    console.info('busy:', busy.map((t) => `${t.terminal} wide ${t.wide.toFixed(1)}/h ${(t.wideUse * 100).toFixed(0)}%, narrow ${t.narrow.toFixed(1)}/h ${(t.narrowUse * 100).toFixed(0)}%`).join('; '));
    for (const t of busy) {
      expect(t.wideUse, `${t.terminal} widebodies`).toBeLessThan(0.7);
      expect(t.narrowUse, `${t.terminal} narrowbodies`).toBeLessThan(0.7);
    }
  });

  it("T8 gets more narrowbodies than widebodies: about 10 of its stands take a widebody at once, and 19 more a narrowbody", () => {
    const t8 = use('busy').find((t) => t.terminal === 'T8');
    expect(t8?.narrow).toBeGreaterThan(t8?.wide ?? Infinity);
  });

  it('peak too, recorded', () => {
    const peak = use('peak');
    console.info('peak:', peak.map((t) => `${t.terminal} wide ${t.wide.toFixed(1)}/h ${(t.wideUse * 100).toFixed(0)}%, narrow ${t.narrow.toFixed(1)}/h ${(t.narrowUse * 100).toFixed(0)}%`).join('; '));
    for (const t of peak) expect(Math.max(t.wideUse, t.narrowUse), t.terminal).toBeLessThan(1);
  });
});
