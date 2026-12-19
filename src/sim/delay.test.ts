// Delay accounting (Phase 3 PLAN 3B.6; PRD §4.4, §9.3): what's the player's delay and what isn't.

import { describe, expect, it } from 'vitest';
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { chargeOf, missIsPlayers, needsOf, needsPlayer, playerDelayS, systemDelayS } from './delay.ts';
import { TICK_HZ } from './movement.ts';
import { RELEASE_WINDOW_S } from './release.ts';
import { addAircraft, applyCommand, createSim, drainEvents, getAircraft, listAircraft, step, type Sim, type SimEvent } from './sim.ts';
import { parseTerse } from './terse.ts';
import type { AircraftDelay } from './world.ts';

const TEST = indexAirport(loadAirport(testAirport));

function transmit(sim: Sim, text: string): void {
  const result = parseTerse(text);
  if (!result.ok) throw new Error(`'${text}' doesn't parse: ${result.error.message}`);
  applyCommand(sim, result.command);
}

/** Steps one tick at a time until an event matches `until`; every event drained on the way, that one last. */
function runUntil(sim: Sim, until: (e: SimEvent) => boolean, maxTicks = 6000): SimEvent[] {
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

function aircraft(sim: Sim, callsign: string) {
  const ac = sim.world.aircraft.find((a) => a.callsign === callsign);
  if (!ac) throw new Error(`no ${callsign}`);
  return ac;
}

/** A departure on A near 27's front hold. */
function departure(sim: Sim, callsign = 'DAL1', release: { tick: number } | null = null): void {
  addAircraft(sim, { callsign, type: 'B738', at: { kind: 'node', node: 'aE', arrivedVia: 'aP2-aE' } });
  aircraft(sim, callsign).release = release;
}

/** One behind it, on A. */
function second(sim: Sim, callsign = 'DAL2'): void {
  addAircraft(sim, { callsign, type: 'B738', at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } });
}

/** How many seconds of `seconds` more are charged to the player, and to the system, for `callsign`. */
function charged(sim: Sim, callsign: string, seconds: number): { player: number; system: number } {
  const before = [playerDelayS(sim, callsign), systemDelayS(sim, callsign)] as const;
  step(sim, seconds * TICK_HZ);
  return { player: playerDelayS(sim, callsign) - before[0], system: systemDelayS(sim, callsign) - before[1] };
}

/** A traffic manager that does nothing by itself. */
const QUIET = { releaseEveryS: null, stopEveryS: [1e8, 1e8], delayS: [480, 900] } as const;

/** Stops departures for `destination`, for an hour. */
function stop(sim: Sim, destination: string): void {
  if (!sim.world.trafficManager) throw new Error('no traffic manager');
  sim.world.trafficManager.groundStop = { destination, fromTick: sim.world.tick, untilTick: sim.world.tick + 36_000 };
}

const YOURS = { player: 60, system: 0 };
const SYSTEMS = { player: 0, system: 60 };

describe('PRD §9.3: what is charged to the player', () => {
  it('sitting at the hold-short without a handoff is', () => {
    const sim = createSim(TEST, { seed: 1 });
    departure(sim);
    transmit(sim, 'DAL1 taxi 27 via A');
    runUntil(sim, (e) => e.type === 'arrived');
    expect(charged(sim, 'DAL1', 60)).toEqual(YOURS);
  });

  it('waiting on a crossing not asked for is; once tower has been asked, it is not', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    transmit(sim, 'DAL1 taxi hardstand via D B G');
    runUntil(sim, (e) => e.type === 'holding-short');
    expect(charged(sim, 'DAL1', 60)).toEqual(YOURS);
    // 60 s out: tower holds it.
    addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 60 * 69.45 } });
    transmit(sim, 'DAL1 request-crossing');
    expect(charged(sim, 'DAL1', 30)).toEqual({ player: 0, system: 30 });
  });

  it("waiting at the hold line of a runway the configuration doesn't use is, and so is waiting behind it (TEST west-27, 18/36 on A; crossings 3)", () => {
    const sim = createSim(TEST, { seed: 1, configuration: 'west-27' });
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'node', node: 'aJ', arrivedVia: 'aTC-aJ' } });
    addAircraft(sim, { callsign: 'DAL2', type: 'A320', at: { kind: 'node', node: 'aTB', arrivedVia: 'aD-aTB' } });
    transmit(sim, 'DAL1 taxi 27 via A');
    transmit(sim, 'DAL2 taxi 27 via A');
    runUntil(sim, (e) => e.type === 'holding-short' && e.callsign === 'DAL1');
    runUntil(sim, (e) => e.type === 'stopped-for-traffic' && e.callsign === 'DAL2');
    expect(needsPlayer(sim)).toContain('DAL1');
    expect(charged(sim, 'DAL1', 60)).toEqual(YOURS);
    expect(charged(sim, 'DAL2', 60)).toEqual(YOURS);
  });

  it('a ground stop is not: at the front, at its own hold, or parked on a pad', () => {
    for (const where of ['27 via A, monitor tower', '27 via A', 'pad via P2']) {
      const sim = createSim(TEST, { seed: 1, trafficManager: QUIET });
      addAircraft(sim, { callsign: 'DAL1', type: 'B738', destination: 'ATL', at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } });
      stop(sim, 'ATL');
      transmit(sim, `DAL1 taxi ${where}`);
      runUntil(sim, (e) => e.type === 'arrived');
      step(sim, 50);
      expect(charged(sim, 'DAL1', 60), where).toEqual(SYSTEMS);
    }
  });

  it('a release-time wait is not, at the front or parked on a pad, until it could go and take off in its window; then, parked, it is', () => {
    // The window opens 20 min in.
    for (const where of ['27 via A, monitor tower', 'pad via P2']) {
      const sim = createSim(TEST, { seed: 1 });
      addAircraft(sim, { callsign: 'DAL1', type: 'B738', at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } });
      aircraft(sim, 'DAL1').release = { tick: (20 + 5) * 600 };
      transmit(sim, `DAL1 taxi ${where}`);
      runUntil(sim, (e) => e.type === 'arrived');
      step(sim, 50);
      expect(charged(sim, 'DAL1', 60), where).toEqual(SYSTEMS);
      if (where.startsWith('pad')) {
        step(sim, 20 * 600 - sim.world.tick);
        expect(charged(sim, 'DAL1', 60)).toEqual(YOURS);
      }
    }
  });
});

describe('an arrival with no gate', () => {
  it("isn't the player's, wherever it waits; one stuck behind it at the entrance is (PRD §4.8: the player's call)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'UAE1', type: 'A320', role: 'arrival', at: { kind: 'gate', gate: 'T2-B1' } });
    addAircraft(sim, { callsign: 'UAE2', type: 'A320', role: 'arrival', at: { kind: 'gate', gate: 'T2-B2' } });
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    // No clearance yet: still not the player's.
    step(sim, 50);
    expect(charged(sim, 'BAW1', 60)).toEqual(SYSTEMS);
    transmit(sim, 'BAW1 taxi ramp via TC, monitor ramp');
    runUntil(sim, (e) => e.type === 'ramp-waiting');
    step(sim, 50);
    expect(charged(sim, 'BAW1', 60)).toEqual(SYSTEMS);
    // Bound for T1, whose gates are free, so it could go: stuck behind BAW1.
    addAircraft(sim, { callsign: 'DAL2', type: 'A320', role: 'arrival', terminal: 'T1', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    Object.assign(aircraft(sim, 'DAL2'), { status: 'stopped-for-traffic', blockedBy: 'BAW1', stoppedSince: 0 });
    expect(chargeOf(sim, aircraft(sim, 'DAL2'))).toEqual({ to: 'player', cause: 'line' });
  });
});

describe('stuck behind another', () => {
  /** DAL1 at 27's front with `head` said to it, and DAL2 stopped behind it. */
  function line(head: string, release: { tick: number } | null = null): Sim {
    const sim = createSim(TEST, { seed: 1 });
    departure(sim, 'DAL1', release);
    second(sim);
    transmit(sim, `DAL1 ${head}`);
    transmit(sim, 'DAL2 taxi 27 via A, monitor tower');
    runUntil(sim, (e) => e.type === 'stopped-for-traffic' && e.callsign === 'DAL2');
    step(sim, 50);
    return sim;
  }

  it('one the player left at the hold with no handoff: charged, as that one is', () => {
    const sim = line('taxi 27 via A');
    expect(charged(sim, 'DAL2', 60)).toEqual(YOURS);
    expect(sim.world.rules.delays.find((d) => d.callsign === 'DAL2')?.player).toMatchObject({ line: expect.any(Number) });
  });

  it("one at the front early for its release: charged, though that one isn't (Q)", () => {
    const sim = line('taxi 27 via A, monitor tower', { tick: 30 * 600 });
    expect(charged(sim, 'DAL1', 60)).toEqual(SYSTEMS);
    expect(charged(sim, 'DAL2', 60)).toEqual(YOURS);
  });

  it("one waiting on tower's spacing, or an arrival: not charged", () => {
    const sim = createSim(TEST, { seed: 1 });
    departure(sim);
    second(sim);
    transmit(sim, 'DAL1 taxi 27 via A, monitor tower');
    transmit(sim, 'DAL2 taxi 27 via A, monitor tower');
    runUntil(sim, (e) => e.type === 'tower-accepted' && e.callsign === 'DAL1');
    // Arrivals one after another, too close together for a departure between.
    for (let i = 0; i < 4; i++) addAircraft(sim, { callsign: `BAW${i}`, type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 60 * 69.45 + i * 6500 } });
    runUntil(sim, (e) => e.type === 'stopped-for-traffic' && e.callsign === 'DAL2');
    step(sim, 50);
    expect(['arrival', 'runway-occupied', 'spacing']).toContain(sim.world.tower.departures[0]?.hold?.kind);
    expect(charged(sim, 'DAL2', 60)).toEqual(SYSTEMS);
  });

  it('a jam, each up against the other: charged', () => {
    const sim = createSim(TEST, { seed: 1 });
    departure(sim);
    second(sim);
    Object.assign(aircraft(sim, 'DAL1'), { status: 'stopped-for-traffic', blockedBy: 'DAL2' });
    Object.assign(aircraft(sim, 'DAL2'), { status: 'stopped-for-traffic', blockedBy: 'DAL1' });
    for (const cs of ['DAL1', 'DAL2']) aircraft(sim, cs).stoppedSince = 0;
    expect(chargeOf(sim, aircraft(sim, 'DAL1'))).toEqual({ to: 'player', cause: 'line' });
  });

  it('one ramp is moving, or one waiting on a crossing tower holds: not charged', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'gate', gate: 'T1-2' } });
    addAircraft(sim, { callsign: 'DAL3', type: 'A320', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    second(sim);
    const stuckBehind = (blockedBy: string) => {
      Object.assign(aircraft(sim, 'DAL2'), { status: 'stopped-for-traffic', blockedBy, stoppedSince: 0 });
      return chargeOf(sim, aircraft(sim, 'DAL2'));
    };
    expect(stuckBehind('DAL1')).toEqual({ to: 'system' });
    transmit(sim, 'DAL3 taxi hardstand via D B G');
    runUntil(sim, (e) => e.type === 'holding-short');
    expect(stuckBehind('DAL3')).toEqual({ to: 'player', cause: 'line' });
    transmit(sim, 'DAL3 request-crossing');
    expect(stuckBehind('DAL3')).toEqual({ to: 'system' });
  });

  it("one that's moving: no one's", () => {
    const sim = createSim(TEST, { seed: 1 });
    departure(sim);
    second(sim);
    transmit(sim, 'DAL1 taxi 27 via A');
    step(sim, 20);
    expect(aircraft(sim, 'DAL1').v).toBeGreaterThan(0);
    Object.assign(aircraft(sim, 'DAL2'), { status: 'stopped-for-traffic', blockedBy: 'DAL1', stoppedSince: 0 });
    expect(chargeOf(sim, aircraft(sim, 'DAL2'))).toBeNull();
  });
});

describe('one trapped at the front when a restriction hit it', () => {
  /** A line of two at 27, DAL1 tower's; then, with `seed`, restrictions at once: the seeds that hit DAL1, as it was. */
  function hit(kind: 'release' | 'stop'): Sim {
    for (let seed = 1; seed <= 60; seed++) {
      const every = [60, 60] as const;
      const sim = createSim(TEST, { seed, trafficManager: { releaseEveryS: kind === 'release' ? every : null, stopEveryS: kind === 'stop' ? [240, 240] : null, delayS: [480, 900] } });
      for (const [cs, node, via] of [['DAL1', 'aE', 'aP2-aE'], ['DAL2', 'aP1', 'aH2-aP1']] as const) {
        addAircraft(sim, { callsign: cs, type: 'B738', destination: cs === 'DAL1' ? 'ATL' : 'LHR', at: { kind: 'node', node, arrivedVia: via } });
        transmit(sim, `${cs} taxi 27 via A, monitor tower`);
      }
      // Held at the front until the restriction: an early release.
      aircraft(sim, 'DAL1').release = { tick: 12_000 };
      for (let t = 0; t < 3000; t++) {
        step(sim, 1);
        const events = drainEvents(sim);
        const e = events.find((x) => x.type === (kind === 'release' ? 'release-changed' : 'ground-stop-issued'));
        if (!e) continue;
        const hits = e.type === 'release-changed' ? e.callsign === 'DAL1' : e.type === 'ground-stop-issued' && e.destination === 'ATL';
        if (hits && aircraft(sim, 'DAL1').controller === 'tower') return sim;
        break;
      }
    }
    throw new Error('no seed hit DAL1 at the front');
  }

  it("the one behind it isn't charged: a new release time, or a ground stop (Q)", () => {
    for (const kind of ['release', 'stop'] as const) {
      const sim = hit(kind);
      if (aircraft(sim, 'DAL2').status !== 'stopped-for-traffic') runUntil(sim, (e) => e.type === 'stopped-for-traffic' && e.callsign === 'DAL2');
      step(sim, 50);
      expect(charged(sim, 'DAL2', 60), kind).toEqual(SYSTEMS);
    }
  });

  it('once it has been got out, coming back early is the player’s again', () => {
    const sim = hit('release');
    expect(sim.world.rules.trapped).toEqual(['DAL1']);
    // Out: tower gives it back, and it's off the line.
    sim.world.tower.departures = sim.world.tower.departures.filter((d) => d.callsign !== 'DAL1');
    Object.assign(aircraft(sim, 'DAL1'), { controller: 'ground', clearance: null });
    step(sim, 20);
    expect(sim.world.rules.trapped).toEqual([]);
  });
});

describe('a missed release window: whose', () => {
  /** DAL1 near 27's front, its window closing `closesS` in; handed off only after `waitS` at the hold. */
  function miss(closesS: number, waitS: number): Sim {
    const sim = createSim(TEST, { seed: 1 });
    departure(sim, 'DAL1', { tick: closesS * TICK_HZ - RELEASE_WINDOW_S * TICK_HZ });
    transmit(sim, 'DAL1 taxi 27 via A');
    runUntil(sim, (e) => e.type === 'arrived');
    step(sim, waitS * TICK_HZ);
    transmit(sim, 'DAL1 monitor tower');
    if (sim.world.rules.missedReleases.length === 0) runUntil(sim, (e) => e.type === 'release-missed');
    return sim;
  }

  it('the player’s, when it would have made it without the delay they caused', () => {
    // At its hold well inside the window, it's left there past the close.
    expect(miss(240, 300).world.rules.missedReleases).toMatchObject([{ callsign: 'DAL1', yours: true }]);
  });

  it("not the player's, when it would have missed anyway", () => {
    // Its window closes as it gets there: answered at once or not, it couldn't have rolled.
    expect(miss(20, 10).world.rules.missedReleases).toMatchObject([{ callsign: 'DAL1', yours: false }]);
  });

  it("takes as much of the player's delay as it was late by, since it got that time, and not its wait for it", () => {
    // Its window closed a second ago, at the front and tower's: 61 s late, at best.
    const missed = (player: AircraftDelay['player'], before = 0): boolean => {
      const sim = createSim(TEST, { seed: 1 });
      step(sim, 6000);
      departure(sim, 'DAL1', { tick: 5990 - RELEASE_WINDOW_S * TICK_HZ });
      const ac = aircraft(sim, 'DAL1');
      ac.controller = 'tower';
      sim.world.rules.delays.push({ callsign: 'DAL1', role: 'departure', player, systemTicks: 0, release: { tick: ac.release?.tick ?? 0, playerTicks: before }, lateRelease: null });
      return missIsPlayers(sim, ac, null);
    };
    expect(missed({ handoff: 600 })).toBe(false);
    expect(missed({ handoff: 610 })).toBe(true);
    expect(missed({ handoff: 900 }, 300)).toBe(false);
    expect(missed({ handoff: 300, 'missed-window': 6000 })).toBe(false);
  });

  /**
   * DAL1 at 27's front and tower's, its roll waiting for spacing behind one at tick 2000; its window, if
   * any, closing `lateS` before that roll, and the player having delayed it `delayS` since it got its time.
   */
  function forSpacing(lateS: number | null, delayS: number): Sim {
    const sim = createSim(TEST, { seed: 1 });
    const release = lateS === null ? null : { tick: spacedRoll() - (lateS + RELEASE_WINDOW_S) * TICK_HZ };
    departure(sim, 'DAL1', release);
    if (release) sim.world.rules.delays.push({ callsign: 'DAL1', role: 'departure', player: { handoff: delayS * TICK_HZ }, systemTicks: 0, release: { tick: release.tick, playerTicks: 0 }, lateRelease: null });
    sim.world.tower.rolls.push({ runway: '9/27', tick: 2000, type: 'B738' });
    transmit(sim, 'DAL1 taxi 27 via A, monitor tower');
    return sim;
  }

  /** When DAL1 rolls in that scene with no release time. */
  function spacedRoll(): number {
    return runUntil(forSpacing(null, 0), (e) => e.type === 'takeoff-roll').at(-1)?.tick ?? -1;
  }

  /** Its miss there, called over 60 s before the close: by tower's estimate of its roll, not at the close. */
  function spacingMiss(lateS: number, delayS: number) {
    const sim = forSpacing(lateS, delayS);
    const missed = runUntil(sim, (e) => e.type === 'release-missed').at(-1);
    if (missed?.type !== 'release-missed') throw new Error('no release-missed');
    expect(missed.releaseTick + RELEASE_WINDOW_S * TICK_HZ - missed.tick).toBeGreaterThan(60 * TICK_HZ);
    return missed;
  }

  it("not the player's, when tower's spacing made it later than their delay did, with time in hand (review-fixes 1.5)", () => {
    expect(spacingMiss(30, 20)).toMatchObject({ callsign: 'DAL1', yours: false });
  });

  it("the player's there, when they delayed it by more than it was late (review-fixes 1.5)", () => {
    expect(spacingMiss(30, 90)).toMatchObject({ callsign: 'DAL1', yours: true });
  });

  it("not the player's for a second's delay, when tower held it until its estimate passed the close by a tick (review-fixes 1.5)", () => {
    const sim = createSim(TEST, { seed: 1 });
    step(sim, 6000);
    // At the front and tower's, 50 s before its window closes.
    const closes = 6500;
    departure(sim, 'DAL1', { tick: closes - RELEASE_WINDOW_S * TICK_HZ });
    const ac = aircraft(sim, 'DAL1');
    ac.controller = 'tower';
    sim.world.rules.delays.push({ callsign: 'DAL1', role: 'departure', player: { handoff: 10 }, systemTicks: 0, release: { tick: ac.release?.tick ?? 0, playerTicks: 0 }, lateRelease: null });
    expect(missIsPlayers(sim, ac, closes + 1)).toBe(false);
  });

  it("the wait for the new time is the player's too, if the miss was; if not, the system's", () => {
    const theirs = miss(240, 300);
    step(theirs, 50);
    expect(charged(theirs, 'DAL1', 60)).toEqual(YOURS);
    expect(theirs.world.rules.delays.find((d) => d.callsign === 'DAL1')?.player).toMatchObject({ 'missed-window': expect.any(Number) });
    const not = miss(20, 10);
    step(not, 50);
    expect(charged(not, 'DAL1', 60)).toEqual(SYSTEMS);
  });
});

describe('gate holds', () => {
  it("one for the player's congestion is the player's; for traffic, the system's", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'gate', gate: 'T1-2' } });
    const r = sim.world.ramp.aircraft[0];
    if (!r) throw new Error('no DAL1 at a gate');
    r.readyTick = 1e9;
    // As metering records them (metering.ts), without it running: no one is due.
    for (const [cause, expected] of [['player', 'player'], ['traffic', 'system']] as const) {
      sim.world.rules.gateHolds = [{ callsign: 'DAL1', fromTick: sim.world.tick, toTick: null, cause }];
      expect(chargeOf(sim, aircraft(sim, 'DAL1'))?.to).toBe(expected);
    }
  });
});

describe("can't go yet (the map's magenta)", () => {
  it("on while a departure would reach the runway before its window opens, parked or taxiing; off when it's time to go", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'B738', at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } });
    aircraft(sim, 'DAL1').release = { tick: 15 * 600 };
    // The window opens at 10:00 (tick 6000).
    step(sim, 10);
    expect(getAircraft(sim, 'DAL1').cantGo).toBe(true);
    let off = 0;
    for (let t = 0; t < 7000 && off === 0; t++) {
      step(sim, 1);
      if (!getAircraft(sim, 'DAL1').cantGo) off = sim.world.tick;
    }
    // Its way to the front's a few hundred meters: under two minutes before, and not after.
    expect(off).toBeGreaterThan(6000 - 1200);
    expect(off).toBeLessThan(6000);
  });

  it('not one with no release, one at its gate, or an arrival with a gate to go to', () => {
    const sim = createSim(TEST, { seed: 1 });
    departure(sim);
    addAircraft(sim, { callsign: 'DAL2', type: 'A320', at: { kind: 'gate', gate: 'T1-2' } });
    aircraft(sim, 'DAL2').release = { tick: 99_000 };
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    step(sim, 10);
    expect(listAircraft(sim).filter((a) => a.cantGo)).toEqual([]);
  });
});

describe('who needs the player (3A.26, for the Auto speed)', () => {
  it("one that has called and has no taxi yet, even early for its release; not once it's taxiing", () => {
    const sim = createSim(TEST, { seed: 1 });
    departure(sim, 'DAL1', { tick: 99_000 });
    step(sim, 10);
    expect(getAircraft(sim, 'DAL1').cantGo).toBe(true);
    expect(needsPlayer(sim)).toEqual(['DAL1']);
    transmit(sim, 'DAL1 taxi 27 via A');
    step(sim, 20);
    expect(needsPlayer(sim)).toEqual([]);
  });

  it('one staged, or at the front with no handoff: not while its release is far off, but once it could go', () => {
    for (const where of ['pad via P2', '27 via A', 'via A hs A9']) {
      const sim = createSim(TEST, { seed: 1 });
      addAircraft(sim, { callsign: 'DAL1', type: 'B738', at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } });
      aircraft(sim, 'DAL1').release = { tick: (20 + 5) * 600 };
      transmit(sim, `DAL1 taxi ${where}`);
      runUntil(sim, (e) => e.type === 'arrived');
      step(sim, 50);
      expect(needsPlayer(sim), where).toEqual([]);
      // Its window opens 20 min in.
      step(sim, 20 * 600 - sim.world.tick);
      expect(needsPlayer(sim), where).toEqual(['DAL1']);
    }
  });

  it('one staged with nothing to wait for: at once', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'B738', at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } });
    transmit(sim, 'DAL1 taxi pad via P2');
    runUntil(sim, (e) => e.type === 'arrived');
    step(sim, 10);
    expect(needsPlayer(sim)).toEqual(['DAL1']);
  });

  it('one at a runway it has to cross, until tower has been asked', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    transmit(sim, 'DAL1 taxi hardstand via D B G');
    runUntil(sim, (e) => e.type === 'holding-short');
    step(sim, 10);
    expect(needsPlayer(sim)).toEqual(['DAL1']);
    // 60 s out: tower holds it.
    addAircraft(sim, { callsign: 'BAW175', type: 'A320', at: { kind: 'final', runwayEnd: '27', distanceM: 60 * 69.45 } });
    transmit(sim, 'DAL1 request-crossing');
    step(sim, 100);
    expect(needsPlayer(sim)).toEqual([]);
  });

  it('not one at a hold-short, told to hold, or waiting for a tug (Q)', () => {
    const held = (after: string | null) => {
      const sim = createSim(TEST, { seed: 1 });
      addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
      transmit(sim, 'DAL1 taxi ramp T2 via #7 A hs C');
      if (after === null) runUntil(sim, (e) => e.type === 'holding-short');
      else {
        step(sim, 200);
        transmit(sim, after);
      }
      step(sim, 200);
      expect(aircraft(sim, 'DAL1').v, after ?? 'hold-short').toBe(0);
      return needsPlayer(sim);
    };
    expect(held(null)).toEqual([]);
    expect(held('DAL1 hold')).toEqual([]);
    const sim = createSim(TEST, { seed: 1 });
    departure(sim);
    step(sim, 10);
    expect(needsPlayer(sim)).toEqual(['DAL1']);
    sim.world.tows.push({ callsign: 'DAL1', phase: 'coming', dueTick: 9999, junction: 'aP2', stopAt: null });
    expect(needsPlayer(sim)).toEqual([]);
  });

  it("an arrival at its entrance, not handed off: only with a gate to go to", () => {
    for (const full of [true, false]) {
      const sim = createSim(TEST, { seed: 1 });
      if (full) for (const n of [1, 2]) addAircraft(sim, { callsign: `UAE${n}`, type: 'A320', role: 'arrival', at: { kind: 'gate', gate: `T2-B${n}` } });
      addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
      step(sim, 10);
      // Clear of the runway, with no taxi: it has called.
      expect(needsPlayer(sim)).toEqual(['BAW1']);
      transmit(sim, 'BAW1 taxi ramp via TC');
      runUntil(sim, (e) => e.type === 'arrived');
      step(sim, 10);
      expect(needsPlayer(sim), full ? 'no gate' : 'a gate').toEqual(full ? [] : ['BAW1']);
    }
  });

  it('the one waiting longest first; not one handed to tower, nor one stuck behind another', () => {
    const sim = createSim(TEST, { seed: 1 });
    second(sim, 'DAL2');
    step(sim, 50);
    addAircraft(sim, { callsign: 'BAW1', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } });
    addAircraft(sim, { callsign: 'AAL3', type: 'A320', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
    step(sim, 50);
    expect(needsPlayer(sim)).toEqual(['DAL2', 'BAW1', 'AAL3']);
    transmit(sim, 'DAL2 taxi 27 via A, monitor tower');
    runUntil(sim, (e) => e.type === 'tower-accepted');
    expect(needsPlayer(sim)).toEqual(['BAW1', 'AAL3']);
    Object.assign(aircraft(sim, 'AAL3'), { status: 'stopped-for-traffic', blockedBy: 'BAW1' });
    expect(needsPlayer(sim)).toEqual(['BAW1']);
  });

  it('since when: one staged for its release, from the tick it could go, not from when it stopped (review-fixes 1.3)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'B738', at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } });
    aircraft(sim, 'DAL1').release = { tick: (20 + 5) * 600 };
    transmit(sim, 'DAL1 taxi pad via P2');
    runUntil(sim, (e) => e.type === 'arrived');
    const stopped = sim.world.tick;
    while (needsPlayer(sim).length === 0 && sim.world.tick < 20 * 600) step(sim, 1);
    expect(sim.world.tick).toBeGreaterThan(stopped + 600);
    expect(needsOf(sim)).toEqual([{ callsign: 'DAL1', reason: { kind: 'instructions' }, sinceTick: sim.world.tick }]);
  });

  it("since when: one at a crossing, from its stop; then, once asked, nothing until tower approves it, and from then (review-fixes 1.3)", () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'node', node: 'dI', arrivedVia: 'aD-dI' } });
    transmit(sim, 'DAL1 taxi hardstand via D B G');
    runUntil(sim, (e) => e.type === 'holding-short');
    const stopped = sim.world.tick;
    step(sim, 100);
    expect(needsOf(sim)).toEqual([{ callsign: 'DAL1', reason: { kind: 'crossing', runways: ['27'], state: 'not-requested', reason: null }, sinceTick: stopped }]);
    transmit(sim, 'DAL1 request-crossing');
    expect(needsOf(sim)).toEqual([]);
    runUntil(sim, (e) => e.type === 'crossing-approved');
    const approvedTick = sim.world.tick;
    expect(approvedTick).toBeGreaterThan(stopped);
    step(sim, 50);
    expect(needsOf(sim)).toEqual([{ callsign: 'DAL1', reason: { kind: 'crossing', runways: ['27'], state: 'approved', reason: null, approvedTick }, sinceTick: approvedTick }]);
    transmit(sim, 'DAL1 cross 27');
    expect(needsOf(sim)).toEqual([]);
  });

  it('not one handed off before it got there, or handed off with nothing said, even on the tick it stops (review-fixes 1.3)', () => {
    const departing = { callsign: 'DAL1', type: 'B738', at: { kind: 'node', node: 'aP1', arrivedVia: 'aH2-aP1' } } as const;
    const arriving = { callsign: 'DAL1', type: 'A320', role: 'arrival', terminal: 'T2', at: { kind: 'node', node: 'aTC', arrivedVia: 'aTC-aJ' } } as const;
    for (const autoHandoffs of [false, true]) {
      for (const [who, taxi, said] of [[departing, '27 via A', 'monitor tower'], [arriving, 'ramp via TC', 'monitor ramp']] as const) {
        const sim = createSim(TEST, { seed: 1, autoHandoffs });
        addAircraft(sim, who);
        transmit(sim, `DAL1 taxi ${taxi}${autoHandoffs ? '' : `, ${said}`}`);
        const listed: number[] = [];
        for (let i = 0; i < 2000 && getAircraft(sim, 'DAL1').controller === 'ground'; i++) {
          step(sim, 1);
          if (needsOf(sim).length > 0) listed.push(sim.world.tick);
        }
        expect(getAircraft(sim, 'DAL1').controller, taxi).not.toBe('ground');
        expect(listed, `${taxi}, automatic ${autoHandoffs}`).toEqual([]);
      }
    }
  });
});
