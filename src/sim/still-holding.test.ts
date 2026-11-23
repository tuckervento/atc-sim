// "Still holding short" (Phase 2 PLAN 2.8, PRD §4.2 step 5): a departure stopped at its runway
// hold line with no handoff to tower calls ground after 30 s, once per stop.

import { describe, expect, it } from 'vitest';
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { addAircraft, applyCommand, createSim, drainEvents, step, type Sim, type SimEvent } from './sim.ts';
import { parseTerse } from './terse.ts';

const TEST = indexAirport(loadAirport(testAirport));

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

/** DAL4 taxis to TEST's 27 departure hold (no handoff) and stops there: the tick it stopped, and its hold line. */
function atTheHold(command = 'DAL4 taxi 27 via A'): { sim: Sim; stopped: number; holdShort: string } {
  const sim = createSim(TEST, { seed: 1 });
  addAircraft(sim, { callsign: 'DAL4', type: 'B738', at: { kind: 'node', node: 'aP2', arrivedVia: 'aP1-aP2' } });
  transmit(sim, command);
  drainEvents(sim);
  const arrived = runUntil(sim, (e) => e.type === 'arrived' && e.callsign === 'DAL4', 3000).at(-1);
  if (arrived?.type !== 'arrived' || arrived.destination.kind !== 'runway') throw new Error('DAL4 never stopped at a runway hold');
  return { sim, stopped: arrived.tick, holdShort: arrived.destination.holdShort };
}

const stillHolding = (events: SimEvent[]) => events.filter((e) => e.type === 'still-holding-short');

describe('still holding short', () => {
  it('acceptance: a departure at its runway hold with no handoff calls 30 s after it stopped, and not before (TEST 27)', () => {
    const { sim, stopped, holdShort } = atTheHold();
    step(sim, 299);
    expect(stillHolding(drainEvents(sim)), 'at 29.9 s').toEqual([]);
    step(sim, 1);
    expect(stillHolding(drainEvents(sim)), 'at 30.0 s').toEqual([{ type: 'still-holding-short', tick: stopped + 300, callsign: 'DAL4', runwayEnd: '27', holdShort }]);
  });

  it('acceptance: no call if it is handed off first, even at 28 s, with tower lining it up only after its 3 s beat (TEST 27)', () => {
    const { sim } = atTheHold();
    step(sim, 280);
    transmit(sim, 'DAL4 monitor tower');
    const events = drainEvents(sim);
    step(sim, 600);
    events.push(...drainEvents(sim));
    expect(events.map((e) => e.type)).toContain('lining-up');
    expect(stillHolding(events)).toEqual([]);
  });

  it('calls once per stop: not again while it stays stopped, and again 30 s after it moves up and stops again (TEST 27)', () => {
    const { sim, stopped } = atTheHold();
    step(sim, 300 + 10 * 60 * 10);
    expect(stillHolding(drainEvents(sim)).map((e) => e.tick), 'over 10 more minutes stopped').toEqual([stopped + 300]);
    // From TEST's 27 hold the only way on is onto the runway, so no command moves it and brings
    // it back. Instead its nose is put 5 m back along its own track: it taxis up to the hold
    // again under the same clearance, and stops there again.
    const ac = sim.world.aircraft.find((a) => a.callsign === 'DAL4');
    if (!ac) throw new Error('no DAL4');
    ac.s -= 5;
    const again = runUntil(sim, (e) => e.type === 'arrived' && e.callsign === 'DAL4', 600).at(-1);
    if (!again) throw new Error('DAL4 never stopped again');
    step(sim, 299);
    expect(stillHolding(drainEvents(sim)), '29.9 s after the second stop').toEqual([]);
    step(sim, 1);
    expect(stillHolding(drainEvents(sim)).map((e) => e.tick), '30.0 s after the second stop').toEqual([again.tick + 300]);
  });
});
