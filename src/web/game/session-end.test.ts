// The session-ended banner and log line (session-end.ts, PLAN 1.13 over 1.12's rules): what
// ended it, which aircraft, where, and whose aircraft they were.

import { describe, expect, it } from 'vitest';
import type { Gridlock, RuleParty, SessionEndCause } from '../../sim/sim.ts';
import { gridlockLine, sessionEnd, type EndContext } from './session-end.ts';

const CONTEXT: EndContext = {
  tickHz: 10,
  runwayName: (id) => ({ '13R/31L': '31L', '4L/22R': '4L' })[id] ?? `?${id}`,
  nearestTaxiway: (p) => (p[0] < 0 ? 'KE' : null),
};

function party(callsign: string, over: Partial<RuleParty> = {}): RuleParty {
  return { callsign, type: 'A320', controller: 'ground', status: 'taxiing', speedMps: 5, location: { kind: 'edge', edge: 'e1' }, nose: [-10, 0], runways: [], blockedBy: null, ...over };
}

describe('sessionEnd', () => {
  it('a collision on a runway: both aircraft with their type, controller and status; the runway and the nearest taxiway; the origin explained', () => {
    const cause: SessionEndCause = {
      kind: 'collision',
      aircraft: [party('DAL4', { status: 'taxiing' }), party('JBU9', { type: 'B738', controller: 'tower', status: 'taking-off', speedMps: 60 })],
      point: [-5, 0],
      runways: ['13R/31L'],
      origin: 'mixed',
    };
    expect(sessionEnd({ tick: 7240, cause }, CONTEXT)).toEqual({
      title: 'Session over at 12:04: collision',
      details: [
        'DAL4 (A320, yours, taxiing) and JBU9 (B738, tower’s, taking off) collided on 31L, near KE.',
        'Origin: mixed — one was yours, the other tower’s or ramp’s.',
      ],
      log: 'SESSION OVER: collision of DAL4 and JBU9 on 31L, near KE (origin: mixed)',
    });
  });

  it('with no named taxiway near, it says neither; a player origin says they were all yours', () => {
    const cause: SessionEndCause = { kind: 'collision', aircraft: [party('DAL4', { nose: [10, 0] }), party('JBU9', { nose: [12, 0] })], point: [11, 0], runways: [], origin: 'player' };
    expect(sessionEnd({ tick: 10, cause }, CONTEXT).details).toEqual(['DAL4 (A320, yours, taxiing) and JBU9 (A320, yours, taxiing) collided.', 'Origin: player — both were yours.']);
  });
});

describe('gridlockLine (3A.8: a gridlock is logged, and the session runs on)', () => {
  it('the aircraft in the cycle, since when, near which taxiway; with any of them yours, how to call a tug', () => {
    const g: Gridlock = { tick: 7240, aircraft: [party('DAL4'), party('JBU9', { controller: 'tower' })], sinceTick: 6640, origin: 'mixed' };
    expect(gridlockLine(g, CONTEXT)).toBe('GRIDLOCK: DAL4 and JBU9 have blocked each other since 11:04, near KE. Select one of yours and press T for a tug.');
  });

  it('none of them yours: a sim bug, and no tug hint; no taxiway near, none named', () => {
    const g: Gridlock = { tick: 7240, aircraft: [party('DAL4', { controller: 'tower', nose: [10, 0] }), party('JBU9', { controller: 'ramp' }), party('AAL1', { controller: 'tower' })], sinceTick: 6640, origin: 'sim' };
    expect(gridlockLine(g, CONTEXT)).toBe('GRIDLOCK: DAL4, JBU9 and AAL1 have blocked each other since 11:04. Origin: sim — none of them was yours: a bug in the simulation.');
  });
});
