// Ramp metering (Phase 3 PLAN 3B.4): when departures are backed up, and the demand it counts.

import { describe, expect, it } from 'vitest';
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { backupCause, departureDemand, METER_PER_END, meterCapacity, PLAYER_WAIT_S } from './metering.ts';
import { TICK_HZ } from './movement.ts';
import { addAircraft, applyCommand, createSim, getAircraft, step, type Sim } from './sim.ts';
import { parseTerse } from './terse.ts';

const TEST = indexAirport(loadAirport(testAirport));

describe('ramp metering: capacity and demand', () => {
  it('capacity: METER_PER_END for each end the configuration departs from (TEST west: 27 only)', () => {
    expect(meterCapacity(createSim(TEST, { seed: 1 }))).toBe(METER_PER_END);
  });

  it('demand: departures out of their gates and not airborne; not one still at its gate, nor an arrival', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'gate', gate: 'T1-2' } });
    addAircraft(sim, { callsign: 'DAL2', type: 'A320', at: { kind: 'node', node: 'aD', arrivedVia: 'a7-aD' } });
    addAircraft(sim, { callsign: 'UAE3', type: 'A320', role: 'arrival', at: { kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' } });
    expect(departureDemand(sim).map((a) => a.callsign)).toEqual(['DAL2']);
    const r = sim.world.ramp.aircraft.find((x) => x.callsign === 'DAL1');
    if (!r) throw new Error('DAL1 not at a gate');
    r.readyTick = 0;
    step(sim, 1);
    expect(r.phase).not.toBe('at-gate');
    expect(departureDemand(sim).map((a) => a.callsign).sort()).toEqual(['DAL1', 'DAL2']);
  });

  it("a departure parked on a pad isn't out: it neither counts toward the backup nor makes it the player's (3B.3)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'node', node: 'aH2', arrivedVia: 'r2A-aH2' } });
    const parsed = parseTerse('DAL1 taxi pad via L:P1');
    if (!parsed.ok) throw new Error(parsed.error.message);
    applyCommand(sim, parsed.command);
    // On its way, it's out; parked there, it isn't.
    expect(departureDemand(sim).map((a) => a.callsign)).toEqual(['DAL1']);
    step(sim, 3000);
    expect(getAircraft(sim, 'DAL1').status).toBe('arrived');
    expect(departureDemand(sim)).toEqual([]);
  });
});

describe("ramp metering: whose the backup is (3B.6: what's charged to the player)", () => {
  /** A departure on A, told to hold position, for over PLAYER_WAIT_S. */
  function held(release: { tick: number } | null): Sim {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } });
    const ac = sim.world.aircraft[0];
    if (!ac) throw new Error('no DAL1');
    ac.release = release;
    const parsed = parseTerse('DAL1 hold');
    if (!parsed.ok) throw new Error(parsed.error.message);
    applyCommand(sim, parsed.command);
    step(sim, (PLAYER_WAIT_S + 5) * TICK_HZ);
    return sim;
  }

  it("the player's while one waits on them; not one held for a release it's early for", () => {
    const waiting = held(null);
    expect(backupCause(waiting, departureDemand(waiting))).toBe('player');
    const early = held({ tick: 20_000 });
    expect(backupCause(early, departureDemand(early))).toBe('traffic');
  });
});
