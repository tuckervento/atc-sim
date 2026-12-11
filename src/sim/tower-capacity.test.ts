// A mixed runway's capacity (Q, 2026-11-15): with a full departure queue and 15 arrivals an
// hour, tower launches about one departure every 2 minutes. For 1 simulated hour, on KJFK 31L
// and TEST 27: ≥ 28 takeoffs (aiming for 30), ≥ 14 landings, and no go-arounds.
//
// The queue is kept full: whenever no ground aircraft is near its back, another departure
// appears there, cleared to the runway and handed to tower. Arrivals leave as soon as they call
// ground (as if taxied away), so exits stay free.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport, type AirportIndex } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { addAircraft, applyCommand, createSim, drainEvents, listAircraft, removeAircraft, step, type Session } from './sim.ts';
import type { AircraftTypeCode } from './aircraft-types.ts';
import { parseTerse } from './terse.ts';
import { seeds } from './test/deep.ts';

const TEST = indexAirport(loadAirport(testAirport));
const KJFK = indexAirport(loadAirport(kjfkBase, kjfkOverrides));

interface Queue {
  airport: AirportIndex;
  runwayEnd: string;
  /** The back of the departure queue: where each new departure appears. */
  node: string;
  arrivedVia: string;
  clearance: string;
}

const QUEUES: Record<string, Queue> = {
  // The back of the 31L line on Z (kjfk.test.ts).
  'KJFK 31L': { airport: KJFK, runwayEnd: '31L', node: 'n46547996', arrivedVia: 'w162541297-n46547996-n45355700', clearance: 'taxi 31L via Z, monitor tower' },
  // The back of 27's line on A, east of 18/36.
  'TEST 27': { airport: TEST, runwayEnd: '27', node: 'aP1', arrivedVia: 'aH2-aP1', clearance: 'taxi 27 via A, monitor tower' },
};

/** One simulated hour with the queue kept full and `perHour` arrivals: the runway's ops. */
function capacity(q: Queue, perHour: number, seed: number): { takeoffs: number; landings: number; goArounds: number; session: Session; gridlocks: number } {
  const sim = createSim(q.airport, { seed, arrivals: [{ runwayEnd: q.runwayEnd, perHour, flight: (n) => ({ callsign: `AAL${n + 1}`, type: 'A321' }) }] });
  const back = q.airport.nodes.get(q.node);
  if (!back) throw new Error(`no node ${q.node}`);
  const counts = { takeoffs: 0, landings: 0, goArounds: 0 };
  let n = 0;
  for (let t = 0; t < 60 * 60 * 10; t++) {
    if (!listAircraft(sim).some((a) => !a.airborne && Math.hypot(a.nose[0] - back.x, a.nose[1] - back.y) < 120)) {
      const callsign = `JBU${++n}`;
      addAircraft(sim, { callsign, type: 'A320', at: { kind: 'node', node: q.node, arrivedVia: q.arrivedVia } });
      const parsed = parseTerse(`${callsign} ${q.clearance}`);
      if (!parsed.ok) throw new Error(parsed.error.message);
      applyCommand(sim, parsed.command);
    }
    step(sim, 1);
    for (const e of drainEvents(sim)) {
      if (e.type === 'clear-of-runway') removeAircraft(sim, e.callsign);
      if (e.type === 'took-off') counts.takeoffs++;
      if (e.type === 'landed') counts.landings++;
      if (e.type === 'go-around') counts.goArounds++;
    }
  }
  return { ...counts, session: sim.world.session, gridlocks: sim.world.rules.gridlocks.length };
}

describe('a mixed runway’s capacity (Q, 2026-11-15)', () => {
  for (const name of Object.keys(QUEUES)) {
    it(`acceptance: with a full departure queue and 15 arrivals an hour, ≥ 28 takeoffs and ≥ 14 landings an hour, no go-arounds — ${name}`, () => {
      const q = QUEUES[name];
      if (!q) throw new Error(name);
      for (const seed of name === 'KJFK 31L' ? seeds(3, 1) : [1, 2, 3]) {
        const got = capacity(q, 15, seed);
        console.info(`${name}, seed ${seed}, 15 arrivals an hour:`, JSON.stringify(got));
        // No collision ended it, and no gridlock was logged (rules.ts): the counts alone wouldn't show one.
        expect(got.session, `${name} seed ${seed}`).toEqual({ state: 'running' });
        expect(got.gridlocks, `${name} seed ${seed}`).toBe(0);
        expect(got.goArounds, `${name} seed ${seed}`).toBe(0);
        expect(got.landings, `${name} seed ${seed}`).toBeGreaterThanOrEqual(14);
        expect(got.takeoffs, `${name} seed ${seed}`).toBeGreaterThanOrEqual(28);
      }
    }, 120_000); // about 32 s alone; over 60 under the full parallel suite (3D.1, Q OK'd)
  }
});

// The 31s at the FAA peak (1.14a; Q, 2026-11-17): 81 operations an hour, 40 arrivals and 41
// departures. Both departure lines (31L on Z, 31R on YA) are kept full of departures in KJFK's
// generated fleet mix (trafficFor, measured over seeds 1–5: CWT B 58%, F 33%, G 7%, C 2%, A 1%),
// with 15 arrivals an hour on 31L and 25 on 31R, where arrivals have priority (Q's split). This
// is 1.14's soak configuration.

/** KJFK's generated departure mix, 50 slots: B77W 20%, B789 14%, A333 and A359 12%, A321 12%, … */
const PEAK_MIX: Record<AircraftTypeCode, number> = { B77W: 10, B789: 7, A333: 6, A359: 6, B763: 1, A388: 1, A321: 6, B738: 5, A320: 4, B739: 1, E175: 3 };

/** The mix in a seeded order (a fixed LCG shuffle), so wake pairs vary by seed. */
function peakTypes(seed: number): AircraftTypeCode[] {
  const types = Object.entries(PEAK_MIX).flatMap(([t, n]) => Array<AircraftTypeCode>(n).fill(t as AircraftTypeCode));
  let s = (seed * 2654435761) % 4294967296;
  for (let i = types.length - 1; i > 0; i--) {
    s = (s * 1664525 + 1013904223) % 4294967296;
    const j = s % (i + 1);
    [types[i], types[j]] = [types[j] as AircraftTypeCode, types[i] as AircraftTypeCode];
  }
  return types;
}

/** Where each 31s line is kept full: a new departure appears there whenever no ground aircraft is near. */
const PEAK_LINES: { runwayEnd: string; node: string; arrivedVia: string; clearance: string }[] = [
  { runwayEnd: '31L', node: 'n46547996', arrivedVia: 'w162541297-n46547996-n45355700', clearance: 'taxi 31L via Z, monitor tower' },
  // Y/YA, the 31R line's middle, coming up Y from F (the way in from the south).
  { runwayEnd: '31R', node: 'n45360769', arrivedVia: 'w586977161-n460010260-n45360769', clearance: 'taxi 31R via YA, monitor tower' },
];

function peak(seed: number): { takeoffs: Record<string, number>; landings: number; goArounds: number; session: Session; gridlocks: number } {
  const types = peakTypes(seed);
  const arrivals = [
    { runwayEnd: '31L', perHour: 15 },
    { runwayEnd: '31R', perHour: 25 },
  ].map((a, i) => ({ ...a, flight: (n: number) => ({ callsign: `AR${i}${n + 1}`, type: types[(n * 7 + i * 3) % types.length] as AircraftTypeCode }) }));
  const sim = createSim(KJFK, { seed, arrivals });
  const counts = { takeoffs: { '31L': 0, '31R': 0 } as Record<string, number>, landings: 0, goArounds: 0 };
  const runwayOf = new Map<string, string>();
  let n = 0;
  for (let t = 0; t < 60 * 60 * 10; t++) {
    for (const line of PEAK_LINES) {
      const at = KJFK.nodes.get(line.node);
      if (!at) throw new Error(`no node ${line.node}`);
      if (listAircraft(sim).some((a) => !a.airborne && Math.hypot(a.nose[0] - at.x, a.nose[1] - at.y) < 120)) continue;
      const callsign = `DP${++n}`;
      addAircraft(sim, { callsign, type: types[n % types.length] as AircraftTypeCode, at: { kind: 'node', node: line.node, arrivedVia: line.arrivedVia } });
      const parsed = parseTerse(`${callsign} ${line.clearance}`);
      if (!parsed.ok) throw new Error(parsed.error.message);
      applyCommand(sim, parsed.command);
      runwayOf.set(callsign, line.runwayEnd);
    }
    step(sim, 1);
    for (const e of drainEvents(sim)) {
      if (e.type === 'clear-of-runway') removeAircraft(sim, e.callsign);
      if (e.type === 'took-off') counts.takeoffs[runwayOf.get(e.callsign) ?? '?'] = (counts.takeoffs[runwayOf.get(e.callsign) ?? '?'] ?? 0) + 1;
      if (e.type === 'landed') counts.landings++;
      if (e.type === 'go-around') counts.goArounds++;
    }
  }
  return { ...counts, session: sim.world.session, gridlocks: sim.world.rules.gridlocks.length };
}

describe('the 31s at the FAA peak (1.14a)', () => {
  it('acceptance: with both lines full in the generated mix and 15 + 25 arrivals an hour, ≥ 41 takeoffs and ≥ 39 landings an hour, no go-arounds (KJFK)', () => {
    for (const seed of seeds(3, 1)) {
      const got = peak(seed);
      console.info(`KJFK 31s peak, seed ${seed}:`, JSON.stringify(got));
      expect(got.session, `seed ${seed}`).toEqual({ state: 'running' });
      expect(got.gridlocks, `seed ${seed}`).toBe(0);
      expect(got.goArounds, `seed ${seed}`).toBe(0);
      expect(got.landings, `seed ${seed}`).toBeGreaterThanOrEqual(39);
      expect((got.takeoffs['31L'] ?? 0) + (got.takeoffs['31R'] ?? 0), `seed ${seed}`).toBeGreaterThanOrEqual(41);
    }
  }, 120_000); // as above: room for the parallel suite (3D.1, Q OK'd)
});
