// The soak harness (PLAN 1.14): what it calls lost and stuck, and that a clean run is clean.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import { departurePlansFor } from '../ramp.ts';
import { addAircraft, applyCommand, createSim, drainEvents, removeAircraft, step, type Controller, type RuleParty, type SimEvent } from '../sim.ts';
import { parseTerse } from '../terse.ts';
import { createBot } from './bot.ts';
import { configuredExits, flowRules } from './flows.ts';
import { createHarness, DEFAULT_BOUNDS } from './harness.ts';
import { KJFK_FLOWS } from './kjfk-flows.ts';

const TEST = indexAirport(loadAirport(testAirport));
const KJFK = indexAirport(loadAirport(kjfkBase, kjfkOverrides));
const RULES = flowRules(KJFK, KJFK_FLOWS, configuredExits(KJFK));
/** On Z at G/Z, heading for 31L's line: a ground aircraft with no clearance. */
const ON_Z = { kind: 'node', node: 'n46547996', arrivedVia: 'w162541297-n46547996-n45355700' } as const;

describe('the soak harness', () => {
  it('calls an aircraft that leaves without departing or being towed lost', () => {
    const sim = createSim(KJFK, { seed: 1 });
    const harness = createHarness(sim, DEFAULT_BOUNDS);
    addAircraft(sim, { callsign: 'LOS1', type: 'A320', at: ON_Z });
    step(sim, 1);
    harness.observe(drainEvents(sim));
    removeAircraft(sim, 'LOS1');
    step(sim, 1);
    harness.observe(drainEvents(sim));
    expect(harness.report().lost).toEqual([{ callsign: 'LOS1', tick: 2 }]);
  });

  it("calls two departures each other's push blocker past the bound a push deadlock, the ramp's (jammed); one alone pushes (3A.19: KJFK T1 g632238190 and g632238191, a B77W each)", () => {
    const run = (gates: string[]) => {
      const sim = createSim(KJFK, { seed: 1, turnaround: false });
      const harness = createHarness(sim, DEFAULT_BOUNDS);
      gates.forEach((gate, i) => addAircraft(sim, { callsign: `CCA${i + 1}`, type: 'B77W', at: { kind: 'gate', gate } }));
      for (const r of sim.world.ramp.aircraft) r.readyTick = 10;
      for (let t = 0; t < 10 + (DEFAULT_BOUNDS.pushDeadlockS + 5) * 10; t++) {
        step(sim, 1);
        harness.observe(drainEvents(sim));
      }
      return harness.report();
    };
    const both = run(['g632238190', 'g632238191']);
    expect(both.jammed.map((s) => [s.callsign, s.bound])).toEqual([
      ['CCA1', 'push deadlock'],
      ['CCA2', 'push deadlock'],
    ]);
    expect(run(['g632238190']).stuck).toEqual([]);
  });

  it("calls one that stops for the same aircraft again and again for a minute a stand-off, the sim's (jammed); a follower moving up behind a leader isn't (runway-configs 4.1a)", () => {
    /** STK1 stopping for LEAD1 every `everyTicks`, for `seconds`. */
    const run = (everyTicks: number, seconds: number) => {
      const sim = createSim(KJFK, { seed: 1 });
      const harness = createHarness(sim, DEFAULT_BOUNDS);
      addAircraft(sim, { callsign: 'STK1', type: 'A320', at: ON_Z });
      for (let t = 1; t <= seconds * 10; t++) {
        step(sim, 1);
        drainEvents(sim);
        harness.observe(t % everyTicks === 0 ? [{ type: 'stopped-for-traffic', tick: sim.world.tick, callsign: 'STK1', behind: 'LEAD1' }] : []);
      }
      return harness.report();
    };
    // Every 0.2 s, as at K/B/J. From its first stop, tick 2.
    expect(run(2, 70).jammed).toEqual([expect.objectContaining({ callsign: 'STK1', bound: 'stand-off', since: 2 })]);
    expect(run(2, 55).stuck).toEqual([]);
    // Moving up 2 m (RESTART_M) from rest to rest takes 3.8 s.
    expect(run(38, 300).stuck).toEqual([]);
  });

  it('calls an aircraft that stands still past its bound stuck, once, with when it stopped', () => {
    const sim = createSim(KJFK, { seed: 1 });
    const harness = createHarness(sim, { ...DEFAULT_BOUNDS, unmovedS: 60 });
    addAircraft(sim, { callsign: 'STK1', type: 'A320', at: ON_Z });
    for (let t = 0; t < 61 * 10 + 1; t++) {
      step(sim, 1);
      harness.observe(drainEvents(sim));
    }
    expect(harness.report().stuck).toEqual([expect.objectContaining({ callsign: 'STK1', bound: 'unmoved', since: 1 })]);
  });

  it('a zapped aircraft (stuck, removed by the soak, 1.14) is listed as zapped with its stuck entries, not lost; each zap counts those before it', () => {
    const sim = createSim(KJFK, { seed: 1 });
    const harness = createHarness(sim, { ...DEFAULT_BOUNDS, unmovedS: 60 });
    const run = (ticks: number) => {
      for (let t = 0; t < ticks; t++) {
        step(sim, 1);
        harness.observe(drainEvents(sim));
      }
    };
    addAircraft(sim, { callsign: 'STK1', type: 'A320', at: ON_Z });
    run(61 * 10 + 1);
    removeAircraft(sim, 'STK1');
    harness.zapped('STK1');
    addAircraft(sim, { callsign: 'STK2', type: 'A320', at: ON_Z });
    run(61 * 10 + 1);
    removeAircraft(sim, 'STK2');
    harness.zapped('STK2');
    run(1);
    const report = harness.report();
    expect(report.lost).toEqual([]);
    expect(report.zaps).toEqual([
      { callsign: 'STK1', tick: 611, after: 0, cause: 'stuck', with: [], stuck: [expect.objectContaining({ callsign: 'STK1', bound: 'unmoved', since: 1 })] },
      { callsign: 'STK2', tick: 1222, after: 1, cause: 'stuck', with: [], stuck: [expect.objectContaining({ callsign: 'STK2', bound: 'unmoved', since: 612 })] },
    ]);
    expect(report.stuck.map((s) => s.callsign)).toEqual(['STK1', 'STK2']);
  });

  it('a zap that breaks a ground gridlock (1.14, Q 2026-11-22) is listed with its cause and the jam\'s other members', () => {
    const sim = createSim(KJFK, { seed: 1 });
    const harness = createHarness(sim, DEFAULT_BOUNDS);
    addAircraft(sim, { callsign: 'GRD1', type: 'A320', at: ON_Z });
    step(sim, 1);
    harness.observe(drainEvents(sim));
    removeAircraft(sim, 'GRD1');
    harness.zapped('GRD1', 'gridlock', ['GRD2']);
    step(sim, 1);
    harness.observe(drainEvents(sim));
    const report = harness.report();
    expect(report.lost).toEqual([]);
    expect(report.zaps).toEqual([{ callsign: 'GRD1', tick: 1, after: 0, cause: 'gridlock', with: ['GRD2'], stuck: [] }]);
  });

  it('a gridlock the rules log (3A.8: the session runs on) is a problem, with its aircraft and origin', () => {
    const sim = createSim(KJFK, { seed: 1 });
    const harness = createHarness(sim, DEFAULT_BOUNDS);
    const party = (callsign: string, controller: Controller): RuleParty => ({ callsign, type: 'A320', controller, status: 'stopped-for-traffic', speedMps: 0, location: { kind: 'edge', edge: 'e1' }, nose: [0, 0], runways: [], blockedBy: null });
    const gridlock = { tick: 900, aircraft: [party('DAL4', 'tower'), party('JBU11', 'ground')], sinceTick: 300, origin: 'mixed' as const };
    harness.observe([{ tick: 900, type: 'gridlock', callsign: null, gridlock }]);
    expect(harness.report().problems).toEqual(['gridlock at tick 900: DAL4, JBU11 (origin mixed)']);
  });

  it("doesn't call an aircraft waiting at a holding area unmoved: that wait is the holding bound's (soak seed 1, CPA8416 at Zulu)", () => {
    const sim = createSim(KJFK, { seed: 1 });
    const harness = createHarness(sim, { ...DEFAULT_BOUNDS, unmovedS: 60 });
    // Zulu is across 31L: the bot asks for the crossing and takes it, as in the soak.
    const bot = createBot(sim, { flows: RULES });
    addAircraft(sim, { callsign: 'HLD1', type: 'A320', at: ON_Z });
    const parsed = parseTerse('HLD1 taxi pad zulu via Z');
    if (!parsed.ok) throw new Error(parsed.error.message);
    applyCommand(sim, parsed.command);
    let arrived = false;
    const play = () => {
      step(sim, 1);
      const events = drainEvents(sim);
      harness.observe(events);
      bot.step(events);
      return events;
    };
    for (let t = 0; t < 30 * 60 * 10 && !arrived; t++) arrived = play().some((e) => e.type === 'arrived' && e.callsign === 'HLD1');
    expect(arrived).toBe(true);
    for (let t = 0; t < 120 * 10; t++) play();
    expect(harness.report().stuck).toEqual([]);
  });

  it("doesn't call one waiting out its release stuck, nor the one behind it (3B.7); without a release, both are", () => {
    const line = (release: { tick: number } | null) => {
      const sim = createSim(TEST, { seed: 1 });
      const harness = createHarness(sim, { ...DEFAULT_BOUNDS, unmovedS: 120, sameBlockerS: 120, checkInToTakeoffS: 300 });
      addAircraft(sim, { callsign: 'LEAD1', type: 'B738', at: { kind: 'node', node: 'aE', arrivedVia: 'aP2-aE' } });
      addAircraft(sim, { callsign: 'FOLL2', type: 'B738', at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } });
      const lead = sim.world.aircraft.find((a) => a.callsign === 'LEAD1');
      if (!lead) throw new Error('no LEAD1');
      lead.release = release;
      for (const text of ['LEAD1 taxi 27 via A', 'FOLL2 taxi 27 via A, monitor tower']) {
        const parsed = parseTerse(text);
        if (!parsed.ok) throw new Error(parsed.error.message);
        applyCommand(sim, parsed.command);
      }
      for (let t = 0; t < 8 * 60 * 10; t++) {
        step(sim, 1);
        const checkIns: SimEvent[] = t === 1 ? ['LEAD1', 'FOLL2'].map((callsign) => ({ type: 'check-in', tick: 1, callsign, rampHandoff: 'rh7', taxilane: '7', atis: null, release })) : [];
        harness.observe([...checkIns, ...drainEvents(sim)]);
      }
      return harness.report().stuck.map((s) => `${s.callsign} ${s.bound}`).sort();
    };
    expect(line(null)).toEqual(['FOLL2 check-in to took-off', 'FOLL2 same blocker', 'FOLL2 unmoved', 'LEAD1 check-in to took-off', 'LEAD1 unmoved']);
    // Its window opens 15 minutes in.
    expect(line({ tick: 20 * 600 })).toEqual([]);
  });

  it("doesn't count a wait for a release toward tower's bound (runway-configs 1.4: soak seed 6, ANA6018, called jammed 1.3 s into its window); with none to wait for, or once its window has long been open, it's jammed", () => {
    const jammed = (release: { tick: number } | null) => {
      const sim = createSim(TEST, { seed: 1 });
      const harness = createHarness(sim, { ...DEFAULT_BOUNDS, acceptedToTakeoffS: 300 });
      addAircraft(sim, { callsign: 'LEAD1', type: 'B738', at: { kind: 'node', node: 'aE', arrivedVia: 'aP2-aE' } });
      const lead = sim.world.aircraft.find((a) => a.callsign === 'LEAD1');
      if (!lead) throw new Error('no LEAD1');
      lead.release = release;
      for (let t = 0; t < 8 * 60 * 10; t++) {
        step(sim, 1);
        const accepted: SimEvent[] = t === 1 ? [{ type: 'tower-accepted', tick: 1, callsign: 'LEAD1', runwayEnd: '27' }] : [];
        harness.observe([...accepted, ...drainEvents(sim)]);
      }
      return harness.report().jammed.map((s) => `${s.callsign} ${s.bound}`);
    };
    expect(jammed(null), 'no release').toEqual(['LEAD1 tower-accepted to took-off']);
    expect(jammed({ tick: 7 * 600 }), 'its window opens 2 minutes in, then 6 minutes go by').toEqual(['LEAD1 tower-accepted to took-off']);
    expect(jammed({ tick: 20 * 600 }), 'its window opens 15 minutes in').toEqual([]);
  });

  it('still calls an arrival with no gate stuck, and the one behind it (3B.7: soak seed 10, where one left at a ramp entrance backed up to a runway)', () => {
    const sim = createSim(TEST, { seed: 1 });
    const harness = createHarness(sim, { ...DEFAULT_BOUNDS, unmovedS: 120, sameBlockerS: 120 });
    for (const [callsign, gate] of [['UAE1', 'T2-B1'], ['UAE2', 'T2-B2']] as const) addAircraft(sim, { callsign, type: 'A320', role: 'arrival', at: { kind: 'gate', gate } });
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    addAircraft(sim, { callsign: 'BAW2', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'node', node: 'aJ', arrivedVia: 'aJ-aH1' } });
    for (const text of ['BAW1 taxi ramp via TC, monitor ramp', 'BAW2 taxi ramp via A TC']) {
      const parsed = parseTerse(text);
      if (!parsed.ok) throw new Error(parsed.error.message);
      applyCommand(sim, parsed.command);
    }
    for (let t = 0; t < 6 * 60 * 10; t++) {
      step(sim, 1);
      harness.observe(drainEvents(sim));
    }
    expect(sim.world.rules.cantGo).toContain('BAW1');
    expect(harness.report().stuck.map((s) => `${s.callsign} ${s.bound}`)).toEqual(expect.arrayContaining(['BAW1 unmoved', 'BAW2 same blocker']));
  });

  it('reports nothing wrong for a departure the bot takes from its gate to lift-off and away', () => {
    const sim = createSim(KJFK, { seed: 1 });
    const gate = KJFK.airport.gates.find((g) => g.terminal === 'T4' && !('unable' in departurePlansFor(sim, g.id, 'A320')));
    if (!gate) throw new Error('no T4 gate');
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'gate', gate: gate.id } });
    const [bot, harness] = [createBot(sim, { flows: RULES }), createHarness(sim, DEFAULT_BOUNDS)];
    for (let t = 0; t < 20 * 60 * 10 && sim.world.aircraft.length > 0; t++) {
      step(sim, 1);
      const events = drainEvents(sim);
      harness.observe(events);
      bot.step(events);
    }
    const report = harness.report();
    expect(sim.world.aircraft).toEqual([]);
    expect([report.lost, report.stuck, report.problems]).toEqual([[], [], []]);
    expect(report.counts).toMatchObject({ seen: 1, tookOff: 1, departed: 1 });
  });
});
