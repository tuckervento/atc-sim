// The text of a selected aircraft's card (playtest PLAN P.3).

import { describe, expect, it } from 'vitest';
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import { addAircraft, applyCommand, createSim, getAircraft, step, waitingOf, type Sim, type Waiting } from '../../sim/sim.ts';
import { parseTerse } from '../../sim/terse.ts';
import { cardLines } from './card.ts';

const TEST = indexAirport(loadAirport(testAirport));

/** Applies a terse command, which must parse. */
function transmit(sim: Sim, text: string): void {
  const result = parseTerse(text);
  if (!result.ok) throw new Error(`'${text}' doesn't parse: ${result.error.message}`);
  applyCommand(sim, result.command);
}

/** The card for `callsign` as the panel would draw it now. */
function cardOf(sim: Sim, callsign: string) {
  return cardLines(getAircraft(sim, callsign), waitingOf(sim, callsign), { index: sim.index, tick: sim.world.tick });
}

describe('cardLines', () => {
  it('a corrected taxi shows the corrected route, not the one first given (TEST, taxi 27 via A, then neg to ramp T2)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' } });
    transmit(sim, 'DAL4 taxi 27 via A');
    step(sim, 50);
    expect(cardOf(sim, 'DAL4').lines).toContain('› taxi 27 via A');
    transmit(sim, 'DAL4 neg to ramp T2');
    const card = cardOf(sim, 'DAL4');
    expect(card.lines).toContain('› taxi ramp T2 via A');
    expect(card.lines).not.toContain('› taxi 27 via A');
    expect(card.header).toContain('→ ramp T2');
  });

  it('on an edge it names the taxiway and the junction ahead (TEST, on A toward A/TC)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' } });
    transmit(sim, 'DAL4 taxi 27 via A');
    step(sim, 50);
    expect(getAircraft(sim, 'DAL4').location).toMatchObject({ kind: 'edge', edge: 'aC-aTC' });
    expect(cardOf(sim, 'DAL4').lines).toContain('where: on A, toward A/TC');
  });

  it('at a node it names the junction (TEST, at aC: A/C)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'A320', at: { kind: 'node', node: 'aC', arrivedVia: 'aTB-aC' } });
    expect(cardOf(sim, 'DAL4').lines).toContain('where: at A/C');
  });
});

describe('cardLines: instructions', () => {
  it('shows a crossing, a handoff and hold position as the sim holds them (TEST: cross 36 at J, monitor tower, hold)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aJ', arrivedVia: 'aTC-aJ' } });
    transmit(sim, 'DAL4 taxi 27 via A, cross 36 at J, monitor tower');
    transmit(sim, 'DAL4 hold');
    const lines = cardOf(sim, 'DAL4').lines;
    expect(lines).toContain('› taxi 27 via A');
    expect(lines).toContain('› cross 18/36 at J');
    expect(lines).toContain('› hold');
    expect(lines).toContain('› monitor tower');
  });

  it('an aircraft with no clearance has none listed, and the card says who it talks to (TEST)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aP2', arrivedVia: 'aP1-aP2' } });
    const card = cardOf(sim, 'DAL4');
    expect(card.lines.slice(0, 3)).toEqual(['talking to ground', 'where: at A/P2', 'no instructions']);
    expect(card.header).toBe('DAL4 · B738 · no terminal · departure · no destination yet');
  });
});

describe('cardLines: waiting', () => {
  // One line per WaitReason kind (and per tower hold). `since` is 1:05 (650 ticks) before `tick`.
  const reasons: Array<[Waiting, string]> = [
    [{ kind: 'hold-position', sinceTick: 0 }, 'holding position: say "continue" to move'],
    [{ kind: 'traffic', behind: 'JBU11', sinceTick: 0 }, 'stopped behind JBU11'],
    [{ kind: 'crossing', runways: ['4R'], state: 'not-requested', reason: null, sinceTick: 0 }, 'at the hold line for runway 4R, no crossing requested (T asks tower)'],
    [{ kind: 'crossing', runways: ['4R'], state: 'requested', reason: null, sinceTick: 0 }, 'asked tower to cross runway 4R, no answer yet'],
    [{ kind: 'crossing', runways: ['4R'], state: 'held', reason: 'traffic on final', sinceTick: 0 }, 'tower is holding its crossing of runway 4R: traffic on final'],
    [{ kind: 'hold-short', target: { kind: 'taxiway', name: 'B' }, sinceTick: 0 }, 'holding short of B, until you say "continue"'],
    [{ kind: 'hold-short', target: { kind: 'runway', name: '4L' }, sinceTick: 0 }, 'holding short of runway 4L, until you say "continue"'],
    [{ kind: 'departure-queue', runwayEnd: '31L', hold: null, sinceTick: 0 }, 'awaiting takeoff slot, runway 31L'],
    [{ kind: 'departure-queue', runwayEnd: '31L', hold: { kind: 'behind', callsign: 'UAL1' }, sinceTick: 0 }, 'awaiting takeoff slot, runway 31L: behind UAL1 in the queue'],
    [{ kind: 'departure-queue', runwayEnd: '31L', hold: { kind: 'beat' }, sinceTick: 0 }, 'awaiting takeoff slot, runway 31L: tower has just taken it'],
    [{ kind: 'departure-queue', runwayEnd: '31L', hold: { kind: 'runway-occupied', callsign: 'UAL1' }, sinceTick: 0 }, 'awaiting takeoff slot, runway 31L: UAL1 on the runway'],
    [{ kind: 'departure-queue', runwayEnd: '31L', hold: { kind: 'too-close-ahead', callsign: 'UAL1' }, sinceTick: 0 }, 'awaiting takeoff slot, runway 31L: UAL1 departed just ahead'],
    [{ kind: 'departure-queue', runwayEnd: '31L', hold: { kind: 'crossing-approved' }, sinceTick: 0 }, 'awaiting takeoff slot, runway 31L: a crossing is approved over the runway'],
    [{ kind: 'departure-queue', runwayEnd: '31L', hold: { kind: 'crossing-waiting' }, sinceTick: 0 }, "awaiting takeoff slot, runway 31L: a held crossing's turn comes first"],
    [{ kind: 'departure-queue', runwayEnd: '31L', hold: { kind: 'spacing', untilTick: 900 }, sinceTick: 0 }, 'awaiting takeoff slot, runway 31L: departure or wake spacing behind the last roll'],
    [{ kind: 'departure-queue', runwayEnd: '31L', hold: { kind: 'arrival', callsign: 'AAL9' }, sinceTick: 0 }, 'awaiting takeoff slot, runway 31L: arrival AAL9 on final'],
    [{ kind: 'departure-queue', runwayEnd: '31L', hold: { kind: 'rolling' }, sinceTick: 0 }, 'awaiting takeoff slot, runway 31L: lined up, about to roll'],
    [{ kind: 'gate', terminal: 'T4', sinceTick: 0 }, 'awaiting gate assignment at T4'],
    [{ kind: 'gate', terminal: null, sinceTick: 0 }, 'awaiting gate assignment'],
    [{ kind: 'handoff', facility: 'tower', sinceTick: 0 }, 'awaiting handoff to tower'],
    [{ kind: 'handoff', facility: 'ramp', sinceTick: 0 }, 'awaiting handoff to ramp'],
    [{ kind: 'instructions', sinceTick: 0 }, 'awaiting instructions'],
  ];

  it.each(reasons)('%j is worded once, with how long it has waited (1:05)', (waiting, text) => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aP2', arrivedVia: 'aP1-aP2' } });
    const lines = cardLines(getAircraft(sim, 'DAL4'), waiting, { index: sim.index, tick: 650 }).lines;
    expect(lines.at(-1)).toBe(`${text} (waiting 1:05)`);
  });

  it('a moving aircraft has no waiting line, and one stopped at its start waits for instructions, since tick 1 (TEST)', () => {
    const sim = createSim(TEST, { seed: 1 });
    addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aP2', arrivedVia: 'aP1-aP2' } });
    step(sim, 600);
    expect(cardOf(sim, 'DAL4').lines.at(-1)).toBe('awaiting instructions (waiting 0:59)');
    transmit(sim, 'DAL4 taxi 27 via A');
    step(sim, 50);
    expect(cardOf(sim, 'DAL4').lines.some((l) => l.includes('waiting'))).toBe(false);
  });
});
