// Ramp metering (Phase 3 PLAN 3B.4): when departures are backed up, and the demand it counts.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport, withConfiguration } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { departureDemand, METER_PER_END, meterCapacity, OUT_PER_END, PLAYER_WAIT_S, playersHolds, waitingOnPlayer, type OutPerEnd } from './metering.ts';
import { TICK_HZ } from './movement.ts';
import { addAircraft, applyCommand, createSim, drainEvents, getAircraft, getGateHolds, step, type Sim } from './sim.ts';
import { parseTerse } from './terse.ts';
import { waitingOf } from './waiting.ts';
import { edgesAt } from '../airport/graph.ts';

const TEST = indexAirport(loadAirport(testAirport));

describe('ramp metering: capacity and demand', () => {
  it('capacity: METER_PER_END for each end the configuration departs from (TEST west: 27 only)', () => {
    expect(meterCapacity(createSim(TEST, { seed: 1 }))).toBe(METER_PER_END);
  });

  it("capacity at each limit Q is trying (playtest-2026-12-20 4), 5 unless given: once for one departing end (KJFK's 22L-22R), twice for two (the 31s)", () => {
    const kjfk = loadAirport(kjfkBase, kjfkOverrides);
    const capacities = (configuration: string) => {
      const index = indexAirport(withConfiguration(kjfk, configuration));
      return [meterCapacity(createSim(index, { seed: 1 })), ...OUT_PER_END.map((outPerEnd) => meterCapacity(createSim(index, { seed: 1, outPerEnd })))];
    };
    expect(OUT_PER_END).toEqual([5, 8, 10]);
    expect(capacities('22L-22R')).toEqual([5, 5, 8, 10]);
    expect(capacities('31s')).toEqual([10, 10, 16, 20]);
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

describe('ramp metering: the limit Q is trying (playtest-2026-12-20 4)', () => {
  it('with 5 out at TEST (one departing end), a departure due to push is held at its gate at a limit of 5, and goes at 8', () => {
    const due = (outPerEnd: OutPerEnd) => {
      const sim = createSim(TEST, { seed: 1, outPerEnd });
      for (const [i, node] of ['aW', 'aK', 'a7', 'aD', 'aTB'].entries()) {
        const via = edgesAt(TEST, node)[0];
        if (!via) throw new Error(`no edge at ${node}`);
        addAircraft(sim, { callsign: `OUT${i}`, type: 'A320', at: { kind: 'node', node, arrivedVia: via.id } });
      }
      addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'gate', gate: 'T1-1' } });
      const dal1 = sim.world.ramp.aircraft.find((r) => r.callsign === 'DAL1');
      if (!dal1) throw new Error('DAL1 not at a gate');
      dal1.readyTick = 10;
      step(sim, 20);
      return { atGate: dal1.phase === 'at-gate', holds: getGateHolds(sim).map((h) => h.callsign) };
    };
    expect(due(5)).toEqual({ atGate: true, holds: ['DAL1'] });
    expect(due(8)).toEqual({ atGate: false, holds: [] });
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

  it("how many holds are the player's, capacity 10: those that would have had room without the ones waiting on the player (review-fixes 1.2)", () => {
    // (a) 10 out, none waiting on the player, 2 held: both traffic's.
    expect(playersHolds(10, 10, 0, 2)).toBe(0);
    // (b) 10 out, 2 of them waiting on the player, 3 held: the 2 oldest the player's, the third traffic's.
    expect(playersHolds(10, 10, 2, 3)).toBe(2);
    // (c) the player answers one of the two: one hold stays theirs.
    expect(playersHolds(10, 10, 1, 3)).toBe(1);
    // 12 out, 2 waiting on the player: 10 would still be out, so no hold would be gone without them.
    expect(playersHolds(10, 12, 2, 3)).toBe(0);
    // 9 out, 2 waiting on the player, 3 held (one place free, so one released): 2 of the held would have had room.
    expect(playersHolds(10, 9, 2, 3)).toBe(2);
    // Never more than are held.
    expect(playersHolds(10, 10, 5, 2)).toBe(2);
  });

  it("each hold its own: the player's only if it wouldn't exist without the ones waiting on them; answering one changes one record (review-fixes 1.2)", () => {
    // TEST departs from one end: capacity 5. WAIT1 and WAIT2 wait on the player (no clearance) for over
    // PLAYER_WAIT_S; three more come out just before DAL1–DAL3 come due, so 5 are out and 3 are held.
    // Without the two waiting, 3 would be out and 2 released: DAL1 and DAL2's holds are the player's, DAL3's traffic's.
    const sim = createSim(TEST, { seed: 1 });
    expect(meterCapacity(sim)).toBe(5);
    addAircraft(sim, { callsign: 'WAIT1', type: 'A320', at: { kind: 'node', node: 'aH2', arrivedVia: 'r2A-aH2' } });
    const stage = (callsign: string, node: string): void => {
      const via = edgesAt(TEST, node)[0];
      if (!via) throw new Error(`no edge at ${node}`);
      addAircraft(sim, { callsign, type: 'A320', at: { kind: 'node', node, arrivedVia: via.id } });
    };
    stage('WAIT2', 'aW');
    for (const [i, gate] of ['T1-1', 'T1-2', 'T2-B1'].entries()) addAircraft(sim, { callsign: `DAL${i + 1}`, type: 'A320', at: { kind: 'gate', gate } });
    for (const r of sim.world.ramp.aircraft) r.readyTick = null;
    step(sim, (PLAYER_WAIT_S + 5) * TICK_HZ);
    for (const [i, node] of ['aK', 'a7', 'aD'].entries()) stage(`OUT${i}`, node);
    for (const [i, r] of sim.world.ramp.aircraft.entries()) r.readyTick = sim.world.tick + 1 + i;
    drainEvents(sim);
    step(sim, 5);
    const first = getGateHolds(sim).map((h) => ({ ...h }));
    expect(first.map((h) => [h.callsign, h.cause, h.toTick])).toEqual([
      ['DAL1', 'player', null],
      ['DAL2', 'player', null],
      ['DAL3', 'traffic', null],
    ]);
    const from = (callsign: string): number => first.find((h) => h.callsign === callsign)?.fromTick ?? NaN;
    expect(drainEvents(sim).filter((e) => e.type === 'metering').map((e) => e.type === 'metering' && e.cause)).toEqual(['player']);
    // The player answers WAIT1: it taxis, waiting on no one. Without WAIT2 alone, one more would be released: DAL1's.
    const parsed = parseTerse('WAIT1 taxi pad via L:P1');
    if (!parsed.ok) throw new Error(parsed.error.message);
    applyCommand(sim, parsed.command);
    step(sim, 10);
    expect(waitingOf(sim, 'WAIT1')).toBeNull();
    const holds = getGateHolds(sim);
    const changed = holds.find((h) => h.callsign === 'DAL2' && h.toTick !== null);
    if (!changed?.toTick) throw new Error('DAL2: no closed hold');
    expect(holds.map((h) => [h.callsign, h.cause, h.fromTick, h.toTick])).toEqual([
      ['DAL1', 'player', from('DAL1'), null],
      ['DAL2', 'player', from('DAL2'), changed.toTick],
      ['DAL3', 'traffic', from('DAL3'), null],
      ['DAL2', 'traffic', changed.toTick, null],
    ]);
    expect(drainEvents(sim).filter((e) => e.type === 'metering')).toEqual([]);
  });

  it("waiting on the player: one told to hold for over PLAYER_WAIT_S; not one held for a release it's early for", () => {
    const waiting = held(null);
    expect(waitingOnPlayer(waiting, departureDemand(waiting)).map((a) => a.callsign)).toEqual(['DAL1']);
    const early = held({ tick: 20_000 });
    expect(waitingOnPlayer(early, departureDemand(early))).toEqual([]);
  });
});
