// Out of a departure line after a handoff (Phase 3 PLAN 3B.3; PRD §4.4: "every departure line
// needs a way out"): a taxi elsewhere drops a stored handoff, and a new taxi takes one tower has
// accepted back.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport, otherEnd, withConfiguration } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { addAircraft, applyCommand, createSim, drainEvents, getAircraft, step, type Sim, type SimEvent } from './sim.ts';
import { parseTerse } from './terse.ts';

const TEST = indexAirport(loadAirport(testAirport));
const KJFK = indexAirport(loadAirport(kjfkBase, kjfkOverrides));
/** A release far off: its aircraft waits at the front, tower's, for its window (3B.2). */
const FAR_OFF = 200_000;

/** Says `text`, and expects the pilot to take all of it. */
function transmit(sim: Sim, text: string): void {
  const parsed = parseTerse(text);
  if (!parsed.ok) throw new Error(`'${text}' doesn't parse: ${parsed.error.message}`);
  drainEvents(sim);
  applyCommand(sim, parsed.command);
  const refused = drainEvents(sim).filter((e) => e.type === 'unable' || e.type === 'ambiguous' || e.type === 'not-on-frequency');
  expect(refused, text).toEqual([]);
}

function aircraft(sim: Sim, callsign: string) {
  const ac = sim.world.aircraft.find((a) => a.callsign === callsign);
  if (!ac) throw new Error(`no ${callsign}`);
  return ac;
}

describe('a stored handoff and a new taxi (3B.3)', () => {
  it('stands when the taxi goes where that facility takes over; dropped by one elsewhere, so tower does not take it by surprise when it comes back', () => {
    const sim = createSim(TEST, { seed: 1 });
    // In 27's line on A, past the runway, short of P1.
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aH2', arrivedVia: 'r2A-aH2' } });
    transmit(sim, 'DAL4 taxi 27 via A, monitor tower');
    transmit(sim, 'DAL4 taxi 27 via A');
    expect(aircraft(sim, 'DAL4').advisories.handoff).toMatchObject({ facility: 'tower' });
    transmit(sim, 'DAL4 taxi pad via L:P1');
    expect(aircraft(sim, 'DAL4').advisories.handoff).toBeNull();
    // A correction's new destination is a taxi elsewhere too.
    transmit(sim, 'DAL4 neg to 27 via A, monitor tower');
    expect(aircraft(sim, 'DAL4').advisories.handoff).toMatchObject({ facility: 'tower' });
    transmit(sim, 'DAL4 neg to pad via L:P1');
    expect(aircraft(sim, 'DAL4').advisories.handoff).toBeNull();
    // Back to 27 with no handoff: at the front it waits, ground's.
    transmit(sim, 'DAL4 taxi 27 via A');
    step(sim, 3000);
    expect(aircraft(sim, 'DAL4')).toMatchObject({ controller: 'ground', status: 'arrived' });
    transmit(sim, 'DAL4 monitor tower');
    step(sim, 1);
    expect(aircraft(sim, 'DAL4').controller).toBe('tower');
  });
});

/** A departure line's nodes, front hold first, each with the line's edge it's reached along. */
function lineNodes(id: string): { node: string; via: string }[] {
  const line = KJFK.airport.departureLines.find((l) => l.id === id);
  const hold = KJFK.airport.holdShorts.find((h) => h.id === line?.holdShort);
  if (!line || !hold) throw new Error(`no line ${id}`);
  let node = hold.node;
  return [...line.edges].reverse().map((via) => {
    const here = { node, via };
    const edge = KJFK.edges.get(via);
    if (!edge) throw new Error(`no edge ${via}`);
    node = otherEnd(edge, node);
    return here;
  });
}

/** Meters from `callsign`'s nose to the end of its track, its line's front hold. */
const toFront = (sim: Sim, callsign: string) => aircraft(sim, callsign).track.lengthM - aircraft(sim, callsign).s;

/** Four A320s in 31L's line, D1 at the front, tower's, waiting for a window far off; each given its `clearances` entry, or the usual one. */
function line31L(clearances: Partial<Record<string, string>> = {}): Sim {
  const sim = createSim(KJFK, { seed: 1 });
  const back = KJFK.nodes.get('n46547996');
  if (!back) throw new Error('no back of the line');
  for (const callsign of ['D1', 'D2', 'D3', 'D4']) {
    for (let t = 0; t < 5000 && sim.world.aircraft.some((a) => Math.hypot(getAircraft(sim, a.callsign).nose[0] - back.x, getAircraft(sim, a.callsign).nose[1] - back.y) < 150); t++) step(sim, 1);
    addAircraft(sim, { callsign, type: 'A320', at: { kind: 'node', node: 'n46547996', arrivedVia: 'w162541297-n46547996-n45355700' } });
    if (callsign === 'D1') aircraft(sim, 'D1').release = { tick: FAR_OFF };
    transmit(sim, `${callsign} ${clearances[callsign] ?? 'taxi 31L via Z, monitor tower'}`);
  }
  step(sim, 2500);
  expect(aircraft(sim, 'D1').controller).toBe('tower');
  expect(sim.world.aircraft.map((a) => a.v)).toEqual([0, 0, 0, 0]);
  return sim;
}

function until(sim: Sim, done: (e: SimEvent) => boolean, ticks: number): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let t = 0; t < ticks; t++) {
    step(sim, 1);
    const events = drainEvents(sim);
    seen.push(...events);
    if (events.some(done)) return seen;
  }
  throw new Error(`not within ${ticks} ticks; events: ${seen.map((e) => `${e.callsign} ${e.type}`).join(', ')}`);
}

describe('out of the 31L line (KJFK, 3B.3)', () => {
  it('acceptance: the third, short of J, exits there for the penalty box, and the one behind moves up', () => {
    // Held short of J: packed behind the second, it would stop past J, with no way back to it.
    const sim = line31L({ D3: 'taxi 31L via Z hs J, monitor tower' });
    const before = toFront(sim, 'D4');
    transmit(sim, 'D3 taxi penalty QUEBEC via J A Q Q1');
    expect(aircraft(sim, 'D3').advisories.handoff).toBeNull();
    step(sim, 900);
    expect(aircraft(sim, 'D3').clearance?.taxi.to).toEqual({ kind: 'penalty-box', name: 'QUEBEC' });
    expect(before - toFront(sim, 'D4')).toBeGreaterThan(80);
    // Well clear of the line: across the box's way, at 4L/22R.
    expect(aircraft(sim, 'D3').s).toBeGreaterThan(400);
  });

  it("tower's at the front: a taxi it can follow takes it back (across 31L to the Zulu pad), and the next moves up and is tower's", () => {
    const sim = line31L();
    transmit(sim, 'D1 taxi pad ZULU via Z');
    expect(aircraft(sim, 'D1')).toMatchObject({ controller: 'ground' });
    expect(aircraft(sim, 'D1').advisories.handoff).toBeNull();
    expect(sim.world.tower.departures).toEqual([]);
    transmit(sim, 'D1 request-crossing 31L');
    until(sim, (e) => e.type === 'crossing-approved' && e.callsign === 'D1', 3000);
    transmit(sim, 'D1 cross 31L');
    const events = until(sim, (e) => e.type === 'tower-accepted' && e.callsign === 'D2', 3000);
    expect(events.some((e) => e.type === 'tower-accepted' && e.callsign === 'D1')).toBe(false);
    if (!events.some((e) => e.type === 'arrived' && e.callsign === 'D1')) until(sim, (e) => e.type === 'arrived' && e.callsign === 'D1', 3000);
    expect(aircraft(sim, 'D1').clearance?.path.destination).toMatchObject({ kind: 'pad', holdingArea: 'zulu' });
    expect(sim.world.session).toEqual({ state: 'running' });
  });

  it('anything but a taxi still goes unheard; one lining up is past taking back', () => {
    const sim = line31L();
    const say = (text: string) => {
      const parsed = parseTerse(text);
      if (!parsed.ok) throw new Error(parsed.error.message);
      drainEvents(sim);
      applyCommand(sim, parsed.command);
      return drainEvents(sim).map((e) => e.type);
    };
    expect(say('D1 hold')).toEqual(['not-on-frequency']);
    expect(aircraft(sim, 'D1')).toMatchObject({ controller: 'tower', holdPosition: false });
    aircraft(sim, 'D1').release = null;
    until(sim, (e) => e.type === 'lining-up' && e.callsign === 'D1', 3000);
    expect(say('D1 taxi pad ZULU via Z')).toEqual(['not-on-frequency']);
  });
});

describe('at the front of the 31R line (KJFK, 3B.3)', () => {
  it("with no way out, the pilot is unable and it stays tower's, in its place: it still takes off", () => {
    const sim = createSim(KJFK, { seed: 1 });
    const start = lineNodes('line31R')[1];
    if (!start) throw new Error('no node behind the front');
    addAircraft(sim, { callsign: 'D1', type: 'A320', at: { kind: 'node', node: start.node, arrivedVia: start.via } });
    aircraft(sim, 'D1').release = { tick: FAR_OFF };
    transmit(sim, 'D1 taxi 31R via YA, monitor tower');
    until(sim, (e) => e.type === 'tower-accepted', 3000);
    const parsed = parseTerse('D1 taxi pad KILO via YA, hold');
    if (!parsed.ok) throw new Error(parsed.error.message);
    applyCommand(sim, parsed.command);
    expect(drainEvents(sim).map((e) => e.type)).toEqual(['unable', 'unable']);
    expect(aircraft(sim, 'D1')).toMatchObject({ controller: 'tower', holdPosition: false, advisories: { handoff: { facility: 'tower' } } });
    expect(sim.world.tower.departures.map((d) => d.callsign)).toEqual(['D1']);
    aircraft(sim, 'D1').release = null;
    until(sim, (e) => e.type === 'took-off' && e.callsign === 'D1', 6000);
  });
});

describe("stopped short of a line's front, it's a taxi to the runway (3B.9, playtest B: AIC2941)", () => {
  /** On Z southbound at J, short of 31L's front hold. */
  const ON_Z = { kind: 'node', node: 'n4068921630', arrivedVia: 'w162541291-n4068921630-n10709945044' } as const;

  it("`taxi via Z hs 13R`, then `contact tower`: tower takes it and it takes off", () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'AIC2941', type: 'B77W', at: ON_Z });
    transmit(sim, 'AIC2941 taxi via Z hs 13R');
    const events: SimEvent[] = [];
    for (let t = 0; t < 3000 && aircraft(sim, 'AIC2941').status !== 'arrived'; t++) {
      step(sim, 1);
      events.push(...drainEvents(sim));
    }
    transmit(sim, 'AIC2941 contact tower');
    for (let t = 0; t < 3000 && !events.some((e) => e.type === 'took-off'); t++) {
      step(sim, 1);
      events.push(...drainEvents(sim));
    }
    expect(events.filter((e) => e.type === 'tower-accepted' || e.type === 'took-off').map((e) => e.type)).toEqual(['tower-accepted', 'took-off']);
  });

  it("from the Zulu pad too, since that hold line is a line's front (3A.24): a limit of 31L there is a taxi to 31L", () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'D1', type: 'A320', at: { kind: 'node', node: 'x14-zT', arrivedVia: [...KJFK.edges.values()].find((e) => (e.from === 'x14-zT' || e.to === 'x14-zT') && e.id.includes('zT1'))?.id ?? null } });
    transmit(sim, 'D1 taxi via Z hs 31L');
    expect(aircraft(sim, 'D1').clearance?.path.destination).toMatchObject({ kind: 'runway', runwayEnd: '31L', departureLine: 'line31L-Z', holdShort: 'h8025529447' });
  });
});

describe('a handoff that can\'t take: the pilot says why (3B.9; playtest B: `contact tower` was taken, and nothing happened)', () => {
  /** Says `text`; what the pilot answered each instruction: 'ok', or its unable reason. */
  function answers(sim: Sim, text: string): string[] {
    const parsed = parseTerse(text);
    if (!parsed.ok) throw new Error(parsed.error.message);
    drainEvents(sim);
    applyCommand(sim, parsed.command);
    return drainEvents(sim).flatMap((e) => (e.type === 'command-applied' ? ['ok'] : e.type === 'unable' ? [e.reason] : []));
  }

  it('to tower, one not cleared to a runway: unable, and why; cleared to one in the same message, it stands', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aH2', arrivedVia: 'r2A-aH2' } });
    expect(answers(sim, 'DAL4 contact tower')).toEqual(['not cleared to a runway: taxi it to one first']);
    expect(answers(sim, 'DAL4 taxi pad via L:P1, contact tower')).toEqual(['ok', 'not cleared to a runway: taxi it to one first']);
    expect(answers(sim, 'DAL4 taxi 27 via A, contact tower')).toEqual(['ok', 'ok']);
    expect(aircraft(sim, 'DAL4').advisories.handoff).toMatchObject({ facility: 'tower' });
  });

  it('to ramp, one not cleared to a ramp entrance: unable, and why', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    expect(answers(sim, 'BAW1 contact ramp')).toEqual(['not cleared to a ramp entrance: taxi it to one first']);
    expect(answers(sim, 'BAW1 taxi ramp via TC, contact ramp')).toEqual(['ok', 'ok']);
  });

  it("taking one back from tower, the rest of the message is refused for the taxi's own reason", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aE', arrivedVia: 'aP2-aE' } });
    aircraft(sim, 'DAL4').release = { tick: FAR_OFF };
    transmit(sim, 'DAL4 taxi 27 via A, monitor tower');
    for (let t = 0; t < 600 && aircraft(sim, 'DAL4').controller !== 'tower'; t++) step(sim, 1);
    const [taxi, rest] = answers(sim, 'DAL4 taxi pad via QQ, hold');
    expect(rest).toBe(`still with tower: ${taxi}`);
  });
});

describe('automatic handoffs (3B.9, a setup choice; Q: "it should happen automatically when things are in the right place")', () => {
  /** A departure to 27 and an arrival to T2's ramp, neither handed off: who took each, by when. */
  function play(autoHandoffs: boolean): string[] {
    const sim = createSim(TEST, { seed: 1, autoHandoffs });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aE', arrivedVia: 'aP2-aE' } });
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    transmit(sim, 'DAL4 taxi 27 via A');
    transmit(sim, 'BAW1 taxi ramp via TC');
    const took: string[] = [];
    for (let t = 0; t < 3000; t++) {
      step(sim, 1);
      for (const e of drainEvents(sim)) if (e.type === 'tower-accepted' || e.type === 'ramp-accepted') took.push(`${e.callsign} ${e.type}`);
    }
    return took.sort();
  }

  it('on: one stopped at its departure hold goes to tower, one at its ramp entrance to ramp, nothing said', () => {
    expect(play(true)).toEqual(['BAW1 ramp-accepted', 'DAL4 tower-accepted']);
  });

  it('off (the default): they wait for the player', () => {
    expect(play(false)).toEqual([]);
  });
});


describe('staging on JA and JB (3B.10)', () => {
  /** On J, east of JA and JB; on Z, back of 31L's line. */
  const add = (sim: Sim, callsign: string, type: string, node: string, arrivedVia: string) => addAircraft(sim, { callsign, type, at: { kind: 'node', node, arrivedVia } });

  it('an early one on JA, handed off, waits out its window while the line on Z takes off past it; then it goes, in its window', () => {
    const sim = createSim(KJFK, { seed: 1 });
    add(sim, 'JA1', 'A321', 'n8025529441', 'w5786911-n2994352441-n8025529441');
    // Its window opens 9 min in.
    aircraft(sim, 'JA1').release = { tick: 14 * 600 };
    transmit(sim, 'JA1 taxi 31L via J JA, monitor tower');
    for (let t = 0; t < 1200 && aircraft(sim, 'JA1').controller !== 'tower'; t++) step(sim, 1);
    expect(aircraft(sim, 'JA1').controller).toBe('tower');
    add(sim, 'Z1', 'B77W', 'n10709945044', 'w162541291-n10709945044-n4057398125');
    add(sim, 'Z2', 'A320', 'n46547996', 'w162541297-n46547996-n45355700');
    transmit(sim, 'Z1 taxi 31L via Z, monitor tower');
    transmit(sim, 'Z2 taxi 31L via Z, monitor tower');
    const rolls: { callsign: string; tick: number }[] = [];
    for (let t = 0; t < 20 * 600 && rolls.length < 3; t++) {
      step(sim, 1);
      for (const e of drainEvents(sim)) if (e.type === 'takeoff-roll') rolls.push({ callsign: e.callsign, tick: e.tick });
    }
    expect(rolls.map((r) => r.callsign)).toEqual(['Z1', 'Z2', 'JA1']);
    const ja = rolls[2]?.tick ?? 0;
    expect(ja).toBeGreaterThanOrEqual(9 * 600);
    expect(ja).toBeLessThanOrEqual(19 * 600);
    expect(sim.world.session).toEqual({ state: 'running' });
  }, 60_000);
});

describe('back from the Zulu pad (3B.10)', () => {
  /** At Zulu's spot, nose toward Z. */
  const AT_ZULU = () => ({ kind: 'node', node: 'x14-zT', arrivedVia: [...KJFK.edges.values()].find((e) => (e.from === 'x14-zT' || e.to === 'x14-zT') && e.id.includes('zT1'))?.id ?? null }) as const;

  it("to 31L from the pad's own side of it (3A.24), and to 31R", () => {
    for (const text of ['D1 taxi 31L via Z', 'D1 taxi 31R via Z Y R:YA']) {
      const sim = createSim(KJFK, { seed: 1 });
      addAircraft(sim, { callsign: 'D1', type: 'A320', at: AT_ZULU() });
      transmit(sim, text);
      expect(aircraft(sim, 'D1').clearance?.path.destination).toMatchObject(text.includes('31L') ? { kind: 'runway', departureLine: 'line31L-Z' } : { kind: 'runway', runwayEnd: '31R' });
    }
  });

  it("not across 31L to the J side's line: it would reach that line's front facing away from the runway, and turn on the spot (playtest B)", () => {
    // On Z just across 31L, northbound: since 3A.24, nothing from the pad comes this way to 31L.
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'D1', type: 'A320', at: { kind: 'node', node: 'n5763789081', arrivedVia: 'w5938318-n5763789081-n8025529448' } });
    drainEvents(sim);
    const parsed = parseTerse('D1 taxi 31L via Z');
    if (!parsed.ok) throw new Error(parsed.error.message);
    applyCommand(sim, parsed.command);
    expect(drainEvents(sim)).toMatchObject([{ type: 'unable', reason: "taxiway Z doesn't lead to runway 31L's departure line in the direction of travel (31L's departure lines in use: Z, JA, JB)" }]);
  });
});

describe('31L from the Zulu pad (3A.24; Q, the 4s: "i can route an aircraft onto it, but it can\'t loop back to takeoff")', () => {
  it('in the 4s, a plane on the pad taxis to 31L via Z, tower takes it, and it lines up from the pad\'s side and takes off', () => {
    const sim = createSim(indexAirport(withConfiguration(loadAirport(kjfkBase, kjfkOverrides), '4s')), { seed: 1 });
    addAircraft(sim, { callsign: 'D1', type: 'A320', at: { kind: 'node', node: 'x14-zT', arrivedVia: 'x14-z-x14-zT1-x14-zT' } });
    transmit(sim, 'D1 taxi 31L via Z, monitor tower');
    expect(aircraft(sim, 'D1').clearance?.path.destination).toMatchObject({ kind: 'runway', runwayEnd: '31L', departureLine: 'line31L-Z' });
    const events = until(sim, (e) => e.type === 'took-off' && e.callsign === 'D1', 6000);
    expect(events.filter((e) => e.callsign === 'D1' && (e.type === 'tower-accepted' || e.type === 'took-off')).map((e) => e.type)).toEqual(['tower-accepted', 'took-off']);
    // Onto the runway from the pad's hold, not across it to the J side's.
    const nodes = aircraft(sim, 'D1').track.nodes;
    const i = nodes.indexOf('n8025529447');
    expect(nodes.slice(i, i + 2)).toEqual(['n8025529447', 'n8025529448']);
    expect(nodes).not.toContain('n8025529445');
  });
});
