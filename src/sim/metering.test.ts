// Ramp metering (Phase 3 PLAN 3B.4): when departures are backed up, and the demand it counts.

import { describe, expect, it } from 'vitest';
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { departureDemand, METER_PER_END, meterCapacity } from './metering.ts';
import { addAircraft, createSim, step } from './sim.ts';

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
});
