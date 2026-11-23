// The path ahead of an aircraft, and the taxiway segments with an aircraft on them (playtest PLAN P.4;
// Q: "the selected one should be highlighted ... any taxiway that currently contains a [plane]
// should be highlighted"; the junction-to-junction segment, any aircraft on it, moving or stopped).

import { describe, expect, it } from 'vitest';
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { edgePolyline, indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import type { Point } from '../airport/types.ts';
import { AIRCRAFT_TYPES } from './aircraft-types.ts';
import { addAircraft, applyCommand, createSim, drainEvents, getAircraft, occupiedSegments, step, trackAhead, type Sim, type SimEvent } from './sim.ts';
import { parseTerse } from './terse.ts';

const TEST = indexAirport(loadAirport(testAirport));

/** Applies a terse command, which must parse. */
function transmit(sim: Sim, text: string): void {
  const result = parseTerse(text);
  if (!result.ok) throw new Error(`'${text}' doesn't parse: ${result.error.message}`);
  applyCommand(sim, result.command);
}

/** Steps one tick at a time until an event matches `until`; every event drained on the way, that one last. */
function runUntil(sim: Sim, until: (e: SimEvent) => boolean, maxTicks: number): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let t = 0; t < maxTicks; t++) {
    step(sim, 1);
    for (const e of drainEvents(sim)) {
      seen.push(e);
      if (until(e)) return seen;
    }
  }
  throw new Error(`no matching event in ${maxTicks} ticks`);
}

function lengthOf(line: Point[]): number {
  let total = 0;
  for (let i = 1; i < line.length; i++) total += Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]);
  return total;
}

/** The polylines of these TEST edges, as occupiedSegments gives them (one per edge), in a stable order. */
function linesOf(...edgeIds: string[]): Point[][] {
  return edgeIds.map((id) => {
    const edge = TEST.edges.get(id);
    if (!edge) throw new Error(`no TEST edge "${id}"`);
    return edgePolyline(TEST, edge);
  });
}

/** Segments in a stable order, to compare as sets. */
function sorted(lines: Point[][]): Point[][] {
  return [...lines].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}

describe('trackAhead', () => {
  it("a cleared taxi's path ahead starts at the nose, shrinks as it moves, and is empty once it has stopped at the end (TEST 27 via A)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aP2', arrivedVia: 'aP1-aP2' } });
    expect(trackAhead(sim, 'DAL4'), 'before any clearance the track is its trail only').toEqual([]);
    transmit(sim, 'DAL4 taxi 27 via A');
    step(sim, 50);
    const early = trackAhead(sim, 'DAL4');
    expect(early.length).toBeGreaterThan(1);
    expect(early[0]).toEqual(getAircraft(sim, 'DAL4').nose);
    step(sim, 100);
    const later = trackAhead(sim, 'DAL4');
    expect(lengthOf(later)).toBeLessThan(lengthOf(early) - 1);
    expect(later.at(-1), 'the same end').toEqual(early.at(-1));
    runUntil(sim, (e) => e.type === 'arrived' && e.callsign === 'DAL4', 3000);
    step(sim, 100);
    expect(trackAhead(sim, 'DAL4')).toEqual([]);
  });
});

describe('trackAhead on the ramp', () => {
  it('a departure pushing back has a track ahead that shrinks, and ends at the ramp edge (TEST T1-3)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'gate', gate: 'T1-3' } });
    runUntil(sim, (e) => e.type === 'pushback', 15 * 60 * 10);
    step(sim, 10);
    expect(getAircraft(sim, 'DAL1').status).toBe('pushing-back');
    const early = trackAhead(sim, 'DAL1');
    expect(early.length).toBeGreaterThan(1);
    expect(early[0]).toEqual(getAircraft(sim, 'DAL1').nose);
    step(sim, 50);
    const later = trackAhead(sim, 'DAL1');
    expect(lengthOf(later)).toBeLessThan(lengthOf(early) - 1);
    expect(later.at(-1)).toEqual(early.at(-1));
    // Pushed and waiting for the tug to disconnect, the push is behind it: just the taxi-out is ahead.
    let phase = '';
    for (let t = 0; t < 3000 && phase !== 'pushed'; t++) {
      step(sim, 1);
      phase = sim.world.ramp.aircraft.find((r) => r.callsign === 'DAL1')?.phase ?? '';
    }
    expect(phase).toBe('pushed');
    const settled = trackAhead(sim, 'DAL1');
    expect(settled[0]).toEqual(getAircraft(sim, 'DAL1').nose);
    expect(settled.at(-1)).toEqual(early.at(-1));
    expect(lengthOf(settled)).toBeLessThan(lengthOf(later) + 1);
  });

  it('an arrival taxiing in to its gate has a track ahead ending at the gate (TEST T2-B1)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', airline: 'BAW', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    transmit(sim, 'BAW1 taxi ramp via TC, monitor ramp');
    runUntil(sim, (e) => e.type === 'ramp-accepted', 10 * 60 * 10);
    step(sim, 20);
    const ahead = trackAhead(sim, 'BAW1');
    expect(ahead.length).toBeGreaterThan(1);
    const node = TEST.nodes.get('gB1');
    if (!node) throw new Error('TEST has no node gB1');
    expect(ahead.at(-1)).toEqual([node.x, node.y]);
    runUntil(sim, (e) => e.type === 'arrived-at-gate', 10 * 60 * 10);
    expect(trackAhead(sim, 'BAW1')).toEqual([]);
  });
});

describe('occupiedSegments', () => {
  it('an aircraft mid-segment occupies exactly that junction-to-junction segment: A between D and TB, junctions at both ends (TEST)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'edge', edge: 'aD-aTB', from: 'aD', distanceM: 200 } });
    expect(sorted(occupiedSegments(sim))).toEqual(sorted(linesOf('aD-aTB')));
  });

  it('the segment runs through a node of two edges: A between J and the runway, both edges, stopping at J (three edges) and at the runway (TEST)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'edge', edge: 'aJ-aH1', from: 'aJ', distanceM: 100 } });
    expect(sorted(occupiedSegments(sim))).toEqual(sorted(linesOf('aJ-aH1', 'aH1-r2A')));
  });

  it('an aircraft across a junction occupies both segments: its nose 10 m past D on A, its tail still on the A before it (TEST)', () => {
    const sim = createSim(TEST, { seed: 1 });
    // At D heading east, having come along A from 7 (a spawn on an edge has no trail, so it moves there).
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aD', arrivedVia: 'a7-aD' } });
    transmit(sim, 'DAL4 taxi 27 via A');
    step(sim, 30);
    const where = getAircraft(sim, 'DAL4').location;
    if (where.kind !== 'edge' || where.edge !== 'aD-aTB') throw new Error(`expected DAL4 on aD-aTB, got ${JSON.stringify(where)}`);
    expect(where.distanceM, 'its nose has cleared the junction by less than its length').toBeLessThan(AIRCRAFT_TYPES.A320.lengthM);
    expect(sorted(occupiedSegments(sim))).toEqual(sorted(linesOf('a7-aD', 'aD-aTB')));
  });

  it("one holding short still occupies its segment: held short of A at the end of D, it's on all of D from A to the runway edge, whose exit edge is a taxiway (TEST)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'dHN', arrivedVia: 'dHN-r1D' } });
    transmit(sim, 'DAL4 taxi ramp T1 via D A');
    transmit(sim, 'DAL4 hs A');
    runUntil(sim, (e) => e.type === 'holding-short', 600);
    step(sim, 10);
    expect(getAircraft(sim, 'DAL4').speedMps).toBe(0);
    expect(sorted(occupiedSegments(sim))).toEqual(sorted(linesOf('aD-dI', 'dI-dHN', 'dHN-r1D')));
  });

  it('two aircraft on one segment give it once (TEST)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'edge', edge: 'aD-aTB', from: 'aD', distanceM: 100 } });
    addAircraft(sim, { callsign: 'DAL5', type: 'A320', at: { kind: 'edge', edge: 'aD-aTB', from: 'aD', distanceM: 300 } });
    expect(occupiedSegments(sim)).toEqual(linesOf('aD-aTB'));
  });

  it('none for an aircraft parked at a gate, on a ramp lane, on a runway, or on final (TEST)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'GATE1', type: 'A320', at: { kind: 'gate', gate: 'T1-1' } });
    addAircraft(sim, { callsign: 'LANE1', type: 'A320', at: { kind: 'node', node: 'l7B', arrivedVia: 'l7A-l7B' } });
    addAircraft(sim, { callsign: 'RWY1', type: 'A320', at: { kind: 'edge', edge: 'r1D-r1C', from: 'r1D', distanceM: 500 } });
    addAircraft(sim, { callsign: 'FIN1', type: 'A320', role: 'arrival', at: { kind: 'final', runwayEnd: '27', distanceM: 3000 } });
    expect(occupiedSegments(sim)).toEqual([]);
  });
});
