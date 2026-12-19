// The simulated ramp (PLAN 1.11): gates, pushback, departures to the ramp edge, arrivals from
// the ramp entrance to their gate, on TEST and KJFK.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { AIRCRAFT_TYPES } from './aircraft-types.ts';
import { atisOf } from './atis.ts';
import { departurePlanFor, departurePlansFor } from './ramp.ts';
import { reserveParked } from './reservations.ts';
import { addAircraft, applyCommand, createSim, drainEvents, entrancesFor, footprintsOverlap, gateOpenFor, gatesFor, getAircraft, getGate, getGateHolds, removeAircraft, step, type Sim, type SimEvent } from './sim.ts';
import { meterCapacity } from './metering.ts';
import { waitingOf } from './waiting.ts';
import { edgesAt } from '../airport/graph.ts';
import { parseTerse } from './terse.ts';

const TEST = indexAirport(loadAirport(testAirport));
const KJFK = indexAirport(loadAirport(kjfkBase, kjfkOverrides));

/** Applies a terse command, which must parse. */
function transmit(sim: Sim, text: string): void {
  const result = parseTerse(text);
  if (!result.ok) throw new Error(`'${text}' doesn't parse: ${result.error.message}`);
  applyCommand(sim, result.command);
}

describe('gates', () => {
  it('a departure added at a gate is parked there under ramp, nose on the gate, facing into the stand; the gate shows it (TEST T1-1)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', airline: 'DAL', at: { kind: 'gate', gate: 'T1-1' } });
    const dal4 = getAircraft(sim, 'DAL4');
    expect(dal4).toMatchObject({ role: 'departure', controller: 'ramp', status: 'parked', speedMps: 0, clearance: null });
    // g1 is west of lane 7's l7A, at the end of its lead-in.
    expect(dal4.location).toEqual({ kind: 'node', node: 'g1', arrivedVia: 'l7A-g1' });
    expect(dal4.headingDeg).toBeCloseTo(270, 6);
    expect(getGate(sim, 'T1-1')).toEqual({ id: 'T1-1', terminal: 'T1', occupant: 'DAL4' });
    expect(getGate(sim, 'T1-2').occupant).toBeNull();
  });

  it("refuses a type whose parked tail would reach within its half-span of the lane (see-and-avoid's occupied junction), and a taken gate (TEST)", () => {
    const sim = createSim(TEST, { seed: 1 });
    // T1-1's stand is 70 m. A B763 (54.9 m, span 47.6 m) would end 15.1 m from l7A, inside its 23.8 m half-span.
    expect(() => addAircraft(sim, { callsign: 'DAL1', type: 'B763', at: { kind: 'gate', gate: 'T1-1' } })).toThrow(
      'DAL1: gate T1-1 is too short for a B763: its tail would be 15.1 m from the lane at l7A, inside its half-span 23.8 m',
    );
    addAircraft(sim, { callsign: 'DAL2', type: 'A321', at: { kind: 'gate', gate: 'T1-1' } });
    expect(() => addAircraft(sim, { callsign: 'DAL3', type: 'A320', at: { kind: 'gate', gate: 'T1-1' } })).toThrow('DAL3: gate T1-1 is taken by DAL2');
    expect(sim.world.aircraft.map((a) => a.callsign)).toEqual(['DAL2']);
  });

  it("a departure at T1-3 (lane 7's dead end) swings its tail into a free neighbouring stand, claimed from the start; with none free it's refused, but an arrival parks there (TEST)", () => {
    // From l7B the only lane runs back toward the ramp edge: pushed onto it, the nose would face
    // the dead end. Pushed on down to l7A, the tail can swing into T1-1's or T1-2's stand.
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'gate', gate: 'T1-3' } });
    const claimed = ['T1-1', 'T1-2'].filter((g) => getGate(sim, g).occupant === 'DAL1');
    expect(claimed).toHaveLength(1);
    const events = runUntil(sim, (e) => e.type === 'check-in', 15 * 60 * 10);
    expect(events.map((e) => e.type)).toEqual(['pushback', 'check-in']);
    expect(getGate(sim, claimed[0] ?? '').occupant).toBeNull();
    // An arrival parks there with nothing claimed.
    const parked = createSim(TEST, { seed: 1 });
    addAircraft(parked, { callsign: 'DAL2', type: 'A320', role: 'arrival', at: { kind: 'gate', gate: 'T1-3' } });
    step(parked, 3000);
    expect(getAircraft(parked, 'DAL2')).toMatchObject({ status: 'parked', controller: 'ramp', role: 'arrival' });
    expect(['T1-1', 'T1-2', 'T1-3'].map((g) => getGate(parked, g).occupant)).toEqual([null, null, 'DAL2']);
  });

  it("with both neighbouring stands taken, T1-3 can't take a departure: its only ways out swing into them, never out onto taxiway A (Q, 1.13b) (TEST)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'ARR1', type: 'A320', role: 'arrival', at: { kind: 'gate', gate: 'T1-1' } });
    addAircraft(sim, { callsign: 'ARR2', type: 'A320', role: 'arrival', at: { kind: 'gate', gate: 'T1-2' } });
    const plans = departurePlansFor(sim, 'T1-3', 'A320');
    expect('unable' in plans ? plans.unable : plans.map((p) => [p.swing, p.rampHandoff])).toEqual([
      ['T1-1', 'rh7'],
      ['T1-2', 'rh7'],
    ]);
    expect(() => addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'gate', gate: 'T1-3' } })).toThrow(
      "DAL1: gate T1-3 can't push back now: its pushback swings into T1-1 or T1-2, taken",
    );
  });

  it("a departure isn't placed at a gate whose only way out an arrival parked next door blocks (1.14 F3: KJFK T1 g632238173 beside g632238172, a B77W each; 0.75 seeds 1 and 7)", () => {
    const plans = departurePlansFor(createSim(KJFK, { seed: 1 }), 'g632238173', 'B77W');
    expect('unable' in plans ? plans.unable : plans.map((p) => p.swing)).toEqual([null]);
    // With nothing beside it, it's placed.
    const free = createSim(KJFK, { seed: 1 });
    addAircraft(free, { callsign: 'CCA1', type: 'B77W', at: { kind: 'gate', gate: 'g632238173' } });
    expect(getGate(free, 'g632238173').occupant).toBe('CCA1');
    // With a B77W parked at g632238172, its push and taxi-out are blocked: not placed.
    const blocked = createSim(KJFK, { seed: 1 });
    addAircraft(blocked, { callsign: 'EVA1', type: 'B77W', role: 'arrival', at: { kind: 'gate', gate: 'g632238172' } });
    expect(() => addAircraft(blocked, { callsign: 'CCA1', type: 'B77W', at: { kind: 'gate', gate: 'g632238173' } })).toThrow(
      "CCA1: gate g632238173 can't push back now: its way out is blocked by EVA1 parked at g632238172",
    );
  });

  it('the departure streams never spawn one at that gate while the arrival is parked next door, and do without it (1.14 F3: 40 B77Ws for T1, each removed as it appears)', () => {
    const gatesSpawnedAt = (blocker: boolean): string[] => {
      const sim = createSim(KJFK, { seed: 1, turnaround: false, departures: [{ perHour: 360, flight: (n) => ({ callsign: `CCA${n + 1}`, type: 'B77W', terminal: 'T1' }) }] });
      if (blocker) addAircraft(sim, { callsign: 'EVA1', type: 'B77W', role: 'arrival', at: { kind: 'gate', gate: 'g632238172' } });
      const gates: string[] = [];
      for (let t = 0; t < 40 * 15 * 10 && gates.length < 40; t++) {
        step(sim, 1);
        drainEvents(sim);
        for (const r of sim.world.ramp.aircraft.filter((a) => a.callsign.startsWith('CCA'))) {
          gates.push(r.gate);
          removeAircraft(sim, r.callsign);
        }
      }
      expect(gates).toHaveLength(40);
      return gates;
    };
    expect(gatesSpawnedAt(false)).toContain('g632238173');
    expect(gatesSpawnedAt(true)).not.toContain('g632238173');
  });

  it("the departure streams never fill a stand beside a departure when each one's only way out the other blocks (3A.19: KJFK T1 g632238190 and g632238191, a B77W each, held each other 40–65 min in the soak)", () => {
    const [a, b] = ['g632238190', 'g632238191'];
    // Each has one plan, and the other parked blocks it: neither could ever go first.
    for (const g of [a, b]) expect(plansOf(g, 'B77W')).toHaveLength(1);
    expect(streamGates('T1', 'B77W', null)).toEqual(expect.arrayContaining([a, b]));
    expect(streamGates('T1', 'B77W', { gate: a, type: 'B77W' })).not.toContain(b);
    expect(streamGates('T1', 'B77W', { gate: b, type: 'B77W' })).not.toContain(a);
  });

  it('nor two narrowbodies (3A.19: KJFK T4 g1010401581 and g1010401583, a B738 and a B739, held each other 110 min in 3A.18\'s soak)', () => {
    const [a, b] = ['g1010401581', 'g1010401583'];
    expect(plansOf(a, 'B738')).toHaveLength(1);
    expect(plansOf(b, 'B739')).toHaveLength(1);
    expect(streamGates('T4', 'B738', null)).toContain(a);
    expect(streamGates('T4', 'B739', null)).toContain(b);
    expect(streamGates('T4', 'B738', { gate: b, type: 'B739' })).not.toContain(a);
    expect(streamGates('T4', 'B739', { gate: a, type: 'B738' })).not.toContain(b);
  });

  it('a departure whose way out something parked since has shut pushes by another of its plans (3A.19: KJFK T8 g1011515877, an E175, a B77W parked at g1011515879 after it)', () => {
    const sim = createSim(KJFK, { seed: 1, turnaround: false });
    addAircraft(sim, { callsign: 'DAL1', type: 'E175', at: { kind: 'gate', gate: 'g1011515877' } });
    const dal = sim.world.ramp.aircraft.find((r) => r.callsign === 'DAL1');
    expect(dal).toMatchObject({ plan: 0, swingInto: 'g1011515878' });
    addAircraft(sim, { callsign: 'UAE1', type: 'B77W', role: 'arrival', at: { kind: 'gate', gate: 'g1011515879' } });
    const events = runUntil(sim, (e) => e.type === 'pushback' && e.callsign === 'DAL1', 5 * 60 * 10);
    expect(events.filter((e) => e.type === 'pushback').map((e) => e.callsign)).toEqual(['DAL1']);
    expect(dal).toMatchObject({ plan: 2, swingInto: 'g1011515876' });
    // The stand it no longer swings into is free again.
    expect(getGate(sim, 'g1011515878').occupant).toBeNull();
  });
});

/** A `type`'s pushback plans from `gate` on KJFK; throws if it has none. */
function plansOf(gate: string, type: 'B77W' | 'B738' | 'B739'): ReturnType<typeof departurePlansFor> & unknown[] {
  const plans = departurePlansFor(createSim(KJFK, { seed: 1 }), gate, type);
  if ('unable' in plans) throw new Error(plans.unable);
  return plans;
}

/**
 * The gates a KJFK departure stream of `type` from `terminal` spawns its first 40 at (each removed as it
 * appears), with `beside` a departure of its own held at its gate (it never asks to push), if given.
 */
function streamGates(terminal: string, type: 'B77W' | 'B738' | 'B739', beside: { gate: string; type: 'B77W' | 'B738' | 'B739' } | null): string[] {
  const sim = createSim(KJFK, { seed: 1, turnaround: false, departures: [{ perHour: 360, flight: (n) => ({ callsign: `CCA${n + 1}`, type, terminal }) }] });
  if (beside) {
    addAircraft(sim, { callsign: 'DAL1', type: beside.type, at: { kind: 'gate', gate: beside.gate } });
    const held = sim.world.ramp.aircraft.find((r) => r.callsign === 'DAL1');
    if (!held) throw new Error('DAL1 not at its gate');
    held.readyTick = Number.MAX_SAFE_INTEGER;
  }
  const gates: string[] = [];
  for (let t = 0; t < 40 * 15 * 10 && gates.length < 40; t++) {
    step(sim, 1);
    drainEvents(sim);
    for (const r of sim.world.ramp.aircraft.filter((x) => x.callsign.startsWith('CCA'))) {
      gates.push(r.gate);
      removeAircraft(sim, r.callsign);
    }
  }
  expect(gates).toHaveLength(40);
  return gates;
}

/** Steps until `done` matches an event (returning the events so far, drained), or fails after `maxTicks`. */
function runUntil(sim: Sim, done: (e: SimEvent) => boolean, maxTicks: number): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let t = 0; t < maxTicks; t++) {
    step(sim, 1);
    const events = drainEvents(sim);
    seen.push(...events);
    if (events.some(done)) return seen;
  }
  throw new Error(`not done within ${maxTicks} ticks; events: ${seen.map((e) => e.type).join(', ')}`);
}

describe("the player's transmissions to ramp's aircraft", () => {
  it('get no reply and change nothing: parked, pushing back, taxiing out, taxiing in; crossing requests are unable (TEST)', () => {
    const sim = createSim(TEST, { seed: 2 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'gate', gate: 'T1-1' } });
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', airline: 'BAW', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    transmit(sim, 'BAW1 taxi ramp via TC, monitor ramp');
    drainEvents(sim);
    const tryAll = (callsign: string) => {
      drainEvents(sim);
      const before = JSON.stringify(sim.world.aircraft.find((a) => a.callsign === callsign));
      transmit(sim, `${callsign} hold`);
      transmit(sim, `${callsign} taxi 27 via A, cross 27`);
      expect(drainEvents(sim), callsign).toEqual([
        { type: 'not-on-frequency', tick: sim.world.tick, callsign, controller: 'ramp' },
        { type: 'not-on-frequency', tick: sim.world.tick, callsign, controller: 'ramp' },
      ]);
      expect(JSON.stringify(sim.world.aircraft.find((a) => a.callsign === callsign)), callsign).toBe(before);
      transmit(sim, `${callsign} request-crossing`);
      step(sim, 40);
      expect(drainEvents(sim).filter((e) => e.callsign === callsign).map((e) => e.type)).toEqual(['crossing-requested', 'crossing-unable']);
    };
    const until = (callsign: string, status: string) => {
      const there = () => getAircraft(sim, callsign).status === status && getAircraft(sim, callsign).controller === 'ramp';
      for (let t = 0; t < 6000 && !there(); t++) step(sim, 1);
      expect(getAircraft(sim, callsign)).toMatchObject({ status, controller: 'ramp' });
    };
    tryAll('DAL4'); // parked
    until('BAW1', 'taxiing');
    tryAll('BAW1'); // taxiing in
    until('DAL4', 'pushing-back');
    tryAll('DAL4'); // pushing back
    until('DAL4', 'taxiing');
    tryAll('DAL4'); // taxiing out
    until('BAW1', 'parked');
    tryAll('BAW1'); // parked at its gate
  });
});

describe('ramp routes', () => {
  it.each([
    ['TEST', TEST],
    ['KJFK', KJFK],
  ])('every departure plan at %s stays on open ramp lanes (and only the stand it swings into), never a taxiway (Q, 1.13b), off every runway', (_name, index) => {
    const sim = createSim(index, { seed: 1 });
    const onRunway = new Set(index.airport.edges.filter((e) => e.kind === 'runway').flatMap((e) => [e.from, e.to]));
    const counts: Record<string, number> = {};
    for (const type of ['A320', 'B77W'] as const) {
      for (const gate of index.airport.gates) {
        const plans = departurePlansFor(sim, gate.id, type);
        if ('unable' in plans) {
          counts[`${type} unable`] = (counts[`${type} unable`] ?? 0) + 1;
          continue;
        }
        counts[`${type} ok`] = (counts[`${type} ok`] ?? 0) + 1;
        for (const plan of plans) {
          // Its own stand's edges, and the stand it swings into if any, are the only stand edges it uses.
          const standOf = (id: string | null) => {
            const stand = id === null ? undefined : sim.ramp.stands.get(id);
            return stand && 'edges' in stand ? stand.edges : [];
          };
          const own = new Set([...standOf(gate.id), ...standOf(plan.swing)]);
          for (const way of [plan.push, plan.out]) {
            for (const id of way.edges) {
              const edge = index.edges.get(id);
              expect(edge?.closed).toBeUndefined();
              expect(edge?.kind, `${gate.id} ${type}`).toBe('rampLane');
              if (!own.has(id)) expect(sim.ramp.standEdges.has(id)).toBe(false);
            }
            for (const n of way.nodes) expect(onRunway.has(n)).toBe(false);
          }
          // It leaves by a ramp edge serving the gate's terminal, and ends on its node.
          const handoff = index.airport.rampHandoffs.find((h) => h.id === plan.rampHandoff);
          expect(handoff?.use).not.toBe('arrivals');
          expect(handoff?.terminals ?? [gate.terminal]).toContain(gate.terminal);
          expect(plan.out.nodes.at(-1)).toBe(handoff?.node);
          // The push ends at the gate; the tail has the aircraft's length behind the push point.
          expect(plan.push.nodes.at(-1)).toBe(gate.node);
          expect(plan.pushTo).toBeGreaterThanOrEqual(AIRCRAFT_TYPES[type].lengthM);
        }
      }
    }
    // How many gates each type can use. TEST's T1-3 swings into T1-1's or T1-2's stand; its 70–80 m
    // stands are too short for a B77W. KJFK's are floors: the data may only get better. B77W 71,
    // not 73 (Q, 2026-11-16): pushback no longer goes onto a taxiway, and two T7 stands have no
    // way out inside the ramp for a 777: g1011144695's corner by VA has no room for its tail, and
    // g1011116768's only stub would move every other type's exit from W2 to W, head-on with
    // arrivals. Both need data work by hand (PLAN 1.13b; docs/airports/KJFK-notes.md; STATUS).
    if (index === TEST) expect(counts).toEqual({ 'A320 ok': 5, 'B77W unable': 5 });
    else {
      expect(counts['A320 ok']).toBeGreaterThanOrEqual(147);
      expect(counts['B77W ok']).toBeGreaterThanOrEqual(71);
    }
  });
});

describe('arrivals', () => {
  it('acceptance: "monitor ramp", the entrance, its gate (the free one its airline uses), "arrived at gate", and the gate shows it (TEST T2)', () => {
    const sim = createSim(TEST, { seed: 1 });
    // On A at TC, westbound, an arrival for T2.
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', airline: 'BAW', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    transmit(sim, 'BAW1 taxi ramp via TC, monitor ramp');
    expect(drainEvents(sim).map((e) => e.type)).toEqual(['command-applied', 'command-applied']);
    const events = runUntil(sim, (e) => e.type === 'arrived-at-gate', 10 * 60 * 10);
    const tick = (type: string) => events.find((e) => e.type === type)?.tick;
    expect(events.map((e) => e.type)).toEqual(['arrived', 'ramp-accepted', 'arrived-at-gate']);
    // Ramp takes it the tick after it stops at the entrance, and assigns B1: B2 is UAE's only.
    expect(events[1]).toEqual({ type: 'ramp-accepted', tick: (tick('arrived') ?? NaN) + 1, callsign: 'BAW1', rampHandoff: 'rhTC', gate: 'T2-B1' });
    expect(events[2]).toEqual({ type: 'arrived-at-gate', tick: sim.world.tick, callsign: 'BAW1', gate: 'T2-B1' });
    const baw = getAircraft(sim, 'BAW1');
    expect(baw).toMatchObject({ controller: 'ramp', status: 'parked', speedMps: 0, clearance: null, role: 'arrival' });
    expect(baw.location).toEqual({ kind: 'node', node: 'gB1', arrivedVia: 'tdA-gB1' });
    expect(baw.headingDeg).toBeCloseTo(0, 6);
    expect(getGate(sim, 'T2-B1').occupant).toBe('BAW1');
    // It stays parked.
    step(sim, 3000);
    expect(drainEvents(sim)).toEqual([]);
    expect(getAircraft(sim, 'BAW1').nose).toEqual(baw.nose);
  });

  it('acceptance: "monitor ramp", the Kilo Golf entrance, a T4 gate over ramp lanes, "arrived at gate", the gate occupied (KJFK)', () => {
    const sim = createSim(KJFK, { seed: 1 });
    // On B at the foot of the KG stub.
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', role: 'arrival', airline: 'DAL', terminal: 'T4', at: { kind: 'node', node: 'n45379510', arrivedVia: 'w5786355-n45352239-n45379510' } });
    transmit(sim, 'DAL4 taxi ramp via KG, monitor ramp');
    expect(drainEvents(sim).map((e) => e.type)).toEqual(['command-applied', 'command-applied']);
    const events = runUntil(sim, (e) => e.type === 'arrived-at-gate', 15 * 60 * 10);
    expect(events.map((e) => e.type)).toEqual(['arrived', 'ramp-accepted', 'arrived-at-gate']);
    expect(events[0]).toMatchObject({ destination: { kind: 'ramp', terminal: 'T4', rampHandoff: 'rhKG' } });
    expect(events[1]).toMatchObject({ type: 'ramp-accepted', rampHandoff: 'rhKG' });
    const done = events[2];
    if (done?.type !== 'arrived-at-gate') throw new Error('no arrival');
    const gate = KJFK.airport.gates.find((g) => g.id === done.gate);
    expect(gate?.terminal).toBe('T4');
    expect(getGate(sim, done.gate).occupant).toBe('DAL4');
    const dal4 = getAircraft(sim, 'DAL4');
    expect(dal4).toMatchObject({ controller: 'ramp', status: 'parked', speedMps: 0 });
    expect(dal4.location).toMatchObject({ kind: 'node', node: gate?.node });
    // In from the entrance over ramp lanes only.
    const track = sim.world.aircraft[0]?.track;
    const entrance = track?.nodes.indexOf(KJFK.airport.rampHandoffs.find((h) => h.id === 'rhKG')?.node ?? '') ?? -1;
    expect(entrance).toBeGreaterThanOrEqual(0);
    expect(track?.edges.slice(entrance).every((id) => KJFK.edges.get(id)?.kind === 'rampLane')).toBe(true);
  });
});

describe('gate assignment', () => {
  it("prefers a free gate its airline uses (the gate's airlines, else the terminal's), at random among those (TEST T2, 20 seeds)", () => {
    const gateFor = (seed: number, airline: string) => {
      const sim = createSim(TEST, { seed });
      addAircraft(sim, { callsign: 'X1', type: 'A320', role: 'arrival', airline, terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
      transmit(sim, 'X1 taxi ramp via TC, monitor ramp');
      const accepted = runUntil(sim, (e) => e.type === 'ramp-accepted', 3000).find((e) => e.type === 'ramp-accepted');
      return accepted?.type === 'ramp-accepted' ? accepted.gate : null;
    };
    const seeds = Array.from({ length: 20 }, (_, i) => i + 1);
    // B2 is UAE's only; B1 has no list, so it's any T2 airline's.
    expect(new Set(seeds.map((s) => gateFor(s, 'BAW')))).toEqual(new Set(['T2-B1']));
    expect(new Set(seeds.map((s) => gateFor(s, 'UAE')))).toEqual(new Set(['T2-B1', 'T2-B2']));
  });
});

describe('arrivals waiting', () => {
  it("with no gate free, it waits at the entrance, still ground's; once the departure at B2 has gone, it gets B2 (TEST T2)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'AFR9', type: 'A320', role: 'arrival', at: { kind: 'gate', gate: 'T2-B1' } });
    addAircraft(sim, { callsign: 'UAE5', type: 'A320', at: { kind: 'gate', gate: 'T2-B2' } });
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', airline: 'BAW', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    transmit(sim, 'BAW1 taxi ramp via TC, monitor ramp');
    const events = runUntil(sim, (e) => e.type === 'arrived', 600);
    // Cleared to TC with both T2 gates taken: ramp says so on its way (3A.11).
    expect(events.filter((e) => e.callsign === 'BAW1').map((e) => e.type)).toEqual(['command-applied', 'command-applied', 'ramp-entrance-closed', 'arrived']);
    step(sim, 10);
    expect(getAircraft(sim, 'BAW1')).toMatchObject({ controller: 'ground', status: 'arrived' });
    expect(getGate(sim, 'T2-B2').occupant).toBe('UAE5');
    // Still ground's: the player can talk to it. Ramp said it's waiting (1.13c), once: hold and
    // continue aren't handoffs, so it doesn't say it again.
    transmit(sim, 'BAW1 hold');
    transmit(sim, 'BAW1 continue');
    expect(drainEvents(sim).map((e) => e.type)).toEqual(['ramp-waiting', 'command-applied', 'command-applied']);
    // UAE5 pushes, leaves by TB and checks in; then B2 is free, and BAW1 goes in.
    const later = runUntil(sim, (e) => e.type === 'arrived-at-gate', 15 * 60 * 10);
    const order = later.filter((e) => ['pushback', 'check-in', 'ramp-accepted', 'arrived-at-gate'].includes(e.type)).map((e) => `${e.type} ${e.callsign}`);
    expect(order).toEqual(['pushback UAE5', 'check-in UAE5', 'ramp-accepted BAW1', 'arrived-at-gate BAW1']);
    expect(later.find((e) => e.type === 'check-in')).toMatchObject({ rampHandoff: 'rhTB', taxilane: 'TB' });
    expect(later.find((e) => e.type === 'ramp-accepted')).toMatchObject({ gate: 'T2-B2' });
    expect(getGate(sim, 'T2-B2').occupant).toBe('BAW1');
  });

  it('"monitor ramp" to one not cleared to a ramp entrance is refused, saying why (3B.9; it used to be kept, and nothing happened); given with the taxi there, ramp takes it (TEST T2)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', airline: 'BAW', terminal: 'T2', at: { kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' } });
    drainEvents(sim);
    const parsed = parseTerse('BAW1 monitor ramp');
    if (!parsed.ok) throw new Error(parsed.error.message);
    applyCommand(sim, parsed.command);
    expect(drainEvents(sim)).toMatchObject([{ type: 'unable', reason: 'not cleared to a ramp entrance: taxi it to one first' }]);
    expect(getAircraft(sim, 'BAW1').advisories.handoff).toBeNull();
    transmit(sim, 'BAW1 taxi ramp via A TC, monitor ramp');
    const events = runUntil(sim, (e) => e.type === 'arrived-at-gate', 10 * 60 * 10);
    expect(events.map((e) => e.type)).toEqual(['command-applied', 'command-applied', 'arrived', 'ramp-accepted', 'arrived-at-gate']);
  });
});

describe('a busy lane', () => {
  // UAE5 pushes from B2 tail-first east into tdB–tdE, the lane BAW1 comes in along from TC.
  const setup = (seed: number) => {
    const sim = createSim(TEST, { seed });
    addAircraft(sim, { callsign: 'UAE5', type: 'A320', airline: 'UAE', at: { kind: 'gate', gate: 'T2-B2' } });
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', airline: 'BAW', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    return sim;
  };
  const tickOf = (events: SimEvent[], type: string, callsign: string) => events.find((e) => e.type === type && e.callsign === callsign)?.tick ?? NaN;

  /** Steps until both have finished (BAW1 parked, UAE5 checked in), failing on any footprint overlap. */
  const finish = (sim: Sim, events: SimEvent[]) => {
    for (let t = 0; t < 15 * 60 * 10 && !(events.some((e) => e.type === 'check-in') && events.some((e) => e.type === 'arrived-at-gate')); t++) {
      step(sim, 1);
      events.push(...drainEvents(sim));
      expect(footprintsOverlap(sim, 'UAE5', 'BAW1')).toBe(false);
    }
    expect(events.filter((e) => e.type === 'check-in' || e.type === 'arrived-at-gate').map((e) => e.callsign).sort()).toEqual(['BAW1', 'UAE5']);
  };

  it('an arrival handed off while a departure pushes into its lane is taken in as soon as it can clear the entrance, waits on the ramp lane short of the departure, and follows it in (TEST T2)', () => {
    const sim = setup(1);
    const events = runUntil(sim, (e) => e.type === 'pushback', 1000);
    transmit(sim, 'BAW1 taxi ramp via TC, monitor ramp');
    finish(sim, events);
    // Taken in during the push (1.11 kept it at the entrance, ground's, until the departure had
    // checked in), it stopped for the departure on the way, and parked before it checked in.
    expect(tickOf(events, 'ramp-accepted', 'BAW1')).toBe(tickOf(events, 'arrived', 'BAW1') + 1);
    expect(tickOf(events, 'ramp-accepted', 'BAW1')).toBeLessThan(tickOf(events, 'check-in', 'UAE5'));
    expect(events.find((e) => e.type === 'stopped-for-traffic' && e.callsign === 'BAW1')).toMatchObject({ behind: 'UAE5' });
    expect(tickOf(events, 'arrived-at-gate', 'BAW1')).toBeLessThan(tickOf(events, 'check-in', 'UAE5'));
  });

  it('an arrival taxiing in goes first: a departure that becomes ready after it was taken in waits at its gate until the arrival is past, and the arrival never stops for it (TEST T2, seed 4)', () => {
    const sim = setup(4);
    transmit(sim, 'BAW1 taxi ramp via TC, monitor ramp');
    const readyTick = sim.world.ramp.aircraft.find((r) => r.callsign === 'UAE5')?.readyTick ?? NaN;
    const events = runUntil(sim, (e) => e.type === 'pushback', 15 * 60 * 10);
    expect(readyTick).toBeGreaterThan(tickOf(events, 'ramp-accepted', 'BAW1'));
    // It waited at B2 well past its ready tick (it pushed at once before), and pushed only once
    // BAW1 was off the lane, on B1's lead-in: then nothing BAW1 still had to do crossed its way.
    expect(sim.world.tick).toBeGreaterThan(readyTick + 60 * 10);
    expect(getAircraft(sim, 'BAW1').location).toMatchObject({ kind: 'edge', edge: 'tdA-gB1' });
    finish(sim, events);
    expect(events.filter((e) => e.type === 'stopped-for-traffic' && e.callsign === 'BAW1')).toEqual([]);
  });
});

describe('departure streams', () => {
  it('spawn at free gates of their terminal at the stream rate, ±15% from the seed; the same seed gives the same spawns (TEST T1)', () => {
    const spawns = (seed: number) => {
      const departures = [{ perHour: 12, flight: (n: number) => ({ callsign: `JBU${n + 1}`, type: n % 2 ? 'A321' : 'A320', airline: 'JBU', terminal: 'T1' }) }];
      const sim = createSim(TEST, { seed, departures });
      const seen: [tick: number, callsign: string, gate: string][] = [];
      for (let t = 0; t < 60 * 60 * 10; t++) {
        step(sim, 1);
        for (const e of drainEvents(sim)) if (e.type === 'check-in') removeAircraft(sim, e.callsign); // gone: the player's
        for (const r of sim.world.ramp.aircraft) if (!seen.some(([, c]) => c === r.callsign)) seen.push([sim.world.tick, r.callsign, r.gate]);
      }
      return seen;
    };
    const one = spawns(1);
    expect(one.map(([, c]) => c)).toEqual(Array.from({ length: one.length }, (_, i) => `JBU${i + 1}`));
    // An hour at 12 an hour, the first at once: 12 or 13 with the jitter.
    expect(one.length).toBeGreaterThanOrEqual(12);
    expect(one.length).toBeLessThanOrEqual(13);
    expect(one[0]?.[0]).toBe(1);
    // T1-3 pushes by swinging into T1-1's or T1-2's stand when one's free, so all three are used.
    expect(new Set(one.map(([, , g]) => g))).toEqual(new Set(['T1-1', 'T1-2', 'T1-3']));
    for (let i = 1; i < one.length; i++) {
      const gap = ((one[i]?.[0] ?? NaN) - (one[i - 1]?.[0] ?? NaN)) / 10;
      expect(gap).toBeGreaterThanOrEqual(300 * 0.85);
      expect(gap).toBeLessThanOrEqual(300 * 1.15 + 0.1);
    }
    expect(spawns(1)).toEqual(one);
    expect(spawns(2)).not.toEqual(one);
  });
});

describe('paths that only meet at a junction', () => {
  it("two departures whose ways out cross at one node both go, at once where they can, and never overlap (KJFK T4, out by HB and by G)", () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'gate', gate: 'g744203522' } });
    addAircraft(sim, { callsign: 'DAL2', type: 'A320', at: { kind: 'gate', gate: 'g744203549' } });
    const [p1, p2] = [departurePlanFor(sim, 'g744203522', 'A320'), departurePlanFor(sim, 'g744203549', 'A320')];
    if ('unable' in p1 || 'unable' in p2) throw new Error('no plan');
    // No edge in common; node n4068921741 in common.
    const e1 = new Set([...p1.push.edges, ...p1.out.edges]);
    expect([...p2.push.edges, ...p2.out.edges].some((e) => e1.has(e))).toBe(false);
    const n1 = new Set([...p1.push.nodes, ...p1.out.nodes]);
    expect([...new Set([...p2.push.nodes, ...p2.out.nodes])].filter((n) => n1.has(n))).toEqual(['n4068921741']);
    // Both ready to push on the same tick (set directly, rather than hunting for a seed).
    for (const r of sim.world.ramp.aircraft) r.readyTick = 300;
    const events: SimEvent[] = [];
    for (let t = 0; t < 20 * 60 * 10 && events.filter((e) => e.type === 'check-in').length < 2; t++) {
      step(sim, 1);
      events.push(...drainEvents(sim));
      expect(footprintsOverlap(sim, 'DAL1', 'DAL2')).toBe(false);
    }
    expect(events.filter((e) => e.type === 'check-in').map((e) => e.callsign).sort()).toEqual(['DAL1', 'DAL2']);
    // No longer one at a time (1.11 held whole paths): both push before either has checked in.
    const [, second] = events.filter((e) => e.type === 'pushback');
    expect(second?.tick ?? NaN).toBeLessThan(events.find((e) => e.type === 'check-in')?.tick ?? NaN);
  });
});

describe('removing an aircraft', () => {
  it('frees its gate and whatever it held: an arrival waiting for the departure pushing ahead of it moves on once that one is removed (TEST T2)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'AFR9', type: 'A320', role: 'arrival', at: { kind: 'gate', gate: 'T2-B1' } });
    removeAircraft(sim, 'AFR9');
    expect(getGate(sim, 'T2-B1').occupant).toBeNull();
    expect(sim.world.ramp.aircraft).toEqual([]);
    addAircraft(sim, { callsign: 'UAE5', type: 'A320', airline: 'UAE', at: { kind: 'gate', gate: 'T2-B2' } });
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', airline: 'BAW', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    runUntil(sim, (e) => e.type === 'pushback', 1000);
    transmit(sim, 'BAW1 taxi ramp via TC, monitor ramp');
    // Taken in, it stops on the lane for UAE5.
    runUntil(sim, (e) => e.type === 'stopped-for-traffic' && e.callsign === 'BAW1', 3000);
    step(sim, 50);
    expect(getAircraft(sim, 'BAW1')).toMatchObject({ controller: 'ramp', speedMps: 0, blockedBy: 'UAE5' });
    removeAircraft(sim, 'UAE5');
    expect(getGate(sim, 'T2-B2').occupant).toBeNull();
    expect(sim.world.reservations.movements.map((m) => m.id)).toEqual(['BAW1']);
    step(sim, 50);
    expect(getAircraft(sim, 'BAW1').speedMps).toBeGreaterThan(0);
  });
});

describe("gates an arrival can be given (gatesFor, the ramp's own test)", () => {
  // A B77W arrival for T1. g632238190's way in from NA passes g632238191 (seed 666, EVA1126).
  const arrival = (parkedType: string | null) => {
    const sim = createSim(KJFK, { seed: 1 });
    if (parkedType !== null) addAircraft(sim, { callsign: 'PRK1', type: parkedType, role: 'arrival', at: { kind: 'gate', gate: 'g632238191' } });
    addAircraft(sim, { callsign: 'EVA1', type: 'B77W', role: 'arrival', terminal: 'T1', at: { kind: 'node', node: 'n45349123', arrivedVia: null } });
    return sim;
  };

  it("says an arrival is waiting for a gate when it has none it can reach: once at the entrance, again each time it's handed to ramp again (TEST T2, both gates taken)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'UAE1', type: 'A320', role: 'arrival', at: { kind: 'gate', gate: 'T2-B1' } });
    addAircraft(sim, { callsign: 'UAE2', type: 'A320', role: 'arrival', at: { kind: 'gate', gate: 'T2-B2' } });
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', airline: 'BAW', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    transmit(sim, 'BAW1 taxi ramp via TC, monitor ramp');
    const events = runUntil(sim, (e) => e.type === 'ramp-waiting', 10 * 60 * 10);
    expect(events.at(-1)).toEqual({ type: 'ramp-waiting', tick: sim.world.tick, callsign: 'BAW1', rampHandoff: 'rhTC', terminal: 'T2' });
    step(sim, 600);
    expect(drainEvents(sim).filter((e) => e.type === 'ramp-waiting')).toEqual([]);
    transmit(sim, 'BAW1 contact ramp');
    step(sim, 2);
    expect(drainEvents(sim).filter((e) => e.type === 'ramp-waiting').map((e) => e.callsign)).toEqual(['BAW1']);
  });

  it("offers an arrival every gate the ramp would give it, then only the one it's given; a departure none (TEST T2)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', airline: 'BAW', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'gate', gate: 'T1-1' } });
    expect(gatesFor(sim, 'BAW1')).toEqual(['T2-B1', 'T2-B2']);
    expect(gatesFor(sim, 'DAL4')).toEqual([]);
    transmit(sim, 'BAW1 taxi ramp via TC, monitor ramp');
    runUntil(sim, (e) => e.type === 'ramp-accepted', 10 * 60 * 10);
    expect(gatesFor(sim, 'BAW1')).toEqual(['T2-B1']);
  });

  it("gives back a gate whose way in something has since parked across, and isn't given it again (TEST T2)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', airline: 'BAW', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    // The player's aircraft on lane TC, facing out, its nose 40 m inside the entrance: clear of it
    // (BAW1 gets there), but in the first stretch BAW1 must hold to be taken in, so it waits, assigned B1.
    addAircraft(sim, { callsign: 'GND1', type: 'A320', at: { kind: 'edge', edge: 'tdE-rbTC', from: 'tdE', distanceM: 140 } });
    transmit(sim, 'BAW1 taxi ramp via TC, monitor ramp');
    runUntil(sim, (e) => e.type === 'arrived', 10 * 60 * 10);
    step(sim, 10);
    expect(sim.world.ramp.aircraft.find((r) => r.callsign === 'BAW1')).toMatchObject({ phase: 'called', gate: 'T2-B1' });
    // Something parks on TD between tdA and tdB, across B1's way in; GND1 leaves.
    expect(reserveParked(sim, { id: 'PRK1', nodes: ['tdA', 'tdB'], edges: ['tdA-tdB'], s: 100, lengthM: 37.57, wingspanM: 35.8 })).toBeNull();
    removeAircraft(sim, 'GND1');
    step(sim, 20);
    expect(sim.world.ramp.aircraft.find((r) => r.callsign === 'BAW1')?.gate).not.toBe('T2-B1');
    expect(sim.world.reservations.movements.map((m) => m.id)).not.toContain('BAW1 gate');
    expect(gatesFor(sim, 'BAW1')).not.toContain('T2-B1');
  });

  it("offers g632238190 to a B77W past an A359 parked at g632238191: their crosses pass 3.38 m apart, more than the margin's 3.0, though the old single hulls came within 1.69 m (seed 666, EVA1126) (KJFK)", () => {
    expect(gatesFor(arrival(null), 'EVA1')).toContain('g632238190');
    expect(gatesFor(arrival('A359'), 'EVA1')).toContain('g632238190');
  });

  it("leaves out a gate whose way in can't get past an aircraft parked for good: an A388 at g632238191 (KJFK)", () => {
    expect(gatesFor(arrival('A388'), 'EVA1')).not.toContain('g632238190');
  });

  it("leaves out a gate where the arrival, parked, would block an occupied gate's every way out: a B77W at g974788090 across TA's way out for the B77Ws at g1011515857 and g1011515859 (1.14, soak seed 1, CPA4523) (KJFK)", () => {
    const empty = createSim(KJFK, { seed: 1 });
    addAircraft(empty, { callsign: 'CPA1', type: 'B77W', role: 'arrival', terminal: 'T8', at: { kind: 'node', node: 'n45349123', arrivedVia: null } });
    expect(gatesFor(empty, 'CPA1')).toContain('g974788090');
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'AAL1', type: 'B77W', at: { kind: 'gate', gate: 'g1011515857' } });
    addAircraft(sim, { callsign: 'QTR1', type: 'B77W', at: { kind: 'gate', gate: 'g1011515859' } });
    addAircraft(sim, { callsign: 'CPA1', type: 'B77W', role: 'arrival', terminal: 'T8', at: { kind: 'node', node: 'n45349123', arrivedVia: null } });
    expect(gatesFor(sim, 'CPA1')).not.toContain('g974788090');
  });

  it("protects only neighbours that will push back: parked arrivals towed, or with no turnaround, don't keep g974788090 from a B77W; ones that will depart do (1.14, Q: only those that will push back) (KJFK)", () => {
    const withNeighbours = (then: 'depart' | 'tow' | null) => {
      const sim = createSim(KJFK, { seed: 1 });
      for (const [callsign, gate] of [['AAL1', 'g1011515857'], ['QTR1', 'g1011515859']] as const) {
        addAircraft(sim, { callsign, type: 'B77W', role: 'arrival', terminal: 'T8', at: { kind: 'gate', gate } });
        const r = sim.world.ramp.aircraft.find((x) => x.callsign === callsign);
        if (!r) throw new Error(`no ramp record for ${callsign}`);
        r.turnaround = then === null ? null : { tick: sim.world.tick + 36_000, then };
      }
      addAircraft(sim, { callsign: 'CPA1', type: 'B77W', role: 'arrival', terminal: 'T8', at: { kind: 'node', node: 'n45349123', arrivedVia: null } });
      return gatesFor(sim, 'CPA1');
    };
    expect(withNeighbours(null)).toContain('g974788090');
    expect(withNeighbours('tow')).toContain('g974788090');
    expect(withNeighbours('depart')).not.toContain('g974788090');
  });

  it("counts a neighbour still taxiing in as one that will push back by its own size's share: B77Ws on their way to g1011515857/859 keep g974788090 from a B77W only when widebodies depart again (3A.18: widebodyDepartShare) (KJFK)", () => {
    const withIncoming = (turnaround: { departShare: number; widebodyDepartShare: number }) => {
      const sim = createSim(KJFK, { seed: 1, turnaround });
      for (const [callsign, gate] of [['AAL1', 'g1011515857'], ['QTR1', 'g1011515859']] as const) {
        addAircraft(sim, { callsign, type: 'B77W', role: 'arrival', terminal: 'T8', at: { kind: 'gate', gate } });
        const r = sim.world.ramp.aircraft.find((x) => x.callsign === callsign);
        if (!r) throw new Error(`no ramp record for ${callsign}`);
        // On its way in: no turnaround drawn yet, so the share says whether it will push back.
        Object.assign(r, { phase: 'taxi-in', turnaround: null });
      }
      addAircraft(sim, { callsign: 'CPA1', type: 'B77W', role: 'arrival', terminal: 'T8', at: { kind: 'node', node: 'n45349123', arrivedVia: null } });
      return gatesFor(sim, 'CPA1');
    };
    expect(withIncoming({ departShare: 0.8, widebodyDepartShare: 0 })).toContain('g974788090');
    expect(withIncoming({ departShare: 0, widebodyDepartShare: 1 })).not.toContain('g974788090');
  });

  it("from one entrance: a B77W for T8 reaches one gate from S (the north pier's north face), and none once that's taken, but some from NC (1.14, C3 seed 3, BAW3934) (KJFK)", () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'BAW1', type: 'B77W', role: 'arrival', terminal: 'T8', at: { kind: 'node', node: 'n45349123', arrivedVia: null } });
    expect(gatesFor(sim, 'BAW1', 'rhS')).toEqual(['g1011515879']);
    addAircraft(sim, { callsign: 'PRK1', type: 'B77W', role: 'arrival', at: { kind: 'gate', gate: 'g1011515879' } });
    const any = gatesFor(sim, 'BAW1');
    expect(gatesFor(sim, 'BAW1', 'rhS')).toEqual([]);
    const nc = gatesFor(sim, 'BAW1', 'rhNC');
    expect(nc.length).toBeGreaterThan(0);
    expect(any).toEqual(expect.arrayContaining(nc));
  });

  it("leaves out a gate whose way in an arrival taxiing in to its gate will shut once it parks: a B77W stopped at NC isn't given one, then have it taken back (1.14, soak seed 9, CPA6089 behind CPA5278 at g1011515853) (KJFK)", () => {
    // Seed 1 gives the first B77W g1011515853 (checked below): one of five T8 gates tied for best
    // fit (3A.10), picked at random; seed 2 did under 1.14's random pick. Real sim throughout: both
    // taxi from the foot of NC's stub on 'taxi ramp via NC, monitor ramp'; the second waits at NC
    // while the first is still taxiing in.
    const sim = createSim(KJFK, { seed: 1 });
    const toNC = (callsign: string): void => {
      addAircraft(sim, { callsign, type: 'B77W', role: 'arrival', terminal: 'T8', at: { kind: 'node', node: 'n457816316', arrivedVia: null } });
      transmit(sim, `${callsign} taxi ramp via NC, monitor ramp`);
    };
    const rampRecord = (callsign: string) => sim.world.ramp.aircraft.find((r) => r.callsign === callsign);
    toNC('CPA5278');
    runUntil(sim, (e) => e.type === 'ramp-accepted', 10 * 60 * 10);
    expect(rampRecord('CPA5278')).toMatchObject({ phase: 'taxi-in', gate: 'g1011515853' });
    step(sim, 200); // clear of the stub's foot, where the second starts
    toNC('CPA6089');
    runUntil(sim, (e) => e.type === 'arrived' && e.callsign === 'CPA6089', 10 * 60 * 10);
    expect(rampRecord('CPA5278')).toMatchObject({ phase: 'taxi-in' });

    // Parked at g1011515853 the first shuts the way in to these (g1011515868 and g974788091 are the
    // ones this sim's geometry would give the second; the other five are seed 9's).
    const offered = gatesFor(sim, 'CPA6089', 'rhNC');
    for (const gate of ['g1011515868', 'g974788091', 'g1011515854', 'g1011515855', 'g1011515857', 'g1011515859', 'g1011515860']) expect(offered).not.toContain(gate);

    // Whatever it's given stays its: ramp doesn't take it back when the first parks.
    step(sim, 1);
    const given = rampRecord('CPA6089')?.gate;
    runUntil(sim, (e) => e.type === 'arrived-at-gate' && e.callsign === 'CPA5278', 10 * 60 * 10);
    step(sim, 5);
    expect(rampRecord('CPA6089')?.gate).toBe(given);
  });

  it("doesn't give a gate that shuts an entrance on an arrival ground has already cleared to it: a B738 handed to ramp at NC leaves the B789 cleared in behind it a gate from NC (3A.11, playtest A, seed 123: AAL1067 at 31C, BAW9506) (KJFK)", () => {
    // Real sim: the B738 taxis to NC and waits there, ground's; the B789 is cleared to NC behind
    // it; only then is the B738 handed to ramp. Parked at 31C (g974788094) a B738 leaves a B789
    // none of NC's 9 gates (investigations/t8-entrance-jam.md).
    const shut: { seed: number; gate: string | undefined }[] = [];
    for (let seed = 1; seed <= 20; seed++) {
      const sim = createSim(KJFK, { seed });
      addAircraft(sim, { callsign: 'AAL1', type: 'B738', role: 'arrival', airline: 'AAL', terminal: 'T8', at: { kind: 'node', node: 'n457816316', arrivedVia: null } });
      transmit(sim, 'AAL1 taxi ramp via NC');
      runUntil(sim, (e) => e.type === 'arrived' && e.callsign === 'AAL1', 10 * 60 * 10);
      // At A/NC: NC's stub is 5.4 m, so the B738 waiting at NC has its tail ~34 m back past the
      // stub's foot; A/NC is ~49 m back from the foot.
      addAircraft(sim, { callsign: 'BAW1', type: 'B789', role: 'arrival', airline: 'BAW', terminal: 'T8', at: { kind: 'node', node: 'n45366528', arrivedVia: null } });
      transmit(sim, 'BAW1 taxi ramp via NC');
      expect(gatesFor(sim, 'BAW1', 'rhNC').length).toBeGreaterThan(0);
      transmit(sim, 'AAL1 monitor ramp');
      runUntil(sim, (e) => e.type === 'ramp-accepted' && e.callsign === 'AAL1', 60 * 10);
      if (gatesFor(sim, 'BAW1', 'rhNC').length === 0) shut.push({ seed, gate: sim.world.ramp.aircraft.find((r) => r.callsign === 'AAL1')?.gate });
    }
    expect(shut).toEqual([]);
  }, 120_000);

  describe("an arrival isn't sent in past an entrance another is cleared to, where neither could get by (3B.7: the soak's seeds 1 and 2 at the peak, T4)", () => {
    /**
     * `type` is handed to ramp at T4's A10, with another, `other`, cleared to entrance `via` and
     * handed to ramp, held where it is for `delayS`. Where it's given a gate past that entrance, it
     * stops for that one's body there, and that one waits for it to be out of its own way in.
     * The gate it's given, and whether both reach theirs in 15 min.
     */
    function meet(seed: number, type: string, other: { type: string; node: string; arrivedVia: string; via: string }, delayS: number, filled: readonly string[] = []): { gate: string | undefined; both: boolean } {
      const sim = createSim(KJFK, { seed });
      for (const gate of filled) addAircraft(sim, { callsign: `PRK${gate}`, type: 'E175', role: 'arrival', at: { kind: 'gate', gate } });
      addAircraft(sim, { callsign: 'ARR1', type, role: 'arrival', terminal: 'T4', at: { kind: 'node', node: 'n1743805046', arrivedVia: 'w1353799847-n1743805046-n4058549682' } });
      addAircraft(sim, { callsign: 'ARR2', type: other.type, role: 'arrival', terminal: 'T4', at: { kind: 'node', node: other.node, arrivedVia: other.arrivedVia } });
      for (const text of ['ARR1 taxi ramp T4 via A10', `ARR2 taxi ramp T4 via ${other.via}, monitor ramp`, 'ARR2 hold', 'ARR1 monitor ramp']) transmit(sim, text);
      const at = new Set<string>();
      for (let t = 0; t < 15 * 60 * 10 && at.size < 2; t++) {
        if (t === delayS * 10) transmit(sim, 'ARR2 continue');
        step(sim, 1);
        for (const e of drainEvents(sim)) if (e.type === 'arrived-at-gate') at.add(e.callsign);
      }
      return { gate: sim.world.ramp.aircraft.find((r) => r.callsign === 'ARR1')?.gate, both: at.size === 2 };
    }
    const AT_G = { type: 'B77W', node: 'n1743805030', arrivedVia: 'w1356437398-n4058549682-n1743805030', via: 'G' };
    const AT_HB = { type: 'B77W', node: 'n4057398096', arrivedVia: 'w1356437398-n4057398096-n4058549682', via: 'A HB' };

    it('one that gets to G while the other is on its way there', () => {
      const stuck: number[] = [];
      for (let delayS = 60; delayS <= 100; delayS += 4) if (!meet(1, 'A359', AT_G, delayS).both) stuck.push(delayS);
      expect(stuck).toEqual([]);
    }, 60_000);

    it('one at HB, T4 nearly full: the other is given a gate that isn’t past it', () => {
      // All a B77W at A10 could have but B49 (g1256904537), past HB, and g744203532.
      const filled = ['g1009805341', 'g1010401533', 'g1010401553', 'g1010401554', 'g1010401563', 'g1010401566', 'g1256904536', 'g1442037648', 'g744203517', 'g744203519', 'g744203521', 'g744203522', 'g744203523', 'g744203524', 'g744203525', 'g744203526', 'g744203529', 'g744203530', 'g744203534', 'g744203540', 'g744203545', 'g744203549'];
      const got = Array.from({ length: 8 }, (_, i) => meet(i + 1, 'B77W', AT_HB, 0, filled));
      expect(got).toEqual(got.map(() => ({ gate: 'g744203532', both: true })));
    }, 60_000);

    it('with only a gate past it left, it’s still given that one: a preference, so two can’t refuse each other for good', () => {
      const sim = createSim(KJFK, { seed: 1 });
      const left = 'g1256904537';
      addAircraft(sim, { callsign: 'ARR1', type: 'B77W', role: 'arrival', terminal: 'T4', at: { kind: 'node', node: 'n1743805046', arrivedVia: 'w1353799847-n1743805046-n4058549682' } });
      for (let n = 0, free = gatesFor(sim, 'ARR1', 'rhA10'); free.length > 1; free = gatesFor(sim, 'ARR1', 'rhA10')) {
        const gate = free.find((g) => g !== left);
        if (!gate || n > 60) throw new Error(`can't leave ${left} alone: ${free.join(' ')}`);
        addAircraft(sim, { callsign: `PRK${n++}`, type: 'E175', role: 'arrival', at: { kind: 'gate', gate } });
      }
      addAircraft(sim, { callsign: 'ARR2', type: AT_HB.type, role: 'arrival', terminal: 'T4', at: { kind: 'node', node: AT_HB.node, arrivedVia: AT_HB.arrivedVia } });
      for (const text of ['ARR1 taxi ramp T4 via A10', 'ARR2 taxi ramp T4 via A HB, monitor ramp', 'ARR1 monitor ramp']) transmit(sim, text);
      step(sim, 20);
      expect(sim.world.ramp.aircraft.find((r) => r.callsign === 'ARR1')?.gate).toBe(left);
    });
  });

  it("says so, once, when an entrance an arrival is cleared to stops offering it a gate, naming the entrances that still do; not when it keeps one (3A.11) (KJFK)", () => {
    const closedAfterParking = (gate: string): SimEvent[] => {
      const sim = createSim(KJFK, { seed: 1 });
      addAircraft(sim, { callsign: 'BAW1', type: 'B789', role: 'arrival', airline: 'BAW', terminal: 'T8', at: { kind: 'node', node: 'n45366528', arrivedVia: null } });
      transmit(sim, 'BAW1 taxi ramp via NC');
      step(sim, 20);
      expect(drainEvents(sim).filter((e) => e.type === 'ramp-entrance-closed')).toEqual([]);
      addAircraft(sim, { callsign: 'PRK1', type: 'B738', role: 'arrival', at: { kind: 'gate', gate } });
      step(sim, 30);
      return drainEvents(sim).filter((e) => e.type === 'ramp-entrance-closed');
    };
    // A B738 at 31C leaves a B789 none of NC's gates (investigations/t8-entrance-jam.md); TA keeps 11.
    const events = closedAfterParking('g974788094');
    expect(events).toEqual([{ tick: expect.any(Number), type: 'ramp-entrance-closed', callsign: 'BAW1', rampHandoff: 'rhNC', entrance: 'NC', terminal: 'T8', others: expect.arrayContaining(['TA']) }]);
    expect(events[0]?.type === 'ramp-entrance-closed' && events[0].others).not.toContain('NC');
    // At 33 it leaves NC all 9.
    expect(closedAfterParking('g1011515861')).toEqual([]);
  });
});

describe('departures', () => {
  it("don't push out by an entrance an arrival is cleared to: wait at the gate until it's gone in, and both finish (1.14, C3 seed 1 at T5's F) (KJFK)", () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'JBU1603', type: 'A320', at: { kind: 'gate', gate: 'g1010408643' } });
    // 723 m up A from A/F, cleared in by F, the one way out for T5's A320s on that lane.
    addAircraft(sim, { callsign: 'JBU2739', type: 'A320', role: 'arrival', airline: 'JBU', terminal: 'T5', at: { kind: 'node', node: 'n45369035', arrivedVia: 'w1356437398-n45369035-n46582682' } });
    transmit(sim, 'JBU2739 taxi ramp via A F, monitor ramp');
    const events: SimEvent[] = [];
    for (let t = 0; t < 15 * 60 * 10; t++) {
      step(sim, 1);
      events.push(...drainEvents(sim));
      if (events.some((e) => e.type === 'check-in') && events.some((e) => e.type === 'arrived-at-gate')) break;
    }
    const tickOf = (type: string, callsign: string) => events.find((e) => e.type === type && e.callsign === callsign)?.tick ?? Infinity;
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
    expect(tickOf('arrived-at-gate', 'JBU2739')).toBeLessThan(Infinity);
    expect(tickOf('check-in', 'JBU1603')).toBeLessThan(Infinity);
    expect(tickOf('pushback', 'JBU1603')).toBeGreaterThan(tickOf('ramp-accepted', 'JBU2739'));
  });

  it("go out an exit marked for arrivals when no other serves them (Q's run: every entrance accessible by all)", () => {
    const arrivalsOnly = indexAirport(
      loadAirport(testAirport, { formatVersion: 1, airport: 'TEST', rampHandoffs: { patch: [{ id: 'rh7', use: 'arrivals' }, { id: 'rhTB', use: 'arrivals' }] } }),
    );
    const plan = departurePlanFor(createSim(arrivalsOnly, { seed: 1 }), 'T1-1', 'A320');
    expect('unable' in plan ? plan.unable : plan.rampHandoff).toMatch(/^rh(7|TB)$/);
  });

  it('push back after boarding: tail-first out of the stand and north onto lane 7, ending nose on l7A facing south toward the ramp edge (TEST T1-1)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'gate', gate: 'T1-1' } });
    const events = runUntil(sim, (e) => e.type === 'pushback', 90 * 10 + 1);
    expect(events).toEqual([{ type: 'pushback', tick: sim.world.tick, callsign: 'DAL4', gate: 'T1-1' }]);
    expect(sim.world.tick).toBeGreaterThanOrEqual(30 * 10);
    let last = getAircraft(sim, 'DAL4');
    expect(last.status).toBe('pushing-back');
    // Until it stops: backward, never faster than the push speed, its nose always facing the gate's way.
    for (let t = 0; t < 3000 && !(last.speedMps === 0 && last.location.kind === 'node' && last.location.node === 'l7A'); t++) {
      step(sim, 1);
      const now = getAircraft(sim, 'DAL4');
      expect(now.status).toBe('pushing-back');
      expect(now.speedMps).toBeLessThanOrEqual(1.5 + 1e-9);
      const moved: [number, number] = [now.nose[0] - last.nose[0], now.nose[1] - last.nose[1]];
      const rad = ((now.headingDeg ?? NaN) * Math.PI) / 180;
      expect(moved[0] * Math.sin(rad) + moved[1] * Math.cos(rad)).toBeLessThanOrEqual(1e-9);
      last = now;
    }
    // Pushed: on lane 7, nose on l7A, facing south (toward rb7), tail north up the lane.
    expect(last.location).toEqual({ kind: 'node', node: 'l7A', arrivedVia: 'l7A-l7B' });
    expect(last.headingDeg).toBeCloseTo(180, 6);
    expect(last.speedMps).toBe(0);
    expect(last.nose).toEqual([-800, 400]);
    expect(drainEvents(sim)).toEqual([]);
  });

  it('acceptance: gate → pushback → ramp edge → check-in on 7, then ground, whose taxi from there resolves (TEST T1-2)', () => {
    const sim = createSim(TEST, { seed: 3 });
    addAircraft(sim, { callsign: 'JBU1', type: 'A321', airline: 'JBU', at: { kind: 'gate', gate: 'T1-2' } });
    const cruise = sim.world.aircraft[0]?.cruiseMps;
    const events = runUntil(sim, (e) => e.type === 'check-in', 10 * 60 * 10);
    expect(events.map((e) => e.type)).toEqual(['pushback', 'check-in']);
    expect(events.at(-1)).toEqual({ type: 'check-in', tick: sim.world.tick, callsign: 'JBU1', rampHandoff: 'rh7', taxilane: '7', atis: atisOf(sim).letter, release: null });
    const jbu = getAircraft(sim, 'JBU1');
    // Ground's now, stopped with its nose on the ramp edge, having come down lane 7, at its own speed again.
    expect(jbu).toMatchObject({ controller: 'ground', status: 'idle', speedMps: 0, clearance: null });
    expect(jbu.location).toEqual({ kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' });
    expect(sim.world.aircraft[0]?.cruiseMps).toBe(cruise);
    expect(sim.world.aircraft[0]?.motion).toBe('taxi');
    expect(getGate(sim, 'T1-2').occupant).toBeNull();
    transmit(sim, 'JBU1 taxi 27 via #7 L:A');
    expect(drainEvents(sim).map((e) => e.type)).toEqual(['command-applied']);
    expect(getAircraft(sim, 'JBU1').clearance?.path.nodes.slice(0, 3)).toEqual(['rb7', 'a7', 'aD']);
    step(sim, 100);
    expect(getAircraft(sim, 'JBU1').speedMps).toBeGreaterThan(0);
  });

  it('acceptance: gate → pushback → ramp edge → check-in on Kilo Foxtrot, then a taxi to 31L from there resolves (KJFK T4)', () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', airline: 'DAL', at: { kind: 'gate', gate: 'g1009800796' } });
    expect(getAircraft(sim, 'DAL4')).toMatchObject({ controller: 'ramp', status: 'parked' });
    const events = runUntil(sim, (e) => e.type === 'check-in', 10 * 60 * 10);
    expect(events.map((e) => e.type)).toEqual(['pushback', 'check-in']);
    expect(events.at(-1)).toEqual({ type: 'check-in', tick: sim.world.tick, callsign: 'DAL4', rampHandoff: 'rhKF', taxilane: 'KF', atis: atisOf(sim).letter, release: null });
    const dal4 = getAircraft(sim, 'DAL4');
    expect(dal4).toMatchObject({ controller: 'ground', status: 'idle', speedMps: 0 });
    expect(dal4.location).toMatchObject({ kind: 'node', node: KJFK.airport.rampHandoffs.find((h) => h.id === 'rhKF')?.node });
    // It came out over ramp lanes only.
    const track = sim.world.aircraft[0]?.track;
    expect(track?.edges.every((id) => KJFK.edges.get(id)?.kind === 'rampLane')).toBe(true);
    transmit(sim, 'DAL4 taxi 31L via KF L:A G Z');
    expect(drainEvents(sim).map((e) => e.type)).toEqual(['command-applied']);
    expect(getAircraft(sim, 'DAL4').clearance?.path.destination).toMatchObject({ kind: 'runway', runwayEnd: '31L' });
  });
});

describe('ramp entrances an arrival can use (entrancesFor, P.7)', () => {
  it("lists each entrance serving the arrival's terminal, with no gates when its terminal is full (TEST T2, both gates taken)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'UAE1', type: 'A320', role: 'arrival', at: { kind: 'gate', gate: 'T2-B1' } });
    addAircraft(sim, { callsign: 'UAE2', type: 'A320', role: 'arrival', at: { kind: 'gate', gate: 'T2-B2' } });
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    expect(entrancesFor(sim, 'BAW1')).toEqual([
      { id: 'rhTB', name: 'TB', gates: [] },
      { id: 'rhTC', name: 'TC', gates: [] },
    ]);
  });

  it('agrees with gatesFor: the union over entrances is every gate the arrival can be given (KJFK T1, a B77W)', () => {
    const sim = createSim(KJFK, { seed: 1 });
    addAircraft(sim, { callsign: 'EVA1', type: 'B77W', role: 'arrival', terminal: 'T1', at: { kind: 'node', node: 'n45349123', arrivedVia: null } });
    const entrances = entrancesFor(sim, 'EVA1');
    expect(entrances.length).toBeGreaterThan(0);
    expect(entrances.some((e) => e.gates.length > 0)).toBe(true);
    const union = [...new Set(entrances.flatMap((e) => e.gates))].sort();
    expect(union).toEqual(gatesFor(sim, 'EVA1'));
  });

  it('is empty for a departure, and for an arrival ramp has already given a gate (TEST)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', role: 'departure', at: { kind: 'gate', gate: 'T2-B1' } });
    addAircraft(sim, { callsign: 'UAE2', type: 'A320', role: 'arrival', at: { kind: 'gate', gate: 'T2-B2' } });
    expect(entrancesFor(sim, 'DAL4')).toEqual([]);
    expect(entrancesFor(sim, 'UAE2')).toEqual([]);
  });
});

describe('whether an arrival could be given a gate now (gateOpenFor, review-fixes 1.6)', () => {
  it('yes; no once its terminal is full; null for a departure, and for an arrival ramp has already given one (TEST T2)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    expect(gateOpenFor(sim, 'BAW1')).toBe(true);
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', role: 'departure', at: { kind: 'gate', gate: 'T2-B1' } });
    addAircraft(sim, { callsign: 'UAE2', type: 'A320', role: 'arrival', at: { kind: 'gate', gate: 'T2-B2' } });
    expect(gateOpenFor(sim, 'BAW1')).toBe(false);
    expect(gateOpenFor(sim, 'DAL4')).toBeNull();
    expect(gateOpenFor(sim, 'UAE2')).toBeNull();
  });

  it('agrees with entrancesFor, which lists every gate, at every KJFK terminal for three sizes, and at T7 once its A388 stands are taken', () => {
    /** An arrival for `terminal`, and both answers: this one's, and what entrancesFor's lists say. */
    const asked = (type: string, terminal: string, taken: readonly string[] = []) => {
      const sim = createSim(KJFK, { seed: 1 });
      addAircraft(sim, { callsign: 'EVA1', type, role: 'arrival', terminal, at: { kind: 'node', node: 'n45349123', arrivedVia: null } });
      taken.forEach((gate, i) => addAircraft(sim, { callsign: `UAE${i + 1}`, type: 'A320', role: 'arrival', at: { kind: 'gate', gate } }));
      const entrances = entrancesFor(sim, 'EVA1');
      const gates = entrances.flatMap((e) => e.gates);
      return { open: gateOpenFor(sim, 'EVA1'), listed: entrances.length === 0 ? null : gates.length > 0, gates: [...new Set(gates)] };
    };
    for (const type of ['A320', 'B77W', 'A388']) {
      for (const { id } of KJFK.airport.terminals) {
        const { open, listed } = asked(type, id);
        expect(open, `${type} at ${id}`).toBe(listed);
      }
    }
    const { open, gates } = asked('A388', 'T7');
    expect(open).toBe(true);
    expect(asked('A388', 'T7', gates)).toEqual({ open: false, listed: false, gates: [] });
  });
});

describe('ramp metering (3B.4; PRD §8.3: held at the gate when departures back up)', () => {
  /** Junctions far enough apart to stage departures at, waiting with no clearance. */
  const SPOTS = ['aW', 'aK', 'a7', 'aD', 'aTB', 'aC', 'aTC', 'aJ', 'aP1', 'aP2', 'aE', 'bE1', 'bD', 'bC', 'bE2', 'bF', 'eW', 'eE', 'cHS', 'dHS'];

  /** TEST with departures out (anywhere, not airborne) up to metering's capacity, and DAL1–DAL3 at T1-1, T1-2 and T2-B1, ready to push. */
  function backedUp(): { sim: Sim; out: string[] } {
    const sim = createSim(TEST, { seed: 1 });
    const capacity = meterCapacity(sim);
    if (capacity > SPOTS.length) throw new Error(`capacity ${capacity}: more than the ${SPOTS.length} spots`);
    const out = SPOTS.slice(0, capacity).map((node, i) => {
      const via = edgesAt(TEST, node)[0];
      if (!via) throw new Error(`no edge at ${node}`);
      addAircraft(sim, { callsign: `OUT${i}`, type: 'A320', at: { kind: 'node', node, arrivedVia: via.id } });
      return `OUT${i}`;
    });
    for (const [i, gate] of ['T1-1', 'T1-2', 'T2-B1'].entries()) addAircraft(sim, { callsign: `DAL${i + 1}`, type: 'A320', at: { kind: 'gate', gate } });
    for (const [i, r] of sim.world.ramp.aircraft.entries()) r.readyTick = 10 + i;
    return { sim, out };
  }

  it("backed up: a departure due to push stays at its gate and doesn't call; the hold is recorded, traffic's at first, then the player's once the ones out have waited 30 s for a clearance", () => {
    const { sim } = backedUp();
    step(sim, 20);
    const events = drainEvents(sim);
    expect(events.filter((e) => e.type === 'pushback' || e.type === 'check-in')).toEqual([]);
    expect(sim.world.ramp.aircraft.map((r) => r.phase)).toEqual(['at-gate', 'at-gate', 'at-gate']);
    expect(getGateHolds(sim).map((h) => [h.callsign, h.cause, h.toTick])).toEqual([
      ['DAL1', 'traffic', null],
      ['DAL2', 'traffic', null],
      ['DAL3', 'traffic', null],
    ]);
    expect(events.filter((e) => e.type === 'metering')).toEqual([{ tick: 10, type: 'metering', callsign: null, on: true, cause: 'traffic' }]);
    expect(waitingOf(sim, 'DAL1')).toEqual({ kind: 'gate-hold', cause: 'traffic', sinceTick: 10 });
    // The ones out have no clearance: 30 s on, the backup is the player's.
    step(sim, 300);
    expect(getGateHolds(sim).filter((h) => h.toTick === null).map((h) => [h.callsign, h.cause])).toEqual([
      ['DAL1', 'player'],
      ['DAL2', 'player'],
      ['DAL3', 'player'],
    ]);
  });

  it('released one at a time as the backup clears, oldest first; each hold closes, and the released ones push and call', () => {
    const { sim, out } = backedUp();
    step(sim, 20);
    drainEvents(sim);
    // One out of the way: room for one.
    removeAircraft(sim, out[0] ?? '');
    step(sim, 1);
    expect(sim.world.ramp.aircraft.map((r) => [r.callsign, r.phase === 'at-gate' ? 'held' : 'released'])).toEqual([
      ['DAL1', 'released'],
      ['DAL2', 'held'],
      ['DAL3', 'held'],
    ]);
    expect(getGateHolds(sim).find((h) => h.callsign === 'DAL1')?.toTick).toBe(sim.world.tick);
    // All clear: metering stops, and the rest go.
    for (const cs of out.slice(1)) removeAircraft(sim, cs);
    step(sim, 1);
    expect(getGateHolds(sim).filter((h) => h.toTick === null)).toEqual([]);
    expect(drainEvents(sim).filter((e) => e.type === 'metering')).toEqual([{ tick: sim.world.tick, type: 'metering', callsign: null, on: false, cause: null }]);
    const events: SimEvent[] = [];
    for (let t = 0; t < 3000; t++) {
      step(sim, 1);
      events.push(...drainEvents(sim));
    }
    // DAL2 pushes, then waits behind DAL1 on T1's lane (no one clears DAL1); DAL3, from T2, calls.
    expect(events.map((e) => `${e.callsign}:${e.type}`)).toEqual(expect.arrayContaining(['DAL2:pushback', 'DAL3:check-in']));
  });
});
