// The scoring path (PLAN 1.14): an aircraft the player hands off correctly reaches what it scores
// for. Departures handed to tower take off, and arrivals handed to ramp reach their gate, each
// within a bound, played by the test bot (sim/test/bot.ts). KJFK at the peak for 30 minutes,
// and on TEST one scripted departure and one scripted arrival (Q, 2026-11-18: TEST's single T1
// entrance and dead-end pads can't carry a stream). Plus determinism: a seed replays exactly.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';
import { departurePlansFor } from '../../sim/ramp.ts';
import { addAircraft, createSim, drainEvents, stateHash, step, TICK_HZ, type Sim, type SimEvent } from '../../sim/sim.ts';
import { createBot } from '../../sim/test/bot.ts';
import { KJFK_FLOWS } from '../../sim/test/kjfk-flows.ts';
import { runSession, type Handoff } from './run.ts';
import { SOAK_RELEASES, SOAK_TRAFFIC_MANAGER } from './soak.ts';
import { peakRates } from './traffic.ts';

const KJFK = loadAirport(kjfkBase, kjfkOverrides);
/** The 31s' peak, from KJFK's data (3A.3). */
const PEAK = peakRates(KJFK);

/** The bounds from handoff to what it scores for, minutes (Q, 2026-11-18: 30 to the gate, as the harness's clear-to-gate bound). */
const TO_TAKEOFF_MIN = 30;
const TO_GATE_MIN = 30;
/** How much of its release window a departure must have left when tower takes it to be sure of making it, seconds (3B.7). Measured: 17 misses, 208 s left at most. */
const TOWER_MARGIN_S = 300;

/** The handoffs given at least `bound` minutes before `endTick` that weren't scored within it. */
function late(handoffs: Handoff[], to: Handoff['to'], boundMin: number, endTick: number): Handoff[] {
  const bound = boundMin * 60 * TICK_HZ;
  return handoffs.filter((h) => h.to === to && h.tick + bound <= endTick && (h.scoredTick === null || h.scoredTick - h.tick > bound));
}

describe('the scoring path (1.14)', () => {
  it(`KJFK at the peak, seed 1, 30 min: every departure handed to tower takes off within ${TO_TAKEOFF_MIN} min, every arrival handed to ramp reaches its gate within ${TO_GATE_MIN} min, nothing lost or stuck; each with a release time rolls inside its window (3B.7)`, () => {
    if (!SOAK_TRAFFIC_MANAGER) throw new Error('no traffic manager at the peak');
    const r = runSession({ airport: KJFK, seed: 1, minutes: 30, rates: PEAK, flows: KJFK_FLOWS, releases: SOAK_RELEASES, trafficManager: SOAK_TRAFFIC_MANAGER });
    const endTick = r.sim.world.tick;
    const minutes = (h: Handoff) => (h.scoredTick === null ? null : (h.scoredTick - h.tick) / TICK_HZ / 60);
    const maxOf = (to: Handoff['to']) => Math.max(0, ...r.handoffs.filter((h) => h.to === to).flatMap((h) => minutes(h) ?? []));
    const count = (to: Handoff['to']) => r.handoffs.filter((h) => h.to === to);
    console.info(
      `scoring path KJFK seed 1, ${r.minutes.toFixed(0)} min: ${count('tower').length} departures handed to tower, ${count('tower').filter((h) => h.scoredTick !== null).length} took off (max ${maxOf('tower').toFixed(1)} min); ` +
        `${count('ramp').length} arrivals handed to ramp, ${count('ramp').filter((h) => h.scoredTick !== null).length} at gate (max ${maxOf('ramp').toFixed(1)} min); ${r.releasedRolls} released takeoffs, missed with tower ${JSON.stringify(r.missedWithTower)}; session ${r.session.state}; ${r.wallS.toFixed(1)} s`,
    );
    expect(r.failure).toBeNull();
    expect(r.session).toEqual({ state: 'running' });
    expect(r.sim.world.rules.gridlocks).toEqual([]);
    expect(count('tower').length).toBeGreaterThan(0);
    expect(count('ramp').length).toBeGreaterThan(0);
    expect(late(r.handoffs, 'tower', TO_TAKEOFF_MIN, endTick)).toEqual([]);
    expect(late(r.handoffs, 'ramp', TO_GATE_MIN, endTick)).toEqual([]);
    // PRD §9.3: one handed to tower takes off within its window. By its roll, as tower judges it.
    expect(r.releasedRolls).toBeGreaterThan(0);
    expect(r.rolledOutside).toEqual([]);
    // Taken by tower with less than this left, its spacing can miss the window; with more, never.
    expect(r.missedWithTower.filter((m) => m.leftS >= TOWER_MARGIN_S)).toEqual([]);
  }, 120_000);

  it('TEST, scripted: one departure from T1 and one arrival on 27 to T1, each handed off by the bot and scored within its bound', () => {
    const index = indexAirport(loadAirport(testAirport));
    const sim = createSim(index, { seed: 1 });
    const gate = index.airport.gates.find((g) => g.terminal === 'T1' && !('unable' in departurePlansFor(sim, g.id, 'A320')));
    if (!gate) throw new Error('no TEST T1 gate an A320 can leave');
    addAircraft(sim, { callsign: 'DAL1', type: 'A320', at: { kind: 'gate', gate: gate.id } });
    addAircraft(sim, { callsign: 'BAW2', type: 'A320', role: 'arrival', airline: 'BAW', terminal: 'T1', at: { kind: 'final', runwayEnd: '27', distanceM: 3000 } });
    const bot = createBot(sim, { flows: null });
    const at: Record<string, number> = {};
    const handed: Record<string, number> = {};
    for (let t = 0; t < 40 * 60 * TICK_HZ && !(at.DAL1 !== undefined && at.BAW2 !== undefined); t++) {
      step(sim, 1);
      const events: SimEvent[] = drainEvents(sim);
      for (const e of events) {
        if (e.type === 'command-applied' && e.instruction.type === 'handoff') handed[e.callsign] ??= e.tick;
        if ((e.type === 'took-off' && e.callsign === 'DAL1') || (e.type === 'arrived-at-gate' && e.callsign === 'BAW2')) at[e.callsign] = e.tick;
      }
      bot.step(events);
    }
    console.info('TEST scripted:', bot.said.join(' | '));
    expect(sim.world.session).toEqual({ state: 'running' });
    expect(sim.world.rules.gridlocks).toEqual([]);
    const within = (cs: string, boundMin: number) => (at[cs] ?? Infinity) - (handed[cs] ?? Infinity) <= boundMin * 60 * TICK_HZ;
    expect(handed.DAL1, 'DAL1 handed to tower').toBeDefined();
    expect(handed.BAW2, 'BAW2 handed to ramp').toBeDefined();
    expect(within('DAL1', TO_TAKEOFF_MIN), 'DAL1 off in time').toBe(true);
    expect(within('BAW2', TO_GATE_MIN), 'BAW2 at its gate in time').toBe(true);
  }, 60_000);

  it('a seed replays exactly: 10 min of KJFK at the peak twice gives the same state, another seed a different one', () => {
    const hash = (seed: number): string => {
      const r = runSession({ airport: KJFK, seed, minutes: 10, rates: PEAK, flows: KJFK_FLOWS });
      expect(r.failure).toBeNull();
      return stateHash(r.sim as Sim);
    };
    const once = hash(1);
    expect(hash(1)).toBe(once);
    expect(hash(2)).not.toBe(once);
  }, 120_000);
});
