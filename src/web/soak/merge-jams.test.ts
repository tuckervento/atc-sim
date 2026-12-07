// Merges that locked at KJFK's peak once best-fit gate choice (3A.10) changed the traffic:
// investigations/best-fit-gridlock.md. A widebody turning through a junction swept its tail or
// wing into the aircraft yielding to it, stopped in the junction, and each waited on the other.
// Reproduced from the soak's own runs: the run up to just before the jam, then the sim alone.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import { footprintsOverlap, step } from '../../sim/sim.ts';
import { KJFK_FLOWS } from '../../sim/test/kjfk-flows.ts';
import { runSession } from './run.ts';
import { peakRates } from './traffic.ts';

const KJFK = loadAirport(kjfkBase, kjfkOverrides);

describe('merges at the peak (3A.10): the one that yields stops clear of the turner, and neither locks', () => {
  it.each([
    { seed: 10, fromMin: 16.5, pair: ['CCA6700', 'AMX9459'], where: 'J/Z: a B77W from J turning onto Z for the 31L hold past a B738 waiting on Z east' },
    { seed: 1, fromMin: 27.0, pair: ['THY5498', 'VIR8257'], where: 'B/J (a 43° Y): an A359 from B turning onto J while an A333 on J north yields to it' },
  ])('seed $seed, $where', ({ seed, fromMin, pair }) => {
    const r = runSession({ airport: KJFK, seed, minutes: fromMin, rates: peakRates(KJFK), flows: KJFK_FLOWS });
    expect(r.failure).toBeNull();
    const [a, b] = pair as [string, string];
    for (let t = 0; t < 3 * 60 * 10; t++) {
      step(r.sim, 1);
      if (r.sim.world.aircraft.some((x) => x.callsign === a) && r.sim.world.aircraft.some((x) => x.callsign === b) && footprintsOverlap(r.sim, a, b)) throw new Error(`tick ${r.sim.world.tick}: ${a} and ${b} overlap`);
    }
    expect(r.sim.world.session).toEqual({ state: 'running' });
    expect(r.sim.world.rules.gridlocks.filter((g) => g.aircraft.some((p) => pair.includes(p.callsign)))).toEqual([]);
  }, 120_000);
});
