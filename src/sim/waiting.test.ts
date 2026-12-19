// What an aircraft is waiting on, and since when (playtest PLAN P.1; Q's note: "any issues
// (waiting for runway crossing permission, can't go forward, awaiting instructions, awaiting gate
// assignment, awaiting takeoff slot)"). Read only: nothing here moves differently.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { addAircraft, applyCommand, createSim, drainEvents, step, waitingOf, type Sim, type SimEvent } from './sim.ts';
import { parseTerse } from './terse.ts';
import { TICK_HZ } from './movement.ts';
import { TUG_DELAY_S } from './tow.ts';
import { chargeOf, needsPlayer } from './delay.ts';

const TEST = indexAirport(loadAirport(testAirport));
const KJFK = indexAirport(loadAirport(kjfkBase, kjfkOverrides));

/** Applies a terse command, which must parse. */
function transmit(sim: Sim, text: string): void {
  const result = parseTerse(text);
  if (!result.ok) throw new Error(`'${text}' doesn't parse: ${result.error.message}`);
  applyCommand(sim, result.command);
}

/** Steps one tick at a time until an event matches `until`; every event drained on the way, that one last. */
function runUntil(sim: Sim, until: (e: SimEvent) => boolean, maxTicks: number): SimEvent[] {
  const seen: SimEvent[] = [];
  for (let t = 0; t < maxTicks; t++) {
    step(sim, 1);
    for (const e of drainEvents(sim)) {
      seen.push(e);
      if (until(e)) return seen;
    }
  }
  throw new Error(`no matching event in ${maxTicks} ticks`);
}

describe('waitingOf', () => {
  it("an aircraft added idle on ground's frequency waits for instructions, since the first tick (TEST)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aP2', arrivedVia: 'aP1-aP2' } });
    step(sim, 50);
    expect(waitingOf(sim, 'DAL4')).toEqual({ kind: 'instructions', sinceTick: 1 });
  });

  it('with a tug called (3A.8) it waits for the tug, due when it comes, before anything else; being towed back it waits on nothing (TEST)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aTC', arrivedVia: 'aC-aTC' } });
    step(sim, 50);
    transmit(sim, 'DAL4 hold');
    transmit(sim, 'DAL4 tow');
    const dueTick = 50 + TUG_DELAY_S * TICK_HZ;
    step(sim, 10);
    expect(waitingOf(sim, 'DAL4')).toEqual({ kind: 'tug', phase: 'coming', dueTick, sinceTick: 1 });
    step(sim, dueTick - sim.world.tick + 20);
    expect(sim.world.tows[0]?.phase).toBe('towing');
    expect(waitingOf(sim, 'DAL4')).toBeNull();
  });

  it('is null while taxiing; at its departure hold with no handoff it waits for the handoff to tower, since it stopped (TEST 27)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aP2', arrivedVia: 'aP1-aP2' } });
    transmit(sim, 'DAL4 taxi 27 via A');
    step(sim, 50);
    expect(waitingOf(sim, 'DAL4'), 'taxiing').toBeNull();
    const arrived = runUntil(sim, (e) => e.type === 'arrived' && e.callsign === 'DAL4', 3000).at(-1);
    step(sim, 100);
    expect(waitingOf(sim, 'DAL4')).toEqual({ kind: 'handoff', facility: 'tower', sinceTick: arrived?.tick });
  });

  it("handed to tower, it's in the departure queue with tower's reason: its beat, then an aircraft on the runway (TEST 27)", () => {
    const sim = createSim(TEST, { seed: 1 });
    // On the runway with no clearance from tower: nose on the centreline at D (as tower.test.ts).
    addAircraft(sim, { callsign: 'JBU11', type: 'A320', at: { kind: 'node', node: 'r1D', arrivedVia: 'dHN-r1D' } });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aP2', arrivedVia: 'aP1-aP2' } });
    transmit(sim, 'DAL4 taxi 27 via A, monitor tower');
    const events = runUntil(sim, (e) => e.type === 'tower-accepted', 3000);
    const arrived = events.find((e) => e.type === 'arrived' && e.callsign === 'DAL4');
    step(sim, 1);
    expect(waitingOf(sim, 'DAL4')).toEqual({ kind: 'departure-queue', runwayEnd: '27', hold: { kind: 'beat' }, sinceTick: arrived?.tick });
    step(sim, 100);
    expect(waitingOf(sim, 'DAL4')).toEqual({ kind: 'departure-queue', runwayEnd: '27', hold: { kind: 'runway-occupied', callsign: 'JBU11' }, sinceTick: arrived?.tick });
  });

  it('stopped behind traffic, it waits for that aircraft, since it stopped (TEST 27)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'LEAD1', type: 'B738', at: { kind: 'node', node: 'aE', arrivedVia: 'aP2-aE' } });
    addAircraft(sim, { callsign: 'FOLL2', type: 'B738', at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } });
    transmit(sim, 'LEAD1 taxi 27 via A');
    transmit(sim, 'FOLL2 taxi 27 via A');
    let stopped: number | null = null;
    for (let t = 0; t < 3000 && stopped === null; t++) {
      step(sim, 1);
      if (sim.world.aircraft.find((a) => a.callsign === 'FOLL2')?.status === 'stopped-for-traffic') stopped = sim.world.tick;
    }
    if (stopped === null) throw new Error('FOLL2 never stopped for traffic');
    step(sim, 100);
    expect(waitingOf(sim, 'FOLL2')).toEqual({ kind: 'traffic', behind: 'LEAD1', sinceTick: expect.any(Number) });
    expect(waitingOf(sim, 'FOLL2')?.sinceTick).toBeLessThanOrEqual(stopped);
  });

  it('at a runway hold line: crossing not requested, then requested, then held with tower\'s reason, all one wait (TEST, 27 on D)', () => {
    const sim = createSim(TEST, { seed: 1 });
    // Southbound on D, to the hardstand across 27: it stops at hDN (as tower.test.ts).
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    transmit(sim, 'DAL4 taxi hardstand via D B G');
    const held = runUntil(sim, (e) => e.type === 'holding-short', 600).at(-1);
    const since = held?.tick;
    step(sim, 10);
    expect(waitingOf(sim, 'DAL4')).toEqual({ kind: 'crossing', runways: ['27'], state: 'not-requested', reason: null, sinceTick: since });
    // 60 s out: inside tower's 80 s window, so the crossing is held.
    addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 60 * 69.45 } });
    transmit(sim, 'DAL4 request-crossing');
    step(sim, 1);
    expect(waitingOf(sim, 'DAL4')).toEqual({ kind: 'crossing', runways: ['27'], state: 'requested', reason: null, sinceTick: since });
    runUntil(sim, (e) => e.type === 'crossing-held', 100);
    expect(waitingOf(sim, 'DAL4')).toEqual({ kind: 'crossing', runways: ['27'], state: 'held', reason: 'traffic on final', sinceTick: since });
  });

  it("at the hold line of a runway the configuration doesn't use: not tower's, the player's cross (TEST west-27, 18/36 on A; crossings 3)", () => {
    const sim = createSim(TEST, { seed: 1, configuration: 'west-27' });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aJ', arrivedVia: 'aTC-aJ' } });
    transmit(sim, 'DAL4 taxi 27 via A');
    const held = runUntil(sim, (e) => e.type === 'holding-short', 600).at(-1);
    expect(held).toMatchObject({ holdShort: 'hAW' });
    step(sim, 10);
    expect(waitingOf(sim, 'DAL4')).toEqual({ kind: 'crossing', runways: ['18'], state: 'unused', reason: null, sinceTick: held?.tick });
  });

  it("at a runway hold line with tower's approval, not yet told to cross: approved, and still the player's (TEST, 27 on D; review-fixes 1.3)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    transmit(sim, 'DAL4 taxi hardstand via D B G');
    const held = runUntil(sim, (e) => e.type === 'holding-short', 600).at(-1);
    step(sim, 100);
    transmit(sim, 'DAL4 request-crossing');
    const approved = runUntil(sim, (e) => e.type === 'crossing-approved', 100).at(-1);
    expect(waitingOf(sim, 'DAL4')).toEqual({ kind: 'crossing', runways: ['27'], state: 'approved', reason: null, approvedTick: approved?.tick, sinceTick: held?.tick });
    const dal4 = sim.world.aircraft.find((a) => a.callsign === 'DAL4');
    if (!dal4) throw new Error('no DAL4');
    expect(chargeOf(sim, dal4)).toEqual({ to: 'player', cause: 'crossing' });
  });

  it('cleared to cross while holding short, it waits on nothing, even before the next tick moves it (TEST, 27 on D; Q\'s freeze, 2026-11-23)', () => {
    // Q's session froze: "AIC2376: holding short, but its next stop is end". A command applies
    // at once, but the status is the last tick's: until the next tick the aircraft still reads
    // holding-short, with the hold line it was at no longer a stop.
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    transmit(sim, 'DAL4 taxi hardstand via D B G');
    runUntil(sim, (e) => e.type === 'holding-short', 600);
    transmit(sim, 'DAL4 request-crossing');
    runUntil(sim, (e) => e.type === 'crossing-approved', 100);
    transmit(sim, 'DAL4 cross 27');
    expect(waitingOf(sim, 'DAL4')).toBeNull();
    step(sim, 1);
    expect(waitingOf(sim, 'DAL4')).toBeNull();
  });

  it("at one of its clearance's hold-shorts it waits for continue; told to hold position, it waits for that (TEST)", () => {
    const sim = createSim(TEST, { seed: 1 });
    // Off 27 at D, northbound: holds short of A at dI (as sim.test.ts).
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'dHN', arrivedVia: 'dHN-r1D' } });
    transmit(sim, 'DAL4 taxi ramp T1 via D A');
    transmit(sim, 'DAL4 hs A');
    const held = runUntil(sim, (e) => e.type === 'holding-short', 600).at(-1);
    step(sim, 10);
    expect(waitingOf(sim, 'DAL4')).toEqual({ kind: 'hold-short', target: { kind: 'taxiway', name: 'A' }, sinceTick: held?.tick });
    transmit(sim, 'DAL4 continue');
    step(sim, 50);
    expect(waitingOf(sim, 'DAL4'), 'moving again').toBeNull();
    transmit(sim, 'DAL4 hold');
    let stopped: number | null = null;
    for (let t = 0; t < 300 && stopped === null; t++) {
      step(sim, 1);
      if (sim.world.aircraft.find((a) => a.callsign === 'DAL4')?.v === 0) stopped = sim.world.tick;
    }
    step(sim, 10);
    expect(waitingOf(sim, 'DAL4')).toEqual({ kind: 'hold-position', sinceTick: stopped });
  });

  it('at a ramp entrance: waits for the handoff to ramp, then, with no gate it can take, for a gate (TEST T2, both gates taken)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'UAE1', type: 'A320', role: 'arrival', at: { kind: 'gate', gate: 'T2-B1' } });
    addAircraft(sim, { callsign: 'UAE2', type: 'A320', role: 'arrival', at: { kind: 'gate', gate: 'T2-B2' } });
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', airline: 'BAW', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    transmit(sim, 'BAW1 taxi ramp via TC');
    const arrived = runUntil(sim, (e) => e.type === 'arrived' && e.callsign === 'BAW1', 10 * 60 * 10).at(-1);
    step(sim, 10);
    expect(waitingOf(sim, 'BAW1')).toEqual({ kind: 'handoff', facility: 'ramp', sinceTick: arrived?.tick });
    transmit(sim, 'BAW1 monitor ramp');
    runUntil(sim, (e) => e.type === 'ramp-waiting', 100);
    step(sim, 1);
    expect(waitingOf(sim, 'BAW1')).toEqual({ kind: 'gate', terminal: 'T2', sinceTick: arrived?.tick });
  });

  it("at a ramp entrance, handed to ramp and given a gate, but not yet taken in (another ramp movement in its way in): waiting on ramp, the system's, not the player's (KJFK, two A320s to T4 via KG; review-fixes 1.1)", () => {
    // remove-aircraft.test.ts's recipe: KG's stub foot, n9316949012; the second arrives while the
    // first is still on its way in. (On TEST T2 the second is taken in at once.)
    const sim = createSim(KJFK, { seed: 1 });
    const phaseOf = (callsign: string) => sim.world.ramp.aircraft.find((r) => r.callsign === callsign)?.phase;
    const toKG = (callsign: string) => {
      addAircraft(sim, { callsign, type: 'A320', role: 'arrival', terminal: 'T4', at: { kind: 'node', node: 'n9316949012', arrivedVia: null } });
      transmit(sim, `${callsign} taxi ramp via KG, monitor ramp`);
    };
    toKG('DAL1');
    for (let t = 0; t < 6000 && phaseOf('DAL1') !== 'taxi-in'; t++) step(sim, 1);
    expect(phaseOf('DAL1'), 'DAL1 taken in').toBe('taxi-in');
    step(sim, 150); // clear of the foot
    toKG('DAL2');
    let arrived: number | null = null;
    for (let t = 0; t < 6000 && phaseOf('DAL2') === undefined; t++) {
      step(sim, 1);
      for (const e of drainEvents(sim)) if (e.type === 'arrived' && e.callsign === 'DAL2') arrived = e.tick;
    }
    step(sim, 10);
    // Given a gate, held for it, still ground's: ramp hasn't admitted its way in yet.
    const record = sim.world.ramp.aircraft.find((r) => r.callsign === 'DAL2');
    expect(record?.phase, 'DAL2 called, not taken in').toBe('called');
    const dal2 = sim.world.aircraft.find((a) => a.callsign === 'DAL2');
    if (!dal2 || !record || arrived === null) throw new Error('DAL2 missing, or never arrived');
    expect(dal2.controller).toBe('ground');
    expect(waitingOf(sim, 'DAL2')).toEqual({ kind: 'taxi-in', gate: record.gate, sinceTick: arrived });
    expect(chargeOf(sim, dal2)).toEqual({ to: 'system' });
    expect(needsPlayer(sim)).not.toContain('DAL2');
  });

  it("in the departure queue behind a departure: lined up in its pause, then held for spacing until the tick it rolls (TEST 27)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'LEAD1', type: 'B738', at: { kind: 'node', node: 'aE', arrivedVia: 'aP2-aE' } });
    addAircraft(sim, { callsign: 'FOLL2', type: 'B738', at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } });
    transmit(sim, 'LEAD1 taxi 27 via A, monitor tower');
    transmit(sim, 'FOLL2 taxi 27 via A, monitor tower');
    const holds: { kind: string; untilTick?: number }[] = [];
    let roll: number | null = null;
    for (let t = 0; t < 6000 && roll === null; t++) {
      step(sim, 1);
      const w = waitingOf(sim, 'FOLL2');
      if (w?.kind === 'departure-queue' && w.hold && holds.at(-1)?.kind !== w.hold.kind) holds.push(w.hold);
      for (const e of drainEvents(sim)) if (e.type === 'takeoff-roll' && e.callsign === 'FOLL2') roll = e.tick;
    }
    const kinds = holds.map((h) => h.kind);
    expect(kinds).toContain('rolling');
    expect(kinds).toContain('spacing');
    const spacing = holds.findLast((h) => h.kind === 'spacing');
    expect(spacing?.untilTick).toBeLessThanOrEqual(roll ?? -1);
  });

  it('in the departure queue with an arrival on final it would not fit ahead of: held for that arrival (TEST 27)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aP2', arrivedVia: 'aP1-aP2' } });
    transmit(sim, 'DAL4 taxi 27 via A, monitor tower');
    runUntil(sim, (e) => e.type === 'tower-accepted', 3000);
    addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 60 * 69.45 } });
    step(sim, 40);
    expect(waitingOf(sim, 'DAL4')).toMatchObject({ kind: 'departure-queue', hold: { kind: 'arrival', callsign: 'BAW175' } });
  });

  it('an arrival on final waits on nothing; clear of the runway and on ground, it waits for instructions (TEST 27)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 3000 } });
    step(sim, 10);
    expect(waitingOf(sim, 'BAW175'), 'on final').toBeNull();
    const call = runUntil(sim, (e) => e.type === 'clear-of-runway', 3000).at(-1);
    step(sim, 10);
    const waiting = waitingOf(sim, 'BAW175');
    expect(waiting).toMatchObject({ kind: 'instructions' });
    expect(waiting?.sinceTick).toBeLessThanOrEqual(call?.tick ?? -1);
  });
});
