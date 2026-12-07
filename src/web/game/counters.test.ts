import { describe, expect, it } from 'vitest';
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import { createSim, TICK_HZ } from '../../sim/sim.ts';
import { counterRows, NO_COUNTERS, scoreCounters } from './counters.ts';

describe('counterRows', () => {
  it('shows a placeholder in every row until score.ts is wired (PLAN 1.12)', () => {
    expect(NO_COUNTERS.read()).toBeNull();
    expect(counterRows(null)).toEqual([
      { label: 'Departures', value: '—' },
      { label: 'Arrivals', value: '—' },
      { label: 'Total', value: '—' },
      { label: 'Rate /h', value: '—' },
      { label: 'Peak 15 min /h', value: '—' },
      { label: 'Unauthorized crossings', value: '—' },
    ]);
  });

  it('shows the counts, their total, and the rates to one decimal, once wired', () => {
    expect(counterRows({ departures: 3, arrivals: 2, ratePerHour: 12.345, peak15PerHour: 20, unauthorizedCrossings: 1 }).map((r) => r.value)).toEqual(['3', '2', '5', '12.3', '20.0', '1']);
    expect(counterRows({ departures: 0, arrivals: 0, ratePerHour: null, peak15PerHour: null, unauthorizedCrossings: 0 }).map((r) => r.value)).toEqual(['0', '0', '0', '—', '—', '0']);
  });

  it("averages from the tick the session opened (3A.5; createSession calls opened), and counts unauthorized crossings", () => {
    const sim = createSim(indexAirport(loadAirport(testAirport)), { seed: 1 });
    const MINUTE = 60 * TICK_HZ;
    sim.world.score.departures.push({ tick: 5 * MINUTE, callsign: 'A1' }, { tick: 16 * MINUTE, callsign: 'A2' });
    sim.world.tick = 20 * MINUTE;
    const counters = scoreCounters();
    counters.observe([], sim);
    expect(counters.read()?.ratePerHour).toBe(6);
    counters.opened(4 * MINUTE);
    expect(counters.read()).toEqual({ departures: 2, arrivals: 0, ratePerHour: 7.5, peak15PerHour: 8, unauthorizedCrossings: 0 });
  });
});
