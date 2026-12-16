// Pilots' mistakes (Phase 3 PLAN 3C.2; PRD §4.6): what one reads back wrong, it does, until corrected.

import { describe, expect, it } from 'vitest';
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { atisOf, nextLetter, previousLetter } from './atis.ts';
import type { Instruction, Taxi } from './commands.ts';
import { mishear } from './mistakes.ts';
import { TICK_HZ } from './movement.ts';
import type { RoutePath } from './route.ts';
import { addAircraft, applyCommand, createSim, drainEvents, getAircraft, getUncaughtMistakes, removeAircraft, stateHash, step, type Sim } from './sim.ts';
import { parseTerse } from './terse.ts';
import eLoop from './__fixtures__/e-loop.overrides.json' with { type: 'json' };

/** TEST with taxiway C open: its data closes C south of the runway, the one other way from B to A. */
const TEST = indexAirport(loadAirport({ ...testAirport, edges: testAirport.edges.map((e) => ('closed' in e ? { ...e, closed: undefined } : e)) }));

/** Applies a terse command and gives what the pilot took: each `command-applied`'s instruction, which the readback says. */
function transmit(sim: Sim, text: string): Instruction[] {
  const result = parseTerse(text);
  if (!result.ok) throw new Error(`'${text}' doesn't parse: ${result.error.message}`);
  applyCommand(sim, result.command);
  return drainEvents(sim).flatMap((e) => (e.type === 'command-applied' ? [e.instruction] : []));
}

/** The taxiways of the taxi it took. */
function viaOf(taken: Instruction[]): string[] {
  const taxi = taken[0];
  if (taxi?.type !== 'taxi') throw new Error(`took ${JSON.stringify(taken)}, not a taxi`);
  return taxi.via.map((v) => v.taxiway);
}

/** The nodes the nose reaches over `ticks`. */
function nodesOver(sim: Sim, callsign: string, ticks: number): string[] {
  const nodes: string[] = [];
  for (let i = 0; i < ticks; i++) {
    step(sim, 1);
    const at = getAircraft(sim, callsign).location;
    const node = at.kind === 'node' ? at.node : at.from;
    if (nodes.at(-1) !== node) nodes.push(node);
  }
  return nodes;
}

/** DAL4 at the west end of B, off E1. Both D and C lead from B to A, so a wrong taxiway there is C for D. */
function onB(mistakes: number): Sim {
  const sim = createSim(TEST, { seed: 1, mistakes });
  addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'bE1', arrivedVia: 'bE1-eW' } });
  return sim;
}

describe('a wrong taxiway', () => {
  it('is read back, and taxied', () => {
    const sim = onB(1);
    expect(viaOf(transmit(sim, 'DAL4 taxi ramp T2 via B D A'))).toEqual(['B', 'C', 'A']);
    const nodes = nodesOver(sim, 'DAL4', 3000);
    expect(nodes).toContain('bC');
    expect(nodes).not.toContain('dHS');
  });

  it("keeps the turn said where there is one; where there isn't, the pilot leaves it out", () => {
    const heard = (text: string) => {
      const taxi = transmit(onB(1), text)[0];
      return taxi?.type === 'taxi' ? taxi.via.map((v) => [v.taxiway, v.turn]) : taxi;
    };
    // D and C are both a left off B, eastbound.
    expect(heard('DAL4 taxi ramp T2 via B L:D A')).toEqual([['B', null], ['C', 'left'], ['A', null]]);
    // A junction where C has no left: only a route without the turn works.
    const said: Taxi = { type: 'taxi', to: { kind: 'ramp', name: 'T2' }, via: [{ taxiway: 'B', turn: null }, { taxiway: 'D', turn: 'left' }, { taxiway: 'A', turn: null }], holdShort: [] };
    const path = (edge: string) => ({ lengthM: 100, edges: [edge] }) as unknown as RoutePath;
    const route = (taxi: Taxi) => (taxi.via[1]?.turn === null ? path('other') : null);
    expect(mishear(onB(1), said, { start: { node: 'bE1', arrivedVia: 'bE1-eW', terminal: null }, path: path('said'), route })?.via[1]).toEqual({ taxiway: 'C', turn: null });
  });
});

describe('when a pilot hears right', () => {
  it('is always, with no mistakes: nothing is drawn', () => {
    const sim = onB(0);
    expect(sim.world.mistakes).toBeNull();
    expect(viaOf(transmit(sim, 'DAL4 taxi ramp T2 via B D A'))).toEqual(['B', 'D', 'A']);
  });

  it("a taxi they couldn't follow as said is unable, not misheard", () => {
    const sim = onB(1);
    expect(transmit(sim, 'DAL4 taxi ramp T2 via B J A')).toEqual([]);
    expect(sim.world.aircraft[0]).toMatchObject({ misheard: null, refusedTaxi: { via: [{ taxiway: 'B' }, { taxiway: 'J' }, { taxiway: 'A' }] } });
  });

  it('a correction is never misheard: in time, it fixes the mistake', () => {
    const sim = onB(1);
    transmit(sim, 'DAL4 taxi ramp T2 via B D A');
    expect(sim.world.aircraft[0]?.misheard).toMatchObject({ via: [{ taxiway: 'B' }, { taxiway: 'D' }, { taxiway: 'A' }] });
    step(sim, 100);
    expect(transmit(sim, 'DAL4 neg via B D A')).toMatchObject([{ type: 'correction', via: [{ taxiway: 'B' }, { taxiway: 'D' }, { taxiway: 'A' }] }]);
    expect(sim.world.aircraft[0]?.misheard).toBeNull();
    expect(nodesOver(sim, 'DAL4', 3000)).toContain('dHS');
  });

  it('the taxi after a mistake is heard right, so saying it again fixes it; the one after that can go wrong', () => {
    const sim = onB(1);
    const said = 'DAL4 taxi ramp T2 via B D A';
    expect(viaOf(transmit(sim, said))).toEqual(['B', 'C', 'A']);
    expect(viaOf(transmit(sim, said))).toEqual(['B', 'D', 'A']);
    expect(viaOf(transmit(sim, said))).toEqual(['B', 'C', 'A']);
  });
});

/** DAL4 at ramp 7's edge, where A is the only way on: its taxiways can't be heard wrong. */
function atRamp7(mistakes: number): Sim {
  const sim = createSim(TEST, { seed: 1, mistakes });
  addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'rb7', arrivedVia: 'rb7-l7A' } });
  return sim;
}

describe('a missed hold-short', () => {
  const said = 'DAL4 taxi ramp T2 via #7 A hs C';

  it("isn't read back, and is taxied past", () => {
    const right = atRamp7(0);
    expect(transmit(right, said)).toMatchObject([{ holdShort: [{ kind: 'taxiway', name: 'C' }] }]);
    step(right, 3000);
    expect(getAircraft(right, 'DAL4').status).not.toBe('arrived');
    const sim = atRamp7(1);
    expect(transmit(sim, said)).toMatchObject([{ type: 'taxi', holdShort: [] }]);
    step(sim, 3000);
    expect(getAircraft(sim, 'DAL4').status).toBe('arrived');
  });

  it("is put back by a correction before it's passed", () => {
    const sim = atRamp7(1);
    transmit(sim, said);
    step(sim, 50);
    expect(transmit(sim, 'DAL4 neg hs C')).toMatchObject([{ type: 'correction' }]);
    step(sim, 3000);
    expect(getAircraft(sim, 'DAL4').status).not.toBe('arrived');
  });

  it("is never a runway's", () => {
    expect(transmit(atRamp7(1), 'DAL4 taxi 27 via #7 A A9 hs 36')).toMatchObject([{ holdShort: [{ kind: 'runway', name: '36' }] }]);
  });
});

describe('a wrong turn', () => {
  /** DAL4 coming down D to B, where E is round either way (the fixture's description). */
  const onD = () => {
    const sim = createSim(indexAirport(loadAirport(testAirport, eLoop)), { seed: 1, mistakes: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'dHS', arrivedVia: 'r1D-dHS' } });
    return sim;
  };
  const said = 'DAL4 taxi penalty via D R:B E';

  it('is read back, and taxied', () => {
    const sim = onD();
    expect(transmit(sim, said)).toMatchObject([{ via: [{ taxiway: 'D' }, { taxiway: 'B', turn: 'left' }, { taxiway: 'E' }] }]);
    const nodes = nodesOver(sim, 'DAL4', 3000);
    expect(nodes).toContain('bC');
    expect(nodes).not.toContain('bE1');
  });

  it('is fixed by a correction before the turn', () => {
    const sim = onD();
    transmit(sim, said);
    step(sim, 50);
    expect(transmit(sim, 'DAL4 neg turn R:B')).toMatchObject([{ type: 'correction' }]);
    expect(nodesOver(sim, 'DAL4', 3000)).toContain('bE1');
  });
});

describe('an old ATIS letter', () => {
  /** The letter DAL4 checks in with, from a TEST gate, and the current one. */
  const checkIn = (mistakes: number, told?: string) => {
    const sim = createSim(TEST, { seed: 7, mistakes });
    addAircraft(sim, { callsign: 'DAL4', type: 'A321', airline: 'DAL', at: { kind: 'gate', gate: 'T1-2' } });
    const dal4 = sim.world.aircraft[0];
    if (dal4 && told !== undefined) dal4.advisories.atis = { letter: told, altimeter: null };
    for (let i = 0; i < 6000; i++) {
      step(sim, 1);
      const call = drainEvents(sim).find((e) => e.type === 'check-in');
      if (call?.type === 'check-in') return { said: call.atis, current: atisOf(sim).letter, open: dal4?.mistakes.map((m) => m.kind) };
    }
    throw new Error('DAL4 never checked in');
  };

  it('is the one before the current, at check-in', () => {
    const right = checkIn(0);
    expect(right.said).toBe(right.current);
    const wrong = checkIn(1);
    expect(wrong.current).toBe(right.current);
    expect(nextLetter(wrong.said ?? '')).toBe(wrong.current);
  });

  it("isn't reported by a pilot the player has told", () => {
    expect(checkIn(1, 'Q').said).toBe('Q');
    // So it isn't the pilot's mistake (3C.3), even where it's old.
    expect(checkIn(1, 'Q').open).toEqual([]);
    expect(checkIn(1).open).toEqual(['atis']);
  });
});

describe('what counts as uncaught (3C.3; PRD §4.6)', () => {
  const WRONG = 'DAL4 taxi ramp T2 via B D A';

  it('a wrong taxiway, once, when the plane turns off the route said; correcting it later changes nothing', () => {
    const sim = onB(1);
    transmit(sim, WRONG);
    // It parts from the route said at B and D, going on along B.
    while (getUncaughtMistakes(sim).length === 0 && sim.world.tick < 3000) {
      const at = getAircraft(sim, 'DAL4').location;
      expect(at.kind === 'edge' && at.from === 'bD').toBe(false);
      step(sim, 1);
    }
    expect(getAircraft(sim, 'DAL4').location).toMatchObject({ kind: 'edge', from: 'bD' });
    const counted = [{ kind: 'taxiway', said: 'D', heard: 'C', callsign: 'DAL4', tick: sim.world.tick }];
    expect(getUncaughtMistakes(sim)).toEqual(counted);
    transmit(sim, 'DAL4 neg via B C A');
    step(sim, 3000);
    expect(getUncaughtMistakes(sim)).toEqual(counted);
  });

  it('not a wrong taxiway corrected, or given again, before the turn', () => {
    for (const fix of ['DAL4 neg via B D A', WRONG]) {
      const sim = onB(1);
      transmit(sim, WRONG);
      step(sim, 400);
      expect(transmit(sim, fix), fix).toHaveLength(1);
      step(sim, 3000);
      expect(getUncaughtMistakes(sim), fix).toEqual([]);
    }
  });

  it('a wrong turn; not one corrected before it', () => {
    for (const fix of [null, 'DAL4 neg turn R:B']) {
      const sim = createSim(indexAirport(loadAirport(testAirport, eLoop)), { seed: 1, mistakes: 1 });
      addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'dHS', arrivedVia: 'r1D-dHS' } });
      transmit(sim, 'DAL4 taxi penalty via D R:B E');
      step(sim, 50);
      if (fix !== null) expect(transmit(sim, fix)).toHaveLength(1);
      step(sim, 3000);
      expect(getUncaughtMistakes(sim), fix ?? 'left alone').toMatchObject(fix === null ? [{ kind: 'turn', taxiway: 'B', said: 'right', heard: 'left', callsign: 'DAL4' }] : []);
    }
  });

  it('a missed hold-short, when the nose passes where it should have stopped', () => {
    const said = 'DAL4 taxi ramp T2 via #7 A hs C';
    const right = atRamp7(0);
    transmit(right, said);
    step(right, 3000);
    const stoppedAt = getAircraft(right, 'DAL4').location;
    const sim = atRamp7(1);
    transmit(sim, said);
    while (getUncaughtMistakes(sim).length === 0 && sim.world.tick < 3000) step(sim, 1);
    expect(getUncaughtMistakes(sim)).toEqual([{ kind: 'hold-short', said: 'C', callsign: 'DAL4', tick: sim.world.tick }]);
    const at = getAircraft(sim, 'DAL4').location;
    if (stoppedAt.kind !== 'edge' || at.kind !== 'edge') throw new Error('not on an edge');
    expect(at.edge).toBe(stoppedAt.edge);
    // Within a tick's taxiing past it.
    expect(at.distanceM - stoppedAt.distanceM).toBeGreaterThan(0);
    expect(at.distanceM - stoppedAt.distanceM).toBeLessThan(2);
  });

  it('not a missed hold-short put back in time, by a correction or a hold-short of its own; which is the taxi as said, so the next can go wrong', () => {
    for (const fix of ['DAL4 neg hs C', 'DAL4 hs C']) {
      const sim = atRamp7(1);
      transmit(sim, 'DAL4 taxi ramp T2 via #7 A hs C');
      step(sim, 50);
      expect(transmit(sim, fix), fix).toHaveLength(1);
      expect(sim.world.aircraft[0]?.misheard, fix).toBeNull();
      step(sim, 3000);
      expect(getAircraft(sim, 'DAL4').status, fix).toBe('holding-short');
      // Told to go on, it passes C as it should.
      transmit(sim, 'DAL4 continue');
      step(sim, 3000);
      expect(getAircraft(sim, 'DAL4').status, fix).toBe('arrived');
      expect(getUncaughtMistakes(sim), fix).toEqual([]);
    }
  });

  /** DAL4 on B, 20 m short of D: it's past the turn in seconds. */
  const nearD = () => {
    const sim = createSim(TEST, { seed: 1, mistakes: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'edge', edge: 'bE1-bD', from: 'bE1', distanceM: 780 } });
    transmit(sim, WRONG);
    return sim;
  };

  it('one acted on at once can still be caught for 20 s from the taxi, and no longer (Q)', () => {
    for (const { s, caught } of [{ s: 19, caught: true }, { s: 21, caught: false }]) {
      const sim = nearD();
      step(sim, 150);
      // Past the turn already, and not counted yet.
      expect(getAircraft(sim, 'DAL4').location).toMatchObject({ kind: 'edge', from: 'bD' });
      expect(getUncaughtMistakes(sim)).toEqual([]);
      step(sim, (s - 15) * TICK_HZ);
      expect(transmit(sim, 'DAL4 neg via B C A')).toHaveLength(1);
      step(sim, 600);
      const counted = getUncaughtMistakes(sim);
      expect(counted, `${s} s`).toHaveLength(caught ? 0 : 1);
      // Dated when it turned wrong, not when it was counted.
      if (!caught) expect(counted[0]?.tick).toBeLessThan(150);
    }
  });

  it("isn't caught by a correction the pilot can't take, or one to something else", () => {
    for (const { fix, taken } of [{ fix: 'DAL4 neg via B J A', taken: 0 }, { fix: 'DAL4 neg hs A', taken: 1 }]) {
      const sim = onB(1);
      transmit(sim, WRONG);
      step(sim, 100);
      expect(transmit(sim, fix), fix).toHaveLength(taken);
      step(sim, 3000);
      expect(getUncaughtMistakes(sim), fix).toMatchObject([{ kind: 'taxiway', said: 'D', heard: 'C' }]);
    }
  });

  it("isn't counted before the pilot acts on it: a tug called, the aircraft removed, the session over", () => {
    const after = (what: (sim: Sim) => void) => {
      const sim = createSim(TEST, { seed: 1, mistakes: 1 });
      // On A, with a junction behind it for a tug; C is 200 m on.
      addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aTB', arrivedVia: 'aD-aTB' } });
      transmit(sim, 'DAL4 taxi ramp T2 via A hs C');
      step(sim, 20);
      what(sim);
      step(sim, 3000);
      return getUncaughtMistakes(sim);
    };
    expect(after(() => {})).toHaveLength(1);
    const tug = after((sim) => {
      transmit(sim, 'DAL4 hold');
      step(sim, 100);
      transmit(sim, 'DAL4 tow');
      expect(sim.world.tows).toHaveLength(1);
      step(sim, 1);
      expect(sim.world.aircraft[0]?.mistakes).toEqual([]);
    });
    expect(tug).toEqual([]);
    expect(after((sim) => removeAircraft(sim, 'DAL4'))).toEqual([]);
    expect(after((sim) => (sim.world.session = { state: 'ended', tick: sim.world.tick, cause: null as never }))).toEqual([]);
  });

  it("one acted on counts when the aircraft leaves ground's frequency inside the 20 s", () => {
    const sim = nearD();
    step(sim, 150);
    const dal4 = sim.world.aircraft[0];
    if (dal4) dal4.controller = 'tower';
    step(sim, 1);
    expect(getUncaughtMistakes(sim)).toHaveLength(1);
  });

  /** DAL4 out of its TEST gate with an old ATIS letter, as it checks in. */
  const oldLetter = () => {
    const sim = createSim(TEST, { seed: 7, mistakes: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A321', airline: 'DAL', at: { kind: 'gate', gate: 'T1-2' } });
    while (!drainEvents(sim).some((e) => e.type === 'check-in')) step(sim, 1);
    const current = atisOf(sim).letter;
    return { sim, current, old: previousLetter(current) };
  };
  const TAXI = 'DAL4 taxi 27 via A';

  it('an old ATIS letter, at the first taxi the pilot takes (Q)', () => {
    const { sim, current, old } = oldLetter();
    // Not while it waits, however long, nor at a taxi it can't follow.
    step(sim, 1000);
    expect(transmit(sim, 'DAL4 taxi ramp T2 via J')).toEqual([]);
    step(sim, 10);
    expect(getUncaughtMistakes(sim)).toEqual([]);
    expect(transmit(sim, TAXI)).toHaveLength(1);
    step(sim, 1);
    const atis = { kind: 'atis', said: current, heard: old, callsign: 'DAL4', tick: sim.world.tick };
    expect(getUncaughtMistakes(sim)).toEqual([atis]);
    transmit(sim, `DAL4 atis ${current}`);
    step(sim, 10);
    expect(getUncaughtMistakes(sim).filter((m) => m.kind === 'atis')).toEqual([atis]);
  });

  it('not an old ATIS letter put right before the taxi, or with it; a wrong letter puts nothing right', () => {
    const counted = (said: (letters: { current: string; old: string }) => string[], between = (_sim: Sim) => {}) => {
      const { sim, ...letters } = oldLetter();
      for (const text of said(letters)) {
        transmit(sim, text);
        step(sim, 10);
        between(sim);
      }
      return getUncaughtMistakes(sim).filter((m) => m.kind === 'atis').length;
    };
    expect(counted(({ current }) => [`DAL4 atis ${current}`, TAXI])).toBe(0);
    expect(counted(({ current }) => [`${TAXI}, atis ${current}`])).toBe(0);
    expect(counted(({ old }) => [`DAL4 atis ${old}`, TAXI])).toBe(1);
    // The letter changes after it's been given the one current then.
    const change = (sim: Sim) => { atisOf(sim).letter = nextLetter(atisOf(sim).letter); };
    expect(counted(({ current }) => [`DAL4 atis ${current}`, TAXI], change)).toBe(0);
  });

  it("not one the player lets stand by giving the pilot's own way, by a taxi, a route or a turn", () => {
    for (const fix of ['DAL4 taxi ramp T2 via B C A', 'DAL4 neg via B C A']) {
      const sim = onB(1);
      transmit(sim, WRONG);
      step(sim, 100);
      expect(transmit(sim, fix), fix).toHaveLength(1);
      step(sim, 3000);
      expect(getUncaughtMistakes(sim), fix).toEqual([]);
    }
    const sim = createSim(indexAirport(loadAirport(testAirport, eLoop)), { seed: 1, mistakes: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'dHS', arrivedVia: 'r1D-dHS' } });
    transmit(sim, 'DAL4 taxi penalty via D R:B E');
    step(sim, 50);
    expect(transmit(sim, 'DAL4 neg turn L:B')).toHaveLength(1);
    step(sim, 3000);
    expect(getUncaughtMistakes(sim)).toEqual([]);
  });
});

describe("a session's mistakes", () => {
  it('are the same for the same seed and commands, and some taxis are heard right at a chance between', () => {
    const play = () => {
      const sim = onB(0.5);
      const heard = Array.from({ length: 30 }, () => viaOf(transmit(sim, 'DAL4 taxi ramp T2 via B D A')).join(' '));
      return { heard, hash: stateHash(sim) };
    };
    const a = play();
    expect(play()).toEqual(a);
    expect(new Set(a.heard)).toEqual(new Set(['B D A', 'B C A']));
  });
});
