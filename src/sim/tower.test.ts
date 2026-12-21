// The simulated tower (PLAN 1.10): arrivals, departures, crossing requests and runway safety,
// on TEST and KJFK.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { edgePolyline, indexAirport, withConfiguration } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { addAircraft, applyCommand, committedExits, createSim, drainEvents, getAircraft, getLateLaunches, getUnauthorizedCrossings, getMissedReleases, listAircraft, removeAircraft, stateHash, step, type Sim, type SimEvent } from './sim.ts';
import { parseTerse } from './terse.ts';
import { nodeAt } from './stops.ts';
import { placeOf } from './track.ts';
import { waitingOf } from './waiting.ts';
import type { AircraftTypeCode } from './aircraft-types.ts';
import { FROM_K, FROM_Z, KJFK_PAST_CROSSING } from './test/kjfk-past-crossing.ts';
import { APPROACH_SPEED_MPS, APPROVAL_TIMEOUT_S, CROSSING_TURN_S, ROLLOUT_DECEL_MAX_MPS2, ROLLOUT_KT, rolloutOccupancy, TOWER_BEAT_S } from './tower.ts';
import { DECEL_MPS2, KNOT_MPS, TICK_HZ } from './movement.ts';
import { SPACING_M } from './traffic.ts';
import { RELEASE_LATE_GRACE_S, RELEASE_RETIME_S, RELEASE_RETIME_SHORT_S, RELEASE_WINDOW_S, type MissedWindows } from './release.ts';

const TEST = indexAirport(loadAirport(testAirport));
const KJFK = indexAirport(loadAirport(kjfkBase, kjfkOverrides));

/** Applies a terse command, which must parse. */
function transmit(sim: Sim, text: string): void {
  const result = parseTerse(text);
  if (!result.ok) throw new Error(`'${text}' doesn't parse: ${result.error.message}`);
  applyCommand(sim, result.command);
}

describe('arrivals', () => {
  it('spawn on final: an airborne arrival under tower, on-final, before the runway end (TEST 27)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 3000 } });
    const baw = getAircraft(sim, 'BAW175');
    expect(baw).toMatchObject({ role: 'arrival', controller: 'tower', airborne: true, status: 'on-final', clearance: null });
    expect(baw.final).toEqual({ runwayEnd: '27', distanceM: 3000 });
    // 27's threshold is displaced 150 m, so 3000 m before it is 2850 m before the runway end (r1E,
    // x = 1500), flying west along the centreline. Off the graph, its location is the runway end.
    expect(baw.location).toEqual({ kind: 'node', node: 'r1E', arrivedVia: null });
    expect(baw.nose[0]).toBeCloseTo(1500 + 2850, 6);
    expect(baw.nose[1]).toBeCloseTo(0, 6);
    expect(baw.headingDeg).toBeCloseTo(270, 6);
  });

  it('acceptance: an arrival lands, exits at a configured exit and calls ground, clear of the runway (TEST 27)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 3000 } });
    const events = runUntil(sim, (e) => e.type === 'clear-of-runway', 3000);
    const mine = events.filter((e) => e.callsign === 'BAW175');
    // It rolls through rX, where 9/27 meets 18/36: the runway edges touching rX are in both
    // areas (occupancy.ts), so it leaves 18/36's area first.
    expect(mine.map((e) => (e.type === 'crossed-runway' ? `crossed ${e.runway}` : e.type))).toEqual(['landed', 'crossed 18/36', 'crossed 9/27', 'clear-of-runway']);
    const call = events.find((e) => e.type === 'clear-of-runway');
    // west flow's 27 exits: C, and D either way.
    expect(call).toMatchObject({ callsign: 'BAW175', runwayEnd: '27' });
    expect(call?.type === 'clear-of-runway' && [['C', 'x27C'], ['D', 'x27DN'], ['D', 'x27DS']]).toContainEqual(call?.type === 'clear-of-runway' && [call.exit, call.exitId]);
    const baw = getAircraft(sim, 'BAW175');
    expect(baw).toMatchObject({ controller: 'ground', status: 'idle', airborne: false, speedMps: 0, clearance: null, final: null, role: 'arrival' });
    expect(sim.world.aircraft.find((a) => a.callsign === 'BAW175')?.runways).toEqual([]);
    // Stopped on the exit taxiway, its tail past the exit's hold line (y = ±90 on C and D).
    expect(Math.abs(baw.nose[1])).toBeGreaterThanOrEqual(90 + baw.lengthM);
    // Ground can taxi it now.
    transmit(sim, 'BAW175 hold');
    expect(drainEvents(sim).map((e) => e.type)).toEqual(['command-applied']);
  });

  it('36 lands and exits at F, clear of the runway (TEST, west flow; Q, 2026-11-15: 18/36 lengthened)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '36', distanceM: 3000 } });
    const events = runUntil(sim, (e) => e.type === 'clear-of-runway', 3000).filter((e) => e.callsign === 'BAW175');
    expect(events.map((e) => e.type)).toEqual(['landed', 'crossed-runway', 'clear-of-runway']);
    expect(events.find((e) => e.type === 'clear-of-runway')).toMatchObject({ runwayEnd: '36', exit: 'F', exitId: 'x36F' });
    const baw = getAircraft(sim, 'BAW175');
    expect(baw).toMatchObject({ controller: 'ground', status: 'idle', airborne: false, speedMps: 0 });
    expect(sim.world.aircraft[0]?.runways).toEqual([]);
    // Stopped on F, its tail past F's hold line (fH, x = 810), west of the runway.
    expect(baw.nose[0]).toBeLessThanOrEqual(810 - baw.lengthM);
    // A stream on 36 is fine too.
    expect(() => createSim(TEST, { seed: 1, arrivals: [{ runwayEnd: '36', perHour: 10, flight: (n) => ({ callsign: `BAW${n + 1}`, type: 'A320' }) }] })).not.toThrow();
  });

  it("fails loudly for a runway end whose configured exits can't be reached braking at the maximum (TEST with 18/36 at its old 1,400 m: F is 700 m in)", () => {
    // The 36 end back at (900, −900), where it was before Q lengthened 18/36.
    const short = indexAirport(loadAirport(testAirport, { formatVersion: 1, airport: 'TEST', nodes: { patch: [{ id: 'r2S', x: 900, y: -900 }] } }));
    const sim = createSim(short, { seed: 1 });
    const message = /no configured exit of runway 36 can be reached braking at most 3\.5 m\/s² from touchdown 300 m past the threshold \(x36F at 700 m past the threshold needs 6\.0 m\/s²\)/;
    expect(() => addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '36', distanceM: 3000 } })).toThrow(message);
    expect(sim.world.aircraft).toEqual([]);
    expect(sim.world.tower.arrivals).toEqual([]);
    expect(() => createSim(short, { seed: 1, arrivals: [{ runwayEnd: '36', perHour: 10, flight: (n) => ({ callsign: `BAW${n + 1}`, type: 'A320' }) }] })).toThrow(message);
    // 9 isn't an arrival runway in the west flow.
    expect(() => addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '9', distanceM: 3000 } })).toThrow("BAW175: runway 9 doesn't take arrivals in this configuration");
  });

  it('are spawned on final at the stream rate, ±15% from the seed, at 5 NM; the same seed and options give the same spawns (TEST 27)', () => {
    const spawns = (seed: number) => {
      const sim = createSim(TEST, { seed, arrivals: [{ runwayEnd: '27', perHour: 20, flight: (n) => ({ callsign: `BAW${n + 1}`, type: n % 2 ? 'B77W' : 'A320', airline: 'BAW' }) }] });
      const seen: [tick: number, callsign: string][] = [];
      for (let t = 0; t < 60 * 60 * 10; t++) {
        step(sim, 1);
        for (const ac of sim.world.aircraft) {
          if (seen.some(([, c]) => c === ac.callsign)) continue;
          seen.push([sim.world.tick, ac.callsign]);
          const view = getAircraft(sim, ac.callsign);
          expect(view).toMatchObject({ status: 'on-final', airline: 'BAW', role: 'arrival', final: { runwayEnd: '27' } });
          // Spawned at 5 NM in this tick, then flown for it.
          expect(view.final?.distanceM).toBeCloseTo(5 * 1852 - 0.1 * view.speedMps, 6);
        }
        for (const e of drainEvents(sim)) {
          if (e.type === 'clear-of-runway') removeAircraft(sim, e.callsign);
          expect(e.type).not.toBe('go-around');
        }
      }
      return seen;
    };
    const a = spawns(5);
    expect(a.map(([, c]) => c)).toEqual(a.map((_, i) => `BAW${i + 1}`));
    expect(a[0]?.[0]).toBe(1);
    const gaps = a.slice(1).map(([t], i) => (t - (a[i]?.[0] ?? 0)) / 10);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(180 * 0.85);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(180 * 1.15);
    expect(a.length).toBeGreaterThanOrEqual(18);
    expect(a.length).toBeLessThanOrEqual(23);
    expect(spawns(5)).toEqual(a);
    expect(spawns(6)).not.toEqual(a);
  });

  it('go around when the runway is occupied at the decision point, rejoining final behind the others (TEST 27)', () => {
    const sim = createSim(TEST, { seed: 1 });
    // On the runway with no clearance from tower: nose on the centreline at C.
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'r1C', arrivedVia: 'cHN-r1C' } });
    addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 3000 } });
    addAircraft(sim, { callsign: 'BAW176', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 3000 + 100 * 69.45 + 500 } });
    const events = runUntil(sim, (e) => e.type === 'go-around', 1000);
    expect(events.filter((e) => e.type === 'go-around')).toEqual([{ type: 'go-around', tick: expect.any(Number), callsign: 'BAW175', runwayEnd: '27', reason: 'DAL4 on the runway' }]);
    // Behind BAW176, at least the arrival spacing back.
    const [first, second] = [getAircraft(sim, 'BAW175'), getAircraft(sim, 'BAW176')];
    expect(first).toMatchObject({ status: 'on-final', airborne: true, controller: 'tower' });
    expect((first.final?.distanceM ?? 0) - (second.final?.distanceM ?? 0)).toBeCloseTo(100 * (135 * 1852) / 3600, 6);
    expect(events.some((e) => e.type === 'landed')).toBe(false);
    // With the runway clear, both land.
    removeAircraft(sim, 'DAL4');
    const after = runUntil(sim, (e) => e.type === 'landed' && e.callsign === 'BAW175', 6000);
    expect(after.filter((e) => e.type === 'landed').map((e) => e.callsign)).toEqual(['BAW176', 'BAW175']);
    expect(after.some((e) => e.type === 'go-around')).toBe(false);
  });

  it('with no exit order, are drawn only from exits reached braking between 1.2 and 3.5 m/s², so they clear 31L within a minute of the threshold (KJFK)', () => {
    // The draw is the fallback where the configuration orders its exits (3A.13), so without the order.
    const [config] = kjfkOverrides.configurations.add;
    if (!config) throw new Error('KJFK has no configuration');
    const unordered = indexAirport(loadAirport(kjfkBase, { ...kjfkOverrides, configurations: { add: [{ ...config, runways: config.runways.map((r) => ({ ...r, exitOrder: undefined })) }] } }));
    const used = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const sim = createSim(unordered, { seed });
      addAircraft(sim, { callsign: 'AAL100', type: 'A321', at: { kind: 'final', runwayEnd: '31L', distanceM: 2000 } });
      const events = runUntil(sim, (e) => e.type === 'clear-of-runway', 3000);
      const call = events.find((e) => e.type === 'clear-of-runway');
      if (call?.type === 'clear-of-runway') used.add(call.exitId);
    }
    // PC to PF, 2.7–3.1 km past touchdown, would need less than 1.2 m/s²: too far to roll out to.
    // MB isn't one of the 31s exits (Q, 2026-11-21, F1): its hold line is 41.6 m short of B, so an
    // arrival stopped clear of 31L lay across B, and its way on ran into the B/Q wedge.
    expect([...used].sort()).toEqual(['x31L-MC', 'x31L-MD', 'x31L-PA']);
  });

  it('acceptance: arrivals on 31L and 31R land, exit at one of the 31s exits and call ground, clear (KJFK)', () => {
    const exits = (end: string) => KJFK.airport.configurations.find((c) => c.id === '31s')?.runways.find((r) => r.end === end)?.arrivalExits ?? [];
    for (const [end, type, seed] of [['31L', 'A320', 1], ['31L', 'B77W', 2], ['31R', 'A321', 3], ['31R', 'A388', 4]] as const) {
      const sim = createSim(KJFK, { seed });
      addAircraft(sim, { callsign: 'UAE202', type, at: { kind: 'final', runwayEnd: end, distanceM: 4000 } });
      const events = runUntil(sim, (e) => e.type === 'clear-of-runway', 4000);
      const call = events.find((e) => e.type === 'clear-of-runway');
      if (call?.type !== 'clear-of-runway') throw new Error('no call');
      expect(call.runwayEnd, `${end} ${type}`).toBe(end);
      expect(exits(end), `${end} ${type}`).toContain(call.exitId);
      expect(call.exit, `${end} ${type}`).toBe(KJFK.airport.runwayExits.find((x) => x.id === call.exitId)?.taxiway ?? null);
      expect(events.filter((e) => e.type === 'landed')).toHaveLength(1);
      expect(getAircraft(sim, 'UAE202'), `${end} ${type}`).toMatchObject({ controller: 'ground', status: 'idle', speedMps: 0 });
      expect(sim.world.aircraft[0]?.runways, `${end} ${type}`).toEqual([]);
    }
  });
});

describe('departures', () => {
  /** Ticks from `from` (an event type) to `to`, for `callsign`. */
  const ticksBetween = (events: SimEvent[], callsign: string, from: SimEvent['type'], to: SimEvent['type']) => {
    const [a, b] = [events.find((e) => e.callsign === callsign && e.type === from), events.find((e) => e.callsign === callsign && e.type === to)];
    if (!a || !b) throw new Error(`${callsign}: no ${a ? to : from}`);
    return b.tick - a.tick;
  };

  it('acceptance: a departure handed off at the hold-short takes off within 2 minutes when the runway is free, then leaves (TEST 27)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aP2', arrivedVia: 'aP1-aP2' } });
    transmit(sim, 'DAL4 taxi 27 via A, monitor tower');
    drainEvents(sim);
    const events = runUntil(sim, (e) => e.type === 'departed', 6000).filter((e) => e.callsign === 'DAL4');
    // On the roll it leaves the stretch by rX that's in 18/36's area too (occupancy.ts); leaving
    // the ground isn't crossing a runway, so there's no event for 9/27.
    expect(events.map((e) => (e.type === 'crossed-runway' ? `crossed ${e.runway}` : e.type))).toEqual([
      'arrived',
      'tower-accepted',
      'lining-up',
      'takeoff-roll',
      'crossed 18/36',
      'took-off',
      'departed',
    ]);
    expect(events.find((e) => e.type === 'tower-accepted')).toMatchObject({ runwayEnd: '27' });
    expect(ticksBetween(events, 'DAL4', 'arrived', 'took-off')).toBeLessThanOrEqual(120 * 10);
    expect(sim.world.aircraft).toEqual([]);
    expect(sim.world.tower.departures).toEqual([]);
  });

  /** The ticks between two departures' takeoff rolls on TEST 27, `leader` taxiing ahead of `follower`. */
  function rollGap(leader: AircraftTypeCode, follower: AircraftTypeCode): number {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'LEAD1', type: leader, at: { kind: 'node', node: 'aE', arrivedVia: 'aP2-aE' } });
    addAircraft(sim, { callsign: 'FOLL2', type: follower, at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } });
    transmit(sim, 'LEAD1 taxi 27 via A, monitor tower');
    transmit(sim, 'FOLL2 taxi 27 via A, monitor tower');
    const rolls: { tick: number; callsign: string }[] = [];
    for (let t = 0; t < 6000 && rolls.length < 2; t++) {
      step(sim, 1);
      for (const e of drainEvents(sim)) if (e.type === 'takeoff-roll') rolls.push(e);
    }
    expect(rolls.map((r) => r.callsign)).toEqual(['LEAD1', 'FOLL2']);
    return (rolls[1]?.tick ?? 0) - (rolls[0]?.tick ?? 0);
  }

  // Wake (Q, 2026-11-17: radar minima as times; docs/research/wake-turbulence.md). The follower
  // rolls once the leader, held at its lift-off speed, will be the minimum ahead when the
  // follower lifts off. Heavy: 1.6 m/s² to 165 kt (84.88 m/s), off at 53.05 s, 2,251.6 m;
  // others: 2.0 m/s² to 150 kt, off at 38.58 s, 1,488.7 m.
  it('launches an F behind a B (B738 behind B77W) once the B will be 5 NM ahead at its lift-off (TEST 27)', () => {
    // (9,260 − (2,251.6 − 1,488.7)) / 84.88 + 53.05 − 38.58 = 114.57 s.
    expect(rollGap('B77W', 'B738')).toBe(1146);
  });

  it('launches a B behind a B (B77W behind B77W) once the leader will be 3 NM ahead at its lift-off (TEST 27)', () => {
    // 5,556 / 84.88 = 65.46 s: both lift off at the same point.
    expect(rollGap('B77W', 'B77W')).toBe(655);
  });

  it('has no wake minimum behind an F (B77W behind B738): the 60 s spacing (TEST 27)', () => {
    expect(rollGap('B738', 'B77W')).toBe(600);
  });

  it("isn't taken by tower at a runway the configuration doesn't depart from (TEST: 9 in the west flow)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'a7', arrivedVia: 'a7-aD' } });
    transmit(sim, 'DAL4 taxi 9 via A, monitor tower');
    drainEvents(sim);
    step(sim, 3000);
    expect(drainEvents(sim).map((e) => e.type)).toEqual(['arrived']);
    expect(getAircraft(sim, 'DAL4')).toMatchObject({ controller: 'ground', status: 'arrived' });
  });

  it("doesn't line up while an aircraft is on the runway without tower's approval, and goes once it's gone (TEST 27)", () => {
    const sim = createSim(TEST, { seed: 1 });
    // On the runway with no clearance from tower: nose on the centreline at D.
    addAircraft(sim, { callsign: 'JBU11', type: 'A320', at: { kind: 'node', node: 'r1D', arrivedVia: 'dHN-r1D' } });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aP2', arrivedVia: 'aP1-aP2' } });
    transmit(sim, 'DAL4 taxi 27 via A, monitor tower');
    drainEvents(sim);
    const waiting = runUntil(sim, (e) => e.type === 'tower-accepted', 1000);
    step(sim, 3000);
    expect([...waiting, ...drainEvents(sim)].filter((e) => e.callsign === 'DAL4').map((e) => e.type)).toEqual(['arrived', 'tower-accepted']);
    removeAircraft(sim, 'JBU11');
    expect(runUntil(sim, (e) => e.type === 'took-off', 1500).filter((e) => e.callsign === 'DAL4').map((e) => e.type)).toEqual(['lining-up', 'takeoff-roll', 'crossed-runway', 'took-off']);
  });

  it('acceptance: a departure handed off at the 31L hold takes off within 2 minutes when the runway is free (KJFK, A320 and B77W)', () => {
    for (const type of ['A320', 'B77W']) {
      const sim = createSim(KJFK, { seed: 1 });
      // The back of the 31L line, on Z (kjfk.test.ts).
      addAircraft(sim, { callsign: 'JBU11', type, at: { kind: 'node', node: 'n4057398125', arrivedVia: 'w162541297-n4057398125-n46547996' } });
      transmit(sim, 'JBU11 taxi 31L via Z, monitor tower');
      drainEvents(sim);
      const events = runUntil(sim, (e) => e.type === 'departed', 9000).filter((e) => e.callsign === 'JBU11');
      const flow = events.filter((e) => e.type !== 'crossed-runway').map((e) => e.type);
      expect(flow, type).toEqual(['arrived', 'tower-accepted', 'lining-up', 'takeoff-roll', 'took-off', 'departed']);
      expect(events.every((e) => !('runwayEnd' in e) || e.runwayEnd === '31L'), type).toBe(true);
      expect(ticksBetween(events, 'JBU11', 'arrived', 'took-off'), type).toBeLessThanOrEqual(120 * 10);
      expect(sim.world.aircraft, type).toEqual([]);
    }
  });
});

describe('release windows (3B.2; PRD §4.4: tower launches only inside the window)', () => {
  /** LEAD1 at the front of 27's line with a release at `releaseTick`, FOLL2 behind it, both handed off. */
  function withRelease(releaseTick: number): Sim {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'LEAD1', type: 'B738', at: { kind: 'node', node: 'aE', arrivedVia: 'aP2-aE' } });
    addAircraft(sim, { callsign: 'FOLL2', type: 'B738', at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } });
    const lead = sim.world.aircraft.find((a) => a.callsign === 'LEAD1');
    if (!lead) throw new Error('no LEAD1');
    lead.release = { tick: releaseTick };
    transmit(sim, 'LEAD1 taxi 27 via A, monitor tower');
    transmit(sim, 'FOLL2 taxi 27 via A, monitor tower');
    return sim;
  }

  it('an early one at the front holds for its window, and the line behind it waits', () => {
    // Release 20:00 in: the window opens at 15:00 (tick 9000).
    const sim = withRelease(12000);
    step(sim, 3000);
    expect(drainEvents(sim).filter((e) => e.type === 'takeoff-roll' || e.type === 'lining-up')).toEqual([]);
    expect(sim.world.tower.departures.map((d) => [d.callsign, d.hold])).toEqual([['LEAD1', { kind: 'release', opensTick: 9000 }]]);
    // FOLL2 is still ground's, in line behind it (tower takes only the one at the front hold).
    expect(getAircraft(sim, 'FOLL2')).toMatchObject({ speedMps: 0, airborne: false });
  });
});

describe('release windows, launching (3B.2)', () => {
  it('launches it inside its window, then the one behind', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'LEAD1', type: 'B738', at: { kind: 'node', node: 'aE', arrivedVia: 'aP2-aE' } });
    addAircraft(sim, { callsign: 'FOLL2', type: 'B738', at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } });
    const lead = sim.world.aircraft.find((a) => a.callsign === 'LEAD1');
    if (!lead) throw new Error('no LEAD1');
    lead.release = { tick: 12000 };
    transmit(sim, 'LEAD1 taxi 27 via A, monitor tower');
    transmit(sim, 'FOLL2 taxi 27 via A, monitor tower');
    const rolls: { tick: number; callsign: string }[] = [];
    for (let t = 0; t < 20000 && rolls.length < 2; t++) {
      step(sim, 1);
      for (const e of drainEvents(sim)) if (e.type === 'takeoff-roll') rolls.push(e);
    }
    expect(rolls.map((r) => r.callsign)).toEqual(['LEAD1', 'FOLL2']);
    const leadRoll = rolls[0]?.tick ?? -1;
    expect(leadRoll).toBeGreaterThanOrEqual(9000);
    expect(leadRoll).toBeLessThanOrEqual(15000);
  });
});

describe('release windows, missed (3B.2; PRD §4.4: a plane that misses its window gets a new, later time)', () => {
  function front(release: { tick: number } | null): Sim {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'LEAD1', type: 'B738', at: { kind: 'node', node: 'aE', arrivedVia: 'aP2-aE' } });
    const lead = sim.world.aircraft.find((a) => a.callsign === 'LEAD1');
    if (!lead) throw new Error('no LEAD1');
    lead.release = release;
    transmit(sim, 'LEAD1 taxi 27 via A, monitor tower');
    return sim;
  }

  it("at the front, it's retimed when tower's estimate of its roll is past the window's close: a new time 10 min on, a whole minute, counted, and it holds for it", () => {
    // When it lines up with no release: tick L.
    const free = front(null);
    const lineUp = runUntil(free, (e) => e.type === 'lining-up', 6000).find((e) => e.type === 'lining-up')?.tick ?? -1;
    expect(lineUp).toBeGreaterThan(0);
    // Its window closes 5 ticks after that: the roll would come after it.
    const sim = front({ tick: lineUp + 5 - RELEASE_WINDOW_S * TICK_HZ });
    const events = runUntil(sim, (e) => e.type === 'release-missed', lineUp + 10);
    const missed = events.find((e) => e.type === 'release-missed');
    expect(missed).toMatchObject({ tick: lineUp, callsign: 'LEAD1', releaseTick: lineUp + 5 - RELEASE_WINDOW_S * TICK_HZ });
    if (missed?.type !== 'release-missed') throw new Error('no release-missed');
    expect(missed.newReleaseTick % (60 * TICK_HZ)).toBe(0);
    expect(missed.newReleaseTick).toBeGreaterThanOrEqual(lineUp + RELEASE_RETIME_S * TICK_HZ);
    expect(getAircraft(sim, 'LEAD1').release).toEqual({ tick: missed.newReleaseTick });
    expect(getMissedReleases(sim)).toEqual([{ tick: lineUp, callsign: 'LEAD1', releaseTick: missed.releaseTick, newReleaseTick: missed.newReleaseTick, yours: false }]);
    expect(events.filter((e) => e.type === 'lining-up')).toEqual([]);
    step(sim, 1);
    expect(sim.world.tower.departures[0]?.hold).toEqual({ kind: 'release', opensTick: missed.newReleaseTick - RELEASE_WINDOW_S * TICK_HZ });
  });
});

describe('missed windows, the dev switch (3B.11; Q at playtest B: "kind of brutal")', () => {
  const GRACE = RELEASE_LATE_GRACE_S * TICK_HZ;
  function front(release: { tick: number } | null, missedWindows: MissedWindows): Sim {
    const sim = createSim(TEST, { seed: 1, missedWindows });
    addAircraft(sim, { callsign: 'LEAD1', type: 'B738', at: { kind: 'node', node: 'aE', arrivedVia: 'aP2-aE' } });
    const lead = sim.world.aircraft.find((a) => a.callsign === 'LEAD1');
    if (!lead) throw new Error('no LEAD1');
    lead.release = release;
    transmit(sim, 'LEAD1 taxi 27 via A, monitor tower');
    return sim;
  }
  /** When LEAD1 lines up and starts its roll with no release and nothing in the way. */
  function freeTicks(): { lineUp: number; roll: number } {
    const free = front(null, 'strict');
    const events = runUntil(free, (e) => e.type === 'takeoff-roll', 6000);
    const tickOf = (type: string) => events.find((e) => e.type === type)?.tick ?? -1;
    return { lineUp: tickOf('lining-up'), roll: tickOf('takeoff-roll') };
  }

  it("late: a departure tower holds past its window's close, inside the grace, still launches, and it's recorded, not a miss", () => {
    const { lineUp, roll } = freeTicks();
    // Its window closes a little before tower's estimate of its roll, well inside the grace.
    const closes = lineUp + 5;
    expect(roll - closes).toBeLessThan(GRACE);
    const sim = front({ tick: closes - RELEASE_WINDOW_S * TICK_HZ }, 'late');
    const events = runUntil(sim, (e) => e.type === 'took-off', 6000);
    expect(events.filter((e) => e.type === 'release-missed')).toEqual([]);
    expect(getMissedReleases(sim)).toEqual([]);
    expect(events.filter((e) => e.type === 'release-late')).toEqual([{ type: 'release-late', tick: lineUp, callsign: 'LEAD1', releaseTick: closes - RELEASE_WINDOW_S * TICK_HZ, pastCloseS: expect.any(Number) }]);
    expect(getLateLaunches(sim)).toMatchObject([{ tick: lineUp, callsign: 'LEAD1' }]);
    expect(getLateLaunches(sim)[0]?.pastCloseS).toBeGreaterThan(0);
    expect(getLateLaunches(sim)[0]?.pastCloseS).toBeLessThanOrEqual(RELEASE_LATE_GRACE_S);
  });

  /** LEAD1 at the front, with the last roll on its runway at `lastRollTick`: its own roll waits for spacing. */
  function frontAfterRoll(release: { tick: number } | null, missedWindows: MissedWindows, lastRollTick: number): Sim {
    const sim = front(release, missedWindows);
    sim.world.tower.rolls.push({ runway: '9/27', tick: lastRollTick, type: 'B738' });
    return sim;
  }

  it("late: tower's estimate of its roll past the close by more than the grace is a miss as in strict: a new time 10 min on, and not a late launch", () => {
    // It would roll at about tick 3100, for spacing behind a roll at 2500.
    const free = frontAfterRoll(null, 'strict', 2500);
    const roll = runUntil(free, (e) => e.type === 'takeoff-roll', 6000).find((e) => e.type === 'takeoff-roll')?.tick ?? -1;
    expect(roll).toBeGreaterThan(3000);
    // Its window closes 50 ticks more than the grace before that.
    const closes = roll - GRACE - 50;
    const sim = frontAfterRoll({ tick: closes - RELEASE_WINDOW_S * TICK_HZ }, 'late', 2500);
    const events = runUntil(sim, (e) => e.type === 'release-missed', closes + 10);
    const missed = events.find((e) => e.type === 'release-missed');
    if (missed?.type !== 'release-missed') throw new Error('no release-missed');
    // Caught at the line-up check (tower's estimate), before the close.
    expect(missed).toMatchObject({ callsign: 'LEAD1', yours: false });
    expect(missed.tick).toBeLessThan(closes);
    expect(missed.newReleaseTick % (60 * TICK_HZ)).toBe(0);
    expect(missed.newReleaseTick).toBeGreaterThanOrEqual(missed.tick + RELEASE_RETIME_S * TICK_HZ);
    expect(events.filter((e) => e.type === 'lining-up' || e.type === 'release-late')).toEqual([]);
    expect(getLateLaunches(sim)).toEqual([]);
  });

  it('late: one waiting at the front past the close is re-timed only once the grace is up (the every-tick check)', () => {
    const closes = 1000;
    const sim = front({ tick: closes - RELEASE_WINDOW_S * TICK_HZ }, 'late');
    // Something stopped on the runway: it can't line up, so it never reaches the line-up check's estimate.
    addAircraft(sim, { callsign: 'BLOK9', type: 'A320', at: { kind: 'node', node: 'r1D', arrivedVia: 'dHN-r1D' } });
    const events = runUntil(sim, (e) => e.type === 'release-missed', closes + GRACE + 100);
    const missed = events.find((e) => e.type === 'release-missed');
    expect(missed).toMatchObject({ callsign: 'LEAD1', yours: false, tick: closes + GRACE + 1 });
    expect(getLateLaunches(sim)).toEqual([]);
  });

  it('short: a miss gets a new time 5 min on, a whole minute, not 10', () => {
    const { lineUp } = freeTicks();
    const sim = front({ tick: lineUp + 5 - RELEASE_WINDOW_S * TICK_HZ }, 'short');
    const events = runUntil(sim, (e) => e.type === 'release-missed', lineUp + 10);
    const missed = events.find((e) => e.type === 'release-missed');
    if (missed?.type !== 'release-missed') throw new Error('no release-missed');
    expect(missed.tick).toBe(lineUp);
    expect(missed.newReleaseTick % (60 * TICK_HZ)).toBe(0);
    expect(missed.newReleaseTick).toBeGreaterThanOrEqual(lineUp + RELEASE_RETIME_SHORT_S * TICK_HZ);
    expect(missed.newReleaseTick).toBeLessThan(lineUp + (RELEASE_RETIME_SHORT_S + 60) * TICK_HZ);
    expect(getLateLaunches(sim)).toEqual([]);
  });

  it.each<[MissedWindows, number]>([
    ['strict', RELEASE_RETIME_S],
    ['late', RELEASE_RETIME_S],
    ['short', RELEASE_RETIME_SHORT_S],
  ])("%s: a miss that's the player's is re-timed (%i s on), never launched late", (mode, afterS) => {
    const { lineUp } = freeTicks();
    const release = { tick: lineUp + 5 - RELEASE_WINDOW_S * TICK_HZ };
    const sim = front(release, mode);
    // The player has delayed it far more than it's late by (delay.ts), since it got that release.
    sim.world.rules.delays.push({ callsign: 'LEAD1', role: 'departure', player: { hold: 100000 }, systemTicks: 0, release: { tick: release.tick, playerTicks: 0 }, lateRelease: null });
    const events = runUntil(sim, (e) => e.type === 'release-missed', lineUp + 10);
    const missed = events.find((e) => e.type === 'release-missed');
    if (missed?.type !== 'release-missed') throw new Error('no release-missed');
    expect(missed).toMatchObject({ tick: lineUp, yours: true });
    expect(missed.newReleaseTick % (60 * TICK_HZ)).toBe(0);
    expect(missed.newReleaseTick).toBeGreaterThanOrEqual(lineUp + afterS * TICK_HZ);
    expect(missed.newReleaseTick).toBeLessThan(lineUp + (afterS + 60) * TICK_HZ);
    expect(getLateLaunches(sim)).toEqual([]);
  });
});

describe('release windows, missed anywhere (3B.2; PRD §4.3: always detected)', () => {
  it("still taxiing when its window closes, it's retimed and counted; once lined up, it isn't", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'LEAD1', type: 'B738', at: { kind: 'node', node: 'aD', arrivedVia: 'a7-aD' } });
    const lead = sim.world.aircraft.find((a) => a.callsign === 'LEAD1');
    if (!lead) throw new Error('no LEAD1');
    // Its window closes at tick 100, long before it can reach 27.
    lead.release = { tick: 100 - RELEASE_WINDOW_S * TICK_HZ };
    transmit(sim, 'LEAD1 taxi 27 via A, cross 36, monitor tower');
    step(sim, 100);
    expect(getMissedReleases(sim)).toEqual([]);
    step(sim, 1);
    expect(getMissedReleases(sim)).toMatchObject([{ tick: 101, callsign: 'LEAD1', releaseTick: 100 - RELEASE_WINDOW_S * TICK_HZ }]);
    expect(getAircraft(sim, 'LEAD1').status).toBe('taxiing');

    // Lined up: tower has committed it. A release moved into the past now isn't a miss.
    runUntil(sim, (e) => e.type === 'lining-up', 20000);
    lead.release = { tick: sim.world.tick - RELEASE_WINDOW_S * TICK_HZ - 1 };
    const events = runUntil(sim, (e) => e.type === 'took-off', 3000);
    expect(events.filter((e) => e.type === 'release-missed')).toEqual([]);
    expect(getMissedReleases(sim)).toHaveLength(1);
  });
});

describe('a takeoff that starts past a crossing runway (runway-configs 2.2)', () => {
  /** DEP1 handed to tower at its line's front, then ARR1 put 2,400 m out on 4L: every event until DEP1 is off and ARR1 clear. */
  function withLandingOn4L(from: typeof FROM_K | typeof FROM_Z): SimEvent[] {
    const sim = createSim(KJFK_PAST_CROSSING, { seed: 1 });
    addAircraft(sim, { callsign: 'DEP1', type: 'A320', role: 'departure', at: from.at });
    transmit(sim, `DEP1 ${from.clearance}`);
    runUntil(sim, (e) => e.type === 'arrived' && e.callsign === 'DEP1', 1500);
    addAircraft(sim, { callsign: 'ARR1', type: 'A320', at: { kind: 'final', runwayEnd: '4L', distanceM: 2400 } });
    const left = new Set(['took-off', 'clear-of-runway']);
    return runUntil(sim, (e) => left.delete(e.type) && left.size === 0, 3000);
  }

  function tickOf(events: SimEvent[], callsign: string, type: SimEvent['type']): number {
    const event = events.find((e) => e.callsign === callsign && e.type === type);
    if (!event) throw new Error(`no ${type} for ${callsign}; events: ${events.map((e) => e.type).join(', ')}`);
    return event.tick;
  }

  it("31L from K, with a 4L arrival on short final: it lines up before the arrival lands and rolls before it's clear, and the arrival lands", () => {
    const events = withLandingOn4L(FROM_K);
    const landed = tickOf(events, 'ARR1', 'landed');
    expect(tickOf(events, 'DEP1', 'lining-up')).toBeLessThan(landed);
    expect(tickOf(events, 'DEP1', 'takeoff-roll')).toBeLessThan(tickOf(events, 'ARR1', 'clear-of-runway'));
    expect(events.filter((e) => e.type === 'go-around')).toEqual([]);
  });

  it("acceptance (runway-configs 3.6): in 4s-31L, 31L from K4's line, with a 4L arrival on short final: it lines up before the arrival lands and rolls before it's clear, and the arrival lands", () => {
    const sim = createSim(indexAirport(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '4s-31L')), { seed: 1 });
    // On K4 at K/K4, just across 31L from K: the back of K4's line.
    addAircraft(sim, { callsign: 'DEP1', type: 'A320', role: 'departure', at: { kind: 'node', node: 'n4057398142', arrivedVia: 'w162510739-n45352545-n4057398142' } });
    transmit(sim, 'DEP1 taxi 31L via K4, monitor tower');
    runUntil(sim, (e) => e.type === 'arrived' && e.callsign === 'DEP1', 1500);
    addAircraft(sim, { callsign: 'ARR1', type: 'A320', at: { kind: 'final', runwayEnd: '4L', distanceM: 2400 } });
    const left = new Set(['took-off', 'clear-of-runway']);
    const events = runUntil(sim, (e) => left.delete(e.type) && left.size === 0, 3000);
    const landed = tickOf(events, 'ARR1', 'landed');
    expect(tickOf(events, 'DEP1', 'lining-up')).toBeLessThan(landed);
    expect(tickOf(events, 'DEP1', 'takeoff-roll')).toBeLessThan(tickOf(events, 'ARR1', 'clear-of-runway'));
    expect(events.find((e) => e.type === 'took-off')).toMatchObject({ callsign: 'DEP1', runwayEnd: '31L' });
    expect(events.filter((e) => e.type === 'go-around')).toEqual([]);
  });

  it('31L from Z, the crossing still ahead of it: it waits for the 4L arrival to land and pass the crossing, as before', () => {
    const events = withLandingOn4L(FROM_Z);
    const passed = events.find((e) => e.type === 'crossed-runway' && e.callsign === 'ARR1' && e.runway === '13R/31L');
    if (!passed) throw new Error('ARR1 never passed the crossing');
    expect(tickOf(events, 'DEP1', 'lining-up')).toBeGreaterThan(passed.tick);
  });
});

describe('crossing requests', () => {
  it('acceptance: are approved after a beat when the runway is idle; the approval is kept until the crossing is done (TEST, 27 on D)', () => {
    const sim = createSim(TEST, { seed: 1 });
    // Southbound on D, to the hardstand across 27: it stops at hDN (dHN).
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    transmit(sim, 'DAL4 taxi hardstand via D B G');
    runUntil(sim, (e) => e.type === 'holding-short', 600);
    transmit(sim, 'DAL4 request-crossing');
    expect(drainEvents(sim)).toEqual([{ type: 'crossing-requested', tick: expect.any(Number), callsign: 'DAL4', runway: null }]);
    const asked = sim.world.tick;
    const answer = runUntil(sim, (e) => e.type.startsWith('crossing-'), 100);
    expect(answer).toEqual([
      { type: 'crossing-approved', tick: asked + 30, callsign: 'DAL4', runways: ['9/27'], designators: ['27'], taxiway: 'D', holdShort: 'hDN', group: ['DAL4'] },
    ]);
    expect(sim.world.tower.approvals).toEqual([
      { callsign: 'DAL4', tick: asked + 30, entered: false, runways: ['9/27'], holdShort: 'hDN', node: 'dHN', runwayNode: 'r1D', taxiway: 'D', areas: ['9/27'], group: ['DAL4'], aheadM: 0 },
    ]);
    transmit(sim, 'DAL4 cross 27');
    const crossing = runUntil(sim, (e) => e.type === 'crossed-runway', 1200);
    expect(crossing.filter((e) => e.type === 'entered-runway')).toEqual([expect.objectContaining({ callsign: 'DAL4', holdShort: 'hDN', cleared: true })]);
    expect(sim.world.tower.approvals.map((a) => a.entered)).toEqual([true]);
    step(sim, 1);
    expect(sim.world.tower.approvals).toEqual([]);
  });

  it("are held while there's no room beyond the runway for the aircraft, with the callback once there is (1.10's question 5) (TEST, 27 on D)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    transmit(sim, 'DAL4 taxi hardstand via D B G');
    runUntil(sim, (e) => e.type === 'holding-short', 600);
    // South of 27 on D, where DAL4 comes off: an aircraft stopped there, its tail 7 m past dHS.
    addAircraft(sim, { callsign: 'GND1', type: 'A320', at: { kind: 'edge', edge: 'dHS-bD', from: 'dHS', distanceM: 45 } });
    transmit(sim, 'DAL4 request-crossing');
    drainEvents(sim);
    const asked = sim.world.tick;
    expect(runUntil(sim, (e) => e.type === 'crossing-held', 100)).toContainEqual({ type: 'crossing-held', tick: asked + 30, callsign: 'DAL4', runways: ['9/27'], designators: ['27'], reason: 'no room beyond the runway', group: ['DAL4'] });
    step(sim, 300);
    expect(drainEvents(sim).filter((e) => e.type === 'crossing-approved')).toEqual([]);
    removeAircraft(sim, 'GND1');
    expect(runUntil(sim, (e) => e.type === 'crossing-approved', 100).at(-1)).toMatchObject({ type: 'crossing-approved', callsign: 'DAL4', holdShort: 'hDN' });
  });

  it("acceptance: are held while an arrival is inside the window, with the callback once it has turned off short of the crossing, before it's clear (TEST, 27 on D; playtest-2026-12-20 2)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    transmit(sim, 'DAL4 taxi hardstand via D B G');
    runUntil(sim, (e) => e.type === 'holding-short', 600);
    // 60 s out: inside the 70 s window.
    addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 60 * 69.45 } });
    transmit(sim, 'DAL4 request-crossing');
    drainEvents(sim);
    const asked = sim.world.tick;
    const baw = sim.world.aircraft.find((a) => a.callsign === 'BAW175');
    if (!baw) throw new Error('no BAW175');
    const events: SimEvent[] = [];
    let offTick: number | null = null;
    const clearOf27 = (e: SimEvent) => e.callsign === 'BAW175' && e.type === 'crossed-runway' && e.runway === '9/27';
    for (let t = 0; t < 3000 && !(events.some((e) => e.callsign === 'DAL4' && e.type === 'crossing-approved') && events.some(clearOf27)); t++) {
      step(sim, 1);
      events.push(...drainEvents(sim));
      const exit = sim.world.tower.arrivals.find((a) => a.callsign === 'BAW175')?.exit;
      if (offTick === null && exit && baw.s > exit.nodeAt) offTick = sim.world.tick;
    }
    const towerSays = events.filter((e) => e.type.startsWith('crossing-') && e.type !== 'crossed-runway');
    expect(towerSays).toEqual([
      { type: 'crossing-held', tick: asked + 30, callsign: 'DAL4', runways: ['9/27'], designators: ['27'], reason: 'traffic on final', group: ['DAL4'] },
      { type: 'crossing-approved', tick: expect.any(Number), callsign: 'DAL4', runways: ['9/27'], designators: ['27'], taxiway: 'D', holdShort: 'hDN', group: ['DAL4'] },
    ]);
    // The callback comes once the arrival's nose has left the centerline at C, 600 m short of D (DAL4's route uses both
    // D exits), before its body is clear of 27.
    const clear = events.find(clearOf27);
    const approved = towerSays[1];
    if (!clear || !approved || offTick === null) throw new Error(`clear ${clear?.tick}, approved ${approved?.tick}, off ${offTick}`);
    expect(approved.tick - offTick).toBeGreaterThanOrEqual(0);
    expect(approved.tick - offTick).toBeLessThanOrEqual(1);
    expect(approved.tick).toBeLessThan(clear.tick);
    // Its call to ground comes after, once it has stopped.
    const call = runUntil(sim, (e) => e.type === 'clear-of-runway', 600).find((e) => e.type === 'clear-of-runway');
    expect(call).toMatchObject({ callsign: 'BAW175', exit: 'C' });
    expect(getAircraft(sim, 'DAL4').status).toBe('holding-short');
  });

  it('are held for an arrival 65 s from its threshold when tower answers, and approved with one 75 s out (TEST, 27 on D; playtest-2026-12-20 3)', () => {
    const answer = (secondsOut: number) => {
      const sim = createSim(TEST, { seed: 1 });
      addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
      transmit(sim, 'DAL4 taxi hardstand via D B G');
      runUntil(sim, (e) => e.type === 'holding-short', 600);
      // Tower answers a beat after the request: the arrival has come that much closer.
      addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: (secondsOut + TOWER_BEAT_S) * APPROACH_SPEED_MPS } });
      transmit(sim, 'DAL4 request-crossing');
      drainEvents(sim);
      return runUntil(sim, (e) => e.type === 'crossing-held' || e.type === 'crossing-approved', 100).at(-1);
    };
    expect(answer(65)).toMatchObject({ type: 'crossing-held', callsign: 'DAL4', reason: 'traffic on final' });
    expect(answer(75)).toMatchObject({ type: 'crossing-approved', callsign: 'DAL4' });
  });

  /**
   * A crossing waiting while departures queue (1.14; Q, 2026-11-17: take turns): DAL4 holds short
   * at D and asks while BAW175 is 60 s out, so it's held; only then are DAL1 and DAL2 handed to
   * tower at 27's line. DAL4 crosses as soon as it's approved. Every event until DAL2 rolls.
   */
  function takingTurns(): SimEvent[] {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    addAircraft(sim, { callsign: 'DAL1', type: 'B738', at: { kind: 'node', node: 'aE', arrivedVia: 'aP2-aE' } });
    addAircraft(sim, { callsign: 'DAL2', type: 'B738', at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } });
    transmit(sim, 'DAL4 taxi hardstand via D B G');
    transmit(sim, 'DAL1 taxi 27 via A');
    transmit(sim, 'DAL2 taxi 27 via A');
    const events = runUntil(sim, (e) => e.type === 'holding-short' && e.callsign === 'DAL4', 600);
    addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 60 * 69.45 } });
    transmit(sim, 'DAL4 request-crossing');
    events.push(...runUntil(sim, (e) => e.type === 'crossing-held', 100));
    transmit(sim, 'DAL1 monitor tower');
    transmit(sim, 'DAL2 monitor tower');
    for (let t = 0; t < 6000 && !events.some((e) => e.type === 'takeoff-roll' && e.callsign === 'DAL2'); t++) {
      step(sim, 1);
      for (const e of drainEvents(sim)) {
        events.push(e);
        if (e.type === 'crossing-approved' && e.callsign === 'DAL4') transmit(sim, 'DAL4 cross 27');
      }
    }
    return events;
  }
  const tickOf = (events: SimEvent[], callsign: string, type: SimEvent['type']) => events.find((e) => e.callsign === callsign && e.type === type)?.tick ?? Infinity;

  it('let one departure line up and roll while a crossing waits, then give the crossing its turn (TEST 27, 1.14)', () => {
    const events = takingTurns();
    expect(tickOf(events, 'DAL1', 'takeoff-roll')).toBeLessThan(tickOf(events, 'DAL4', 'crossing-approved'));
  });

  it('once a departure has rolled, hold the next one until the waiting crossing is done (TEST 27, 1.14)', () => {
    const events = takingTurns();
    const across = events.find((e) => e.callsign === 'DAL4' && e.type === 'crossed-runway' && e.runway === '9/27')?.tick ?? Infinity;
    expect(tickOf(events, 'DAL1', 'takeoff-roll')).toBeLessThan(tickOf(events, 'DAL4', 'crossing-approved'));
    expect(across).toBeLessThan(Infinity);
    expect(tickOf(events, 'DAL2', 'lining-up')).toBeGreaterThan(across);
  });

  it('approvals not used within a minute are cancelled; one not yet used is withdrawn for landing traffic (TEST, 27 on D)', () => {
    const holding = () => {
      const sim = createSim(TEST, { seed: 1 });
      addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
      transmit(sim, 'DAL4 taxi hardstand via D B G');
      runUntil(sim, (e) => e.type === 'holding-short', 600);
      transmit(sim, 'DAL4 request-crossing');
      const approved = runUntil(sim, (e) => e.type === 'crossing-approved', 100).find((e) => e.type === 'crossing-approved');
      return { sim, at: approved?.tick ?? NaN };
    };
    const cancelled = (tick: number, reason: string) => ({ type: 'crossing-cancelled', tick, callsign: 'DAL4', runways: ['9/27'], designators: ['27'], reason });

    const unused = holding();
    const late = runUntil(unused.sim, (e) => e.type === 'crossing-cancelled', 700);
    expect(late.filter((e) => e.type === 'crossing-cancelled')).toEqual([cancelled(unused.at + 600, 'not used')]);
    expect(unused.sim.world.tower.approvals).toEqual([]);

    // An arrival appears 25 s out (only a test can put one there): at its decision point tower
    // withdraws the approval DAL4 hasn't used, and lands it.
    const landing = holding();
    addAircraft(landing.sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 25 * 69.45 } });
    const events = runUntil(landing.sim, (e) => e.type === 'landed', 400);
    expect(events.filter((e) => e.type === 'crossing-cancelled')).toEqual([cancelled(expect.any(Number) as unknown as number, 'landing traffic')]);
    expect(events.some((e) => e.type === 'go-around')).toBe(false);
    expect(landing.sim.world.tower.approvals).toEqual([]);
  });

  it("counts an arrival off 4R by FA clear only with its tail past the FA spot 148 m out, not at the FA/FB merge's hold 40 m out (3A.14, Q: a landing B77W met an A333 waiting there) (KJFK 4s)", () => {
    const sim = createSim(indexAirport(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '4s')), { seed: 1 });
    transmit(sim, 'tower exits 4R FA');
    addAircraft(sim, { callsign: 'TAP1', type: 'A333', at: { kind: 'final', runwayEnd: '4R', distanceM: 3000 } });
    const events = runUntil(sim, (e) => e.type === 'clear-of-runway', 3000);
    expect(events.find((e) => e.type === 'clear-of-runway')).toMatchObject({ callsign: 'TAP1', exit: 'FA' });
    const tap = sim.world.aircraft.find((a) => a.callsign === 'TAP1');
    if (!tap) throw new Error('no TAP1');
    const spot = tap.track.nodes.indexOf('n5607488399');
    expect(spot).toBeGreaterThanOrEqual(0);
    expect(tap.s - tap.lengthM).toBeGreaterThanOrEqual(nodeAt(tap.track, spot));
  });

  it('lands a B77W on 22L that stops short of 4L/22R on its way in, and crosses only once approved (runway-configs 3.1; KJFK 22L-22R)', () => {
    const sim = createSim(indexAirport(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '22L-22R')), { seed: 1 });
    addAircraft(sim, { callsign: 'TAP1', type: 'B77W', terminal: 'T4', at: { kind: 'final', runwayEnd: '22L', distanceM: 3000 } });
    expect(runUntil(sim, (e) => e.type === 'clear-of-runway', 3000).find((e) => e.type === 'clear-of-runway')).toMatchObject({ callsign: 'TAP1', exit: 'H' });
    transmit(sim, 'TAP1 taxi ramp T4 via H L:A R:KG');
    expect(runUntil(sim, (e) => e.type === 'holding-short', 3000).find((e) => e.type === 'holding-short')).toMatchObject({ callsign: 'TAP1', runways: ['4L/22R'] });
    // A minute with no approval: it stays at the line.
    const tap = sim.world.aircraft.find((a) => a.callsign === 'TAP1');
    if (!tap) throw new Error('no TAP1');
    const at = tap.s;
    step(sim, 600);
    const waiting = drainEvents(sim);
    expect(tap.s).toBe(at);
    expect(waiting.filter((e) => e.type === 'entered-runway')).toEqual([]);
    transmit(sim, 'TAP1 request-crossing');
    runUntil(sim, (e) => e.type === 'crossing-approved', 900);
    transmit(sim, 'TAP1 cross 22R');
    const crossing = runUntil(sim, (e) => e.type === 'crossed-runway', 900);
    expect(crossing.filter((e) => e.type === 'entered-runway')).toEqual([expect.objectContaining({ callsign: 'TAP1', runways: ['4L/22R'], cleared: true })]);
    expect(crossing.filter((e) => e.type === 'unauthorized-crossing')).toEqual([]);
  });

  it("doesn't cancel an approval the aircraft can no longer stop short of; it crosses on it (3A.14: the 4s' unauthorized crossings) (TEST, 27 on D)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    transmit(sim, 'DAL4 taxi hardstand via D B G');
    transmit(sim, 'DAL4 request-crossing');
    runUntil(sim, (e) => e.type === 'crossing-approved', 100);
    transmit(sim, 'DAL4 cross 27');
    // Taxiing on toward the hold; once inside its stopping distance (DECEL_MPS2), the minute lapses.
    const dal = sim.world.aircraft.find((a) => a.callsign === 'DAL4');
    const holdAt = () => {
      const c = dal?.clearance;
      const h = c?.path.holdShorts.find((x) => x.kind === 'runway');
      return dal && c && h ? nodeAt(dal.track, h.index + c.pathOffset) - dal.s : -Infinity;
    };
    let reached = false;
    for (let t = 0; t < 600 && holdAt() > 0; t++) {
      if (dal && dal.v > 1 && holdAt() <= dal.v ** 2 / (2 * DECEL_MPS2)) {
        reached = true;
        break;
      }
      step(sim, 1);
      drainEvents(sim);
    }
    expect(reached).toBe(true);
    const approval = sim.world.tower.approvals.find((a) => a.callsign === 'DAL4');
    if (!approval) throw new Error('no approval');
    approval.tick = sim.world.tick - APPROVAL_TIMEOUT_S * TICK_HZ;
    const events = runUntil(sim, (e) => e.type === 'entered-runway', 200);
    expect(events.filter((e) => e.type === 'crossing-cancelled')).toEqual([]);
    expect(events.find((e) => e.type === 'entered-runway')).toMatchObject({ callsign: 'DAL4', cleared: true });
  });

  it('with no route are for the next runway ahead; tower says unable when there is no such crossing (TEST)', () => {
    const answer = (spawn: Parameters<typeof addAircraft>[1]['at'], commands: string[], request: string) => {
      const sim = createSim(TEST, { seed: 1 });
      addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: spawn });
      for (const c of commands) transmit(sim, c);
      transmit(sim, request);
      drainEvents(sim);
      return runUntil(sim, (e) => e.type.startsWith('crossing-'), 100).filter((e) => e.type.startsWith('crossing-'));
    };
    const east = { kind: 'node', node: 'aJ', arrivedVia: 'aTC-aJ' } as const;
    // No route, eastbound on A: the next runway ahead is 18/36, at hAW.
    expect(answer(east, [], 'DAL4 request-crossing')).toEqual([
      { type: 'crossing-approved', tick: 30, callsign: 'DAL4', runways: ['18/36'], designators: ['36'], taxiway: 'A', holdShort: 'hAW', group: ['DAL4'] },
    ]);
    const unable = (reason: string) => [{ type: 'crossing-unable', tick: 30, callsign: 'DAL4', reason, group: ['DAL4'] }];
    // A dead end (a penalty box spot), and a route with no runway on it.
    expect(answer({ kind: 'node', node: 'pbS1', arrivedVia: 'e1-pbS1' }, [], 'DAL4 request-crossing')).toEqual(unable('no runway crossing ahead of DAL4'));
    expect(answer({ kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' }, ['DAL4 taxi ramp T2 via A'], 'DAL4 request-crossing')).toEqual(unable("no runway crossing on DAL4's route"));
    // A named runway its route doesn't cross (27 is its destination, not a crossing), and one that doesn't exist.
    expect(answer(east, ['DAL4 taxi 27 via A'], 'DAL4 request-crossing 9')).toEqual(unable("no crossing of runway 9 on DAL4's route"));
    expect(answer(east, ['DAL4 taxi 27 via A'], 'DAL4 request-crossing 36')).toEqual([expect.objectContaining({ type: 'crossing-approved', holdShort: 'hAW' })]);
    expect(answer(east, [], 'DAL4 request-crossing 4L')).toEqual(unable('no runway 4L at TEST'));
  });

  it("skip runways the configuration doesn't use; for only those, tower says no approval is needed (TEST west-27; crossings 3)", () => {
    const answer = (spawn: Parameters<typeof addAircraft>[1]['at'], commands: string[], request: string) => {
      const sim = createSim(TEST, { seed: 1, configuration: 'west-27' });
      addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: spawn });
      for (const c of commands) transmit(sim, c);
      transmit(sim, request);
      drainEvents(sim);
      return runUntil(sim, (e) => e.type.startsWith('crossing-'), 100).filter((e) => e.type.startsWith('crossing-'));
    };
    const unable = (reason: string) => [{ type: 'crossing-unable', tick: 30, callsign: 'DAL4', reason, group: ['DAL4'] }];
    const notInUse = unable("runway 18 isn't in use: no approval needed");
    // Westbound on A: across 18/36 at hAE (not in use), then 27 at hDN. The request is for 27.
    const west = { kind: 'node', node: 'aP2', arrivedVia: 'aP2-aE' } as const;
    const route = ['DAL4 taxi hardstand via A D B G'];
    expect(answer(west, route, 'DAL4 request-crossing')).toEqual([expect.objectContaining({ type: 'crossing-approved', runways: ['9/27'], holdShort: 'hDN' })]);
    expect(answer(west, route, 'DAL4 request-crossing 18')).toEqual(notInUse);
    // Eastbound on A: 18/36 is its only crossing, on its route or, with none, straight ahead.
    const east = { kind: 'node', node: 'aJ', arrivedVia: 'aTC-aJ' } as const;
    expect(answer(east, ['DAL4 taxi 27 via A'], 'DAL4 request-crossing')).toEqual(notInUse);
    expect(answer(east, [], 'DAL4 request-crossing')).toEqual(notInUse);
  });

  it('acceptance: are approved when 31L is idle, and held for an arrival inside the window with the callback later (KJFK, 13R/31L on KE)', () => {
    const setUp = () => {
      const sim = createSim(KJFK, { seed: 1 });
      // Eastbound on A at the A/KF junction, then right on KE across 13R/31L (kjfk.test.ts).
      addAircraft(sim, { callsign: 'DAL4', type: 'B739', at: { kind: 'node', node: 'n13771028754', arrivedVia: 'w1356437398-n13771028753-n13771028754' } });
      transmit(sim, 'DAL4 taxi pad KILO via A R:KE K4 K');
      const held = runUntil(sim, (e) => e.type === 'holding-short', 1200).find((e) => e.type === 'holding-short');
      expect(held).toMatchObject({ holdShort: 'h5969626554', runways: ['13R/31L'] });
      return sim;
    };
    const approved = { type: 'crossing-approved', callsign: 'DAL4', runways: ['13R/31L'], designators: ['31L'], taxiway: 'KE', holdShort: 'h5969626554', group: ['DAL4'] };

    const idle = setUp();
    transmit(idle, 'DAL4 request-crossing');
    drainEvents(idle);
    expect(runUntil(idle, (e) => e.type.startsWith('crossing-'), 100)).toEqual([{ ...approved, tick: idle.world.tick }]);

    const busy = setUp();
    addAircraft(busy, { callsign: 'AAL100', type: 'A321', at: { kind: 'final', runwayEnd: '31L', distanceM: 60 * 69.45 } });
    transmit(busy, 'DAL4 request-crossing');
    drainEvents(busy);
    const events = runUntil(busy, (e) => e.type === 'crossing-approved', 3000);
    expect(events.filter((e) => e.type.startsWith('crossing-')).map((e) => e.type)).toEqual(['crossing-held', 'crossing-approved']);
    expect(events.find((e) => e.type === 'crossing-held')).toMatchObject({ reason: 'traffic on final' });
    expect(events.at(-1)).toMatchObject(approved);
    // KE crosses 31L 98 m inside its threshold, short of the touchdown point: AAL100 is past it, by more than DAL4's
    // half-span plus spacing, the moment it lands, so the callback comes then, before it's clear (playtest-2026-12-20 2).
    const landed = events.find((e) => e.callsign === 'AAL100' && e.type === 'landed');
    const approvedTick = events.at(-1)?.tick ?? NaN;
    if (!landed) throw new Error('AAL100 never landed');
    expect(approvedTick - landed.tick).toBeGreaterThanOrEqual(0);
    expect(approvedTick - landed.tick).toBeLessThanOrEqual(1);
    const rest = runUntil(busy, (e) => e.callsign === 'AAL100' && e.type === 'crossed-runway' && e.runway === '13R/31L', 3000);
    expect(rest.at(-1)?.tick ?? NaN).toBeGreaterThan(approvedTick);
  });
});

describe("a landing releases a crossing once it can't reach it (playtest-2026-12-20 2)", () => {
  const OPEN_C = indexAirport(loadAirport({ ...testAirport, edges: testAirport.edges.map((e) => ('closed' in e ? { ...e, closed: undefined } : e)) }));

  /**
   * DAL4 holds short of 27 at C north and asks to cross while BAW175, 40 s out, is sent to D: it lands past C and
   * rolls 600 m on to its exit. DAL4 crosses as soon as it's approved. One sample per tick while BAW175 is tower's, until DAL4 is across and BAW175 is off.
   * C is open south of 27 here (as in mistakes.test.ts), so the crossing at C leads somewhere.
   */
  function passingC() {
    const sim = createSim(OPEN_C, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' } });
    transmit(sim, 'DAL4 taxi hardstand via C B G');
    runUntil(sim, (e) => e.type === 'holding-short', 600);
    transmit(sim, 'tower exits 27 D');
    addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 40 * 69.45 } });
    transmit(sim, 'DAL4 request-crossing');
    drainEvents(sim);
    const dal = sim.world.aircraft.find((a) => a.callsign === 'DAL4');
    const baw = sim.world.aircraft.find((a) => a.callsign === 'BAW175');
    if (!dal || !baw) throw new Error('no DAL4 or BAW175');
    const events: SimEvent[] = [];
    const samples: { tick: number; airborne: boolean; nose: number; tail: number; reason: string | null; approved: boolean }[] = [];
    const done = () => events.some((e) => e.type === 'crossed-runway' && e.callsign === 'DAL4') && events.some((e) => e.type === 'clear-of-runway');
    for (let t = 0; t < 3000 && !done(); t++) {
      step(sim, 1);
      for (const e of drainEvents(sim)) {
        events.push(e);
        if (e.type === 'crossing-approved' && e.callsign === 'DAL4') transmit(sim, 'DAL4 cross 27');
      }
      const request = sim.world.tower.requests.find((r) => r.callsign === 'DAL4');
      const tower = sim.world.tower.arrivals.some((a) => a.callsign === 'BAW175');
      if (!tower) continue;
      samples.push({ tick: sim.world.tick, airborne: baw.airborne, nose: baw.s, tail: baw.s - baw.lengthM, reason: request?.held ? request.reason : null, approved: sim.world.tower.approvals.some((a) => a.callsign === 'DAL4') });
    }
    // Where BAW175's track meets C, and the margin past it: DAL4's half-span plus see-and-avoid's spacing.
    const atC = nodeAt(baw.track, baw.track.nodes.indexOf('r1C'));
    return { events, samples, atC, pastC: atC + dal.wingspanM / 2 + SPACING_M };
  }

  it("acceptance: approved once the arrival has landed and its tail is past C by DAL4's half-span plus spacing, before it's clear (TEST, 27 on C)", () => {
    const { events, samples, pastC } = passingC();
    expect(events.find((e) => e.type === 'clear-of-runway')).toMatchObject({ callsign: 'BAW175', exit: 'D' });
    const passed = samples.find((s) => !s.airborne && s.tail >= pastC);
    const approved = events.find((e) => e.type === 'crossing-approved' && e.callsign === 'DAL4');
    const clear = events.find((e) => e.type === 'crossed-runway' && e.callsign === 'BAW175' && e.runway === '9/27');
    if (!passed || !approved || !clear) throw new Error(`passed ${passed?.tick}, approved ${approved?.tick}, clear ${clear?.tick}`);
    expect(approved.tick - passed.tick).toBeGreaterThanOrEqual(0);
    expect(approved.tick - passed.tick).toBeLessThanOrEqual(1);
    expect(approved.tick).toBeLessThan(clear.tick);
    expect(events.filter((e) => e.type === 'go-around' || e.type === 'session-ended' || e.type === 'unauthorized-crossing')).toEqual([]);
    expect(events.some((e) => e.type === 'crossed-runway' && e.callsign === 'DAL4')).toBe(true);
  });

  it("holds it for landing traffic while the arrival is rolling toward C, and while its body is over C or within the margin past it (TEST, 27 on C)", () => {
    const { samples, atC, pastC } = passingC();
    const rolling = samples.filter((s) => !s.airborne && s.tail < pastC);
    // Down short of C, nose past C with the tail short of it, and tail past C within the margin: all seen.
    expect(rolling.some((s) => s.nose < atC)).toBe(true);
    expect(rolling.some((s) => s.nose >= atC && s.tail < atC)).toBe(true);
    expect(rolling.some((s) => s.tail >= atC)).toBe(true);
    expect(rolling.filter((s) => s.approved || s.reason !== 'landing traffic')).toEqual([]);
  });
});

describe("an approved crossing's room (crossings 2; Q, 2026-12-18: pilots stop short of it)", () => {
  const tickOf = (events: SimEvent[], callsign: string, type: SimEvent['type']) => events.find((e) => e.callsign === callsign && e.type === type)?.tick ?? Infinity;

  /** The aircraft itself (not the view getAircraft gives), which must be there. */
  function aircraftOf(sim: Sim, callsign: string) {
    const ac = sim.world.aircraft.find((a) => a.callsign === callsign);
    if (!ac) throw new Error(`no aircraft ${callsign}`);
    return ac;
  }

  /** DAL4, a B77W, southbound on D to the hardstand, holding short of 27 at hDN. Its room runs down D to B/D, 110 m past the area. */
  function atTheHold(): Sim {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'B77W', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    transmit(sim, 'DAL4 taxi hardstand via D B G');
    runUntil(sim, (e) => e.type === 'holding-short', 600);
    return sim;
  }

  it("is held when see-and-avoid would stop the crosser short of clear, for a body beside the room, not on it (4s-31L seeds 1 and 2: a K4 plane by K/K4)", () => {
    const sim = atTheHold();
    // On B east of B/D, nose 10 m short of it: off DAL4's route (it turns west), but within its own half-span of the
    // junction, so DAL4 would stop a half-span and the spacing short of B/D, its tail still on 27.
    addAircraft(sim, { callsign: 'GND1', type: 'A320', at: { kind: 'edge', edge: 'bE1-bD', from: 'bE1', distanceM: 790 } });
    transmit(sim, 'DAL4 request-crossing');
    drainEvents(sim);
    const answer = runUntil(sim, (e) => e.type === 'crossing-held' || e.type === 'crossing-approved', 100);
    expect(answer.filter((e) => e.type === 'crossing-approved')).toEqual([]);
    expect(answer).toContainEqual(expect.objectContaining({ type: 'crossing-held', callsign: 'DAL4', reason: 'no room beyond the runway' }));
    removeAircraft(sim, 'GND1');
    expect(runUntil(sim, (e) => e.type === 'crossing-approved', 100).at(-1)).toMatchObject({ type: 'crossing-approved', callsign: 'DAL4', holdShort: 'hDN' });
  });

  /** GND2, an A320, taxiing west along B through B/D to the hardstand: into DAL4's room, from the side DAL4 doesn't come from. */
  function withGnd2Coming(sim: Sim): void {
    addAircraft(sim, { callsign: 'GND2', type: 'A320', at: { kind: 'node', node: 'bE1', arrivedVia: 'bE1-eW' } });
    transmit(sim, 'GND2 taxi hardstand via B G');
    // B/D is about 1,020 m along its track (the arrival edge, E1, counts) at about 9.3 m/s: it comes up to the room a
    // few seconds after the approval, well inside the approval's minute.
    step(sim, 600);
    transmit(sim, 'DAL4 request-crossing');
    drainEvents(sim);
    expect(runUntil(sim, (e) => e.type === 'crossing-approved' || e.type === 'crossing-held', 100).at(-1)).toMatchObject({ type: 'crossing-approved', callsign: 'DAL4' });
  }

  /** Steps until GND2 has stopped for traffic, at most `maxTicks`; its aircraft then. */
  function untilGnd2Stops(sim: Sim, maxTicks: number) {
    for (let t = 0; t < maxTicks; t++) {
      step(sim, 1);
      const gnd2 = aircraftOf(sim, 'GND2');
      if (gnd2.v === 0 && gnd2.status === 'stopped-for-traffic') return gnd2;
    }
    throw new Error(`GND2 never stopped in ${maxTicks} ticks`);
  }

  it('keeps a queue out: one taxiing into the room stops short of it, behind the crosser, until the crosser is clear', () => {
    const sim = atTheHold();
    withGnd2Coming(sim);
    const gnd2 = untilGnd2Stops(sim, 500);
    const bD = gnd2.track.nodes.indexOf('bD');
    expect(gnd2.blockedBy).toBe('DAL4');
    expect(gnd2.s).toBeLessThan(nodeAt(gnd2.track, bD));
    expect(waitingOf(sim, 'GND2')).toMatchObject({ kind: 'traffic', behind: 'DAL4', crossing: true });
    expect(sim.world.tower.approvals.map((a) => a.callsign)).toEqual(['DAL4']);
    transmit(sim, 'DAL4 cross 27');
    let strandedAt: number | null = null;
    for (let t = 0; t < 1500 && sim.world.tower.approvals.length > 0; t++) {
      step(sim, 1);
      const dal4 = aircraftOf(sim, 'DAL4');
      if (dal4.runways.length > 0 && dal4.v === 0 && strandedAt === null) strandedAt = sim.world.tick;
    }
    expect(strandedAt).toBeNull();
    expect(sim.world.tower.approvals).toEqual([]);
    const stoppedAt = aircraftOf(sim, 'GND2').s;
    step(sim, 300);
    expect(aircraftOf(sim, 'GND2').s).toBeGreaterThan(stoppedAt);
  });

  it('is released when the approval lapses unused: the one held short of it goes on', () => {
    const sim = atTheHold();
    withGnd2Coming(sim);
    const stoppedAt = untilGnd2Stops(sim, 500).s;
    const cancelled = runUntil(sim, (e) => e.type === 'crossing-cancelled', APPROVAL_TIMEOUT_S * TICK_HZ + 10);
    expect(cancelled.at(-1)).toMatchObject({ type: 'crossing-cancelled', callsign: 'DAL4', reason: 'not used' });
    // Stopped for traffic, it may creep a little (waiting.ts), not go on.
    expect(aircraftOf(sim, 'GND2').s).toBeLessThan(stoppedAt + 1);
    step(sim, 100);
    expect(aircraftOf(sim, 'GND2').s).toBeGreaterThan(stoppedAt + 5);
    expect(aircraftOf(sim, 'GND2').blockedBy).not.toBe('DAL4');
  });

  it("is held while a taxiing aircraft couldn't stop short of it, then approved once that one is past", () => {
    const sim = atTheHold();
    addAircraft(sim, { callsign: 'GND2', type: 'A320', at: { kind: 'node', node: 'bE1', arrivedVia: 'bE1-eW' } });
    transmit(sim, 'GND2 taxi hardstand via B G');
    const gnd2 = aircraftOf(sim, 'GND2');
    const bD = nodeAt(gnd2.track, gnd2.track.nodes.indexOf('bD'));
    // 140 m short of B/D at cruise: by the answer, a beat later, about 112 m. The room would stop it a half-span and the
    // spacing (52 m) short of B/D, nearer than it can stop at DECEL_MPS2 (about 72 m at 9.3 m/s).
    while (aircraftOf(sim, 'GND2').s < bD - 140) step(sim, 1);
    transmit(sim, 'DAL4 request-crossing');
    drainEvents(sim);
    const first = runUntil(sim, (e) => e.type === 'crossing-held' || e.type === 'crossing-approved', 100).at(-1);
    expect(first).toMatchObject({ type: 'crossing-held', callsign: 'DAL4', reason: 'no room beyond the runway' });
    const approved = runUntil(sim, (e) => e.type === 'crossing-approved', 600).at(-1);
    expect(approved).toMatchObject({ type: 'crossing-approved', callsign: 'DAL4' });
    expect(aircraftOf(sim, 'GND2').s).toBeGreaterThan(bD);
  });

  it('a stop for a room is in the gridlock graph: head-on beyond it, the pair is logged with the crosser off the runway', () => {
    const sim = atTheHold();
    // GND3 east along B from bC, then north up D: head-on into DAL4's way, held short of its room.
    addAircraft(sim, { callsign: 'GND3', type: 'A320', at: { kind: 'node', node: 'bC', arrivedVia: 'bC-bE2' } });
    transmit(sim, 'GND3 taxi via B D hs 27');
    transmit(sim, 'DAL4 request-crossing');
    drainEvents(sim);
    expect(runUntil(sim, (e) => e.type === 'crossing-approved' || e.type === 'crossing-held', 100).at(-1)).toMatchObject({ type: 'crossing-approved', callsign: 'DAL4' });
    for (let t = 0; t < 500 && !(aircraftOf(sim, 'GND3').v === 0 && aircraftOf(sim, 'GND3').status === 'stopped-for-traffic'); t++) step(sim, 1);
    expect(aircraftOf(sim, 'GND3').blockedBy).toBe('DAL4');
    transmit(sim, 'DAL4 cross 27');
    runUntil(sim, (e) => e.type === 'gridlock', 3000);
    expect(sim.world.rules.gridlocks.map((g) => g.aircraft.map((a) => a.callsign).sort())).toEqual([['DAL4', 'GND3']]);
    expect(aircraftOf(sim, 'DAL4').runways).toEqual([]);
  });

  it("doesn't take a turn from the departures while it's held for room, not runway traffic (Q, 2026-12-18; 1.14's turns otherwise)", () => {
    // takingTurns (above), but DAL4's crossing is held for want of room (GND1 on D past 27, as in "are held while
    // there's no room"), not for an arrival. DAL1 and DAL2 both go: DAL2 doesn't wait for a crossing that's waiting on room.
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    addAircraft(sim, { callsign: 'DAL1', type: 'B738', at: { kind: 'node', node: 'aE', arrivedVia: 'aP2-aE' } });
    addAircraft(sim, { callsign: 'DAL2', type: 'B738', at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } });
    transmit(sim, 'DAL4 taxi hardstand via D B G');
    transmit(sim, 'DAL1 taxi 27 via A');
    transmit(sim, 'DAL2 taxi 27 via A');
    const events = runUntil(sim, (e) => e.type === 'holding-short' && e.callsign === 'DAL4', 600);
    addAircraft(sim, { callsign: 'GND1', type: 'A320', at: { kind: 'edge', edge: 'dHS-bD', from: 'dHS', distanceM: 45 } });
    transmit(sim, 'DAL4 request-crossing');
    events.push(...runUntil(sim, (e) => e.type === 'crossing-held', 100));
    expect(events.find((e) => e.type === 'crossing-held')).toMatchObject({ callsign: 'DAL4', reason: 'no room beyond the runway' });
    transmit(sim, 'DAL1 monitor tower');
    transmit(sim, 'DAL2 monitor tower');
    events.push(...runUntil(sim, (e) => e.type === 'takeoff-roll' && e.callsign === 'DAL2', 6000));
    expect(tickOf(events, 'DAL1', 'takeoff-roll')).toBeLessThan(tickOf(events, 'DAL2', 'takeoff-roll'));
    expect(tickOf(events, 'DAL2', 'takeoff-roll')).toBeLessThan(Infinity);
    expect(events.filter((e) => e.type === 'crossing-approved')).toEqual([]);
  });

  /**
   * takingTurns (above) with DAL4 a B77W, whose room runs on through B/D: held for runway traffic with room beyond, and
   * stepped until DAL2, at 27's line once DAL1 has rolled, waits for DAL4's turn.
   */
  function dal2WaitingItsTurn(): Sim {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'B77W', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    addAircraft(sim, { callsign: 'DAL1', type: 'B738', at: { kind: 'node', node: 'aE', arrivedVia: 'aP2-aE' } });
    addAircraft(sim, { callsign: 'DAL2', type: 'B738', at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } });
    transmit(sim, 'DAL4 taxi hardstand via D B G');
    transmit(sim, 'DAL1 taxi 27 via A');
    transmit(sim, 'DAL2 taxi 27 via A');
    runUntil(sim, (e) => e.type === 'holding-short' && e.callsign === 'DAL4', 600);
    addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 60 * 69.45 } });
    transmit(sim, 'DAL4 request-crossing');
    runUntil(sim, (e) => e.type === 'crossing-held', 100);
    transmit(sim, 'DAL1 monitor tower');
    transmit(sim, 'DAL2 monitor tower');
    for (let t = 0; t < 3000; t++) {
      step(sim, 1);
      if (waitsItsTurn(sim)) return sim;
    }
    throw new Error("DAL2 never waited for DAL4's turn");
  }
  const waitsItsTurn = (sim: Sim) => sim.world.tower.departures.find((d) => d.callsign === 'DAL2')?.hold?.kind === 'crossing-waiting';

  it("keeps its turn when one taxiing past takes its room for a moment (playtest-2026-12-20 1: 22L-22R's AIC5173 waited 369 s)", () => {
    const sim = dal2WaitingItsTurn();
    drainEvents(sim);
    // GND2 west along B to the hardstand, through B/D, in DAL4's room, while DAL1 is still on its roll.
    addAircraft(sim, { callsign: 'GND2', type: 'A320', at: { kind: 'edge', edge: 'bE1-bD', from: 'bE1', distanceM: 700 } });
    transmit(sim, 'GND2 taxi hardstand via B G');
    const events: SimEvent[] = [];
    let inTheRoom = false;
    for (let t = 0; t < 3000 && !events.some((e) => e.type === 'lining-up' && e.callsign === 'DAL2'); t++) {
      step(sim, 1);
      const gnd2 = aircraftOf(sim, 'GND2');
      const bD = nodeAt(gnd2.track, gnd2.track.nodes.indexOf('bD'));
      if (waitsItsTurn(sim) && gnd2.s >= bD && gnd2.s - gnd2.lengthM <= bD) inTheRoom = true;
      for (const e of drainEvents(sim)) {
        events.push(e);
        if (e.type === 'crossing-approved' && e.callsign === 'DAL4') transmit(sim, 'DAL4 cross 27');
      }
    }
    const across = events.find((e) => e.callsign === 'DAL4' && e.type === 'crossed-runway' && e.runway === '9/27')?.tick ?? Infinity;
    expect(across).toBeLessThan(Infinity);
    expect(tickOf(events, 'DAL2', 'lining-up')).toBeGreaterThan(across);
    expect(inTheRoom).toBe(true);
  });

  it("loses its turn once its room has been gone CROSSING_TURN_S: it may be waiting on these very departures (playtest-2026-12-20 1)", () => {
    const sim = dal2WaitingItsTurn();
    drainEvents(sim);
    // GND1 stops on D past 27, in DAL4's room, and stays.
    const gone = sim.world.tick;
    addAircraft(sim, { callsign: 'GND1', type: 'A320', at: { kind: 'edge', edge: 'dHS-bD', from: 'dHS', distanceM: 45 } });
    const events = runUntil(sim, (e) => e.type === 'lining-up' && e.callsign === 'DAL2', 3000);
    expect(events.filter((e) => e.type === 'crossing-approved')).toEqual([]);
    const afterS = (tickOf(events, 'DAL2', 'lining-up') - gone) / TICK_HZ;
    expect(afterS).toBeGreaterThanOrEqual(CROSSING_TURN_S);
    expect(afterS).toBeLessThan(CROSSING_TURN_S + 1);
  });
});

describe('a crossing asked for several aircraft at once (crossings 4; Q, 2026-12-18)', () => {
  function aircraftOf(sim: Sim, callsign: string) {
    const ac = sim.world.aircraft.find((a) => a.callsign === callsign);
    if (!ac) throw new Error(`no aircraft ${callsign}`);
    return ac;
  }

  /** Steps until `callsign` has stopped for traffic, at most `maxTicks`. */
  function untilStopped(sim: Sim, callsign: string, maxTicks: number): void {
    for (let t = 0; t < maxTicks; t++) {
      step(sim, 1);
      const ac = aircraftOf(sim, callsign);
      if (ac.v === 0 && ac.status === 'stopped-for-traffic') return;
    }
    throw new Error(`${callsign} never stopped in ${maxTicks} ticks`);
  }

  /** DAL4 (a B77W unless said), holding short of 27 at hDN southbound on D to the hardstand; UAL5, an A320, stopped behind it on D. */
  function inLine(leader: AircraftTypeCode = 'B77W'): Sim {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: leader, at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    transmit(sim, 'DAL4 taxi hardstand via D B G');
    runUntil(sim, (e) => e.type === 'holding-short', 600);
    addAircraft(sim, { callsign: 'UAL5', type: 'A320', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    transmit(sim, 'UAL5 taxi hardstand via D B G');
    untilStopped(sim, 'UAL5', 600);
    drainEvents(sim);
    return sim;
  }

  it('approves a line at one hold together, with room for both: one behind the other, neither stops on the runway', () => {
    const sim = inLine();
    transmit(sim, 'DAL4 UAL5 request-crossing');
    drainEvents(sim);
    const asked = sim.world.tick;
    const answer = runUntil(sim, (e) => e.type.startsWith('crossing-'), 100).filter((e) => e.type.startsWith('crossing-'));
    const approved = { type: 'crossing-approved', tick: asked + 30, runways: ['9/27'], designators: ['27'], taxiway: 'D', holdShort: 'hDN', group: ['DAL4', 'UAL5'] };
    expect(answer).toEqual([
      { ...approved, callsign: 'DAL4' },
      { ...approved, callsign: 'UAL5' },
    ]);
    // UAL5's room reaches past DAL4's: DAL4's length and the spacing.
    expect(sim.world.tower.approvals.map((a) => [a.callsign, a.group, a.aheadM])).toEqual([
      ['DAL4', ['DAL4', 'UAL5'], 0],
      ['UAL5', ['DAL4', 'UAL5'], 73.9 + 20],
    ]);
    transmit(sim, 'DAL4 cross 27');
    transmit(sim, 'UAL5 cross 27');
    const stranded: string[] = [];
    for (let t = 0; t < 2000 && sim.world.tower.approvals.length > 0; t++) {
      step(sim, 1);
      for (const callsign of ['DAL4', 'UAL5']) {
        const ac = aircraftOf(sim, callsign);
        if (ac.runways.length > 0 && ac.v === 0 && !stranded.includes(callsign)) stranded.push(callsign);
      }
    }
    expect(stranded).toEqual([]);
    expect(sim.world.tower.approvals).toEqual([]);
    expect(getUnauthorizedCrossings(sim)).toEqual([]);
  });

  it('holds them all while there is room beyond for the first but not both, and calls back for both together once there is', () => {
    // GND1 stopped on B, 60 m west of B/D: DAL4 alone would fit between it and 27, DAL4 and UAL5 nose to tail wouldn't.
    const gnd1 = { callsign: 'GND1', type: 'A320', at: { kind: 'edge', edge: 'bD-bC', from: 'bD', distanceM: 60 } } as const;
    const alone = inLine();
    addAircraft(alone, gnd1);
    transmit(alone, 'DAL4 request-crossing');
    drainEvents(alone);
    expect(runUntil(alone, (e) => e.type === 'crossing-approved' || e.type === 'crossing-held', 100).at(-1)).toMatchObject({ type: 'crossing-approved', callsign: 'DAL4' });

    const sim = inLine();
    addAircraft(sim, gnd1);
    transmit(sim, 'DAL4 UAL5 request-crossing');
    drainEvents(sim);
    const asked = sim.world.tick;
    const held = { type: 'crossing-held', tick: asked + 30, runways: ['9/27'], designators: ['27'], reason: 'no room beyond the runway', group: ['DAL4', 'UAL5'] };
    expect(runUntil(sim, (e) => e.type === 'crossing-held', 100).filter((e) => e.type === 'crossing-held')).toEqual([
      { ...held, callsign: 'DAL4' },
      { ...held, callsign: 'UAL5' },
    ]);
    step(sim, 300);
    expect(drainEvents(sim).filter((e) => e.type === 'crossing-approved')).toEqual([]);
    expect(sim.world.tower.approvals).toEqual([]);
    removeAircraft(sim, 'GND1');
    const callback = runUntil(sim, (e) => e.type === 'crossing-approved', 100).filter((e) => e.type === 'crossing-approved');
    expect(callback.map((e) => [e.callsign, e.tick, e.type === 'crossing-approved' ? e.group : null])).toEqual([
      ['DAL4', callback[0]?.tick, ['DAL4', 'UAL5']],
      ['UAL5', callback[0]?.tick, ['DAL4', 'UAL5']],
    ]);
  });

  it("keeps a queue out of the whole line: one taxiing in stops short of the follower's room, past the leader's", () => {
    // Two A320s: DAL4's room ends 57.6 m past 27's area, short of B/D (110 m); UAL5's reaches past DAL4 (57.6 m more),
    // so on through B/D. GND2, west along B to the hardstand, comes up to B/D after the approval.
    const sim = inLine('A320');
    addAircraft(sim, { callsign: 'GND2', type: 'A320', at: { kind: 'node', node: 'bE1', arrivedVia: 'bE1-eW' } });
    transmit(sim, 'GND2 taxi hardstand via B G');
    step(sim, 600);
    transmit(sim, 'DAL4 UAL5 request-crossing');
    drainEvents(sim);
    expect(runUntil(sim, (e) => e.type === 'crossing-approved' || e.type === 'crossing-held', 100).filter((e) => e.type.startsWith('crossing-')).map((e) => [e.type, e.callsign])).toEqual([
      ['crossing-approved', 'DAL4'],
      ['crossing-approved', 'UAL5'],
    ]);
    expect(sim.world.tower.approvals.map((a) => [a.callsign, a.aheadM])).toEqual([['DAL4', 0], ['UAL5', 37.6 + 20]]);
    untilStopped(sim, 'GND2', 500);
    const gnd2 = aircraftOf(sim, 'GND2');
    expect(gnd2.blockedBy).toBe('UAL5');
    expect(gnd2.s).toBeLessThan(nodeAt(gnd2.track, gnd2.track.nodes.indexOf('bD')));
    transmit(sim, 'DAL4 cross 27');
    transmit(sim, 'UAL5 cross 27');
    const stranded: string[] = [];
    for (let t = 0; t < 2000 && sim.world.tower.approvals.length > 0; t++) {
      step(sim, 1);
      for (const callsign of ['DAL4', 'UAL5']) {
        const ac = aircraftOf(sim, callsign);
        if (ac.runways.length > 0 && ac.v === 0 && !stranded.includes(callsign)) stranded.push(callsign);
      }
    }
    expect(stranded).toEqual([]);
    expect(sim.world.tower.approvals).toEqual([]);
    const stoppedAt = aircraftOf(sim, 'GND2').s;
    step(sim, 300);
    expect(aircraftOf(sim, 'GND2').s).toBeGreaterThan(stoppedAt);
  });

  it("is unable for all when two would meet head-on at one runway node from opposite sides (Q, 2026-12-18): never approvable together", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'B77W', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    transmit(sim, 'DAL4 taxi hardstand via D B G');
    // GND3 east along B, then north up D across 27 to A: it stops at hDS, facing DAL4 across the runway at r1D.
    addAircraft(sim, { callsign: 'GND3', type: 'A320', at: { kind: 'node', node: 'bC', arrivedVia: 'bC-bE2' } });
    transmit(sim, 'GND3 taxi via B D hs A');
    for (let t = 0; t < 1500 && sim.world.aircraft.filter((a) => a.status === 'holding-short').length < 2; t++) step(sim, 1);
    expect(sim.world.aircraft.filter((a) => a.status === 'holding-short').map((a) => a.callsign).sort()).toEqual(['DAL4', 'GND3']);
    drainEvents(sim);
    transmit(sim, 'DAL4 GND3 request-crossing');
    drainEvents(sim);
    const unable = { type: 'crossing-unable', tick: sim.world.tick + 30, reason: 'DAL4 and GND3 meet head-on at 27; ask one at a time', group: ['DAL4', 'GND3'] };
    expect(runUntil(sim, (e) => e.type.startsWith('crossing-'), 100).filter((e) => e.type.startsWith('crossing-'))).toEqual([
      { ...unable, callsign: 'DAL4' },
      { ...unable, callsign: 'GND3' },
    ]);
    expect(sim.world.tower.requests).toEqual([]);
    expect(sim.world.tower.approvals).toEqual([]);
  });

  /** DAL4 holding short of 27 at hDN, and UAL5 placed at `at` with no route. Each answer to `DAL4 UAL5 request-crossing`. */
  function askedWith(at: Parameters<typeof addAircraft>[1]['at']): { sim: Sim; answer: SimEvent[] } {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'B77W', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    transmit(sim, 'DAL4 taxi hardstand via D B G');
    runUntil(sim, (e) => e.type === 'holding-short', 600);
    addAircraft(sim, { callsign: 'UAL5', type: 'A320', at });
    transmit(sim, 'DAL4 UAL5 request-crossing');
    drainEvents(sim);
    return { sim, answer: runUntil(sim, (e) => e.type.startsWith('crossing-'), 100).filter((e) => e.type.startsWith('crossing-')) };
  }

  it('is unable for all when their crossings are of different runways (Q, 2026-12-18)', () => {
    // UAL5 eastbound on A with no route: its next runway ahead is 36, at hAW.
    const { sim, answer } = askedWith({ kind: 'node', node: 'aJ', arrivedVia: 'aTC-aJ' });
    const unable = { type: 'crossing-unable', tick: expect.any(Number), reason: 'not the same runway: DAL4 27, UAL5 36', group: ['DAL4', 'UAL5'] };
    expect(answer).toEqual([
      { ...unable, callsign: 'DAL4' },
      { ...unable, callsign: 'UAL5' },
    ]);
    expect(sim.world.tower.approvals).toEqual([]);
  });

  it("gives one with no crossing tower can give its own unable, and answers the rest (Q, 2026-12-18)", () => {
    // UAL5 at a penalty box spot, a dead end: no runway crossing ahead of it.
    const { sim, answer } = askedWith({ kind: 'node', node: 'pbS1', arrivedVia: 'e1-pbS1' });
    expect(answer).toEqual([
      { type: 'crossing-unable', tick: expect.any(Number), callsign: 'UAL5', reason: 'no runway crossing ahead of UAL5', group: ['UAL5'] },
      { type: 'crossing-approved', tick: expect.any(Number), callsign: 'DAL4', runways: ['9/27'], designators: ['27'], taxiway: 'D', holdShort: 'hDN', group: ['DAL4'] },
    ]);
    expect(sim.world.tower.approvals.map((a) => [a.callsign, a.group])).toEqual([['DAL4', ['DAL4']]]);
  });
});

describe('a runway used for both arrivals and departures (Q, 2026-11-14)', () => {
  /**
   * Runs a steady arrival stream against queued departures; returns the runway's ops in order, L
   * or T. Each arrival leaves once it calls ground (as if taxied away), so exits stay free.
   */
  function ops(sim: Sim, departures: number, ticks: number): string {
    let sequence = '';
    let rolled = 0;
    for (let t = 0; t < ticks && rolled < departures; t++) {
      step(sim, 1);
      for (const e of drainEvents(sim)) {
        if (e.type === 'clear-of-runway') removeAircraft(sim, e.callsign);
        if (e.type === 'landed') sequence += 'L';
        if (e.type === 'takeoff-roll') [sequence, rolled] = [sequence + 'T', rolled + 1];
        expect(e.type, `${e.callsign} at ${e.tick}`).not.toBe('go-around');
      }
    }
    return sequence;
  }
  const stream = (runwayEnd: string, perHour: number) => [{ runwayEnd, perHour, flight: (n: number) => ({ callsign: `BAW${n + 1}`, type: 'A320' }) }];

  it('interleaves landings and takeoffs on 27 while departures wait, with arrivals as close as tower allows (TEST, west flow)', () => {
    const sim = createSim(TEST, { seed: 3, arrivals: stream('27', 40) });
    // Three departures queued on A for 27's line, handed off; front to back.
    const queue: [callsign: string, node: string, arrivedVia: string][] = [
      ['DAL1', 'aE', 'aP2-aE'],
      ['DAL2', 'aP2', 'aP1-aP2'],
      ['DAL3', 'aP1', 'aH2-aP1'],
    ];
    for (const [callsign, node, arrivedVia] of queue) {
      addAircraft(sim, { callsign, type: 'B738', at: { kind: 'node', node, arrivedVia } });
      transmit(sim, `${callsign} taxi 27 via A, monitor tower`);
    }
    const sequence = ops(sim, 3, 60 * 60 * 10);
    // A takeoff, or two (the second lines up and waits behind the first), between landings.
    expect(sequence).toMatch(/^L?(TT?L)+TT?$/);
    expect(sequence.match(/T/g)).toHaveLength(3);
  });

  it('interleaves landings and takeoffs on 31L while departures wait (KJFK, the 31s)', () => {
    const sim = createSim(KJFK, { seed: 3, arrivals: stream('31L', 40) });
    // Three departures queued on Z in the 31L line, handed off; front to back.
    const queue: [callsign: string, node: string, arrivedVia: string][] = [
      ['JBU1', 'n4068921630', 'w162541291-n4068921630-n10709945044'],
      ['JBU2', 'n4057398125', 'w162541297-n4057398125-n46547996'],
      ['JBU3', 'n46547996', 'w162541297-n46547996-n45355700'],
    ];
    for (const [callsign, node, arrivedVia] of queue) {
      addAircraft(sim, { callsign, type: 'A321', at: { kind: 'node', node, arrivedVia } });
      transmit(sim, `${callsign} taxi 31L via Z, monitor tower`);
    }
    const sequence = ops(sim, 3, 60 * 60 * 10);
    expect(sequence).toMatch(/^L?(TT?L)+TT?$/);
    expect(sequence.match(/T/g)).toHaveLength(3);
  });

  /** The tick each of the stream's first `count` arrivals appeared (BAW1, BAW2, …), within `ticks`. */
  function spawnTicks(sim: Sim, count: number, ticks: number, onTick: (t: number) => void = () => {}): number[] {
    const seen: number[] = [];
    for (let t = 0; t < ticks && seen.length < count; t++) {
      onTick(t);
      step(sim, 1);
      for (const e of drainEvents(sim)) if (e.type === 'clear-of-runway') removeAircraft(sim, e.callsign);
      if (listAircraft(sim).some((a) => a.callsign === `BAW${seen.length + 1}`)) seen.push(sim.world.tick);
    }
    return seen;
  }

  it('keeps a held arrival stream on its schedule: once the hold ends, the next one is due as planned, not an interval later (TEST 27, 1.14a)', () => {
    // 12 an hour from 120 s: each due 255–345 s after the last (±15%).
    const sim = createSim(TEST, { seed: 1, arrivals: [{ ...stream('27', 12)[0]!, firstAtS: 120 }] });
    // DAL4 waits at the hold and can't line up while JBU11 sits on the runway without tower's
    // approval, until JBU11 leaves at 600 s. BAW1 isn't held (no arrival yet to interleave
    // behind) and goes around until then; BAW2 is held (the interleave) until DAL4 rolls.
    addAircraft(sim, { callsign: 'JBU11', type: 'A320', at: { kind: 'node', node: 'r1D', arrivedVia: 'dHN-r1D' } });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aP2', arrivedVia: 'aP1-aP2' } });
    transmit(sim, 'DAL4 taxi 27 via A, monitor tower');
    const [, second, third] = spawnTicks(sim, 3, 40 * 60 * 10, (t) => t === 6000 && removeAircraft(sim, 'JBU11'));
    expect(second).toBeGreaterThan(6000);
    // BAW3 was due by 120 + 2 × 345 = 810 s: it follows BAW2 as soon as tower allows, not 255+ s later.
    expect((third ?? Infinity) - (second ?? 0)).toBeLessThan(255 * 10);
  });

  it("doesn't hold arrivals for waiting departures on a runway with arrival priority: departures take the gaps (TEST 27, 1.14a)", () => {
    const west = { id: 'west', runways: [{ end: '27', roles: ['arrivals', 'departures'], arrivalExits: ['x27C', 'x27DN', 'x27DS'], arrivalPriority: true }, { end: '36', roles: ['arrivals'], arrivalExits: ['x36F'] }] };
    const airport = loadAirport(testAirport, { formatVersion: 1, airport: 'TEST', configurations: { patch: [west] } });
    const sim = createSim(indexAirport(airport), { seed: 1, arrivals: [{ ...stream('27', 12)[0]!, firstAtS: 120 }] });
    // As above: DAL4 waits until JBU11 leaves at 600 s. With priority, BAW2 comes on schedule
    // (by 120 + 345 = 465 s) all the same.
    addAircraft(sim, { callsign: 'JBU11', type: 'A320', at: { kind: 'node', node: 'r1D', arrivedVia: 'dHN-r1D' } });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aP2', arrivedVia: 'aP1-aP2' } });
    transmit(sim, 'DAL4 taxi 27 via A, monitor tower');
    const [, second] = spawnTicks(sim, 2, 40 * 60 * 10, (t) => t === 6000 && removeAircraft(sim, 'JBU11'));
    expect(second).toBeLessThanOrEqual(4650);
    expect(getAircraft(sim, 'DAL4').status).not.toBe('taking-off');
  });
});

describe("a committed arrival's way out (1.14a)", () => {
  // Tower-safety's seed 3 gridlock: an arrival exiting D north (a single lane up to A) met a
  // crosser coming south down D, head-on. From 1.14a to 2026-11-21 ground traffic held short of
  // a committed arrival's way out on its own. Q dropped that: a pilot can't know tower's exit
  // before the arrival is even down, so keeping the way out clear is the player's job, with the
  // exit shown on the map (sim.ts, committedExits). Tower still records the way out.
  it("shows the player each committed arrival's way out, from tower's commit until it has left it, and where tower will stop it (committedExits; Q, 2026-11-21; TEST, D north)", () => {
    const west = { id: 'west', runways: [{ end: '27', roles: ['arrivals', 'departures'], arrivalExits: ['x27DN'] }, { end: '36', roles: ['arrivals'], arrivalExits: ['x36F'] }] };
    const index = indexAirport(loadAirport(testAirport, { formatVersion: 1, airport: 'TEST', configurations: { patch: [west] } }));
    const sim = createSim(index, { seed: 1 });
    addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 3000 } });
    expect(committedExits(sim)).toEqual([]);
    for (let t = 0; t < 600 && !sim.world.tower.arrivals.some((a) => a.committed); t++) step(sim, 1);
    const [shown] = committedExits(sim);
    const record = sim.world.tower.exitGuards[0];
    if (!shown || !record) throw new Error('no committed exit shown');
    expect(shown).toMatchObject({ callsign: 'BAW175', runwayEnd: '27', exitName: 'D' });
    // Its lines are the recorded way out's edges, drawn as the map draws them; it ends at A/D.
    expect(shown.lines).toEqual(record.edges.map((id) => edgePolyline(index, index.edges.get(id)!)));
    const ad = index.nodes.get(record.junction ?? '');
    expect(shown.junction).toEqual(ad ? [ad.x, ad.y] : null);
    // Where tower stops it: its nose, once it has stopped and called ground.
    const stop = shown.stop;
    if (!stop) throw new Error('no stop shown while tower moves it');
    runUntil(sim, (e) => e.type === 'clear-of-runway' && e.callsign === 'BAW175', 2000);
    const nose = getAircraft(sim, 'BAW175').nose;
    expect(Math.hypot(nose[0] - stop[0], nose[1] - stop[1])).toBeLessThan(0.5);
    // Ground's now: still shown, with no stop (it's on the map itself); gone once it has left the way out.
    expect(committedExits(sim)).toMatchObject([{ callsign: 'BAW175', runwayEnd: '27', exitName: 'D', stop: null }]);
    transmit(sim, 'BAW175 taxi ramp T2 via D A');
    for (let t = 0; t < 3000 && committedExits(sim).length > 0; t++) step(sim, 1);
    expect(committedExits(sim)).toEqual([]);
  });

  it("doesn't hold a ground aircraft for a committed arrival's way out: keeping it clear is the player's job (Q, 2026-11-21; TEST, D north)", () => {
    const west = { id: 'west', runways: [{ end: '27', roles: ['arrivals', 'departures'], arrivalExits: ['x27DN'] }, { end: '36', roles: ['arrivals'], arrivalExits: ['x36F'] }] };
    const sim = createSim(indexAirport(loadAirport(testAirport, { formatVersion: 1, airport: 'TEST', configurations: { patch: [west] } })), { seed: 1 });
    addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 3000 } });
    for (let t = 0; t < 600 && !sim.world.tower.arrivals.some((a) => a.committed); t++) step(sim, 1);
    expect(sim.world.tower.arrivals).toMatchObject([{ callsign: 'BAW175', committed: true, exit: { id: 'x27DN' } }]);
    // JBU1 comes east on A for D south, after BAW175 was sent off at D north.
    addAircraft(sim, { callsign: 'JBU1', type: 'A320', at: { kind: 'node', node: 'a7', arrivedVia: 'aK-a7' } });
    transmit(sim, 'JBU1 taxi hardstand via A D B G');
    // JBU1 turns down D while BAW175's way out is still recorded: nothing held it for it.
    let onDWhileRecorded = false;
    for (let t = 0; t < 3000 && !onDWhileRecorded && sim.world.session.state === 'running'; t++) {
      step(sim, 1);
      drainEvents(sim);
      const j = sim.world.aircraft.find((a) => a.callsign === 'JBU1');
      if (!j) throw new Error('JBU1 is gone');
      const onD = j.track.edges[placeOf(j.track, j.s).i] === 'aD-dI';
      onDWhileRecorded = onD && j.v > 0 && sim.world.tower.exitGuards.some((g) => g.callsign === 'BAW175');
    }
    expect(onDWhileRecorded).toBe(true);
  });

  it("holds a crossing whose way off the runway runs into a parked arrival's way out, rather than stopping it on the runway (KJFK, 31R at W; sweep seed 9)", () => {
    // 31R's arrivals all sent off at the unnamed exit south of W, whose way out runs down W
    // past the W hold to B.
    const [config] = kjfkOverrides.configurations.add;
    if (!config) throw new Error('KJFK has no configuration');
    const [l, r] = config.runways;
    if (!l || !r) throw new Error('the 31s have two runways');
    const overrides = { ...kjfkOverrides, configurations: { add: [{ ...config, runways: [l, { ...r, arrivalExits: ['x31R-U1790'], exitOrder: undefined }] }] } };
    const sim = createSim(indexAirport(loadAirport(kjfkBase, overrides)), { seed: 1 });
    addAircraft(sim, { callsign: 'BAW1', type: 'B77W', at: { kind: 'final', runwayEnd: '31R', distanceM: 3000 } });
    runUntil(sim, (e) => e.type === 'clear-of-runway', 3000);
    step(sim, 200);
    expect(sim.world.tower.exitGuards).toMatchObject([{ callsign: 'BAW1', entered: true }]);
    // BAW1 waits in its way out, with no clearance. ICE1, south across 31R on W, would come off
    // the runway into it 76 m on: held short of it by BAW1's half-span and the spacing, it would
    // stop with its tail still on the runway.
    addAircraft(sim, { callsign: 'ICE1', type: 'A320', at: { kind: 'node', node: 'n8025529402', arrivedVia: 'w1356065547-n46568719-n8025529402' } });
    transmit(sim, 'ICE1 taxi ramp T7 via W');
    transmit(sim, 'ICE1 request-crossing');
    drainEvents(sim);
    const answer = runUntil(sim, (e) => e.type === 'crossing-held' || e.type === 'crossing-approved', 100);
    expect(answer.filter((e) => e.type === 'crossing-approved')).toEqual([]);
    expect(answer).toContainEqual(expect.objectContaining({ type: 'crossing-held', callsign: 'ICE1', reason: 'no room beyond the runway' }));
  });

  it('lets an aircraft already on a runway carry on off it past a guarded way out, never stopping on the runway (KJFK, 31R at W)', () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'ICE1', type: 'A320', at: { kind: 'node', node: 'n8025529402', arrivedVia: 'w1356065547-n46568719-n8025529402' } });
    transmit(sim, 'ICE1 taxi ramp T7 via W');
    transmit(sim, 'ICE1 request-crossing');
    expect(runUntil(sim, (e) => e.type === 'crossing-approved', 100).map((e) => e.type)).toContain('crossing-approved');
    transmit(sim, 'ICE1 cross 31R');
    const ice = () => sim.world.aircraft.find((a) => a.callsign === 'ICE1');
    for (let t = 0; t < 600 && (ice()?.runways ?? []).length === 0; t++) step(sim, 1);
    expect(ice()?.runways).toEqual(['13L/31R']);
    // A guard appears while ICE1 is on 31R (tower never commits one then; this stands in for
    // any way that could happen): U1790's way out, held by an aircraft parked at its far end.
    addAircraft(sim, { callsign: 'BAW1', type: 'B77W', at: { kind: 'node', node: 'n2994352435', arrivedVia: 'w1256904562-n2994352435-n2994352438' } });
    sim.world.tower.exitGuards.push({ callsign: 'BAW1', runwayEnd: '31R', exit: null, entered: true, junction: 'n2994352435', edges: ['w162539732-n45368577-n12782406377', 'w1256904562-n8025529401-n45368577', 'w1256904562-n2994352438-n8025529401', 'w1256904562-n2994352435-n2994352438'] });
    step(sim, 1500);
    expect(getAircraft(sim, 'ICE1')).toMatchObject({ status: 'stopped-for-traffic', blockedBy: 'BAW1' });
    expect(ice()?.runways).toEqual([]);
  });

  /** KJFK with 31R's arrivals all sent off at `exit`. */
  function kjfkExiting(exit: string): Sim {
    const [config] = kjfkOverrides.configurations.add;
    if (!config) throw new Error('KJFK has no configuration');
    const [l, r] = config.runways;
    if (!l || !r) throw new Error('the 31s have two runways');
    const overrides = { ...kjfkOverrides, configurations: { add: [{ ...config, runways: [l, { ...r, arrivalExits: [exit], exitOrder: undefined }] }] } };
    return createSim(indexAirport(loadAirport(kjfkBase, overrides)), { seed: 1 });
  }

  it("makes taxiing traffic give way at a junction to an aircraft tower is moving toward it, even with no guard there (KJFK, 31R exit V at B/V; C3 seed 1's collision)", () => {
    const sim = kjfkExiting('x31R-V');
    addAircraft(sim, { callsign: 'JBU1', type: 'A320', at: { kind: 'final', runwayEnd: '31R', distanceM: 3000 } });
    const bv = KJFK.nodes.get('n1744034740');
    if (!bv) throw new Error('no B/V');
    // No guard (cleared each tick): this stands in for any junction tower's movement reaches
    // that no guard covers. Started now, ICE1 meets JBU1 at B/V: without giving way, it's
    // C3 seed 1's collision (tick 1011).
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
    expect(sim.world.rules.gridlocks).toEqual([]);
    expect(cleared).toBe(true);
    expect(nearest).toBeGreaterThanOrEqual(35.8 / 2 + 20 - 0.5);
  });
});

describe("an exit guard's hold point out of the arrival's path (1.14, C3 seed 2 at B/WW)", () => {
  // WW meets B at a narrow angle. The guard held EIN2401 (A321, on B toward B/WW) its arrival's
  // half-span plus SPACING_M short of the junction along B, but there its body was still in the
  // path SIA6295 (A359) sweeps down WW to its stop: tower stopped SIA for it, and it waited for
  // SIA. The arrival never cleared, and the 31R crossings and arrivals behind it waited.
  it('holds the departure where the arrival can reach its stop; the arrival clears, then the departure goes on', () => {
    const [config] = kjfkOverrides.configurations.add;
    if (!config) throw new Error('KJFK has no configuration');
    const [l, r] = config.runways;
    if (!l || !r) throw new Error('the 31s have two runways');
    const overrides = { ...kjfkOverrides, configurations: { add: [{ ...config, runways: [l, { ...r, arrivalExits: ['x31R-WW'], exitOrder: undefined }] }] } };
    const sim = createSim(indexAirport(loadAirport(kjfkBase, overrides)), { seed: 1 });
    addAircraft(sim, { callsign: 'SIA6295', type: 'A359', at: { kind: 'final', runwayEnd: '31R', distanceM: 3000 } });
    for (let t = 0; t < 600 && !sim.world.tower.arrivals.some((a) => a.committed); t++) step(sim, 1);
    expect(sim.world.tower.exitGuards).toMatchObject([{ callsign: 'SIA6295' }]);
    // EIN2401 at B/VA off VA, along B counter-clockwise through B/WW (the bot's T7 VA route).
    addAircraft(sim, { callsign: 'EIN2401', type: 'A321', at: { kind: 'node', node: 'n1744034739', arrivedVia: 'w162539729-n1744034741-n1744034739' } });
    transmit(sim, 'EIN2401 taxi 31L via L:B R:J R:Z');
    const cleared = runUntil(sim, (e) => e.type === 'clear-of-runway' && e.callsign === 'SIA6295', 3000);
    expect(cleared.map((e) => e.type)).not.toContain('session-ended');
    // SIA6295 leaves its exit once ground clears it (here: removed, as if taxied in).
    removeAircraft(sim, 'SIA6295');
    const ein = () => sim.world.aircraft.find((a) => a.callsign === 'EIN2401');
    const pastBWW = () => {
      const a = ein();
      const j = a?.track.nodes.indexOf('n9328929528') ?? -1;
      return a !== undefined && j >= 0 && a.s > (a.track.nodeAt[j] ?? Infinity);
    };
    for (let t = 0; t < 3000 && !pastBWW(); t++) step(sim, 1);
    expect(pastBWW()).toBe(true);
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
  });
});

describe("the player's transmissions to tower's aircraft", () => {
  it('get no reply and change nothing: on final, rolling out, lined up; waiting at the hold, all but a taxi, which the pilot refuses if they cannot follow it (3B.3) (TEST 27)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 3000 } });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aP2', arrivedVia: 'aP1-aP2' } });
    transmit(sim, 'DAL4 taxi 27 via A, monitor tower');
    drainEvents(sim);
    const tryAll = (callsign: string, atHold = false) => {
      drainEvents(sim);
      const before = sim.world.aircraft.find((a) => a.callsign === callsign);
      const copy = JSON.stringify(before);
      transmit(sim, `${callsign} hold`);
      transmit(sim, `${callsign} taxi ramp T1 via C A, cross 27`);
      const unheard = { type: 'not-on-frequency', tick: sim.world.tick, callsign, controller: 'tower' };
      const unable = { type: 'unable', tick: sim.world.tick, callsign };
      expect(drainEvents(sim), callsign).toMatchObject(atHold ? [unheard, unable, unable] : [unheard, unheard]);
      expect(JSON.stringify(sim.world.aircraft.find((a) => a.callsign === callsign)), callsign).toBe(copy);
    };
    const at = (callsign: string, status: string) => () => getAircraft(sim, callsign).status === status && getAircraft(sim, callsign).controller === 'tower';
    tryAll('BAW175'); // on final
    // DAL4 reaches the hold before BAW175 touches down, and lines up and waits behind it once
    // it has landed past the line-up spot.
    stepUntil(sim, at('DAL4', 'arrived'), 2000);
    tryAll('DAL4', true); // waiting at the hold
    stepUntil(sim, at('BAW175', 'landing'), 1000);
    tryAll('BAW175'); // rolling out
    stepUntil(sim, at('DAL4', 'lining-up'), 2000);
    step(sim, 50);
    tryAll('DAL4'); // lining up
    drainEvents(sim);
    // Its crossing requests go to tower, which says it isn't ground's.
    transmit(sim, 'DAL4 request-crossing');
    expect(runUntil(sim, (e) => e.type === 'crossing-unable', 100).filter((e) => e.type === 'crossing-unable')).toEqual([
      { type: 'crossing-unable', tick: expect.any(Number), callsign: 'DAL4', reason: "DAL4 isn't on ground's frequency", group: ['DAL4'] },
    ]);
    // Once tower hands the arrival to ground, the player's commands work.
    stepUntil(sim, () => getAircraft(sim, 'BAW175').controller === 'ground', 2000);
    drainEvents(sim);
    transmit(sim, 'BAW175 hold');
    expect(drainEvents(sim).map((e) => e.type)).toEqual(['command-applied']);
  });
});

/** Steps until `done` (or `maxTicks` pass, which fails). Leaves the events undrained. */
function stepUntil(sim: Sim, done: () => boolean, maxTicks: number): void {
  for (let i = 0; i < maxTicks; i++) {
    step(sim, 1);
    if (done()) return;
  }
  throw new Error(`not done in ${maxTicks} ticks`);
}

/** Steps until an event matches (or `maxTicks` pass, which fails), returning every event since. */
function runUntil(sim: Sim, done: (e: SimEvent) => boolean, maxTicks: number): SimEvent[] {
  const events: SimEvent[] = [];
  for (let i = 0; i < maxTicks; i++) {
    step(sim, 1);
    const now = drainEvents(sim);
    events.push(...now);
    if (now.some(done)) return events;
  }
  throw new Error(`nothing matched in ${maxTicks} ticks; events: ${events.map((e) => e.type).join(', ')}`);
}

describe('the rollout (playtest P.18; Q: brake early, hold a fast rollout speed, brake into the exit)', () => {
  /** An A320 landing on KJFK 31R at `seed`: its exit, its speed each tick from touchdown to the exit node, and the ticks it crossed the threshold and was clear. */
  function landing(seed: number) {
    const sim = createSim(KJFK, { seed });
    addAircraft(sim, { callsign: 'JBU1', type: 'A320', at: { kind: 'final', runwayEnd: '31R', distanceM: 3000 } });
    const end = sim.tower.ends.get('31R');
    if (!end) throw new Error('no 31R');
    const speeds: number[] = [];
    let [threshold, clear, landed] = [-1, -1, false];
    for (let t = 0; t < 3000 && clear < 0; t++) {
      step(sim, 1);
      const ac = sim.world.aircraft.find((a) => a.callsign === 'JBU1');
      const arrival = sim.world.tower.arrivals.find((a) => a.callsign === 'JBU1');
      if (!ac || !arrival) break;
      if (threshold < 0 && ac.s >= end.thresholdM) threshold = sim.world.tick;
      if (!ac.airborne) landed = true;
      if (landed && arrival.exit && ac.s <= arrival.exit.nodeAt) speeds.push(ac.v);
      if (arrival.clear) clear = sim.world.tick;
    }
    const exit = sim.world.tower.arrivals.find((a) => a.callsign === 'JBU1')?.exit;
    if (!exit || clear < 0) throw new Error(`seed ${seed}: JBU1 never cleared`);
    return { sim, exit, speeds, threshold, clear };
  }

  it('brakes at BRAKE_MPS2 from touchdown, holds ROLLOUT_KT, and meets the exit at its speed, never faster than touchdown (KJFK 31R, A320)', () => {
    const rollout = ROLLOUT_KT * KNOT_MPS;
    let held = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { exit, speeds } = landing(seed);
      expect(Math.max(...speeds), `seed ${seed}: no speed-up after touchdown`).toBeLessThanOrEqual(APPROACH_SPEED_MPS + 1e-9);
      // The first second on the ground: braking at BRAKE_MPS2 (or harder, if the exit needs it).
      const first = (speeds[0] ?? 0) - (speeds[TICK_HZ] ?? 0);
      // At least its rate; up to the maximum where rolloutStep's stopping reserve (able to stop by
      // stopAt at LEADOFF_DECEL_MPS2) asks for more, as it does for the near exits (D1, U1790).
      expect(first, `seed ${seed}: first second's braking, at least its rate (${exit.rollout.brakeMps2})`).toBeGreaterThanOrEqual(exit.rollout.brakeMps2 - 0.1);
      expect(first, `seed ${seed}: first second's braking, at most the maximum`).toBeLessThanOrEqual(ROLLOUT_DECEL_MAX_MPS2 + 1e-6);
      // Where the exit is far enough, a stretch at the rollout speed.
      if (exit.rollout.rolloutMps === rollout && speeds.some((v) => Math.abs(v - rollout) < 1e-6)) held += 1;
      // At the exit node, no faster than the exit's speed: slower where the lead-off's bends just past it already slow it (seed 5's U2311).
      // (The last sample is within a tick before the node: up to one tick's braking above.)
      expect(speeds.at(-1) ?? Infinity, `seed ${seed}: at the exit node`).toBeLessThanOrEqual(exit.speedMps + exit.rollout.brakeMps2 / TICK_HZ);
    }
    expect(held, 'at least one landing held the rollout speed').toBeGreaterThan(0);
  });

  it("threshold to clear in the sim matches the measuring tool's (rolloutOccupancy), within 0.2 s (KJFK 31R, A320)", () => {
    for (const seed of [1, 2, 3]) {
      const { sim, exit, threshold, clear } = landing(seed);
      const measured = rolloutOccupancy(sim, '31R', exit.id, 37.6);
      expect(measured, `seed ${seed}`).not.toBeNull();
      expect(Math.abs((clear - threshold) / TICK_HZ - (measured?.toClearS ?? NaN)), `seed ${seed}, ${exit.id}`).toBeLessThanOrEqual(0.2);
    }
  });
});

describe("tower's exit priorities (playtest P.19; Q: tower always takes a listed exit that's usable and not occupied)", () => {
  /** An A320 on KJFK 31R final at `seed`, after `commands`: the exit tower commits it to. */
  function committedExit(seed: number, commands: string[], type: AircraftTypeCode = 'A320', setup: (sim: Sim) => void = () => {}): string {
    const sim = createSim(KJFK, { seed });
    setup(sim);
    for (const c of commands) transmit(sim, c);
    addAircraft(sim, { callsign: 'JBU1', type, at: { kind: 'final', runwayEnd: '31R', distanceM: 3000 } });
    let exit: string | undefined;
    stepUntil(sim, () => (exit = sim.world.tower.arrivals.find((a) => a.callsign === 'JBU1')?.exit?.id) !== undefined, 3000);
    if (exit === undefined) throw new Error('no exit');
    return exit;
  }

  it('always takes the first listed exit when it is usable and clear (31R U2, seeds 1–5)', () => {
    for (const seed of [1, 2, 3, 4, 5]) expect(committedExit(seed, ['tower exits 31R U2']), `seed ${seed}`).toBe('x31R-U2');
  });

  it("with no list, takes the configuration's exit order: its first usable, clear exit (31R U1790, seeds 1–5; 3A.13)", () => {
    for (const seed of [1, 2, 3, 4, 5]) expect(committedExit(seed, []), `seed ${seed}`).toBe('x31R-U1790');
  });

  it("skips the order's first exit when its way out is occupied for the next (31R U1790 blocked on W: U2212; 3A.13)", () => {
    const blockU1790 = (sim: Sim) => {
      addAircraft(sim, { callsign: 'DAL9', type: 'B738', at: { kind: 'node', node: 'n2994352438', arrivedVia: 'w1256904562-n2994352438-n8025529401' } });
      expect(sim.world.aircraft.find((a) => a.callsign === 'DAL9')?.runways).toEqual([]);
    };
    for (const seed of [1, 2, 3]) expect(committedExit(seed, [], 'A320', blockU1790), `seed ${seed}`).toBe('x31R-U2212');
  });

  it('with no list, picks as before: a list set and then cleared leaves the whole state as if never set (31R, seeds 1–5)', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const run = (commands: string[]) => {
        const sim = createSim(KJFK, { seed });
        for (const c of commands) transmit(sim, c);
        addAircraft(sim, { callsign: 'JBU1', type: 'A320', at: { kind: 'final', runwayEnd: '31R', distanceM: 3000 } });
        step(sim, 1500);
        return sim;
      };
      const never = run([]);
      const cleared = run(['tower exits 31R U2 C5', 'tower exits 31R']);
      expect(cleared.world.tower.exitPriorities, `seed ${seed}`).toEqual([]);
      expect(stateHash(cleared), `seed ${seed}`).toBe(stateHash(never));
    }
  });

  it("still makes tower's one random draw when a listed exit is taken, so a list doesn't shift later draws (31R U2, seeds 1–3)", () => {
    for (const seed of [1, 2, 3]) {
      const rngAtCommit = (commands: string[]) => {
        const sim = createSim(KJFK, { seed });
        for (const c of commands) transmit(sim, c);
        addAircraft(sim, { callsign: 'JBU1', type: 'A320', at: { kind: 'final', runwayEnd: '31R', distanceM: 3000 } });
        stepUntil(sim, () => sim.world.tower.arrivals.find((a) => a.callsign === 'JBU1')?.committed === true, 3000);
        return { tick: sim.world.tick, rng: sim.world.rng.state };
      };
      expect(rngAtCommit(['tower exits 31R U2']), `seed ${seed}`).toEqual(rngAtCommit([]));
    }
  });

  it('says what it set or cleared; refuses, changing nothing, an exit it has no such name for or a runway not landing arrivals', () => {
    const sim = createSim(KJFK, { seed: 1 });
    const answer = (text: string) => {
      transmit(sim, text);
      return drainEvents(sim).map((e) => (e.type === 'exit-priorities' ? `set ${e.runwayEnd}: ${e.exits.join(' ')}` : e.type === 'exit-priorities-unable' ? `unable: ${e.reason}` : e.type));
    };
    expect(answer('tower exits 31R U2 D')).toEqual(['set 31R: U2 D']);
    const exits31R = 'D, WW, W, V, C5, U3, C3, U2';
    expect(answer('tower exits 31R ZZ U3')).toEqual([`unable: runway 31R has no exit ZZ (its exits: ${exits31R})`]);
    // Unnamed exits can't be listed: the player has no name for them.
    expect(answer('tower exits 31R U1787')).toEqual([`unable: runway 31R has no exit U1787 (its exits: ${exits31R})`]);
    // MB is a 31L exit, but not one tower uses in this configuration.
    expect(answer('tower exits 31L MB')).toEqual(['unable: runway 31L has no exit MB (its exits: MC, MD, PA, PC, PD, PE, PF)']);
    expect(answer('tower exits 31R U2 U3 U2')).toEqual(['unable: exit U2 is listed twice']);
    expect(answer('tower exits 4L PA')).toEqual(["unable: runway 4L isn't landing arrivals now (landing: 31L, 31R)"]);
    expect(sim.world.tower.exitPriorities).toEqual([{ runwayEnd: '31R', exits: ['U2', 'D'] }]);
    // A new list for the same end replaces it in place; clearing removes it.
    expect(answer('tower exits 31L PA')).toEqual(['set 31L: PA']);
    expect(answer('tower exits 31R C5')).toEqual(['set 31R: C5']);
    expect(sim.world.tower.exitPriorities).toEqual([{ runwayEnd: '31R', exits: ['C5'] }, { runwayEnd: '31L', exits: ['PA'] }]);
    expect(answer('tower exits 31R')).toEqual(['set 31R: ']);
    expect(sim.world.tower.exitPriorities).toEqual([{ runwayEnd: '31L', exits: ['PA'] }]);
    // A departures-only end (TEST east: 9 departs, 18 lands).
    const test = createSim(TEST, { seed: 1, configuration: 'east' });
    transmit(test, 'tower exits 9 D');
    expect(drainEvents(test)).toEqual([{ tick: 0, type: 'exit-priorities-unable', callsign: null, runwayEnd: '9', reason: "runway 9 isn't landing arrivals now (landing: 18)" }]);
  });

  it("skips a listed exit whose way out is occupied for the next listed; with none left, picks as with no list (31R U2 blocked)", () => {
    // Stopped on U, past where an arrival off U2 would stop but before U2's way out ends at U1:
    // U2's way out isn't clear. Off every runway, or tower would send JBU1 around instead.
    const blockU2 = (sim: Sim) => {
      addAircraft(sim, { callsign: 'DAL9', type: 'B738', at: { kind: 'node', node: 'n45294136', arrivedVia: 'w5784731-n45294136-n8025529412' } });
      expect(sim.world.aircraft.find((a) => a.callsign === 'DAL9')?.runways).toEqual([]);
    };
    for (const seed of [1, 2, 3]) {
      expect(committedExit(seed, ['tower exits 31R U2 C5'], 'A320', blockU2), `seed ${seed}`).toBe('x31R-C5');
      expect(committedExit(seed, ['tower exits 31R U2'], 'A320', blockU2), `seed ${seed}`).toBe(committedExit(seed, [], 'A320', blockU2));
    }
  });
});
