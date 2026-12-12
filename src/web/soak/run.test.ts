// The soak runner (PLAN 1.14): a KJFK session at the peak, played by the bot and watched by the
// harness, comes back with its report.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import { GRIDLOCK_S } from '../../sim/rules.ts';
import { addAircraft, applyCommand, createSim, removeAircraft, step, TICK_HZ, type Sim } from '../../sim/sim.ts';
import { parseTerse } from '../../sim/terse.ts';
import { KJFK_FLOWS } from '../../sim/test/kjfk-flows.ts';
import { gridlockToZap, runSession, sessionFailure } from './run.ts';
import { peakRates } from './traffic.ts';

const airport = loadAirport(kjfkBase, kjfkOverrides);
/** The 31s' peak, from KJFK's data (3A.3). */
const PEAK = peakRates(airport);

describe('the soak runner (1.14)', () => {
  it('plays 5 minutes of KJFK at the peak, seed 1: no failure, traffic moving, the session running', () => {
    const r = runSession({ airport, seed: 1, minutes: 5, rates: PEAK, flows: KJFK_FLOWS });
    expect(r.failure).toBeNull();
    expect(r.session).toEqual({ state: 'running' });
    expect(r.sim.world.rules.gridlocks).toEqual([]);
    expect(r.report.counts.seen).toBeGreaterThan(0);
    expect(r.bot.clearances).toBeGreaterThan(0);
  }, 60_000);

  it('stops at the first failure and says what it was: every bound 1 s, an aircraft standing still is stuck within the first minutes', () => {
    const bounds = { checkInToTakeoffS: 1, acceptedToTakeoffS: 1, clearToGateS: 1, clearToGateHoldingS: 1, rampAcceptedToGateS: 1, crossingApprovalS: 1, unmovedS: 1, sameBlockerS: 1, pushDeadlockS: 1 };
    const r = runSession({ airport, seed: 1, minutes: 5, rates: PEAK, flows: KJFK_FLOWS, bounds });
    expect(r.failure).toMatch(/^stuck: /);
    expect(r.minutes).toBeLessThan(5);
  }, 60_000);
});

describe('which gridlock the soak breaks (gridlockToZap; 1.14, Q 2026-11-22: zap ground-only gridlocks the bot causes)', () => {
  const TEST = indexAirport(loadAirport(testAirport));
  const say = (sim: Sim, text: string) => {
    const parsed = parseTerse(text);
    if (!parsed.ok) throw new Error(parsed.error.message);
    applyCommand(sim, parsed.command);
  };
  /** rules.test.ts's head-on on TEST's A, between aTC and aJ: stepped until it's a jam. */
  const headOn = (): Sim => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aTC', arrivedVia: 'aC-aTC' } });
    addAircraft(sim, { callsign: 'JBU11', type: 'A320', at: { kind: 'node', node: 'aJ', arrivedVia: 'aJ-aH1' } });
    say(sim, 'DAL4 taxi 27 via A');
    say(sim, 'JBU11 taxi ramp T2 via A TC');
    while (sim.world.rules.jams.length === 0) {
      if (sim.world.tick > 3000) throw new Error('no standoff');
      step(sim, 1);
    }
    return sim;
  };

  it('a ground head-on: none before its last tick, then its first member, with the other; zapped, the session runs on', () => {
    const sim = headOn();
    const [jam] = sim.world.rules.jams;
    expect(jam?.members).toEqual(['DAL4', 'JBU11']);
    step(sim, GRIDLOCK_S * TICK_HZ - 2);
    expect(gridlockToZap(sim)).toBeNull();
    step(sim, 1);
    expect(sim.world.tick - (jam?.since ?? 0)).toBe(GRIDLOCK_S * TICK_HZ - 1);
    expect(gridlockToZap(sim)).toEqual({ callsign: 'DAL4', others: ['JBU11'] });
    removeAircraft(sim, 'DAL4');
    step(sim, 2 * GRIDLOCK_S * TICK_HZ);
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
  });

  it("not one with an aircraft in it that isn't ground's: that gridlock is the sim's, logged, and it fails the run (3A.8: the session runs on)", () => {
    const sim = headOn();
    step(sim, GRIDLOCK_S * TICK_HZ - 1);
    // A pure check on the jam's members: one of them made tower's here (no tower movement on A to set up).
    const dal4 = sim.world.aircraft.find((a) => a.callsign === 'DAL4');
    if (!dal4) throw new Error('no DAL4');
    dal4.controller = 'tower';
    expect(gridlockToZap(sim)).toBeNull();
    expect(sessionFailure(sim)).toBeNull();
    step(sim, 1);
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sessionFailure(sim)).toBe(`gridlock at tick ${sim.world.tick}: DAL4, JBU11 (origin mixed)`);
  });
});
