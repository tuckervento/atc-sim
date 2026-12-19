// The scoring path's long run (review-fixes 3.1): every departure handed to tower takes off, and
// every arrival handed to ramp reaches its gate, each within its bound (run.ts, TO_TAKEOFF_MIN and
// TO_GATE_MIN). Only a handoff at least its bound old can be judged (judgeHandoffs), so the run is
// twice the bounds, and judging none fails it. Too slow for `npm test`, which has the same session
// at 30 minutes (scoring-path.test.ts); the smoke check and the soak both run this one.
//
// Nothing is zapped here, unlike the soak's seeds: an aircraft stuck past the harness's bounds
// fails the run, the bot's fault or the sim's.

import { expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import { TICK_HZ } from '../../sim/sim.ts';
import { KJFK_FLOWS } from '../../sim/test/kjfk-flows.ts';
import { judgeHandoffs, runSession, TO_GATE_MIN, TO_TAKEOFF_MIN, type Handoff } from './run.ts';
import { SOAK_RELEASES, SOAK_TRAFFIC_MANAGER } from './soak.ts';
import { peakRates } from './traffic.ts';

const MINUTES = 60;

it(`the scoring path, KJFK at the peak, seed 1, ${MINUTES} min: every departure handed to tower takes off within ${TO_TAKEOFF_MIN} min, every arrival handed to ramp reaches its gate within ${TO_GATE_MIN} min`, () => {
  if (!SOAK_TRAFFIC_MANAGER) throw new Error('no traffic manager at the peak');
  const airport = loadAirport(kjfkBase, kjfkOverrides);
  const r = runSession({ airport, seed: 1, minutes: MINUTES, rates: peakRates(airport), flows: KJFK_FLOWS, releases: SOAK_RELEASES, trafficManager: SOAK_TRAFFIC_MANAGER });
  const endTick = r.sim.world.tick;
  const tower = judgeHandoffs(r.handoffs, 'tower', TO_TAKEOFF_MIN, endTick);
  const ramp = judgeHandoffs(r.handoffs, 'ramp', TO_GATE_MIN, endTick);
  const slowest = (judged: Handoff[]) => Math.max(0, ...judged.flatMap((h) => (h.scoredTick === null ? [] : [(h.scoredTick - h.tick) / TICK_HZ / 60]))).toFixed(1);
  console.info(
    `scoring path KJFK seed 1, ${r.minutes.toFixed(0)} min: handed to tower, ${tower.judged.length} judged, ${tower.late.length} late (slowest takeoff ${slowest(tower.judged)} min); ` +
      `handed to ramp, ${ramp.judged.length} judged, ${ramp.late.length} late (slowest to its gate ${slowest(ramp.judged)} min); failure ${r.failure ?? 'none'}; wall ${r.wallS.toFixed(0)} s`,
  );
  expect(r.failure).toBeNull();
  expect(r.session).toEqual({ state: 'running' });
  expect(r.sim.world.rules.gridlocks).toEqual([]);
  expect(tower.judged.length, 'handoffs to tower old enough to judge').toBeGreaterThan(0);
  expect(ramp.judged.length, 'handoffs to ramp old enough to judge').toBeGreaterThan(0);
  expect(tower.late).toEqual([]);
  expect(ramp.late).toEqual([]);
});
