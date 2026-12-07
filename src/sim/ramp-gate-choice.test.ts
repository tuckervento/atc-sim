// Which gate the ramp gives (Q, 3A.10: best fit over random): among the free gates a type can use
// (its airline's first, as before), the smallest, by the widest type each can take; ties at random.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { AIRCRAFT_TYPES, type AircraftTypeCode } from './aircraft-types.ts';
import { departurePlansFor } from './ramp.ts';
import { createSim, step, type Sim } from './sim.ts';

const KJFK = indexAirport(loadAirport(kjfkBase, kjfkOverrides));

/** The widest type a gate can take (its stand fits and it can push back), meters; 0 for none. Worked out here, not by the ramp's own helper. */
function widestAt(sim: Sim, gate: string): number {
  const spans = (Object.keys(AIRCRAFT_TYPES) as AircraftTypeCode[]).filter((t) => !('unable' in departurePlansFor(sim, gate, t))).map((t) => AIRCRAFT_TYPES[t].wingspanM);
  return Math.max(0, ...spans);
}

describe('gate choice: best fit', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])('seed %i: an A321 with no airline spawned at an empty KJFK T8 gets one of its smallest gates it fits', (seed) => {
    const sim = createSim(KJFK, { seed, departures: [{ perHour: 1, flight: (n) => ({ callsign: `TST${n + 1}`, type: 'A321', terminal: 'T8' }) }] });
    step(sim, 1);
    const gate = sim.world.ramp.aircraft[0]?.gate;
    if (!gate) throw new Error('nothing spawned');
    const fits = KJFK.airport.gates.filter((g) => g.terminal === 'T8' && !('unable' in departurePlansFor(sim, g.id, 'A321')));
    const smallest = Math.min(...fits.map((g) => widestAt(sim, g.id)));
    expect(smallest).toBe(AIRCRAFT_TYPES.A321.wingspanM);
    expect(widestAt(sim, gate), `seed ${seed}: ${gate}`).toBe(smallest);
  });
});
