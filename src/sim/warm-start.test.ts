// Warm start (PLAN 3A.10; ramp.ts, "Warm start"): aircraft parked at gates at tick 0, as if the
// traffic had been running, each partway through its turnaround.

import { describe, expect, it } from 'vitest';
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { TURNAROUND_NARROWBODY_S, warmTurnaroundDraw, type WarmStart } from './ramp.ts';
import { createRng } from './rng.ts';
import { createSim, drainEvents, stateHash, step, TICK_HZ } from './sim.ts';

const TEST = indexAirport(loadAirport(testAirport));

/** A warm start of `counts` per terminal, each terminal's candidates from `flights` in turn; parked ones named W0, W10, W20, … (spaced, so the sim's default turnaround callsign, the number plus one, meets none). */
function warm(counts: Record<string, number>, flights: Record<string, { type: string; airline: string }[]>): WarmStart {
  return {
    terminals: Object.entries(counts).map(([terminal, count]) => ({
      terminal,
      count,
      candidate: (m) => {
        const list = flights[terminal] ?? [];
        const f = list[m % list.length];
        if (!f) throw new Error(`no candidates for ${terminal}`);
        return f;
      },
    })),
    callsign: (k) => `W${k * 10}`,
  };
}

const A320 = (airline: string) => ({ type: 'A320', airline });
/** T1's three gates and one of T2's. */
const FOUR = warm({ T1: 3, T2: 1 }, { T1: [A320('DAL'), A320('JBU')], T2: [A320('BAW')] });

describe('warm start', () => {
  it("draws each one's remaining time at the gate as in steady operation: mean E[T²]/2E[T], never over the span's max; and departs at the share", () => {
    const rng = createRng(1);
    // The game's narrowbody span, and one from 0, where length bias shows most (max/3 against an unbiased max/4).
    for (const span of [TURNAROUND_NARROWBODY_S, [0, 3600] as const]) {
      const [lo, hi] = span;
      const draws = Array.from({ length: 20_000 }, () => warmTurnaroundDraw(rng, span, 0.8));
      for (const d of draws) {
        expect(d.remainingS).toBeGreaterThanOrEqual(0);
        expect(d.remainingS).toBeLessThanOrEqual(hi);
      }
      // T uniform on [lo, hi]: E[T] = (lo + hi)/2, E[T²] = (lo² + lo·hi + hi²)/3. For 35–60 min, 24.3 min.
      const expected = (lo * lo + lo * hi + hi * hi) / 3 / (lo + hi);
      const mean = draws.reduce((sum, d) => sum + d.remainingS, 0) / draws.length;
      expect(Math.abs(mean - expected) / expected, `span ${lo}–${hi}: mean ${mean.toFixed(0)} s, expected ${expected.toFixed(0)} s`).toBeLessThan(0.01);
      const departing = draws.filter((d) => d.then === 'depart').length / draws.length;
      expect(Math.abs(departing - 0.8)).toBeLessThan(0.02);
    }
  });

  it('parks each at tick 0 at a gate of its terminal, one to a gate, named in order, its turnaround under way; each then turns around or is towed when due (TEST)', () => {
    const sim = createSim(TEST, { seed: 1, warmStart: FOUR });
    expect(sim.world.tick).toBe(0);
    const parked = sim.world.ramp.aircraft;
    expect(parked.map((r) => r.callsign)).toEqual(['W0', 'W10', 'W20', 'W30']);
    expect(new Set(parked.map((r) => r.gate)).size).toBe(4);
    expect(parked.map((r) => r.gate.split('-')[0])).toEqual(['T1', 'T1', 'T1', 'T2']);
    for (const r of parked) {
      const ac = sim.world.aircraft.find((a) => a.callsign === r.callsign);
      expect(ac?.role).toBe('arrival');
      expect(ac?.status).toBe('parked');
      expect(r.phase).toBe('parked');
      // Under way: due within the narrowbody span's max from now.
      expect(r.turnaround?.tick).toBeGreaterThanOrEqual(0);
      expect(r.turnaround?.tick).toBeLessThanOrEqual(TURNAROUND_NARROWBODY_S[1] * TICK_HZ);
    }
    expect(drainEvents(sim)).toEqual([]);
    const due = Math.max(...parked.map((r) => r.turnaround?.tick ?? Infinity));
    step(sim, due + 1);
    const left = drainEvents(sim).filter((e) => e.type === 'turnaround' || e.type === 'towed-to-hangar').map((e) => e.callsign);
    expect(left.sort()).toEqual(['W0', 'W10', 'W20', 'W30']);
  });

  it("passes over a flight with no gate free for the next: TEST's T1 can't take a B77W", () => {
    const sim = createSim(TEST, { seed: 1, warmStart: warm({ T1: 2 }, { T1: [{ type: 'B77W', airline: 'DAL' }, A320('DAL')] }) });
    const parked = sim.world.ramp.aircraft.map((r) => [r.callsign, sim.world.aircraft.find((a) => a.callsign === r.callsign)?.type]);
    expect(parked).toEqual([['W0', 'A320'], ['W10', 'A320']]);
  });

  it('stops at a full terminal and says so: 5 wanted at T1, its 3 gates parked', () => {
    const sim = createSim(TEST, { seed: 1, warmStart: warm({ T1: 5 }, { T1: [A320('DAL')] }) });
    expect(sim.world.ramp.aircraft.length).toBe(3);
    expect(drainEvents(sim)).toEqual([{ tick: 0, type: 'warm-start-short', callsign: null, terminal: 'T1', wanted: 5, parked: 3 }]);
  });

  it('throws when turnarounds are off', () => {
    expect(() => createSim(TEST, { seed: 1, turnaround: false, warmStart: FOUR })).toThrow(/warm start needs turnarounds/);
  });

  it('none given, the sim is as without the option', () => {
    expect(stateHash(createSim(TEST, { seed: 1, warmStart: { terminals: [], callsign: (k) => `W${k}` } }))).toBe(stateHash(createSim(TEST, { seed: 1 })));
  });
});
