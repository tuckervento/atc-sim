// See-and-avoid (traffic.ts) for two aircraft converging on a junction, both moving: the later
// one yields. investigations/merge-throughput-17-takeoffs.md: on TEST, an arrival turning off C
// onto A and a departure taxiing east on A met at the C/A junction and collided; neither was on
// the other's track or at the junction until it was too late to stop.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { edgeLength, indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { addAircraft, applyCommand, createSim, footprintsOverlap, getSession, step, type Sim } from './sim.ts';
import { nextStop } from './stops.ts';
import { parseTerse } from './terse.ts';
import { occupancyOf, trafficStop } from './traffic.ts';

const TEST = indexAirport(loadAirport(testAirport));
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

/** Steps `ticks`, failing at the first tick two footprints overlap. */
function stepClear(sim: Sim, ticks: number, pairs: [string, string][]): void {
  for (let t = 0; t < ticks; t++) {
    step(sim, 1);
    for (const [a, b] of pairs) {
      if (footprintsOverlap(sim, a, b)) throw new Error(`tick ${sim.world.tick}: ${a} and ${b} overlap`);
    }
  }
}

/**
 * ARR1 on C and DEP1 on A, both cleared through the C/A junction (aC) and moving: ARR1
 * `arrDistanceM` short of it at `arrV`, DEP1 `depDistanceM` short at `depV`.
 */
function converging(arrDistanceM: number, arrV: number, depDistanceM: number, depV: number, arrClearance = 'taxi ramp via C R:A TC'): Sim {
  const sim = createSim(TEST, { seed: 1 });
  // C runs 110 m from cHN north to aC; A 200 m from aTB east to aC.
  addAircraft(sim, { callsign: 'ARR1', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'edge', edge: 'aC-cHN', from: 'cHN', distanceM: 110 - arrDistanceM } });
  addAircraft(sim, { callsign: 'DEP1', type: 'A320', at: { kind: 'edge', edge: 'aTB-aC', from: 'aTB', distanceM: 200 - depDistanceM } });
  transmit(sim, `ARR1 ${arrClearance}`);
  transmit(sim, 'DEP1 taxi 27 via A, cross 36');
  const [arr, dep] = [aircraft(sim, 'ARR1'), aircraft(sim, 'DEP1')];
  expect([at(arr, 'aC') - arr.s, at(dep, 'aC') - dep.s]).toEqual([arrDistanceM, depDistanceM]);
  [arr.v, dep.v] = [arrV, depV];
  return sim;
}

/** Who `callsign`'s nearest traffic stop is for, and where (meters short of aC). null: none. */
function stopFor(sim: Sim, callsign: string): { behind: string; shortOfJunctionM: number } | null {
  const ac = aircraft(sim, callsign);
  const stop = trafficStop(sim.index, occupancyOf(sim), ac, 300);
  return stop === null ? null : { behind: stop.behind, shortOfJunctionM: at(ac, 'aC') - stop.at };
}

/** Meters along `ac`'s track to `node`'s first visit. */
function at(ac: ReturnType<typeof aircraft>, node: string): number {
  const i = ac.track.nodes.indexOf(node);
  const s = ac.track.nodeAt[i];
  if (i < 0 || s === undefined) throw new Error(`${ac.callsign}'s track doesn't pass ${node}`);
  return s;
}

describe('see-and-avoid: two aircraft converging on a junction', () => {
  it('TEST C/A junction: an arrival turning off C onto A and a departure on A, both starting about 100 m out, both get through without overlapping', () => {
    const sim = createSim(TEST, { seed: 1 });
    // The arrival, clear of 18/36 on C, northbound: 110 m to the junction (aC, 300,200).
    addAircraft(sim, { callsign: 'ARR1', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'node', node: 'cHN', arrivedVia: 'cHN-r1C' } });
    // The departure on A, eastbound, 100 m short of the junction.
    addAircraft(sim, { callsign: 'DEP1', type: 'A320', at: { kind: 'edge', edge: 'aTB-aC', from: 'aTB', distanceM: 100 } });
    transmit(sim, 'ARR1 taxi ramp via C R:A TC');
    transmit(sim, 'DEP1 taxi 27 via A, cross 36');
    const [arr, dep] = [aircraft(sim, 'ARR1'), aircraft(sim, 'DEP1')];

    // 2 min: both well past the junction at taxi speeds.
    stepClear(sim, 1200, [['ARR1', 'DEP1']]);
    expect(getSession(sim)).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
    expect(arr.s).toBeGreaterThan(at(arr, 'aC'));
    expect(dep.s).toBeGreaterThan(at(dep, 'aC'));
  });

  it('one that can no longer stop short goes first, even arriving later: DEP1 40 m out at 3 m/s (13 s) against ARR1 80 m out at 10 m/s (8 s)', () => {
    // A320 half-span 17.9 m, plus 20 m: DEP1's yield point is 2.1 m ahead, inside its 3 m to stop
    // at the hard limit. ARR1's is 42.1 m ahead, outside its 33.3 m.
    const sim = converging(80, 10, 40, 3);

    expect(stopFor(sim, 'ARR1')).toEqual({ behind: 'DEP1', shortOfJunctionM: expect.closeTo(17.9 + 20, 1) });
    expect(stopFor(sim, 'DEP1')).toBeNull();
  });

  it('an exact tie goes by callsign, and both then get through: both 60 m out, at rest', () => {
    const sim = converging(60, 0, 60, 0);

    expect(stopFor(sim, 'DEP1')).toEqual({ behind: 'ARR1', shortOfJunctionM: expect.closeTo(17.9 + 20, 1) });
    expect(stopFor(sim, 'ARR1')).toBeNull();
    stepClear(sim, 1200, [['ARR1', 'DEP1']]);
    expect(getSession(sim)).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
    const [arr, dep] = [aircraft(sim, 'ARR1'), aircraft(sim, 'DEP1')];
    expect(arr.s).toBeGreaterThan(at(arr, 'aC'));
    expect(dep.s).toBeGreaterThan(at(dep, 'aC'));
  });

  it("one held short of the junction isn't going through it, so no one yields to it: ARR1 at C's end, held short of A, against DEP1 on A 190 m out at 2 m/s", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'ARR1', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'node', node: 'cHN', arrivedVia: 'cHN-r1C' } });
    addAircraft(sim, { callsign: 'DEP1', type: 'A320', at: { kind: 'edge', edge: 'aTB-aC', from: 'aTB', distanceM: 10 } });
    transmit(sim, 'ARR1 taxi ramp via C R:A TC hs A');
    transmit(sim, 'DEP1 taxi 27 via A, cross 36');
    const [arr, dep] = [aircraft(sim, 'ARR1'), aircraft(sim, 'DEP1')];
    // Its stop, short of A, comes before the junction.
    expect(nextStop(sim.index, arr)).toMatchObject({ kind: 'clearance-hold' });
    expect(nextStop(sim.index, arr).at).toBeLessThan(at(arr, 'aC'));
    // Not held, ARR1 would go first: 110 m at the 2 m/s floor (55 s) against 190 m at 2 m/s (95 s).
    expect([at(arr, 'aC') - arr.s, at(dep, 'aC') - dep.s]).toEqual([110, 190]);
    dep.v = 2;

    expect(stopFor(sim, 'DEP1')).toBeNull();
  });

  it("a follower on the same edge in isn't converging (in line covers it): DEP2 150 m out at 10 m/s behind DEP1 60 m out at rest", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DEP1', type: 'A320', at: { kind: 'edge', edge: 'aTB-aC', from: 'aTB', distanceM: 140 } });
    addAircraft(sim, { callsign: 'DEP2', type: 'A320', at: { kind: 'edge', edge: 'aTB-aC', from: 'aTB', distanceM: 50 } });
    transmit(sim, 'DEP1 taxi 27 via A, cross 36');
    transmit(sim, 'DEP2 taxi 27 via A, cross 36');
    const [lead, follower] = [aircraft(sim, 'DEP1'), aircraft(sim, 'DEP2')];
    expect([at(lead, 'aC') - lead.s, at(follower, 'aC') - follower.s]).toEqual([60, 150]);
    // By arrival time alone DEP2 would be first: 150 m at 10 m/s (15 s) against 60 m at the 2 m/s floor (30 s).
    follower.v = 10;

    expect(stopFor(sim, 'DEP1')).toBeNull();
    // In line: SPACING_M (20 m) behind DEP1's tail, well back from the 37.9 m a yield would give.
    expect(stopFor(sim, 'DEP2')).toEqual({ behind: 'DEP1', shortOfJunctionM: expect.closeTo(60 + 37.6 + 20, 0) });
  });
});

describe('see-and-avoid at a narrow wedge: a yielder waits clear of the mover\'s lane in, not only short of the node (1.14, 0.75 seed 1 at U/A; investigations/1.14-seed1-ua-collision.md)', () => {
  // U forks at n9328929569 into a Y onto A: its west branch meets A at n1743805056, 69.7 m on, and
  // runs within 27 m of A's centerline the whole way (20.5 m at the yield point 52.6 m short of the
  // node). JBU1 (A320) comes down U for the west branch and A west; CPA1 (B77W) comes west along A
  // from n1743805057, through n1743805056 first. Yielding only short of the node, JBU1 stopped
  // under CPA1's wing and met it.
  const FORK = 'n9328929569';
  const UA = 'n1743805056';
  /** JBU1 `beforeForkM` up U's trunk from the fork at `vU`; CPA1 `beforeUaM` east of n1743805056 along A at `vA`. */
  function wedge(beforeForkM: number, beforeUaM: number, vU: number, vA: number): Sim {
    const sim = createSim(KJFK, { seed: 1 });
    const trunk: [edge: string, far: string][] = [
      ['w5784731-n9328929590-n9328929569', 'n9328929590'],
      ['w5784731-n45294124-n9328929590', 'n45294124'],
      ['w5784731-n9328929610-n45294124', 'n9328929610'],
    ];
    let d = beforeForkM;
    let uAt: { edge: string; from: string; distanceM: number } | null = null;
    for (const [edge, far] of trunk) {
      const len = edgeLength(KJFK, KJFK.edges.get(edge) ?? fail(edge));
      if (d <= len) {
        uAt = { edge, from: far, distanceM: len - d };
        break;
      }
      d -= len;
    }
    if (uAt === null) throw new Error(`${beforeForkM} m is past U's trunk here`);
    const a1 = 'w1356437398-n1743805056-n1743805057';
    const a2 = 'w1356437398-n1743805057-n45302209';
    const [l1, l2] = [a1, a2].map((e) => edgeLength(KJFK, KJFK.edges.get(e) ?? fail(e)));
    if (l1 === undefined || l2 === undefined) throw new Error('no A edges');
    const aAt = beforeUaM <= l1 ? { edge: a1, from: 'n1743805057', distanceM: l1 - beforeUaM } : { edge: a2, from: 'n45302209', distanceM: l2 - (beforeUaM - l1) };
    addAircraft(sim, { callsign: 'JBU1', type: 'A320', role: 'arrival', terminal: 'T5', at: { kind: 'edge', ...uAt } });
    addAircraft(sim, { callsign: 'CPA1', type: 'B77W', at: { kind: 'edge', ...aAt } });
    transmit(sim, 'JBU1 taxi ramp T5 via U L:A A4');
    transmit(sim, 'CPA1 taxi 31L via A L:F R:Z');
    const [u, c] = [aircraft(sim, 'JBU1'), aircraft(sim, 'CPA1')];
    expect([at(u, FORK) - u.s, at(u, UA) - u.s, at(c, UA) - c.s].map((x) => Math.round(x))).toEqual([beforeForkM, Math.round(beforeForkM + 69.7), beforeUaM]);
    [u.v, c.v] = [vU, vA];
    return sim;
  }

  it('JBU1 149.7 m out at 10 m/s, CPA1 130 m out at 9.6 m/s (they met on HEAD): JBU1 waits short of the fork, and both get through without overlapping', () => {
    const sim = wedge(80, 130, 10, 9.6);
    const u = aircraft(sim, 'JBU1');
    let waitedAt: number | null = null;
    for (let t = 0; t < 1500; t++) {
      stepClear(sim, 1, [['JBU1', 'CPA1']]);
      if (waitedAt === null && u.v === 0 && u.blockedBy === 'CPA1') waitedAt = u.s;
    }
    expect(getSession(sim).state).toBe('running');
    expect(sim.world.rules.gridlocks).toEqual([]);
    if (waitedAt === null) throw new Error('JBU1 never waited for CPA1');
    expect(waitedAt).toBeLessThan(at(u, FORK));
    for (const cs of ['JBU1', 'CPA1']) {
      const ac = aircraft(sim, cs);
      expect(ac.s, cs).toBeGreaterThan(at(ac, UA));
    }
  });
});

function fail(what: string): never {
  throw new Error(`no ${what}`);
}
