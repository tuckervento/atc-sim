// Warm start in the game (PLAN 3A.10): a session opens with its gates already holding about the
// level's steady-state number of aircraft, partway through their turnarounds, so departures run at
// the level's rate from the start.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import { departurePlanFor, TURNAROUND_DEPART_SHARE } from '../../sim/ramp.ts';
import { createSim, drainEvents, removeAircraft, step, TICK_HZ } from '../../sim/sim.ts';
import { createSession } from './session.ts';
import { levelRates, levelTraffic, levelTurnaround, peakTrafficOf } from './traffic.ts';

const KJFK = loadAirport(kjfkBase, kjfkOverrides);
const TEST = loadAirport(testAirport);

/** The level's steady-state gate occupancy, by Little's law: arrivals an hour × each terminal's share × its mean time at a gate. */
function expectedOccupancy(seed: number): number {
  const peak = peakTrafficOf(KJFK);
  if (!peak) throw new Error('KJFK has no peak traffic');
  const rates = levelRates(peak, 'moderate');
  const traffic = levelTraffic(KJFK, seed, rates, createSim(indexAirport(KJFK), { seed }), levelTurnaround('moderate'));
  const arrivalsPerHour = Object.values(rates.arrivalsPerHour).reduce((sum, n) => sum + n, 0);
  return traffic.terminals.reduce((sum, t) => sum + (arrivalsPerHour * t.share * t.meanGateS) / 3600, 0);
}

describe('warm start leaves room for arrivals (Q)', () => {
  it("parks at most half a terminal's usable gates: TEST's traffic would fill T1's 3, so 1, and no terminal is full", () => {
    for (const level of ['light', 'moderate', 'busy', 'peak'] as const) {
      const session = createSession(TEST, { seed: 1, level });
      expect(session.sim.world.ramp.aircraft.length, level).toBe(1);
      expect(drainEvents(session.sim).filter((e) => e.type === 'warm-start-short'), level).toEqual([]);
    }
  });
});

describe('warm start at every level (KJFK)', () => {
  // Busy seed 3 threw before candidates with no gate free were passed over (3A.10, option 1).
  it('opens a session at every level, seeds 1-5, without throwing; moderate within 15% of its steady state', () => {
    const counts: string[] = [];
    for (const level of ['light', 'moderate', 'busy', 'peak'] as const) {
      for (const seed of [1, 2, 3, 4, 5]) {
        const parked = createSession(KJFK, { seed, level }).sim.world.ramp.aircraft.length;
        counts.push(`${level} ${seed}: ${parked}`);
        if (level === 'moderate') expect(Math.abs(parked - expectedOccupancy(seed)) / expectedOccupancy(seed), `moderate seed ${seed}`).toBeLessThanOrEqual(0.15);
      }
    }
    console.info(`warm start parked: ${counts.join(', ')}`);
  }, 120_000);
});

describe('warm start (KJFK, moderate)', () => {
  it.each([1, 2, 3])('seed %i: gates held at the start are within 15% of the steady-state occupancy, one aircraft to a gate, each at a gate its type can leave', (seed) => {
    const session = createSession(KJFK, { seed, level: 'moderate' });
    const sim = session.sim;
    expect(sim.world.tick).toBe(0);
    const parked = sim.world.ramp.aircraft.filter((r) => r.phase === 'parked');
    const expected = expectedOccupancy(seed);
    expect(Math.abs(parked.length - expected) / expected, `${parked.length} parked, expected ${expected.toFixed(1)}`).toBeLessThanOrEqual(0.15);
    expect(new Set(parked.map((r) => r.gate)).size).toBe(parked.length);
    for (const r of parked) {
      const ac = sim.world.aircraft.find((a) => a.callsign === r.callsign);
      if (!ac) throw new Error(`${r.callsign}: no aircraft`);
      expect(departurePlanFor(sim, r.gate, ac.type), `${r.callsign} at ${r.gate}`).not.toHaveProperty('unable');
      expect(session.terminals.get(r.callsign)).toBe(ac.terminal);
    }
  }, 60_000);

  // What the ramp offers the player, not how it's played: each departure is taken away as it calls
  // (so none sits idle at a ramp exit in the next one's way), each arrival as it clears the runway.
  it.each([1, 2, 3])("seed %i: departures checking in over the first 60 min are within 25% of the level's 20.5 an hour", (seed) => {
    const peak = peakTrafficOf(KJFK);
    if (!peak) throw new Error('KJFK has no peak traffic');
    const perHour = levelRates(peak, 'moderate').departuresPerHour;
    expect(perHour).toBe(20.5);
    const sim = createSession(KJFK, { seed, level: 'moderate' }).sim;
    let checkIns = 0;
    for (let t = 0; t < 60 * 60 * TICK_HZ; t++) {
      step(sim, 1);
      for (const e of drainEvents(sim)) {
        if (e.type === 'check-in') checkIns += 1;
        if (e.type === 'check-in' || e.type === 'clear-of-runway') removeAircraft(sim, e.callsign);
      }
    }
    expect(Math.abs(checkIns - perHour) / perHour, `${checkIns} check-ins in 60 min`).toBeLessThanOrEqual(0.25);
  }, 120_000);
});
