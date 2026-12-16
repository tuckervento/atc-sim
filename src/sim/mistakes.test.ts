// Pilots' mistakes (Phase 3 PLAN 3C.2; PRD §4.6): what one reads back wrong, it does, until corrected.

import { describe, expect, it } from 'vitest';
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { atisOf, nextLetter } from './atis.ts';
import type { Instruction, Taxi } from './commands.ts';
import { mishear } from './mistakes.ts';
import type { RoutePath } from './route.ts';
import { addAircraft, applyCommand, createSim, drainEvents, getAircraft, stateHash, step, type Sim } from './sim.ts';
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
      if (call?.type === 'check-in') return { said: call.atis, current: atisOf(sim).letter };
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
