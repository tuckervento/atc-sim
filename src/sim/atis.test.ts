// The ATIS information letter (Phase 3 PLAN 3C.1; PRD §4.6, §5): a current letter that changes now
// and then, as sim state so 3C.2's pilots can read back an old one.

import { describe, expect, it } from 'vitest';
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { ATIS_INTERVAL_S, atisOf, nextLetter } from './atis.ts';
import { addAircraft, createSim, drainEvents, stateHash, step, type SimEvent } from './sim.ts';

const TEST = indexAirport(loadAirport(testAirport));
const MINUTE = 600;

/** Every `atis-changed` event over `minutes` of an empty sim. */
function changes(seed: number, minutes: number) {
  const sim = createSim(TEST, { seed });
  step(sim, minutes * MINUTE);
  return { sim, events: drainEvents(sim).filter((e) => e.type === 'atis-changed') };
}

describe('the ATIS letter (3C.1)', () => {
  it('starts on a seeded letter, and moves to the next one every 40–70 minutes: the same seed, the same letters and times', () => {
    const a = changes(7, 8 * 60);
    const b = changes(7, 8 * 60);
    expect(a.events).toEqual(b.events);
    expect(a.events.length).toBeGreaterThanOrEqual(6);
    expect(a.events.length).toBeLessThanOrEqual(12);
    expect(ATIS_INTERVAL_S).toEqual([40 * 60, 70 * 60]);
    const start = atisOf(createSim(TEST, { seed: 7 }));
    expect(start).toMatchObject({ letter: expect.stringMatching(/^[A-Z]$/), sinceTick: 0 });
    let prev = start.letter;
    let prevTick = 0;
    for (const e of a.events) {
      if (e.type !== 'atis-changed') throw new Error('filtered');
      expect(e.letter).toBe(String.fromCharCode(((prev.charCodeAt(0) - 64) % 26) + 65));
      expect(e.previous).toBe(prev);
      expect(e.tick - prevTick).toBeGreaterThanOrEqual(40 * MINUTE);
      expect(e.tick - prevTick).toBeLessThanOrEqual(70 * MINUTE + 1);
      [prev, prevTick] = [e.letter, e.tick];
    }
    expect(a.sim.world.atis).toMatchObject({ letter: prev, sinceTick: prevTick });
    // Other seeds start elsewhere, and the letter is in the state hash.
    const starts = new Set([1, 2, 3, 4, 5, 6].map((s) => atisOf(createSim(TEST, { seed: s })).letter));
    expect(starts.size).toBeGreaterThan(2);
    const sim = createSim(TEST, { seed: 7 });
    const h = stateHash(sim);
    atisOf(sim).letter = atisOf(sim).letter === 'A' ? 'B' : 'A';
    expect(stateHash(sim)).not.toBe(h);
  });

  /** DAL4 at a TEST gate, run until it checks in; its check-in event. */
  function checkIn(sim: ReturnType<typeof createSim>) {
    addAircraft(sim, { callsign: 'DAL4', type: 'A321', airline: 'DAL', at: { kind: 'gate', gate: 'T1-2' } });
    const dal4 = sim.world.aircraft.find((a) => a.callsign === 'DAL4');
    if (!dal4) throw new Error('no DAL4');
    return { dal4, run: () => { for (let i = 0; i < 6000 && !drainEvents(sim).some((e) => e.type === 'check-in' && (found = e)); i++) step(sim, 1); return found; } };
  }
  let found: SimEvent | undefined;

  it("a departure checks in with the current letter, the one the ATIS changed to after the session's first change", () => {
    found = undefined;
    const sim = createSim(TEST, { seed: 7 });
    const first = atisOf(sim).letter;
    const { run } = checkIn(sim);
    expect(run()).toMatchObject({ type: 'check-in', callsign: 'DAL4', atis: first });
    // After a change: the new letter.
    found = undefined;
    const later = createSim(TEST, { seed: 7 });
    step(later, atisOf(later).nextTick);
    expect(atisOf(later).letter).not.toBe(first);
    const second = checkIn(later);
    expect(second.run()).toMatchObject({ type: 'check-in', atis: atisOf(later).letter });
  });

  it('C9 still overrides it: a letter the player gave the aircraft is the one it reports', () => {
    found = undefined;
    const sim = createSim(TEST, { seed: 7 });
    const { dal4, run } = checkIn(sim);
    const other = nextLetter(nextLetter(atisOf(sim).letter));
    dal4.advisories.atis = { letter: other, altimeter: null };
    expect(run()).toMatchObject({ type: 'check-in', atis: other });
  });

  it('off (3C.2): no letter, none announced, and a check-in without one', () => {
    found = undefined;
    const sim = createSim(TEST, { seed: 7, atis: false });
    expect(sim.world.atis).toBeNull();
    expect(checkIn(sim).run()).toMatchObject({ type: 'check-in', callsign: 'DAL4', atis: null });
    step(sim, 80 * MINUTE);
    expect(drainEvents(sim).filter((e) => e.type === 'atis-changed')).toEqual([]);
  });
});
