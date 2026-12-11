// Tugs (3A.8, PRD §8.7): the player calls a tug for a stuck aircraft; after TUG_DELAY_S it pulls
// the aircraft back clear of the nearest junction behind it, and the aircraft waits for
// instructions. The head-on is rules.test.ts's: DAL4 east to 27 and JBU11 west to TC, nose to
// nose on A between aTC and aJ (TEST).

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport, junctionName } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { footprintsOverlap } from './footprint.ts';
import { TICK_HZ } from './movement.ts';
import { addAircraft, applyCommand, createSim, drainEvents, getAircraft, getGridlocks, getSession, step, type Sim, type SimEvent } from './sim.ts';
import { parseTerse } from './terse.ts';
import { TUG_DELAY_S } from './tow.ts';
import { SPACING_M } from './traffic.ts';
import { PUSH_SPEED_MPS } from './ramp.ts';

const TEST = indexAirport(loadAirport(testAirport));
const KJFK = indexAirport(loadAirport(kjfkBase, kjfkOverrides));
/** aTC, the junction of A and TC: x 400 on A (y 200), which runs east-west. */
const ATC_X = 400;

function transmit(sim: Sim, text: string): void {
  const result = parseTerse(text);
  if (!result.ok) throw new Error(`'${text}' doesn't parse: ${result.error.message}`);
  applyCommand(sim, result.command);
}

function ac(sim: Sim, callsign: string) {
  const a = sim.world.aircraft.find((x) => x.callsign === callsign);
  if (!a) throw new Error(`no aircraft ${callsign}`);
  return a;
}

function inCycle(sim: Sim, callsigns: string[]): boolean {
  return callsigns.every((c, i) => {
    const a = getAircraft(sim, c);
    return a.status === 'stopped-for-traffic' && a.speedMps === 0 && a.blockedBy === callsigns[(i + 1) % callsigns.length];
  });
}

/** The head-on, jammed: DAL4 and JBU11 stopped nose to nose on A, east of aTC. Events drained. */
function headOn(): Sim {
  const sim = createSim(TEST, { seed: 1 });
  addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aTC', arrivedVia: 'aC-aTC' } });
  addAircraft(sim, { callsign: 'JBU11', type: 'A320', at: { kind: 'node', node: 'aJ', arrivedVia: 'aJ-aH1' } });
  transmit(sim, 'DAL4 taxi 27 via A');
  transmit(sim, 'JBU11 taxi ramp T2 via A TC');
  while (!inCycle(sim, ['DAL4', 'JBU11'])) {
    step(sim, 1);
    if (sim.world.tick > 3000) throw new Error('no standoff');
  }
  drainEvents(sim);
  return sim;
}

/** Steps until `done`, or throws after `limit` ticks; every event seen. */
function stepUntil(sim: Sim, done: () => boolean, limit: number, each?: (events: SimEvent[]) => void): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let i = 0; i < limit && !done(); i++) {
    step(sim, 1);
    const events = drainEvents(sim);
    seen.push(...events);
    each?.(events);
  }
  if (!done()) throw new Error(`not done within ${limit} ticks (tick ${sim.world.tick})`);
  return seen;
}

describe('a tug for a gridlocked aircraft (3A.8)', () => {
  it('acceptance: towed back clear of the junction behind, after the delay; it waits; the other goes on; both then finish; one tow counted; the session runs on', () => {
    const sim = headOn();
    const before = getAircraft(sim, 'DAL4').nose;
    const called = sim.world.tick;
    transmit(sim, 'DAL4 tow');
    const due = called + TUG_DELAY_S * TICK_HZ;
    expect(drainEvents(sim)).toEqual([{ tick: called, type: 'tow-called', callsign: 'DAL4', dueTick: due }]);
    expect(ac(sim, 'DAL4').clearance).toBeNull();
    expect(sim.world.rules.tows).toEqual([{ tick: called, callsign: 'DAL4' }]);

    // Nothing moves until the tug comes.
    step(sim, due - called - 1);
    expect(getAircraft(sim, 'DAL4').nose).toEqual(before);
    expect(drainEvents(sim).filter((e) => e.callsign === 'DAL4' && e.type.startsWith('tow'))).toEqual([]);
    step(sim, 1);
    const junction = junctionName(TEST, 'aTC');
    expect(drainEvents(sim).filter((e) => e.type === 'tow-started')).toEqual([{ tick: due, type: 'tow-started', callsign: 'DAL4', junction }]);
    expect(getAircraft(sim, 'DAL4').status).toBe('under-tow');

    // Pulled back along A, never forward, never faster than a pushback.
    let lastX = getAircraft(sim, 'DAL4').nose[0];
    const events = stepUntil(sim, () => sim.world.tows.length === 0, 600 * TICK_HZ, () => {
      const v = getAircraft(sim, 'DAL4');
      expect(v.nose[0]).toBeLessThanOrEqual(lastX + 1e-9);
      expect(v.speedMps).toBeLessThanOrEqual(PUSH_SPEED_MPS);
      lastX = v.nose[0];
    });
    expect(events.filter((e) => e.type === 'tow-finished')).toMatchObject([{ type: 'tow-finished', callsign: 'DAL4', junction }]);
    const dal4 = ac(sim, 'DAL4');
    expect(getAircraft(sim, 'DAL4').nose[0]).toBeCloseTo(ATC_X - (dal4.wingspanM / 2 + SPACING_M), 6);
    expect(dal4).toMatchObject({ status: 'idle', motion: 'taxi', v: 0, clearance: null, controller: 'ground' });

    // JBU11 goes on through aTC onto TC.
    stepUntil(sim, () => getAircraft(sim, 'JBU11').status === 'arrived', 300 * TICK_HZ);
    // DAL4, re-cleared, goes the way it was going: past A/TC and A/J to the hold short of 18/36 at aH1.
    transmit(sim, 'DAL4 taxi 27 via A');
    expect(drainEvents(sim).filter((e) => e.type === 'unable' || e.type === 'ambiguous')).toEqual([]);
    stepUntil(sim, () => getAircraft(sim, 'DAL4').status === 'holding-short', 600 * TICK_HZ);
    expect(getAircraft(sim, 'DAL4').nose[0]).toBeGreaterThan(700);

    expect(sim.world.rules.tows).toHaveLength(1);
    expect(getGridlocks(sim)).toHaveLength(1);
    expect(getSession(sim)).toEqual({ state: 'running' });
    expect(footprintsOverlap(sim, 'DAL4', 'JBU11')).toBe(false);
  });

  it('traffic gives way to the ground a tow still has to sweep, as to a pushback: one taxiing up behind stops short, and the tow finishes', () => {
    const sim = headOn();
    transmit(sim, 'DAL4 tow');
    stepUntil(sim, () => sim.world.tows[0]?.phase === 'towing', TUG_DELAY_S * TICK_HZ + 1);
    // AAL1 comes east along A from aTB toward DAL4's tail, as DAL4 is pulled back toward it.
    addAircraft(sim, { callsign: 'AAL1', type: 'A320', at: { kind: 'node', node: 'aTB', arrivedVia: 'aD-aTB' } });
    transmit(sim, 'AAL1 taxi 27 via A');
    stepUntil(sim, () => sim.world.tows.length === 0, 600 * TICK_HZ, () => {
      expect(footprintsOverlap(sim, 'AAL1', 'DAL4')).toBe(false);
    });
    const dal4 = ac(sim, 'DAL4');
    expect(getAircraft(sim, 'DAL4').nose[0]).toBeCloseTo(ATC_X - (dal4.wingspanM / 2 + SPACING_M), 6);
    expect(getAircraft(sim, 'AAL1')).toMatchObject({ status: 'stopped-for-traffic', blockedBy: 'DAL4' });
  });

  it("a tug still coming is called off by the same call: it takes instructions at once, none arrives, and the tow isn't counted (3A.17)", () => {
    const sim = headOn();
    const called = sim.world.tick;
    transmit(sim, 'DAL4 tow');
    step(sim, 10 * TICK_HZ);
    drainEvents(sim);
    transmit(sim, 'DAL4 tow');
    expect(drainEvents(sim)).toEqual([{ tick: sim.world.tick, type: 'tow-cancelled', callsign: 'DAL4' }]);
    expect([sim.world.tows, sim.world.rules.tows]).toEqual([[], []]);
    transmit(sim, 'DAL4 taxi 27 via A');
    expect(drainEvents(sim).filter((e) => e.type === 'unable')).toEqual([]);
    expect(ac(sim, 'DAL4').clearance).not.toBeNull();
    // Past when the tug was due: none comes.
    const events = stepUntil(sim, () => sim.world.tick > called + (TUG_DELAY_S + 5) * TICK_HZ, 200 * TICK_HZ);
    expect(events.filter((e) => e.type.startsWith('tow'))).toEqual([]);
    expect(ac(sim, 'DAL4').status).not.toBe('under-tow');
  });

  it("refused, changing nothing and counting nothing: moving; a tug already attached (one still coming is called off, above); in a runway's area; the way back ends; no room behind. Not ground's: not on frequency", () => {
    const refusals = (sim: Sim) => drainEvents(sim).filter((e) => e.type === 'tow-refused' || e.type === 'not-on-frequency');

    const moving = createSim(TEST, { seed: 1 });
    addAircraft(moving, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aTC', arrivedVia: 'aC-aTC' } });
    transmit(moving, 'DAL4 taxi 27 via A');
    step(moving, 50);
    drainEvents(moving);
    transmit(moving, 'DAL4 tow');
    expect(refusals(moving)).toEqual([{ tick: moving.world.tick, type: 'tow-refused', callsign: 'DAL4', reason: "moving: a tug is for an aircraft that's stopped" }]);
    expect(ac(moving, 'DAL4').clearance).not.toBeNull();
    expect([moving.world.tows, moving.world.rules.tows]).toEqual([[], []]);

    const twice = headOn();
    transmit(twice, 'DAL4 tow');
    stepUntil(twice, () => twice.world.tows[0]?.phase === 'towing', TUG_DELAY_S * TICK_HZ + 1);
    drainEvents(twice);
    transmit(twice, 'DAL4 tow');
    expect(refusals(twice)).toMatchObject([{ type: 'tow-refused', callsign: 'DAL4', reason: "under tow: it can't be called off" }]);
    expect(twice.world.tows).toMatchObject([{ callsign: 'DAL4', phase: 'towing' }]);
    expect(twice.world.rules.tows).toHaveLength(1);

    const places: [string, string, string][] = [
      ['r2A', 'aH1-r2A', 'on a runway'],
      ['aE', 'aE-a9I', 'no junction behind it before the way back ends (a dead end, a ramp lane, or a runway or its hold line)'],
      ['e1', 'e1-pbS1', `no room behind it to tow clear of ${junctionName(TEST, 'e1')}`],
    ];
    for (const [node, arrivedVia, reason] of places) {
      const sim = createSim(TEST, { seed: 1 });
      addAircraft(sim, { callsign: 'X1', type: 'A320', at: { kind: 'node', node, arrivedVia } });
      transmit(sim, 'X1 tow');
      expect(refusals(sim), node).toEqual([{ tick: 0, type: 'tow-refused', callsign: 'X1', reason }]);
      expect([sim.world.tows, sim.world.rules.tows], node).toEqual([[], []]);
    }

    const onFinal = createSim(TEST, { seed: 1 });
    addAircraft(onFinal, { callsign: 'UAE202', type: 'B77W', at: { kind: 'final', runwayEnd: '27', distanceM: 5000 } });
    transmit(onFinal, 'UAE202 tow');
    expect(refusals(onFinal)).toEqual([{ tick: 0, type: 'not-on-frequency', callsign: 'UAE202', controller: 'tower' }]);
    expect(onFinal.world.rules.tows).toEqual([]);
  });

  it('instructions are unable while the tug is coming, and while it tows; nothing changes', () => {
    const sim = headOn();
    transmit(sim, 'DAL4 tow');
    drainEvents(sim);
    transmit(sim, 'DAL4 taxi 27 via A, hold');
    expect(drainEvents(sim)).toMatchObject([
      { type: 'unable', callsign: 'DAL4', instruction: { type: 'taxi' }, reason: 'waiting for a tug' },
      { type: 'unable', callsign: 'DAL4', instruction: { type: 'hold-position' }, reason: 'waiting for a tug' },
    ]);
    expect(ac(sim, 'DAL4')).toMatchObject({ clearance: null, holdPosition: false });
    stepUntil(sim, () => sim.world.tows[0]?.phase === 'towing', TUG_DELAY_S * TICK_HZ + 1);
    transmit(sim, 'DAL4 continue');
    expect(drainEvents(sim)).toMatchObject([{ type: 'unable', callsign: 'DAL4', instruction: { type: 'continue' }, reason: 'under tow' }]);
    expect(ac(sim, 'DAL4')).toMatchObject({ clearance: null, status: 'under-tow' });
  });

  it("a departure at its terminal exit, its way back a ramp lane, is refused: tugs work taxiways only, clear of ramp's own movements (Q, 2026-12-07; KJFK T1)", () => {
    // Towed back into T1's lanes, such a departure met ramp's pushbacks and taxis (a probe: 4
    // collisions in 25 two-hour runs). It's only waiting at the exit; the player tows the other.
    const sim = createSim(KJFK, { seed: 1, turnaround: false, departures: [{ perHour: 20, flight: (n) => ({ callsign: `SAS${n + 1}`, type: 'A333', terminal: 'T1' }) }] });
    let checkedIn: string | null = null;
    stepUntil(sim, () => checkedIn !== null, 30 * 60 * TICK_HZ, (events) => {
      checkedIn ??= events.find((e) => e.type === 'check-in')?.callsign ?? null;
    });
    if (checkedIn === null) throw new Error('no check-in');
    transmit(sim, `${checkedIn} tow`);
    expect(drainEvents(sim)).toEqual([{ tick: sim.world.tick, type: 'tow-refused', callsign: checkedIn, reason: 'its way back is a ramp lane: tugs work taxiways only' }]);
    expect([sim.world.tows, sim.world.rules.tows]).toEqual([[], []]);
  });
});
