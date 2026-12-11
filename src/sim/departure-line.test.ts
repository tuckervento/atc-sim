// Out of a departure line after a handoff (Phase 3 PLAN 3B.3; PRD §4.4: "every departure line
// needs a way out"): a taxi elsewhere drops a stored handoff, and a new taxi takes one tower has
// accepted back.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport, otherEnd } from '../airport/graph.ts';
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
