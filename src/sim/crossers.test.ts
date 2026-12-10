// Crossers obey without second-guessing (PLAN 3D.1; PRD §4.5): an aircraft cleared across a
// runway doesn't yield to tower's movers at the runway's crossing node (traffic.ts,
// "Converging"). Before 3D.1 it did, but only there (3D.1's probes): a crosser already moving
// near the runway as an arrival rolls within LOOKAHEAD_M (300 m) of its crossing. An airborne
// arrival is no one's traffic, and one farther than the lookahead was never yielded to; a crosser
// starting from the hold line can't reach the arrival's path in the 4–7 s the lookahead gives at
// rollout speed. So the state is set up directly, as traffic-converging.test.ts does.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { edgesAt, indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { LOOKAHEAD_M } from './movement.ts';
import { addAircraft, applyCommand, createSim, drainEvents, getAircraft, step, type Sim } from './sim.ts';
import { parseTerse } from './terse.ts';
import { occupancyOf, trafficStop } from './traffic.ts';

const KJFK = indexAirport(loadAirport(kjfkBase, kjfkOverrides));

function transmit(sim: Sim, text: string): void {
  const result = parseTerse(text);
  if (!result.ok) throw new Error(`'${text}' doesn't parse: ${result.error.message}`);
  applyCommand(sim, result.command);
}

function aircraft(sim: Sim, callsign: string) {
  const ac = sim.world.aircraft.find((a) => a.callsign === callsign);
  if (!ac) throw new Error(`no ${callsign}`);
  return ac;
}

/** Meters along `ac`'s track from its nose to `node`'s first visit (negative: past it). */
function shortOf(ac: ReturnType<typeof aircraft>, node: string): number {
  const i = ac.track.nodes.indexOf(node);
  const at = ac.track.nodeAt[i];
  if (i < 0 || at === undefined) throw new Error(`${ac.callsign}'s track doesn't pass ${node}`);
  return at - ac.s;
}

/** ARR1's distance short of W's crossing when ICE1 is let go. */
const ARR_SHORT_M = 250;
/**
 * ICE1, let go: this far short of the crossing (about 34 m past its hold line, which is about
 * 84 m short: 31R's area is wide at W), at this speed.
 */
const [ICE_SHORT_M, ICE_MPS] = [50, 5];

/**
 * KJFK 31R at W (tower.test.ts's ICE1): ARR1 lands on 31R and goes off at V, so it rolls through
 * W's crossing (1,932 m down the centerline; V is at 2,320). ICE1, on W north of 31R, is cleared
 * to cross it (a stale clearance: tower never approved it). It's held until ARR1 is ARR_SHORT_M
 * short of the crossing, then let go ICE_SHORT_M short of it at ICE_MPS, moving toward it.
 */
function crossingAhead() {
  const sim = createSim(KJFK, { seed: 1 });
  addAircraft(sim, { callsign: 'ARR1', type: 'A320', terminal: 'T4', at: { kind: 'final', runwayEnd: '31R', distanceM: 3000 } });
  transmit(sim, 'tower exits 31R V');
  addAircraft(sim, { callsign: 'ICE1', type: 'A320', at: { kind: 'node', node: 'n8025529402', arrivedVia: 'w1356065547-n46568719-n8025529402' } });
  transmit(sim, 'ICE1 taxi ramp T7 via W, cross 31R');
  const ice = aircraft(sim, 'ICE1');
  const crossing = ice.track.nodes.find((n) => edgesAt(KJFK, n).some((e) => e.kind === 'runway' && e.runway === '13L/31R'));
  if (crossing === undefined) throw new Error("ICE1's track doesn't cross 31R");
  // Held where it is (a held aircraft isn't converging on anything) until ARR1 is there.
  ice.holdPosition = true;
  const arr = aircraft(sim, 'ARR1');
  const rolling = () => sim.world.tower.arrivals.find((a) => a.callsign === 'ARR1')?.committed === true && !arr.airborne;
  for (let t = 0; t < 3000 && !(rolling() && shortOf(arr, crossing) <= ARR_SHORT_M); t++) step(sim, 1);
  expect(rolling()).toBe(true);
  expect(shortOf(arr, crossing)).toBeGreaterThan(ARR_SHORT_M - 10);
  Object.assign(ice, { holdPosition: false, s: ice.s + shortOf(ice, crossing) - ICE_SHORT_M, v: ICE_MPS });
  expect(shortOf(ice, crossing)).toBeCloseTo(ICE_SHORT_M, 6);
  return { sim, ice, arr, crossing };
}

describe('crossers (3D.1): a crosser moving onto a runway as an arrival rolls toward its crossing (KJFK 31R at W)', () => {
  it("it doesn't plan to stop for the arrival, and goes on into its path", () => {
    const { sim, ice, arr, crossing } = crossingAhead();
    const stop = trafficStop(sim.index, occupancyOf(sim), ice, LOOKAHEAD_M);
    expect(stop?.behind).not.toBe('ARR1');
    let intoPath = false;
    while (shortOf(arr, crossing) > 0 && !intoPath) {
      step(sim, 1);
      if (shortOf(ice, crossing) < arr.wingspanM / 2) intoPath = true;
    }
    expect(intoPath).toBe(true);
  });
});

describe('crossers (3D.1): only runway crossings change', () => {
  it("taxiing traffic still gives way to tower's movers at a taxiway junction: tower.test.ts's B/V case (KJFK, 31R exit V; C3 seed 1)", () => {
    const [config] = kjfkOverrides.configurations.add;
    if (!config) throw new Error('KJFK has no configuration');
    const [l, r] = config.runways;
    if (!l || !r) throw new Error('the 31s have two runways');
    const overrides = { ...kjfkOverrides, configurations: { add: [{ ...config, runways: [l, { ...r, arrivalExits: ['x31R-V'], exitOrder: undefined }] }] } };
    const sim = createSim(indexAirport(loadAirport(kjfkBase, overrides)), { seed: 1 });
    addAircraft(sim, { callsign: 'JBU1', type: 'A320', at: { kind: 'final', runwayEnd: '31R', distanceM: 3000 } });
    const bv = KJFK.nodes.get('n1744034740');
    if (!bv) throw new Error('no B/V');
    expect(edgesAt(KJFK, 'n1744034740').some((e) => e.kind === 'runway')).toBe(false);
    let nearest = Infinity;
    let cleared = false;
    for (let t = 0; t < 1600 && !cleared; t++) {
      sim.world.tower.exitGuards = [];
      if (t === 560) {
        addAircraft(sim, { callsign: 'ICE1', type: 'B738', at: { kind: 'node', node: 'n47017854', arrivedVia: 'w162535324-n45295623-n47017854' } });
        transmit(sim, 'ICE1 taxi 31R via B YA');
      }
      step(sim, 1);
      cleared = drainEvents(sim).some((e) => e.type === 'clear-of-runway');
      if (t >= 560) {
        const [x, y] = getAircraft(sim, 'ICE1').nose;
        nearest = Math.min(nearest, Math.hypot(x - bv.x, y - bv.y));
      }
    }
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(cleared).toBe(true);
    // As tower.test.ts asks: ICE1's nose stays the A320's half-span plus SPACING_M off B/V.
    expect(nearest).toBeGreaterThanOrEqual(35.8 / 2 + 20 - 0.5);
  });
});
