// The soak harness (PLAN 1.14): what it calls lost and stuck, and that a clean run is clean.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { indexAirport } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import { departurePlansFor } from '../ramp.ts';
import { addAircraft, applyCommand, createSim, drainEvents, removeAircraft, step, type Controller, type RuleParty } from '../sim.ts';
import { parseTerse } from '../terse.ts';
import { createBot } from './bot.ts';
import { configuredExits, flowRules } from './flows.ts';
import { createHarness, DEFAULT_BOUNDS } from './harness.ts';
import { KJFK_FLOWS } from './kjfk-flows.ts';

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
