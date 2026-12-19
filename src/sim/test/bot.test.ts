// The test bot at KJFK (PLAN 1.14): each kind of flight end to end, by the bot's commands alone.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { edgeLength, indexAirport, withConfiguration, type AirportIndex } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import { departurePlansFor, gatesFor } from '../ramp.ts';
import { addAircraft, applyCommand, createSim, drainEvents, removeAircraft, step, type Sim, type SimEvent } from '../sim.ts';
import { parseTerse } from '../terse.ts';
import { nodeAt } from '../stops.ts';
import { SPACING_M } from '../traffic.ts';
import { createBot, opposedBy, type Bot } from './bot.ts';
import { configuredExits, flowRules } from './flows.ts';
import { KJFK_FLOWS } from './kjfk-flows.ts';

const KJFK = indexAirport(loadAirport(kjfkBase, kjfkOverrides));
const RULES = flowRules(KJFK, KJFK_FLOWS, configuredExits(KJFK));

/** Steps `sim` with `bot` playing until `done` sees an event, at most `minutes`; the events seen. Throws with the aircraft's states if it never does. */
function play(sim: Sim, bot: Bot, done: (e: SimEvent) => boolean, minutes: number): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let t = 0; t < minutes * 60 * 10; t++) {
    step(sim, 1);
    const events = drainEvents(sim);
    seen.push(...events);
    bot.step(events);
    if (events.some(done)) return seen;
  }
  const states = sim.world.aircraft.map((a) => `${a.callsign} ${a.controller}/${a.status}${a.blockedBy ? ` behind ${a.blockedBy}` : ''}`);
  throw new Error(`not done in ${minutes} min: ${states.join('; ')}; bot said: ${bot.said.join(' | ')}`);
}

/** The first gate of `terminal` an aircraft of `type` can be added at and push back from (by `exit`, if given: a ramp handoff id). */
function gateAt(index: AirportIndex, sim: Sim, terminal: string, type: 'A320' | 'B77W', exit?: string): string {
  for (const gate of index.airport.gates) {
    if (gate.terminal !== terminal) continue;
    const plans = departurePlansFor(sim, gate.id, type);
    if (!('unable' in plans) && plans.length > 0 && (exit === undefined || plans[0]?.rampHandoff === exit)) return gate.id;
  }
  throw new Error(`no ${terminal} gate a ${type} can leave${exit ? ` by ${exit}` : ''}`);
}

/** Whether every one of `parked` is at its gate (ramp's, parked) and every one of `gone` has left the sim. */
function done(sim: Sim, parked: string[], gone: string[]): boolean {
  const here = (cs: string) => sim.world.aircraft.find((a) => a.callsign === cs);
  return parked.every((cs) => here(cs)?.status === 'parked') && gone.every((cs) => here(cs) === undefined);
}

const typesOf = (events: SimEvent[], callsign: string) => events.filter((e) => e.callsign === callsign).map((e) => e.type);
const approvedRunways = (events: SimEvent[], callsign: string) => events.flatMap((e) => (e.type === 'crossing-approved' && e.callsign === callsign ? e.runways : []));

/** KJFK with 31R's arrivals all sent off at `exit`. */
function only31RExit(exit: string): AirportIndex {
  const [config] = kjfkOverrides.configurations.add;
  const [l, r] = config?.runways ?? [];
  if (!config || !l || !r) throw new Error('the 31s have two runways');
  return indexAirport(loadAirport(kjfkBase, { ...kjfkOverrides, configurations: { add: [{ ...config, runways: [l, { ...r, arrivalExits: [exit], exitOrder: undefined }] }] } }));
}

describe('the bot at KJFK, one flight at a time', () => {
  it("a T4 departure: pushed back by ramp, taxied by the bot across 4L/22R to a 31s line, off within 15 min; 4L/22R isn't in use, so it crosses with no request (crossings 3)", () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'gate', gate: gateAt(KJFK, sim, 'T4', 'A320') } });
    const bot = createBot(sim, { flows: RULES });
    const events = play(sim, bot, (e) => e.type === 'took-off', 15);
    const types = typesOf(events, 'DAL1');
    console.info('T4 departure:', bot.said.join(' | '));
    for (const t of ['check-in', 'tower-accepted', 'took-off'] as const) expect(types).toContain(t);
    expect(types).not.toContain('crossing-requested');
    expect(bot.said).toContain('DAL1 cross 4L');
    expect(events.filter((e) => e.type === 'entered-runway')).toEqual([expect.objectContaining({ callsign: 'DAL1', runways: ['4L/22R'], cleared: true })]);
    expect(sim.world.rules.unauthorizedCrossings).toEqual([]);
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
  });

  it('a T4 departure with a release whose window opens a little after it would get there: taxied with no handoff, handed to tower a minute before the window, off inside it (3B.2)', () => {
    /** A T4 departure, DAL1, at its gate. */
    const atGate = () => {
      const sim = createSim(KJFK, { seed: 1 });
      addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'gate', gate: gateAt(KJFK, sim, 'T4', 'A320') } });
      return sim;
    };
    // When it reaches its line with nothing to wait for: its window opens 90 s after that, too
    // soon to park for (PARK_OVER_S).
    const free = atGate();
    const reached = play(free, createBot(free, { flows: RULES }), (e) => e.type === 'arrived', 15).find((e) => e.type === 'arrived')?.tick ?? -1;
    const opens = reached + 900;
    const sim = atGate();
    const ac = sim.world.aircraft.find((a) => a.callsign === 'DAL1');
    if (!ac) throw new Error('no DAL1');
    ac.release = { tick: opens + 3000 };
    const bot = createBot(sim, { flows: RULES });
    const events = play(sim, bot, (e) => e.type === 'took-off', 40);
    console.info('T4 departure with a release:', bot.said.join(' | '));
    expect(bot.said[0]).toMatch(/^DAL1 taxi 31[LR] via [^,]+$/);
    const handoff = events.find((e) => e.type === 'command-applied' && e.callsign === 'DAL1' && e.instruction.type === 'handoff');
    expect(handoff?.tick).toBeGreaterThanOrEqual(opens - 600);
    const off = events.find((e) => e.type === 'took-off');
    expect(off?.tick).toBeGreaterThanOrEqual(opens);
    expect(off?.tick).toBeLessThanOrEqual(opens + 6000);
    expect(sim.world.rules.missedReleases).toEqual([]);
  });

  it('a T4 departure whose window is far off: parked out of the way, brought back in time, off inside it (3B.3)', () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'gate', gate: gateAt(KJFK, sim, 'T4', 'A320') } });
    const ac = sim.world.aircraft.find((a) => a.callsign === 'DAL1');
    if (!ac) throw new Error('no DAL1');
    // Release 45 min in: the window opens at 40 min (tick 24000).
    ac.release = { tick: 27000 };
    const bot = createBot(sim, { flows: RULES });
    const events = play(sim, bot, (e) => e.type === 'took-off', 60);
    console.info('T4 departure parked for its release:', bot.said.join(' | '));
    expect(bot.said[0]).toMatch(/^DAL1 taxi (pad|penalty) \w+ via /);
    expect(bot.stats.parks).toBe(1);
    expect(events.filter((e) => e.type === 'arrived').map((e) => e.type === 'arrived' && e.destination.kind)).toEqual([expect.stringMatching(/^(pad|penalty-box)$/), 'runway']);
    const off = events.find((e) => e.type === 'took-off');
    expect(off?.tick).toBeGreaterThanOrEqual(24000);
    expect(off?.tick).toBeLessThanOrEqual(30000);
    expect(sim.world.rules.missedReleases).toEqual([]);
  });

  it('one already taxiing, retimed far off before it reaches its line, is pulled out and parked (3B.3)', () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'gate', gate: gateAt(KJFK, sim, 'T4', 'A320') } });
    const bot = createBot(sim, { flows: RULES });
    play(sim, bot, (e) => e.type === 'crossed-runway', 15);
    const ac = sim.world.aircraft.find((a) => a.callsign === 'DAL1');
    if (!ac) throw new Error('no DAL1');
    ac.release = { tick: sim.world.tick + 24000 };
    const events = play(sim, bot, (e) => e.type === 'took-off', 60);
    console.info('T4 departure pulled out:', bot.said.join(' | '));
    expect(bot.stats.parks).toBe(1);
    expect(events.some((e) => e.type === 'arrived' && (e.destination.kind === 'pad' || e.destination.kind === 'penalty-box'))).toBe(true);
    expect(sim.world.rules.missedReleases).toEqual([]);
  });

  it('a ground stop for one already taxiing: pulled out and parked, not handed off, back when it lifts (3B.5)', () => {
    const sim = createSim(KJFK, { seed: 1, trafficManager: { releaseEveryS: null, stopEveryS: [60, 60], delayS: [480, 900] } });
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', destination: 'ATL', at: { kind: 'gate', gate: gateAt(KJFK, sim, 'T4', 'A320') } });
    const tm = sim.world.trafficManager;
    if (!tm) throw new Error('no traffic manager');
    tm.nextStopTick = null;
    const bot = createBot(sim, { flows: RULES });
    play(sim, bot, (e) => e.type === 'crossed-runway', 15);
    const until = sim.world.tick + 18000;
    tm.groundStop = { destination: 'ATL', fromTick: sim.world.tick, untilTick: until };
    const events = play(sim, bot, (e) => e.type === 'took-off', 60);
    expect(bot.stats.parks).toBe(1);
    expect(events.some((e) => e.type === 'tower-accepted' && e.tick < until - 600)).toBe(false);
    expect(events.find((e) => e.type === 'took-off')?.tick).toBeGreaterThanOrEqual(until);
  });

  it('a T7 departure out by VA: right onto A, with its flow (runway-configs 1.3; 21 m of A the wrong way before), then off', () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'ANA2', type: 'A320', at: { kind: 'gate', gate: gateAt(KJFK, sim, 'T7', 'A320', 'rhVA') } });
    const bot = createBot(sim, { flows: RULES });
    const events = play(sim, bot, (e) => e.type === 'took-off', 25);
    console.info('T7 VA departure:', bot.said.join(' | '));
    expect(events.find((e) => e.type === 'check-in')).toMatchObject({ callsign: 'ANA2', taxilane: 'VA' });
    expect(bot.said[0]).toMatch(/^ANA2 taxi 31[LR] via VA R:A /);
    expect(typesOf(events, 'ANA2')).toContain('took-off');
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
  });

  it('a 31L arrival: taxied from its exit to an arrival-marked T4 entrance, handed to ramp, at its gate within 20 min', () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL3', type: 'A320', role: 'arrival', airline: 'DAL', terminal: 'T4', at: { kind: 'final', runwayEnd: '31L', distanceM: 3000 } });
    const bot = createBot(sim, { flows: RULES });
    const events = play(sim, bot, (e) => e.type === 'arrived-at-gate', 20);
    console.info('31L arrival:', bot.said.join(' | '));
    expect(typesOf(events, 'DAL3')).toEqual(expect.arrayContaining(['landed', 'clear-of-runway', 'ramp-accepted', 'arrived-at-gate']));
    expect(bot.said[0]).toMatch(/^DAL3 taxi ramp T4 via .* ([LR]:)?(KG|A10), contact ramp$/);
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
  });

  it('a 31R arrival off the north side (exit W): back across 31R, asked for and approved, then to its T5 gate', () => {
    const sim = createSim(only31RExit('x31R-W'), { seed: 1 });
    addAircraft(sim, { callsign: 'JBU4', type: 'A320', role: 'arrival', airline: 'JBU', terminal: 'T5', at: { kind: 'final', runwayEnd: '31R', distanceM: 3000 } });
    const bot = createBot(sim, { flows: RULES });
    const events = play(sim, bot, (e) => e.type === 'arrived-at-gate', 25);
    console.info('31R north-side arrival:', bot.said.join(' | '));
    expect(events.find((e) => e.type === 'clear-of-runway')).toMatchObject({ exitId: 'x31R-W' });
    expect(approvedRunways(events, 'JBU4')).toEqual(['13L/31R']);
    expect(typesOf(events, 'JBU4')).toContain('arrived-at-gate');
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
  });

  it("a 31R arrival off at U2 (Q keeps it, 2026-11-17): across 31R twice, asking at each hold in turn, then to its T5 gate", () => {
    const sim = createSim(only31RExit('x31R-U2'), { seed: 1 });
    addAircraft(sim, { callsign: 'JBU5', type: 'A320', role: 'arrival', airline: 'JBU', terminal: 'T5', at: { kind: 'final', runwayEnd: '31R', distanceM: 3000 } });
    const bot = createBot(sim, { flows: RULES });
    const events = play(sim, bot, (e) => e.type === 'arrived-at-gate', 30);
    console.info('31R U2 arrival:', bot.said.join(' | '));
    expect(events.find((e) => e.type === 'clear-of-runway')).toMatchObject({ exitId: 'x31R-U2' });
    expect(approvedRunways(events, 'JBU5')).toEqual(['13L/31R', '13L/31R']);
    expect(bot.said.filter((t) => t === 'JBU5 request-crossing')).toHaveLength(2);
    expect(typesOf(events, 'JBU5')).toContain('arrived-at-gate');
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
  });

  it('two in line for one crossing tower owns: one request for both, the one at the hold first, and each crosses (crossings 4)', () => {
    const sim = createSim(KJFK, { seed: 1 });
    // Eastbound on A at A/KF, then right on KE across 13R/31L (tower.test.ts's KE crossing); DAL5 close behind DAL4.
    const at = { kind: 'node', node: 'n13771028754', arrivedVia: 'w1356437398-n13771028753-n13771028754' } as const;
    const say = (text: string) => {
      const parsed = parseTerse(text);
      if (!parsed.ok) throw new Error(parsed.error.message);
      applyCommand(sim, parsed.command);
    };
    addAircraft(sim, { callsign: 'DAL4', type: 'B739', at });
    say('DAL4 taxi pad KILO via A R:KE K4 K');
    const bot = createBot(sim, { flows: RULES });
    const events: SimEvent[] = [];
    // DAL5 follows once DAL4 is 80 m past the node: it's still rolling up behind when DAL4 stops at the hold.
    const dal4 = sim.world.aircraft.find((a) => a.callsign === 'DAL4');
    if (!dal4) throw new Error('no DAL4');
    const fromNode = nodeAt(dal4.track, dal4.track.nodes.indexOf(at.node));
    while (dal4.s < fromNode + 80) {
      step(sim, 1);
      const seen = drainEvents(sim);
      events.push(...seen);
      bot.step(seen);
    }
    addAircraft(sim, { callsign: 'DAL5', type: 'A320', at });
    say('DAL5 taxi pad KILO via A R:KE K4 K');
    events.push(...play(sim, bot, (e) => e.type === 'crossing-approved' && e.callsign === 'DAL5', 5));
    console.info('two in line at KE:', bot.said.join(' | '));
    expect(bot.said.filter((t) => t.includes('request-crossing'))).toEqual(['DAL4 DAL5 request-crossing']);
    expect(events.filter((e) => e.type === 'crossing-approved').map((e) => [e.callsign, e.type === 'crossing-approved' ? e.group : null])).toEqual([
      ['DAL4', ['DAL4', 'DAL5']],
      ['DAL5', ['DAL4', 'DAL5']],
    ]);
    expect(bot.said).toEqual(expect.arrayContaining(['DAL4 cross 31L', 'DAL5 cross 31L']));
    expect(sim.world.session).toEqual({ state: 'running' });
  });

  it('no gate yet: an arrival goes to a free holding area, and on to its gate once one frees (1.14, the pads Q approved)', () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL3', type: 'A320', role: 'arrival', airline: 'DAL', terminal: 'T1', at: { kind: 'final', runwayEnd: '31L', distanceM: 3000 } });
    // Every T1 gate DAL3 could have taken.
    for (let n = 1; gatesFor(sim, 'DAL3').length > 0; n++) {
      const [gate] = gatesFor(sim, 'DAL3');
      if (gate === undefined || n > 60) throw new Error('T1 gates never filled');
      addAircraft(sim, { callsign: `PRK${n}`, type: 'E175', role: 'arrival', at: { kind: 'gate', gate } });
    }
    const bot = createBot(sim, { flows: RULES });
    const held = play(sim, bot, (e) => e.type === 'arrived' && e.callsign === 'DAL3', 30);
    const arrived = held.find((e) => e.type === 'arrived' && e.callsign === 'DAL3');
    expect(arrived).toMatchObject({ destination: { kind: expect.stringMatching(/^(pad|penalty-box|hardstand)$/) } });
    expect(bot.said.find((t) => t.startsWith('DAL3 taxi'))).toMatch(/^DAL3 taxi (pad|penalty|hardstand) \w+ via /);
    // A T1 gate frees: within a recheck, the bot sends it on, and it parks.
    removeAircraft(sim, 'PRK1');
    const events = play(sim, bot, (e) => e.type === 'arrived-at-gate' && e.callsign === 'DAL3', 30);
    console.info('no gate yet:', bot.said.filter((t) => t.startsWith('DAL3')).join(' | '));
    expect(bot.said.filter((t) => t.startsWith('DAL3 taxi ramp T1 via '))).toHaveLength(1);
    expect(typesOf(events, 'DAL3')).toEqual(expect.arrayContaining(['ramp-accepted', 'arrived-at-gate']));
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
  });

  it("a T8 entrance with no gate for the arrival: a B77W isn't sent to S (its one B77W gate taken) but to one that has one (C3 seed 3, BAW3934)", () => {
    const sim = createSim(only31RExit('x31R-W'), { seed: 1 });
    addAircraft(sim, { callsign: 'PRK1', type: 'B77W', role: 'arrival', at: { kind: 'gate', gate: 'g1011515879' } });
    addAircraft(sim, { callsign: 'BAW6', type: 'B77W', role: 'arrival', airline: 'BAW', terminal: 'T8', at: { kind: 'final', runwayEnd: '31R', distanceM: 3000 } });
    const bot = createBot(sim, { flows: RULES });
    const events = play(sim, bot, (e) => e.type === 'arrived-at-gate', 30);
    console.info('T8 B77W arrival:', bot.said.join(' | '));
    expect(bot.said[0]).not.toMatch(/[ :]S, contact ramp$/);
    expect(typesOf(events, 'BAW6')).toContain('arrived-at-gate');
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
  });

  it("an entrance that loses its last gate for the arrival on the way: re-routed at the next check, still well short of it (T8's S, a B77W)", () => {
    const sim = createSim(only31RExit('x31R-W'), { seed: 1 });
    addAircraft(sim, { callsign: 'BAW7', type: 'B77W', role: 'arrival', airline: 'BAW', terminal: 'T8', at: { kind: 'final', runwayEnd: '31R', distanceM: 3000 } });
    const bot = createBot(sim, { flows: RULES });
    play(sim, bot, (e) => e.type === 'clear-of-runway', 5);
    step(sim, 1);
    bot.step(drainEvents(sim));
    expect(bot.said[0]).toMatch(/[ :]S, contact ramp$/);
    // A minute on, still far from S, its one B77W gate is taken.
    for (let t = 0; t < 600; t++) {
      step(sim, 1);
      bot.step(drainEvents(sim));
    }
    addAircraft(sim, { callsign: 'PRK1', type: 'B77W', role: 'arrival', at: { kind: 'gate', gate: 'g1011515879' } });
    const events = play(sim, bot, (e) => e.type === 'arrived-at-gate' && e.callsign === 'BAW7', 30);
    console.info('T8 re-route:', bot.said.join(' | '));
    expect(bot.said.filter((t) => t.startsWith('BAW7 taxi ramp')).at(-1)).not.toMatch(/[ :]S, contact ramp$/);
    expect(bot.stats.reroutes).toBeGreaterThan(0);
    expect(typesOf(events, 'BAW7')).toContain('arrived-at-gate');
  });

  it("arrivals leave their exits at once, though others are already heading for their terminal's entrances: they queue for one with gates enough (C3 seed 1, JBU2739 held 150 s at V)", () => {
    const sim = createSim(KJFK, { seed: 1 });
    for (const [i, distanceM] of [3000, 10000, 17000].entries()) {
      addAircraft(sim, { callsign: `JBU${i + 11}`, type: 'A320', role: 'arrival', airline: 'JBU', terminal: 'T5', at: { kind: 'final', runwayEnd: '31L', distanceM } });
    }
    const bot = createBot(sim, { flows: RULES });
    const events = play(sim, bot, () => ['JBU11', 'JBU12', 'JBU13'].every((c) => sim.world.ramp.aircraft.some((r) => r.callsign === c && r.phase === 'parked')), 40);
    console.info('three T5 arrivals:', bot.said.join(' | '));
    for (const callsign of ['JBU11', 'JBU12', 'JBU13']) {
      const off = events.find((e) => e.type === 'clear-of-runway' && e.callsign === callsign)?.tick ?? NaN;
      const cleared = events.find((e) => e.type === 'command-applied' && e.callsign === callsign)?.tick ?? NaN;
      expect(cleared - off, callsign).toBeLessThanOrEqual(10);
    }
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
  });

  it("an arrival whose only gates are reached by a departure-marked entrance a departure plans to leave by: sent there all the same, and both finish (C3 seed 1, QTR9717 idle at W north-east of C)", () => {
    const index = only31RExit('x31R-W');
    const sim = createSim(index, { seed: 1 });
    addAircraft(sim, { callsign: 'QTR9', type: 'A359', role: 'arrival', airline: 'QTR', terminal: 'T8', at: { kind: 'final', runwayEnd: '31R', distanceM: 3000 } });
    // Every T8 gate it could reach other than through TA (departure-marked) taken.
    const others = index.airport.rampHandoffs.filter((h) => h.terminals?.includes('T8') && h.id !== 'rhTA').map((h) => h.id);
    for (let n = 1; others.some((h) => gatesFor(sim, 'QTR9', h).length > 0); n++) {
      const gate = others.flatMap((h) => gatesFor(sim, 'QTR9', h))[0];
      if (gate === undefined || n > 60) throw new Error('T8 gates never filled');
      addAircraft(sim, { callsign: `PRK${n}`, type: 'E175', role: 'arrival', at: { kind: 'gate', gate } });
    }
    const bot = createBot(sim, { flows: RULES });
    // The tick it clears the runway, before the bot answers, a departure starts boarding at a T8
    // gate it will leave by TA (one free that can still push back): TA is then only planned, and
    // the only entrance with gates for it.
    const seen: SimEvent[] = [];
    for (let t = 0; !seen.some((e) => e.type === 'clear-of-runway' && e.callsign === 'QTR9'); t++) {
      if (t > 10 * 60 * 10) throw new Error('QTR9 never cleared the runway');
      step(sim, 1);
      const tick = drainEvents(sim);
      seen.push(...tick);
      if (tick.some((e) => e.type === 'clear-of-runway' && e.callsign === 'QTR9')) {
        const taken = new Set(sim.world.ramp.aircraft.map((r) => r.gate));
        const placed = index.airport.gates.some((g) => {
          if (g.terminal !== 'T8' || taken.has(g.id)) return false;
          const plans = departurePlansFor(sim, g.id, 'A320');
          if ('unable' in plans || plans[0]?.rampHandoff !== 'rhTA') return false;
          try {
            addAircraft(sim, { callsign: 'QTR8', type: 'A320', at: { kind: 'gate', gate: g.id } });
            return true;
          } catch {
            return false; // its pushback swings into a taken stand
          }
        });
        if (!placed) throw new Error('no free T8 gate an A320 can push back from by TA');
        expect(gatesFor(sim, 'QTR9', 'rhTA').length).toBeGreaterThan(0);
      }
      bot.step(tick);
    }
    const events = [...seen, ...play(sim, bot, () => done(sim, ['QTR9'], ['QTR8']), 45)];
    console.info('T8 by TA:', bot.said.filter((t) => t.startsWith('QTR')).join(' | '));
    const off = events.find((e) => e.type === 'clear-of-runway' && e.callsign === 'QTR9')?.tick ?? NaN;
    const cleared = events.find((e) => e.type === 'command-applied' && e.callsign === 'QTR9')?.tick ?? NaN;
    expect(cleared - off).toBeLessThanOrEqual(10);
    expect(bot.said.find((t) => t.startsWith('QTR9 taxi'))).toMatch(/[ :]TA, contact ramp$/);
    expect(typesOf(events, 'QTR9')).toContain('arrived-at-gate');
    expect(typesOf(events, 'QTR8')).toContain('took-off');
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
  });

  it('a T7 entrance a departure is about to leave by: the arrival is sent to another one, and both finish', () => {
    const index = only31RExit('x31R-D1');
    const sim = createSim(index, { seed: 1 });
    // Where an A320 from D1 would go first (the test above): W. A departure leaving by W is boarding.
    addAircraft(sim, { callsign: 'ANA7', type: 'A320', at: { kind: 'gate', gate: gateAt(index, sim, 'T7', 'A320', 'rhW') } });
    addAircraft(sim, { callsign: 'ANA6', type: 'A320', role: 'arrival', airline: 'ANA', terminal: 'T7', at: { kind: 'final', runwayEnd: '31R', distanceM: 3000 } });
    const bot = createBot(sim, { flows: RULES });
    const events = play(sim, bot, () => done(sim, ['ANA6'], ['ANA7']), 40);
    console.info('T7 lane, departure first:', bot.said.join(' | '));
    const taxi = bot.said.find((t) => t.startsWith('ANA6 taxi')) ?? '';
    expect(taxi.endsWith('W, contact ramp')).toBe(false);
    expect(typesOf(events, 'ANA6')).toContain('arrived-at-gate');
    expect(typesOf(events, 'ANA7')).toContain('took-off');
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
  });

  it('a T7 entrance a departure is planned out by after the arrival was sent there: the arrival, still well short of it, is re-routed to another', () => {
    const index = only31RExit('x31R-D1');
    const sim = createSim(index, { seed: 1 });
    addAircraft(sim, { callsign: 'ANA6', type: 'A320', role: 'arrival', airline: 'ANA', terminal: 'T7', at: { kind: 'final', runwayEnd: '31R', distanceM: 3000 } });
    const bot = createBot(sim, { flows: RULES });
    const cleared = play(sim, bot, () => bot.said.some((t) => t.startsWith('ANA6 taxi')), 10);
    expect(bot.said.at(-1)).toMatch(/ L:W, contact ramp$/);
    addAircraft(sim, { callsign: 'ANA7', type: 'A320', at: { kind: 'gate', gate: gateAt(index, sim, 'T7', 'A320', 'rhW') } });
    const rest = play(sim, bot, () => done(sim, ['ANA6'], ['ANA7']), 40);
    console.info('T7 lane, re-routed:', bot.said.join(' | '));
    const taxis = bot.said.filter((t) => t.startsWith('ANA6 taxi'));
    expect(taxis).toHaveLength(2);
    expect(taxis[1]?.endsWith('W, contact ramp')).toBe(false);
    expect(bot.stats.reroutes).toBe(1);
    const all = [...cleared, ...rest];
    expect(typesOf(all, 'ANA6')).toContain('arrived-at-gate');
    expect(typesOf(all, 'ANA7')).toContain('took-off');
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
  });
});

describe('no gate and no free holding area (1.14, Q 2026-11-22: it waits, for the soak to zap if nothing frees)', () => {
  it('an arrival off 31L with every T1 gate taken and every holding area occupied waits where it is, ground\'s; the bot doesn\'t throw', () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL3', type: 'A320', role: 'arrival', airline: 'DAL', terminal: 'T1', at: { kind: 'final', runwayEnd: '31L', distanceM: 3000 } });
    for (let n = 1; gatesFor(sim, 'DAL3').length > 0; n++) {
      const [gate] = gatesFor(sim, 'DAL3');
      if (gate === undefined || n > 60) throw new Error('T1 gates never filled');
      addAircraft(sim, { callsign: `PRK${n}`, type: 'E175', role: 'arrival', at: { kind: 'gate', gate } });
    }
    // Every holding area taken: an aircraft standing on each spot.
    const spots = KJFK.airport.holdingAreas.flatMap((area) => area.spots);
    expect(spots.length).toBeGreaterThanOrEqual(4);
    spots.forEach((node, i) => addAircraft(sim, { callsign: `HLD${i + 1}`, type: 'A320', at: { kind: 'node', node, arrivedVia: null } }));
    const bot = createBot(sim, { flows: RULES });
    const seen = play(sim, bot, (e) => e.type === 'clear-of-runway' && e.callsign === 'DAL3', 10);
    expect(sim.world.tower.exitGuards.map((g) => g.callsign)).toContain('DAL3');
    for (let t = 0; t < 120 * 10; t++) {
      step(sim, 1);
      bot.step(drainEvents(sim));
    }
    const dal3 = sim.world.aircraft.find((a) => a.callsign === 'DAL3');
    expect(dal3).toMatchObject({ controller: 'ground', v: 0 });
    expect(bot.said.filter((t) => t.startsWith('DAL3 taxi'))).toEqual([]);
    expect(typesOf(seen, 'DAL3')).toContain('clear-of-runway');
  });
});

describe('the bot forgets an aircraft removed from the sim (1.14 zap, Q 2026-11-21)', () => {
  it('an arrival it has sent to an entrance, removed on the way: the bot plays on', () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL3', type: 'A320', role: 'arrival', airline: 'DAL', terminal: 'T4', at: { kind: 'final', runwayEnd: '31L', distanceM: 3000 } });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', role: 'arrival', airline: 'DAL', terminal: 'T4', at: { kind: 'final', runwayEnd: '31L', distanceM: 9000 } });
    const bot = createBot(sim, { flows: RULES });
    play(sim, bot, (e) => e.type === 'command-applied' && e.callsign === 'DAL3' && e.instruction.type === 'taxi', 10);
    removeAircraft(sim, 'DAL3');
    bot.forget('DAL3');
    const events = play(sim, bot, (e) => e.type === 'arrived-at-gate' && e.callsign === 'DAL4', 20);
    expect(typesOf(events, 'DAL3')).toEqual([]);
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
  });
});

describe("the bot's opposing-use check (Q's decision 3)", () => {
  /** OPP1 at G/Z, cleared along Z toward 31L's front hold; its track from there. */
  function withTraffic(): { sim: Sim; nodes: string[]; edges: string[] } {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'OPP1', type: 'A320', at: { kind: 'node', node: 'n46547996', arrivedVia: 'w162541297-n46547996-n45355700' } });
    const parsed = parseTerse('OPP1 taxi 31L via Z');
    if (!parsed.ok) throw new Error(parsed.error.message);
    applyCommand(sim, parsed.command);
    const opp = sim.world.aircraft.find((a) => a.callsign === 'OPP1');
    if (!opp?.clearance) throw new Error('OPP1 has no clearance');
    const i = opp.track.nodes.indexOf('n46547996');
    return { sim, nodes: opp.track.nodes.slice(i, i + 4), edges: opp.track.edges.slice(i, i + 3) };
  }

  it('holds a way that meets traffic going the other way, not one going the same way', () => {
    const { sim, nodes, edges } = withTraffic();
    expect(opposedBy(sim, 'ME', { nodes: [...nodes].reverse(), edges: [...edges].reverse() })).toBe(true);
    expect(opposedBy(sim, 'ME', { nodes, edges })).toBe(false);
  });

  it("doesn't hold for a user that can't reach the stretch before this one is through it (Q, 2026-11-17: only if they could meet)", () => {
    // OPP1 cleared from T7's VA the long way to 31L (5.5 km): the stretch just short of 31L's
    // front hold, the other way, is about 5 km ahead of it and 500 m ahead of ME.
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'OPP1', type: 'A320', at: { kind: 'node', node: 'n9328838863', arrivedVia: 'w1011144695-n9328838863-n9328838870-a' } });
    const parsed = parseTerse('OPP1 taxi 31L via VA L:A R:VA L:B R:J R:Z');
    if (!parsed.ok) throw new Error(parsed.error.message);
    applyCommand(sim, parsed.command);
    const opp = sim.world.aircraft.find((a) => a.callsign === 'OPP1');
    if (!opp?.clearance) throw new Error(`OPP1 has no clearance: ${JSON.stringify(drainEvents(sim))}`);
    const nodes = opp.track.nodes.slice(-3).reverse();
    const edges = opp.track.edges.slice(-2).reverse();
    expect(opposedBy(sim, 'ME', { nodes, edges })).toBe(false);
  });

  it("doesn't hold for the edge the way starts on: the aircraft is already there", () => {
    const { sim, nodes, edges } = withTraffic();
    const [a, b] = [nodes[1], nodes[0]];
    const e = edges[0];
    if (a === undefined || b === undefined || e === undefined) throw new Error('short track');
    expect(opposedBy(sim, 'ME', { nodes: [a, b], edges: [e] })).toBe(false);
  });

  it('re-routing, holds the edge the way starts on too: the aircraft is at its start, not yet on it (crossings 2: 4s-4L seed 3, WJA1662 at B/K)', () => {
    const { sim, nodes, edges } = withTraffic();
    const [a, b] = [nodes[1], nodes[0]];
    const e = edges[0];
    if (a === undefined || b === undefined || e === undefined) throw new Error('short track');
    expect(opposedBy(sim, 'ME', { nodes: [a, b], edges: [e] }, null, { firstEdge: true })).toBe(true);
  });

  it('holds a way across a runway against a user crossing it the other way, beyond the meeting distance (crossings 2: 4s seed 3, ICE688 and JBU362 at F)', () => {
    // TEST: OPP1 cleared south down D across 27 from aK, about 1,010 m from 27's hold: beyond the meeting distance for a
    // way north up D across it. Both could be held at that crossing, and then they meet there.
    const sim = createSim(indexAirport(loadAirport(testAirport)), { seed: 1 });
    addAircraft(sim, { callsign: 'OPP1', type: 'A320', at: { kind: 'node', node: 'aK', arrivedVia: 'aW-aK' } });
    const parsed = parseTerse('OPP1 taxi hardstand via A D B G');
    if (!parsed.ok) throw new Error(parsed.error.message);
    applyCommand(sim, parsed.command);
    const opp = sim.world.aircraft.find((x) => x.callsign === 'OPP1');
    if (!opp?.clearance) throw new Error('OPP1 has no clearance');
    expect((opp.track.nodeAt[opp.track.nodes.indexOf('dHN')] ?? 0) - opp.s).toBeGreaterThan(1000);
    expect(opposedBy(sim, 'ME', { nodes: ['dHS', 'r1D', 'dHN', 'dI'], edges: ['r1D-dHS', 'dHN-r1D', 'dI-dHN'] })).toBe(true);
  });

  it("counts a crossing's whole way, from its hold line, not only the runway's area (crossings 2: 4s seed 3, at F)", () => {
    // KJFK 4s, as in the smoke: OPP1 where ICE688 was, cleared to 31L across 4L on F (its hold n45355718, 1.3 km on).
    // ME's way is JBU362's, off 4R north across 4L on F: it meets OPP1's between that hold line and the area, which most
    // of JFK's hold lines stand short of.
    const sim = createSim(indexAirport(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '4s')), { seed: 1 });
    addAircraft(sim, { callsign: 'OPP1', type: 'A320', at: { kind: 'node', node: 'n2994352435', arrivedVia: 'w1256904562-n9328549521-n2994352435' } });
    const parsed = parseTerse('OPP1 taxi 31L via W R:A L:F R:Z');
    if (!parsed.ok) throw new Error(parsed.error.message);
    applyCommand(sim, parsed.command);
    const opp = sim.world.aircraft.find((x) => x.callsign === 'OPP1');
    if (!opp?.clearance) throw new Error('OPP1 has no clearance');
    expect((opp.track.nodeAt[opp.track.nodes.indexOf('n45355718')] ?? 0) - opp.s).toBeGreaterThan(1000);
    const way = {
      nodes: ['n460010260', 'n460010256', 'n8025529395', 'n45357550', 'n5326590825', 'n45355718', 'n4058789617'],
      edges: ['w5786512-n460010256-n460010260', 'w5786477-n8025529395-n460010256', 'w5786477-n45357550-n8025529395', 'w5786477-n5326590825-n45357550', 'w5786477-n45355718-n5326590825', 'w5786477-n4058789617-n45355718'],
    };
    expect(opposedBy(sim, 'ME', way)).toBe(true);
  });

  it("doesn't hold a way across a runway for a user farther off than a crossing hold could bring it (crossings 2: 4s seed 1, EIN3547 and CPA9068 at F)", () => {
    // KJFK 4s, as in the smoke: OPP1 where CPA9068 was, on its way from T7 to 31L across 4L on F, about 2.2 km from the
    // hold line (n45355718). ME's way is EIN3547's, off 4R north across 4L on F: ME is across long before OPP1 gets there,
    // even if tower holds ME at the crossing for CROSSING_HOLD_S. Held for it, EIN3547 sat on F 10 min and was zapped.
    const sim = createSim(indexAirport(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '4s')), { seed: 1 });
    addAircraft(sim, { callsign: 'OPP1', type: 'A320', at: { kind: 'node', node: 'n45368021', arrivedVia: 'w5786797-n9332675149-n45368021' } });
    const parsed = parseTerse('OPP1 taxi 31L via TA R:A L:F R:Z');
    if (!parsed.ok) throw new Error(parsed.error.message);
    applyCommand(sim, parsed.command);
    const opp = sim.world.aircraft.find((x) => x.callsign === 'OPP1');
    if (!opp?.clearance) throw new Error('OPP1 has no clearance');
    expect((opp.track.nodeAt[opp.track.nodes.indexOf('n45355718')] ?? 0) - opp.s).toBeGreaterThan(2100);
    const way = {
      nodes: ['n460010260', 'n460010256', 'n8025529395', 'n45357550', 'n5326590825', 'n45355718', 'n4058789617'],
      edges: ['w5786512-n460010256-n460010260', 'w5786477-n8025529395-n460010256', 'w5786477-n45357550-n8025529395', 'w5786477-n5326590825-n45357550', 'w5786477-n45355718-n5326590825', 'w5786477-n4058789617-n45355718'],
    };
    expect(opposedBy(sim, 'ME', way)).toBe(false);
  });

  it('holds a way through an aircraft standing with no clearance, either way', () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'IDL1', type: 'A320', at: { kind: 'node', node: 'n46547996', arrivedVia: 'w162541297-n46547996-n45355700' } });
    const edge = KJFK.edges.get('w162541297-n46547996-n45355700');
    const before = KJFK.edges.get('w586977161-n45355700-n45357551');
    if (!edge || !before) throw new Error('no Z edges');
    // Up Z from F/Y to G/Z, through IDL1's body; and back down.
    expect(opposedBy(sim, 'ME', { nodes: ['n45357551', 'n45355700', 'n46547996'], edges: [before.id, edge.id] })).toBe(true);
    expect(opposedBy(sim, 'ME', { nodes: ['n4057398125', 'n46547996', 'n45355700'], edges: ['w162541297-n4057398125-n46547996', edge.id] })).toBe(true);
  });

  it("holds a way up Q while B beside it is taken south past B/Q: the flows' alongside pair (1.14, C3 seed 1 at B/Q)", () => {
    // ITY5985 at B/N off N, cleared south on B through B/Q (n45345623). A way up Q from A/MB/Q
    // (n1743999301) to B/Q shares no edge with it, but B and Q run 5-34 m apart there: waiting on
    // Q for ITY, a wing is over B's lane (traffic.test.ts, "a waiter beside a narrow wedge").
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'ITY5985', type: 'A333', at: { kind: 'node', node: 'n45350009', arrivedVia: 'w162499979-n45350009-n2994352436' } });
    const parsed = parseTerse('ITY5985 taxi 31L via L:B R:J R:Z');
    if (!parsed.ok) throw new Error(parsed.error.message);
    applyCommand(sim, parsed.command);
    const upQ = { nodes: ['n4057465074', 'n1743999301', 'n45345623'], edges: ['w1356437397-n4057465074-n1743999301', 'w5786123-n1743999301-n45345623'] };
    expect(opposedBy(sim, 'ME', upQ)).toBe(false);
    expect(opposedBy(sim, 'ME', upQ, RULES)).toBe(true);
  });
});

describe("a short first line overflows (runway-configs 3.6, Q: 4s-31L's K4 line, then KD, then KE)", () => {
  // Landing 4R, departing 31L only, from 4s-31L's three lines, so every departure is 31L's.
  const config = kjfkOverrides.configurations.add.find((c) => c.id === '4s-31L');
  const [r4R, , r31L] = config?.runways ?? [];
  if (!config || !r4R || !r31L) throw new Error("4s-31L has 4R, 4L and 31L");
  const ONLY_31L = indexAirport(withConfiguration(loadAirport(kjfkBase, { ...kjfkOverrides, configurations: { add: [{ ...config, id: 'only-31L', runways: [r4R, r31L] }] } }), 'only-31L'));
  const k4 = ONLY_31L.airport.departureLines.find((l) => l.id === 'line31L-K4');
  if (!k4) throw new Error('no K4 line');
  const k4LengthM = k4.edges.reduce((sum, id) => {
    const edge = ONLY_31L.edges.get(id);
    if (!edge) throw new Error(`no edge ${id}`);
    return sum + edgeLength(ONLY_31L, edge);
  }, 0);

  it("B77Ws from T4 and T1 at once: K4's line never holds more than fit nose to tail, and the rest go to KD and KE", () => {
    const sim = createSim(ONLY_31L, { seed: 1 });
    // Every fourth stand a B77W can leave: two B77Ws side by side (g632238190 and 191) block each other's push.
    const gates = ONLY_31L.airport.gates
      .filter((g) => g.terminal === 'T4' || g.terminal === 'T1')
      .filter((g) => {
        const plans = departurePlansFor(sim, g.id, 'B77W');
        return !('unable' in plans) && plans.length > 0;
      })
      .filter((_, i) => i % 4 === 0)
      .slice(0, 6)
      .map((g) => g.id);
    expect(gates).toHaveLength(6);
    gates.forEach((gate, i) => addAircraft(sim, { callsign: `BAW${i + 1}`, type: 'B77W', at: { kind: 'gate', gate } }));
    const bot = createBot(sim, { flows: flowRules(ONLY_31L, KJFK_FLOWS, configuredExits(ONLY_31L)) });
    const lineOf = new Map<string, string>();
    let off = 0;
    for (let t = 0; t < 45 * 600 && off < 6; t++) {
      step(sim, 1);
      const events = drainEvents(sim);
      off += events.filter((e) => e.type === 'took-off').length;
      bot.step(events);
      const onK4 = sim.world.aircraft.filter((a) => !a.airborne && a.clearance?.path.destination.kind === 'runway' && a.clearance.path.destination.departureLine === 'line31L-K4');
      for (const a of sim.world.aircraft) {
        const d = a.clearance?.path.destination;
        if (d?.kind === 'runway' && d.departureLine) lineOf.set(a.callsign, d.departureLine);
      }
      const nose2tail = onK4.reduce((sum, a) => sum + a.lengthM, 0) + SPACING_M * (onK4.length - 1);
      if (onK4.length > 1) expect(nose2tail, `tick ${t}: ${onK4.map((a) => a.callsign).join(', ')}`).toBeLessThanOrEqual(k4LengthM);
    }
    console.info('lines:', [...lineOf].map(([cs, l]) => `${cs} ${l}`).join(', '), '| bot said:', bot.said.join(' | '));
    expect(off).toBe(6);
    expect(new Set(lineOf.values())).toEqual(new Set(['line31L-K4', 'line31L-KD', 'line31L-KE']));
  });
});
