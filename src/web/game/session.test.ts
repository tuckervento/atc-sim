import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import klgaBase from '../../../data/airports/KLGA.json' with { type: 'json' };
import klgaOverrides from '../../../data/airports/KLGA.overrides.json' with { type: 'json' };
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { withConfiguration } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import type { LogLine } from './event-log.ts';
import type { ErrorRate } from './params.ts';
import { reportSoFar, sessionReport } from './report.ts';
import { addAircraft, drainEvents, step, TICK_S, type SimEvent } from '../../sim/sim.ts';
import { achievedRate } from './clock.ts';
import { advance, ALERT_S, callTug, createSession, drawnAircraft, endByPlayer, rateOf, requestCrossing, sessionOutcome, startupLines, submit, toggleAuto, type Session, type SessionRadio } from './session.ts';

const TEST = loadAirport(testAirport);

/** Runs `simSeconds` of sim time in 4× frames of 0.2 s (8 ticks each), collecting the log lines. */
function run(session: Session, simSeconds: number): LogLine[] {
  session.controls.speed = 4;
  const lines: LogLine[] = [];
  for (let t = 0; t < simSeconds; t += 0.8) lines.push(...advance(session, 0.2));
  return lines;
}

describe('a session', () => {
  it("runs the airport's traffic in real time: on TEST, departures push back and check in, and arrivals call clear of the runway", () => {
    const session = createSession(TEST, { seed: 1 });
    const lines = run(session, 8 * 60);
    expect(lines.some((l) => l.kind === 'pilot' && / taxiing on /.test(l.text))).toBe(true);
    expect(lines.some((l) => l.kind === 'pilot' && / clear of (27|36)/.test(l.text))).toBe(true);
  });

  it('runs KJFK on the 31s: departures check in, arrivals call clear of 31L or 31R; the same seed gives the same session', () => {
    const kjfk = loadAirport(kjfkBase, kjfkOverrides);
    const texts = (seed: number) => run(createSession(kjfk, { seed }), 10 * 60).map((l) => l.text);
    const one = texts(1);
    expect(one.filter((t) => / taxiing on /.test(t)).length).toBeGreaterThanOrEqual(2);
    expect(one.some((t) => / clear of 31[LR]/.test(t))).toBe(true);
    expect(texts(1)).toEqual(one);
    expect(texts(2)).not.toEqual(one);
    // Every KJFK terminal has a type that can push back since the ramp rework (swings into neighbouring stands).
    expect(startupLines(createSession(kjfk, { seed: 1 })).map((l) => l.text)).toEqual([]);
  }, 30_000);

  it('runs KJFK on the 4s (3A.14): tower is in the 4s; departures check in; arrivals land 4R and call clear of it, never of 31L or 31R', () => {
    const session = createSession(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '4s'), { seed: 1 });
    expect(session.sim.tower.configuration?.id).toBe('4s');
    expect(startupLines(session).map((l) => l.text)).toEqual([]);
    const texts = run(session, 10 * 60).map((l) => l.text);
    expect(texts.filter((t) => / taxiing on /.test(t)).length).toBeGreaterThanOrEqual(2);
    expect(texts.some((t) => / clear of 4R/.test(t))).toBe(true);
    expect(texts.some((t) => / clear of 31[LR]/.test(t))).toBe(false);
  }, 30_000);

  it("runs KJFK on 22L-22R (runway-configs 3.1): arrivals land 22L and call clear of it; a departure crosses 13L/31R, not in use, on the player's clearance alone and takes off from 22R; an arrival crosses 22R, in use, when approved (crossings 3)", () => {
    const session = createSession(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '22L-22R'), { seed: 1 });
    expect(session.sim.tower.configuration?.id).toBe('22L-22R');
    expect(startupLines(session).map((l) => l.text)).toEqual([]);
    const texts = run(session, 10 * 60).map((l) => l.text);
    expect(texts.filter((t) => / taxiing on /.test(t)).length).toBeGreaterThanOrEqual(2);
    expect(texts.some((t) => / clear of 22L/.test(t))).toBe(true);
    expect(texts.some((t) => / clear of (31[LR]|4R)/.test(t))).toBe(false);
    // A T5 departure at DA, along DB and C to E's line; its way crosses 13L/31R, not in use here.
    const lane = session.sim.index.airport.edges.find((e) => e.kind === 'rampLane' && (e.from === 'n45368785' || e.to === 'n45368785'));
    if (!lane) throw new Error('no ramp lane at DA');
    addAircraft(session.sim, { callsign: 'DAL1', type: 'A320', role: 'departure', terminal: 'T5', at: { kind: 'node', node: 'n45368785', arrivedVia: lane.id } });
    drainEvents(session.sim);
    expect(submit(session, 'DAL1 taxi 22R via DA R:A L:DB R:C L:E, monitor tower').ok).toBe(true);
    const until = (type: SimEvent['type'], seconds: number): SimEvent[] => {
      const seen: SimEvent[] = [];
      for (let i = 0; i < seconds * 10; i++) {
        step(session.sim, 1);
        const events = drainEvents(session.sim).filter((e) => e.callsign === 'DAL1');
        seen.push(...events);
        if (events.some((e) => e.type === type)) return seen;
      }
      throw new Error(`DAL1: no ${type} in ${seconds} s (${seen.map((e) => e.type).join(', ')})`);
    };
    // Not tower's (crossings 3): R gets tower's unable, and the player's cross is all it needs.
    expect(until('holding-short', 300).at(-1)).toMatchObject({ runways: ['13L/31R'] });
    requestCrossing(session, 'DAL1');
    expect(until('crossing-unable', 120).at(-1)).toMatchObject({ reason: "runway 13L isn't in use: no approval needed" });
    expect(submit(session, 'DAL1 cross 31R').ok).toBe(true);
    const out = until('took-off', 900);
    expect(out.filter((e) => e.type === 'unauthorized-crossing')).toEqual([]);
    expect(out.find((e) => e.type === 'took-off')).toMatchObject({ runwayEnd: '22R' });
    // An arrival off 22L on H, short of 22R (in use) on its way to T1, as the bot's arrivals go: R, tower's approval, the cross.
    addAircraft(session.sim, { callsign: 'DAL9', type: 'A320', role: 'arrival', terminal: 'T1', at: { kind: 'node', node: 'n45361442', arrivedVia: 'w5786464-n45361442-n4057398125' } });
    drainEvents(session.sim);
    expect(submit(session, 'DAL9 taxi ramp T1 via H L:A R:M').ok).toBe(true);
    const across: SimEvent[] = [];
    for (let i = 0; i < 10 * 600 && !across.some((e) => e.type === 'crossed-runway'); i++) {
      step(session.sim, 1);
      const events = drainEvents(session.sim).filter((e) => e.callsign === 'DAL9');
      across.push(...events);
      if (events.some((e) => e.type === 'holding-short')) requestCrossing(session, 'DAL9');
      if (events.some((e) => e.type === 'crossing-approved')) expect(submit(session, 'DAL9 cross 22R').ok).toBe(true);
    }
    expect(across.filter((e) => e.type === 'crossing-approved')).toEqual([expect.objectContaining({ runways: ['4L/22R'], holdShort: 'h8025526867' })]);
    expect(across.filter((e) => e.type === 'crossed-runway')).toEqual([expect.objectContaining({ runway: '4L/22R' })]);
    expect(across.filter((e) => e.type === 'unauthorized-crossing')).toEqual([]);
  }, 60_000);

  it('runs KJFK on the 13s (runway-configs 3.3): arrivals land 13L and call clear; a departure from the NA ramp exit taxis via N P to 13R and takes off', () => {
    const session = createSession(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '13s'), { seed: 1 });
    expect(session.sim.tower.configuration?.id).toBe('13s');
    expect(startupLines(session).map((l) => l.text)).toEqual([]);
    const texts = run(session, 15 * 60).map((l) => l.text);
    expect(texts.some((t) => / clear of 13L/.test(t))).toBe(true);
    expect(texts.some((t) => / clear of (31[LR]|22[LR]|4[LR])/.test(t))).toBe(false);
    const na = session.sim.index.airport.rampHandoffs.find((h) => h.name === 'NA');
    const lane = session.sim.index.airport.edges.find((e) => e.kind === 'rampLane' && (e.from === na?.node || e.to === na?.node));
    if (!na || !lane) throw new Error('no NA ramp exit with its lane');
    addAircraft(session.sim, { callsign: 'DAL1', type: 'A320', role: 'departure', terminal: 'T1', at: { kind: 'node', node: na.node, arrivedVia: lane.id } });
    drainEvents(session.sim);
    expect(submit(session, 'DAL1 taxi 13R via N P, monitor tower').ok).toBe(true);
    const seen: SimEvent[] = [];
    for (let i = 0; i < 15 * 600 && !seen.some((e) => e.type === 'took-off'); i++) {
      step(session.sim, 1);
      seen.push(...drainEvents(session.sim).filter((e) => e.callsign === 'DAL1'));
    }
    expect(seen.filter((e) => e.type === 'unauthorized-crossing' || e.type === 'holding-short')).toEqual([]);
    expect(seen.filter((e) => e.type === 'took-off').map((e) => (e.type === 'took-off' ? e.runwayEnd : ''))).toEqual(['13R']);
  }, 90_000);

  it("runs KJFK on 4s-31L (runway-configs 3.6): arrivals land 4R and 4L and call clear; from T4's KG a departure to 4L and from T1's NA one to 31L's K4 line each cross 31L at K when approved and take off", () => {
    const session = createSession(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '4s-31L'), { seed: 1 });
    expect(session.sim.tower.configuration?.id).toBe('4s-31L');
    expect(startupLines(session).map((l) => l.text)).toEqual([]);
    const texts = run(session, 15 * 60).map((l) => l.text);
    expect(texts.some((t) => / clear of 4R/.test(t))).toBe(true);
    expect(texts.some((t) => / clear of 4L/.test(t))).toBe(true);
    expect(texts.some((t) => / clear of (31[LR]|22[LR]|13[LR])/.test(t))).toBe(false);
    const ramp = (name: string) => {
      const h = session.sim.index.airport.rampHandoffs.find((x) => x.name === name);
      const lane = session.sim.index.airport.edges.find((e) => e.kind === 'rampLane' && (e.from === h?.node || e.to === h?.node));
      if (!h || !lane) throw new Error(`no ${name} ramp exit with its lane`);
      return { kind: 'node', node: h.node, arrivedVia: lane.id } as const;
    };
    addAircraft(session.sim, { callsign: 'DAL1', type: 'A320', role: 'departure', terminal: 'T4', at: ramp('KG') });
    addAircraft(session.sim, { callsign: 'DAL2', type: 'A320', role: 'departure', terminal: 'T1', at: ramp('NA') });
    drainEvents(session.sim);
    expect(submit(session, 'DAL1 taxi 4L via KG L:B R:K K1, monitor tower').ok).toBe(true);
    expect(submit(session, 'DAL2 taxi 31L via N L:B R:K R:K4 R:KE, monitor tower').ok).toBe(true);
    const seen: SimEvent[] = [];
    for (let i = 0; i < 20 * 600 && seen.filter((e) => e.type === 'took-off').length < 2; i++) {
      step(session.sim, 1);
      const events = drainEvents(session.sim).filter((e) => e.callsign === 'DAL1' || e.callsign === 'DAL2');
      seen.push(...events);
      for (const e of events) {
        if (e.type === 'holding-short') requestCrossing(session, e.callsign);
        if (e.type === 'crossing-approved') expect(submit(session, `${e.callsign} cross 31L`).ok).toBe(true);
      }
    }
    const holds = (cs: string) => seen.filter((e) => e.type === 'holding-short' && e.callsign === cs).map((e) => (e.type === 'holding-short' ? e.holdShort : ''));
    expect([holds('DAL1'), holds('DAL2')]).toEqual([['h45352539'], ['h45352539']]);
    expect(seen.filter((e) => e.type === 'unauthorized-crossing')).toEqual([]);
    expect(seen.filter((e) => e.type === 'took-off').map((e) => (e.type === 'took-off' ? `${e.callsign} ${e.runwayEnd}` : '')).sort()).toEqual(['DAL1 4L', 'DAL2 31L']);
  }, 120_000);

  it("runs KJFK on 4s-4L (runway-configs 3.5): arrivals land 4R and 4L and call clear; a departure from T4 at KG taxis via B and K, crosses 13R/31L (not in use) on the player's clearance alone and takes off from 4L", () => {
    const session = createSession(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '4s-4L'), { seed: 1 });
    expect(session.sim.tower.configuration?.id).toBe('4s-4L');
    expect(startupLines(session).map((l) => l.text)).toEqual([]);
    const texts = run(session, 15 * 60).map((l) => l.text);
    expect(texts.some((t) => / clear of 4R/.test(t))).toBe(true);
    expect(texts.some((t) => / clear of 4L/.test(t))).toBe(true);
    expect(texts.some((t) => / clear of (31[LR]|22[LR]|13[LR])/.test(t))).toBe(false);
    const lane = session.sim.index.airport.edges.find((e) => e.kind === 'rampLane' && (e.from === 'n9316949013' || e.to === 'n9316949013'));
    if (!lane) throw new Error('no ramp lane at KG');
    addAircraft(session.sim, { callsign: 'DAL1', type: 'A320', role: 'departure', terminal: 'T4', at: { kind: 'node', node: 'n9316949013', arrivedVia: lane.id } });
    drainEvents(session.sim);
    expect(submit(session, 'DAL1 taxi 4L via KG L:B R:K K1, monitor tower').ok).toBe(true);
    // K's way to 4L's line crosses 13R/31L, not in use here: it stops, and the player's cross is all it needs (crossings 3).
    const seen: SimEvent[] = [];
    for (let i = 0; i < 15 * 600 && !seen.some((e) => e.type === 'took-off'); i++) {
      step(session.sim, 1);
      const events = drainEvents(session.sim).filter((e) => e.callsign === 'DAL1');
      seen.push(...events);
      if (events.some((e) => e.type === 'holding-short')) expect(submit(session, 'DAL1 cross 31L').ok).toBe(true);
    }
    expect(seen.filter((e) => e.type.startsWith('crossing-'))).toEqual([]);
    expect(seen.filter((e) => e.type === 'holding-short').map((e) => (e.type === 'holding-short' ? e.runways : []))).toEqual([['13R/31L']]);
    expect(seen.filter((e) => e.type === 'unauthorized-crossing')).toEqual([]);
    expect(seen.filter((e) => e.type === 'took-off').map((e) => (e.type === 'took-off' ? e.runwayEnd : ''))).toEqual(['4L']);
  }, 90_000);

  it('runs KJFK on 13L-22L (runway-configs 3.4): arrivals land 13L and 22L and call clear; a departure from the NA ramp exit taxis via N P to 13R and takes off', () => {
    const session = createSession(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '13L-22L'), { seed: 1 });
    expect(session.sim.tower.configuration?.id).toBe('13L-22L');
    expect(startupLines(session).map((l) => l.text)).toEqual([]);
    const texts = run(session, 15 * 60).map((l) => l.text);
    expect(texts.some((t) => / clear of 13L/.test(t))).toBe(true);
    expect(texts.some((t) => / clear of 22L/.test(t))).toBe(true);
    expect(texts.some((t) => / clear of (31[LR]|22R|4[LR]|13R)/.test(t))).toBe(false);
    const na = session.sim.index.airport.rampHandoffs.find((h) => h.name === 'NA');
    const lane = session.sim.index.airport.edges.find((e) => e.kind === 'rampLane' && (e.from === na?.node || e.to === na?.node));
    if (!na || !lane) throw new Error('no NA ramp exit with its lane');
    addAircraft(session.sim, { callsign: 'DAL1', type: 'A320', role: 'departure', terminal: 'T1', at: { kind: 'node', node: na.node, arrivedVia: lane.id } });
    drainEvents(session.sim);
    expect(submit(session, 'DAL1 taxi 13R via N P, monitor tower').ok).toBe(true);
    const seen: SimEvent[] = [];
    for (let i = 0; i < 15 * 600 && !seen.some((e) => e.type === 'took-off'); i++) {
      step(session.sim, 1);
      seen.push(...drainEvents(session.sim).filter((e) => e.callsign === 'DAL1'));
    }
    expect(seen.filter((e) => e.type === 'unauthorized-crossing' || e.type === 'holding-short')).toEqual([]);
    expect(seen.filter((e) => e.type === 'took-off').map((e) => (e.type === 'took-off' ? e.runwayEnd : ''))).toEqual(['13R']);
  }, 90_000);

  it("runs KJFK on the 22s (runway-configs 3.2): arrivals land 22L and 22R and call clear; departures take off from 22R and from 31L at K, the one to 22R across 13L/31R (not in use) on the player's clearance alone", () => {
    const session = createSession(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '22s'), { seed: 1 });
    expect(session.sim.tower.configuration?.id).toBe('22s');
    expect(startupLines(session).map((l) => l.text)).toEqual([]);
    const texts = run(session, 15 * 60).map((l) => l.text);
    expect(texts.some((t) => / clear of 22L/.test(t))).toBe(true);
    expect(texts.some((t) => / clear of 22R/.test(t))).toBe(true);
    expect(texts.some((t) => / clear of (31[LR]|4R)/.test(t))).toBe(false);
    const lane = (node: string) => {
      const edge = session.sim.index.airport.edges.find((e) => e.kind === 'rampLane' && (e.from === node || e.to === node));
      if (!edge) throw new Error(`no ramp lane at ${node}`);
      return edge.id;
    };
    // DAL1 from T5's DA to 22R across 13L/31R (not in use: the player's cross alone, crossings 3); DAL2 from T4's KG to 31L at K.
    addAircraft(session.sim, { callsign: 'DAL1', type: 'A320', role: 'departure', terminal: 'T5', at: { kind: 'node', node: 'n45368785', arrivedVia: lane('n45368785') } });
    addAircraft(session.sim, { callsign: 'DAL2', type: 'A320', role: 'departure', terminal: 'T4', at: { kind: 'node', node: 'n9316949013', arrivedVia: lane('n9316949013') } });
    drainEvents(session.sim);
    expect(submit(session, 'DAL1 taxi 22R via DA R:A L:DB R:C L:E, monitor tower').ok).toBe(true);
    expect(submit(session, 'DAL2 taxi 31L via KG L:A J, monitor tower').ok).toBe(true);
    const seen: SimEvent[] = [];
    for (let i = 0; i < 15 * 600 && seen.filter((e) => e.type === 'took-off').length < 2; i++) {
      step(session.sim, 1);
      const events = drainEvents(session.sim).filter((e) => e.callsign === 'DAL1' || e.callsign === 'DAL2');
      seen.push(...events);
      if (events.some((e) => e.type === 'holding-short' && e.callsign === 'DAL1' && e.runways.includes('13L/31R'))) expect(submit(session, 'DAL1 cross 31R').ok).toBe(true);
    }
    expect(seen.filter((e) => e.type.startsWith('crossing-'))).toEqual([]);
    expect(seen.filter((e) => e.type === 'unauthorized-crossing')).toEqual([]);
    expect(seen.filter((e) => e.type === 'took-off').map((e) => (e.type === 'took-off' ? [e.callsign, e.runwayEnd] : [])).sort()).toEqual([['DAL1', '22R'], ['DAL2', '31L']]);
  }, 90_000);

  it("tells the player at the start which terminals have no traffic, and why (TEST's T2: its widebodies can't push back there)", () => {
    expect(startupLines(createSession(TEST, { seed: 1 }))).toEqual([
      { tick: 0, time: '0:00', kind: 'info', callsign: null, text: 'No traffic at T2: none of its airlines’ types can push back from a gate there' },
    ]);
  });

  it("plays the configuration chosen at setup (3A.4): TEST's east has no traffic in its data, so none, said so; tower is in east, so 27 takes no arrivals; the error rate is kept", () => {
    const session = createSession(withConfiguration(TEST, 'east'), { seed: 1, errors: 'high' });
    expect(session.traffic.live).toBe(false);
    expect(startupLines(session).map((l) => l.text)).toEqual(['No live traffic at TEST: the map only. Its data gives configuration east no peak traffic.']);
    expect(session.sim.tower.configuration?.id).toBe('east');
    expect(() => addAircraft(session.sim, { callsign: 'FIN2', type: 'A320', role: 'arrival', at: { kind: 'final', runwayEnd: '27', distanceM: 3000 } })).toThrow(/doesn't take arrivals/);
    expect(session.errors).toBe('high');
    expect(createSession(TEST, { seed: 1 }).errors).toBe('off');
  });

  it("opens at 0:00 where no call can come (no live traffic): at the first call is only for sessions with traffic (3A.4; it threw since P.8)", () => {
    for (const airport of [loadAirport(klgaBase, klgaOverrides), withConfiguration(TEST, 'east')]) {
      const session = createSession(airport, { seed: 1, startAtFirstCall: true });
      expect(session.sim.world.tick).toBe(0);
      expect(session.openingLines).toEqual([]);
      expect(startupLines(session).map((l) => l.text)).toEqual([expect.stringMatching(/^No live traffic at /)]);
    }
  });

  it("knows when it opened (3A.5): at the first call, or at 0:00", () => {
    const kjfk = loadAirport(kjfkBase, kjfkOverrides);
    const opened = createSession(kjfk, { seed: 5, startAtFirstCall: true });
    expect(opened.openedTick).toBe(opened.sim.world.tick);
    expect(opened.openedTick).toBeGreaterThan(0);
    expect(createSession(TEST, { seed: 1 }).openedTick).toBe(0);
  }, 30_000);

  it('ends when the player ends it (3A.5): the clock stops for good, and the outcome says so', () => {
    const session = createSession(TEST, { seed: 1 });
    run(session, 60);
    expect(sessionOutcome(session)).toBeNull();
    const tick = session.sim.world.tick;
    endByPlayer(session);
    expect(sessionOutcome(session)).toEqual({ by: 'player', tick });
    session.controls.paused = false;
    run(session, 60);
    expect(session.sim.world.tick).toBe(tick);
  });

  it("ends when the sim ends it (a collision): the outcome carries the banner's text", () => {
    const session = createSession(TEST, { seed: 1 });
    addAircraft(session.sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' } });
    addAircraft(session.sim, { callsign: 'DAL2', type: 'A320', at: { kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' } });
    run(session, 1);
    const outcome = sessionOutcome(session);
    expect(outcome).toMatchObject({ by: 'collision', text: { title: expect.stringMatching(/collision/) } });
  });

  it('runs no traffic at an airport without live traffic (KLGA), and says so', () => {
    const session = createSession(loadAirport(klgaBase, klgaOverrides), { seed: 1 });
    expect(startupLines(session).map((l) => l.text)).toEqual(['No live traffic at KLGA: the map only. Its data gives configuration 22-13 no peak traffic.']);
    run(session, 120);
    expect(drawnAircraft(session)).toEqual([]);
  });

  it('stops time when paused: no ticks, and the aircraft are drawn where they were', () => {
    const session = createSession(TEST, { seed: 1 });
    run(session, 120);
    session.controls.paused = true;
    const [tick, drawn] = [session.sim.world.tick, drawnAircraft(session)];
    for (let i = 0; i < 100; i++) advance(session, 0.2);
    expect(session.sim.world.tick).toBe(tick);
    expect(drawnAircraft(session)).toEqual(drawn);
  });

  it('counts the real time played, without pauses, for the report (playtest-2026-12-20 6): at 8×, 10 s, a 30 s pause and 5 s more are 2:00 of the game in 0:15; nothing more once it has ended, by the player or a collision', () => {
    const played = (session: Session) => sessionReport(session)?.rows.find((r) => r.label === 'Played');
    /** `realS` real seconds of 1/16 s frames: 5 ticks each at 8×. */
    const frames = (session: Session, realS: number) => {
      for (let i = 0; i < realS * 16; i++) advance(session, 1 / 16);
    };
    const session = createSession(TEST, { seed: 1 });
    session.controls.speed = 8;
    frames(session, 10);
    session.controls.paused = true;
    frames(session, 30);
    session.controls.paused = false;
    frames(session, 5);
    endByPlayer(session);
    expect(played(session)).toEqual({ label: 'Played', value: '2:00 (0:15 real time)' });
    session.controls.paused = false;
    frames(session, 5);
    expect(played(session)).toEqual({ label: 'Played', value: '2:00 (0:15 real time)' });

    const collided = createSession(TEST, { seed: 1 });
    for (const callsign of ['DAL1', 'DAL2']) addAircraft(collided.sim, { callsign, type: 'A320', at: { kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' } });
    frames(collided, 1);
    expect(sessionOutcome(collided)?.by).toBe('collision');
    const atEnd = played(collided);
    frames(collided, 5);
    expect(played(collided)).toEqual(atEnd);
  });

  it("counts every flight that called ground for the report's delay per flight (playtest-2026-12-20 6), each once, and still after it has left the frequency", () => {
    const calls: string[] = [];
    const radio: SessionRadio = {
      transmission: () => {},
      events: (events) => void calls.push(...events.flatMap((e) => ((e.type === 'check-in' || e.type === 'clear-of-runway') && e.callsign !== null ? [e.callsign] : []))),
      notUnderstood: () => {},
      onAir: () => {},
    };
    const session = createSession(TEST, { seed: 1, radio });
    addAircraft(session.sim, { callsign: 'AAL1', type: 'A320', terminal: 'T2', at: { kind: 'final', runwayEnd: '27', distanceM: 3000 } });
    const onGround = () => session.calledAt.has('AAL1');
    const until = (done: () => boolean) => {
      for (let i = 0; i < 20_000 && !done(); i++) advance(session, TICK_S);
      expect(done()).toBe(true);
    };
    until(onGround);
    expect(submit(session, 'AAL1 taxi ramp T2 via A, monitor ramp').ok).toBe(true);
    until(() => !onGround());
    // And one of the airport's own, still on it.
    until(() => calls.length > 1);
    expect(calls).toContain('AAL1');
    endByPlayer(session);
    const row = sessionReport(session)?.rows.find((r) => r.label === 'ATC delay per flight');
    expect(row).toMatchObject({ value: expect.stringMatching(new RegExp(`^\\d+\\.\\d min \\(${new Set(calls).size} flights\\)$`)) });
  });

  it("reports a paused session so far with the end report's figures at the same tick (playtest-2026-12-20 7)", () => {
    const session = createSession(TEST, { seed: 1, errors: 'low' });
    // Nobody answers the calls: delays build up.
    run(session, 12 * 60);
    session.controls.paused = true;
    for (let i = 0; i < 50; i++) advance(session, 0.2);
    const soFar = reportSoFar(session);
    expect(soFar?.title).toMatch(/^So far, at 12:0\d$/);
    expect(sessionReport(session)).toBeNull();
    endByPlayer(session);
    expect(soFar?.rows).toEqual(sessionReport(session)?.rows);
    // Figures to compare, not a blank report's.
    const value = (label: string) => soFar?.rows.map((r) => (r.label === label && 'value' in r ? r.value : '')).join('');
    expect(value('Played')).toMatch(/^12:0\d \(3:00 real time\)$/);
    expect(value('ATC delay')).toMatch(/^[1-9]\d* min \(waiting for you/);
    expect(value('ATC delay per flight')).toMatch(/flights\)$/);
  });

  it('a tug called while paused is in the report so far, as it is in the end report; there is no report so far once the session is over (playtest-2026-12-20 7)', () => {
    const session = createSession(TEST, { seed: 1 });
    // Stopped on A with a junction behind it, so a tug can take it.
    addAircraft(session.sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aTC', arrivedVia: 'aC-aTC' } });
    expect(submit(session, 'DAL4 taxi 27 via A').ok).toBe(true);
    run(session, 15);
    expect(submit(session, 'DAL4 hold').ok).toBe(true);
    run(session, 15);
    session.controls.paused = true;
    const tows = () => reportSoFar(session)?.rows.find((r) => r.label === 'Tows');
    expect(tows()).toEqual({ label: 'Tows', value: '0' });
    callTug(session, 'DAL4');
    expect(tows()).toMatchObject({ value: '1', details: [expect.stringContaining('DAL4')] });
    const soFar = reportSoFar(session);
    endByPlayer(session);
    expect(reportSoFar(session)).toBeNull();
    expect(sessionReport(session)?.rows).toEqual(soFar?.rows);
  });

  it('takes one picture of the aircraft in a one-tick frame: the last frame\'s "after" is this one\'s "before" (review-fixes 1.6)', () => {
    const session = createSession(TEST, { seed: 1 });
    run(session, 120);
    session.controls.speed = 1;
    const after = session.current;
    advance(session, TICK_S);
    expect(session.previous).toBe(after);
    expect(session.current).not.toBe(after);
    // Two ticks: the state between them, which no frame has seen.
    const last = session.current;
    advance(session, 2 * TICK_S);
    expect(session.previous).not.toBe(last);
    expect(session.previous).not.toBe(session.current);
  });

  it('counts what may have changed the sim (review-fixes 1.6): a frame with ticks and a command, paused or not; not a paused frame', () => {
    const session = createSession(TEST, { seed: 1 });
    run(session, 120);
    const before = session.changes;
    advance(session, 0.2);
    expect(session.changes).toBeGreaterThan(before);
    session.controls.paused = true;
    const paused = session.changes;
    advance(session, 0.2);
    expect(session.changes).toBe(paused);
    submit(session, 'DAL4 hold');
    expect(session.changes).toBeGreaterThan(paused);
    const commanded = session.changes;
    // Not a command at all: nothing applied.
    expect(submit(session, 'DAL4 gibberish').ok).toBe(false);
    expect(session.changes).toBe(commanded);
  });

  it("labels each aircraft with where it's going: an arrival its terminal, a departure the departure runway", () => {
    const session = createSession(TEST, { seed: 1 });
    run(session, 4 * 60);
    const drawn = drawnAircraft(session);
    const roles = new Set(drawn.map((a) => a.role));
    expect(roles).toEqual(new Set(['arrival', 'departure']));
    for (const a of drawn) expect(a.destination).toBe(a.role === 'arrival' ? 'T1' : '27');
  });

  it("draws one that can't go yet as delayed (3B.6): here, a release it's early for", () => {
    const session = createSession(TEST, { seed: 1 });
    // Until a departure has called ground.
    const ground = () => session.sim.world.aircraft.find((a) => a.role === 'departure' && a.controller === 'ground');
    for (let i = 0; i < 600 && !ground(); i++) run(session, 1);
    const out = ground();
    if (!out) throw new Error('no departure out');
    const role = () => drawnAircraft(session).find((a) => a.callsign === out.callsign)?.role;
    expect(role()).toBe('departure');
    out.release = { tick: session.sim.world.tick + 30 * 600 };
    run(session, 2);
    expect(role()).toBe('delayed');
  });

  it('rings an aircraft in red on the map for ALERT_S after it crosses a runway without approval (3B.9)', () => {
    const session = createSession(TEST, { seed: 1 });
    run(session, 60);
    const [ac] = session.sim.world.aircraft;
    if (!ac) throw new Error('no aircraft');
    const alert = () => drawnAircraft(session).find((a) => a.callsign === ac.callsign)?.alert ?? false;
    expect(alert()).toBe(false);
    // As rules.ts records one.
    session.sim.world.rules.unauthorizedCrossings.push({ tick: session.sim.world.tick, callsign: ac.callsign, holdShort: 'hA9', runways: ['9/27'] });
    // The map's aircraft are taken as time advances.
    run(session, 1);
    expect(alert()).toBe(true);
    run(session, ALERT_S);
    expect(alert()).toBe(false);
  });

  it("submits typed terse syntax: a parse error comes back with parseTerse's message and offset, and nothing is applied", () => {
    const session = createSession(TEST, { seed: 1 });
    const result = submit(session, 'DAL4 cross KE');
    expect(result).toEqual({ ok: false, error: { message: "expected runway after 'cross', got 'KE'", offset: 11 } });
    expect(drainEvents(session.sim)).toEqual([]);
  });

  it("requests a crossing for an aircraft (the R key), and tower's reply comes after its beat", () => {
    const session = createSession(TEST, { seed: 1 });
    let checkIn: LogLine | undefined;
    while (!checkIn && session.sim.world.tick < 10 * 60 * 10) checkIn = run(session, 0.8).find((l) => / taxiing on /.test(l.text));
    const callsign = checkIn?.callsign ?? '';
    expect(callsign).not.toBe('');
    const asked = requestCrossing(session, callsign);
    expect(asked.map((l) => [l.kind, l.text])).toEqual([['player', `${callsign} request-crossing`]]);
    const reply = run(session, 5).filter((l) => l.callsign === callsign);
    expect(reply.map((l) => l.kind)).toEqual(['tower']);
    expect(reply[0]?.text).toMatch(new RegExp(`^TWR: ${callsign} (cross|hold short|unable crossing)`));
  });

  it('R with several selected sends one request for them all, in the order given (crossings 4)', () => {
    const session = createSession(TEST, { seed: 1 });
    addAircraft(session.sim, { callsign: 'GND1', type: 'A320', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    addAircraft(session.sim, { callsign: 'GND2', type: 'A320', at: { kind: 'node', node: 'aJ', arrivedVia: 'aTC-aJ' } });
    const asked = requestCrossing(session, 'GND2', 'GND1');
    expect(asked.map((l) => [l.kind, l.callsign, l.text])).toEqual([['player', 'GND2', 'GND2 GND1 request-crossing']]);
    expect(session.sim.world.tower.requests.map((r) => [r.callsign, r.group])).toEqual([
      ['GND2', ['GND2', 'GND1']],
      ['GND1', ['GND2', 'GND1']],
    ]);
  });

  it('applies a command, echoing it as the player, with the lines it causes right away', () => {
    const session = createSession(TEST, { seed: 1 });
    expect(submit(session, '  xyz1 hold ')).toEqual({
      ok: true,
      lines: [
        { tick: 0, time: '0:00', kind: 'player', callsign: 'XYZ1', text: 'xyz1 hold' },
        { tick: 0, time: '0:00', kind: 'unable', callsign: 'XYZ1', text: 'No aircraft XYZ1' },
      ],
      command: { type: 'transmission', callsign: 'XYZ1', instructions: [{ type: 'hold-position' }] },
      events: [{ type: 'unknown-callsign', tick: 0, callsign: 'XYZ1' }],
    });
  });
});

describe('startAtFirstCall (P.8)', () => {
  const kjfk = loadAirport(kjfkBase, kjfkOverrides);
  const isFirstCall = (e: SimEvent) => e.type === 'check-in' || e.type === 'clear-of-runway';

  /** The tick of the first call to ground, found on a plain session stepped one tick at a time. */
  function firstCallTick(seed: number): number {
    const { sim } = createSession(kjfk, { seed });
    for (let i = 0; i < 30 * 60 * 8; i++) {
      step(sim, 1);
      if (drainEvents(sim).some(isFirstCall)) return sim.world.tick;
    }
    throw new Error(`seed ${seed}: no first call`);
  }

  function fakeRadio(heard: SimEvent[][]): SessionRadio {
    return { transmission: () => {}, events: (events) => void heard.push([...events]), notUnderstood: () => {}, onAir: () => {} };
  }

  it('opens KJFK seeds 1-10 at the tick of the first call: the log\'s last line, the radio\'s only event, previous and current the same', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const heard: SimEvent[][] = [];
      const session = createSession(kjfk, { seed, startAtFirstCall: true, radio: fakeRadio(heard) });
      expect(session.sim.world.tick, `seed ${seed}`).toBe(firstCallTick(seed));
      expect(heard, `seed ${seed}`).toHaveLength(1);
      expect(heard[0], `seed ${seed}`).toHaveLength(1);
      expect(isFirstCall(heard[0]![0]!), `seed ${seed}`).toBe(true);
      const last = session.openingLines.at(-1);
      expect(last?.kind, `seed ${seed}`).toBe('pilot');
      expect(last?.tick, `seed ${seed}`).toBe(session.sim.world.tick);
      expect(session.previous, `seed ${seed}`).toEqual(session.current);
    }
  }, 60_000);

  it('opens a second session on the same seed at the same tick, with the same opening lines', () => {
    const a = createSession(kjfk, { seed: 5, startAtFirstCall: true });
    const b = createSession(kjfk, { seed: 5, startAtFirstCall: true });
    expect(b.sim.world.tick).toBe(a.sim.world.tick);
    expect(b.openingLines).toEqual(a.openingLines);
  });

  it('throws, naming the seed, when no call comes within 30 sim minutes (live traffic, but no terminal to fly from)', () => {
    // Since 3A.4 a session with no live traffic opens at 0:00 instead; this keeps the limit tested.
    const noTerminals = { ...TEST, terminals: [] };
    expect(() => createSession(noTerminals, { seed: 7, startAtFirstCall: true })).toThrow(/seed 7: no call to ground within 30 sim minutes/);
  });
});

describe('missed windows (3B.11)', () => {
  it('reach the sim when chosen; strict by default', () => {
    const sim = (missedWindows?: 'strict' | 'late' | 'short') => createSession(loadAirport(testAirport), { seed: 1, ...(missedWindows === undefined ? {} : { missedWindows }) }).sim;
    expect([sim().missedWindows, sim('strict').missedWindows, sim('late').missedWindows, sim('short').missedWindows]).toEqual(['strict', 'strict', 'late', 'short']);
  });
});

describe('how many departures may be out (playtest-2026-12-20 4)', () => {
  it('reaches the sim when chosen; 5 for each departing runway by default', () => {
    const sim = (outPerEnd?: 5 | 8 | 10) => createSession(loadAirport(testAirport), { seed: 1, ...(outPerEnd === undefined ? {} : { outPerEnd }) }).sim;
    expect([sim().outPerEnd, sim(5).outPerEnd, sim(8).outPerEnd, sim(10).outPerEnd]).toEqual([5, 5, 8, 10]);
  });
});

describe('the report of uncaught pilot mistakes (3C.3)', () => {
  it('has them in a session with mistakes, and no row in one without', () => {
    const rowOf = (errors: 'high' | 'off') => {
      const session = createSession(withConfiguration(TEST, 'east'), { seed: 1, errors });
      session.sim.world.rules.uncaughtMistakes.push({ kind: 'hold-short', said: 'C', tick: 0, callsign: 'DAL4' });
      endByPlayer(session);
      return sessionReport(session)?.rows.find((r) => r.label === 'Uncaught pilot mistakes');
    };
    expect(rowOf('high')).toMatchObject({ value: '1', details: ['0:00 DAL4 missed hold short of C'] });
    expect(rowOf('off')).toBeUndefined();
  });
});

describe('the speed (3A.26)', () => {
  /** No traffic (TEST's east): only DAL4, at ramp 7's edge, which has called and has no taxi. */
  const calling = (auto?: 'auto') => {
    const session = createSession(withConfiguration(TEST, 'east'), { seed: 1 });
    if (auto === 'auto') session.auto = true;
    addAircraft(session.sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
    step(session.sim, 1);
    return session;
  };
  /** Sim ticks in one real second, in 60 frames. */
  const second = (session: Session) => {
    const from = session.sim.world.tick;
    for (let i = 0; i < 60; i++) advance(session, 1 / 60);
    return session.sim.world.tick - from;
  };

  it('8× runs 80 ticks a second, whoever waits, with Auto off (the default)', () => {
    const session = calling();
    session.controls.speed = 8;
    expect(rateOf(session)).toEqual({ rate: 8, slowedFor: [] });
    expect(second(session)).toBe(80);
  });

  it('Auto: 1× while a pilot needs the player, saying who, and the speed picked once none does; the speed picked stays as it was', () => {
    const session = calling('auto');
    session.controls.speed = 8;
    expect(rateOf(session)).toEqual({ rate: 1, slowedFor: ['DAL4'] });
    expect(second(session)).toBe(10);
    submit(session, 'DAL4 taxi ramp T2 via #7 A');
    advance(session, 0.2);
    expect(rateOf(session)).toEqual({ rate: 8, slowedFor: [] });
    expect(second(session)).toBe(80);
    expect(session.controls.speed).toBe(8);
  });

  it('keeps the rate achieved over the last second: 8× on pace; 1.6× when ten 500 ms frames run 8 ticks of 40 each; none while paused', () => {
    const session = calling();
    session.controls.speed = 8;
    second(session);
    expect(achievedRate(session.pace, TICK_S)).toBe(8);
    const from = session.sim.world.tick;
    for (let i = 0; i < 10; i++) advance(session, 0.5);
    expect(session.sim.world.tick - from).toBe(80);
    expect(achievedRate(session.pace, TICK_S)).toBeCloseTo(1.6, 9);
    session.controls.paused = true;
    advance(session, 0.5);
    expect(achievedRate(session.pace, TICK_S)).toBeNull();
  });

  it('Auto at 1× picked slows nothing, and says so of no one', () => {
    expect(rateOf(calling('auto'))).toEqual({ rate: 1, slowedFor: [] });
  });

  it('Auto starts off, and toggles; once the session is over, a toggle changes nothing (playtest-2026-12-20 5)', () => {
    const session = calling();
    session.controls.speed = 8;
    expect(session.auto).toBe(false);
    expect(second(session)).toBe(80);
    toggleAuto(session);
    expect(second(session)).toBe(10);
    toggleAuto(session);
    expect(second(session)).toBe(80);
    endByPlayer(session);
    toggleAuto(session);
    expect(session.auto).toBe(false);
  });
});

describe("pilots' mistakes (3C.2), and ATIS with them (Q)", () => {
  it('the rate chosen at setup is the sim\'s chance, rising with it; off, or not given: none, and no ATIS', () => {
    const at = (errors?: ErrorRate) => createSession(TEST, { seed: 1, ...(errors ? { errors } : {}) }).sim;
    for (const sim of [at(), at('off')]) {
      expect(sim.mistakes).toBe(0);
      expect(sim.world.atis).toBeNull();
    }
    const chances = [at('low'), at('medium'), at('high')].map((sim) => {
      expect(sim.world.atis).not.toBeNull();
      return sim.mistakes;
    });
    expect(chances[0]).toBeGreaterThan(0);
    expect([...chances].sort((a, b) => a - b)).toEqual(chances);
    expect(new Set(chances).size).toBe(3);
  });
});

describe('automatic handoffs (3B.9)', () => {
  it('reach the sim when chosen; off by default', () => {
    const sim = (autoHandoffs?: boolean) => createSession(loadAirport(testAirport), { seed: 1, ...(autoHandoffs === undefined ? {} : { autoHandoffs }) }).sim;
    expect([sim().autoHandoffs, sim(false).autoHandoffs, sim(true).autoHandoffs]).toEqual([false, false, true]);
  });
});

describe('the traffic manager (3B.5)', () => {
  it('new release times at busy and peak only (PRD §8.5); ground stops only when chosen, at any level (Q: "hard mode")', () => {
    const at = (level?: 'light' | 'moderate' | 'busy' | 'peak', groundStops = false) =>
      createSession(loadAirport(testAirport), { seed: 1, groundStops, ...(level ? { level } : {}) }).sim.trafficManager;
    expect([at(), at('light'), at('moderate')]).toEqual([null, null, null]);
    expect(at('busy')).toEqual({ releaseEveryS: [900, 1500], stopEveryS: null, delayS: [480, 900] });
    expect(at('peak')).toEqual({ releaseEveryS: [480, 780], stopEveryS: null, delayS: [480, 900] });
    expect(at('light', true)).toEqual({ releaseEveryS: null, stopEveryS: [2400, 4800], delayS: [480, 900] });
    expect(at('peak', true)).toEqual({ releaseEveryS: [480, 780], stopEveryS: [2400, 4800], delayS: [480, 900] });
  });
});
