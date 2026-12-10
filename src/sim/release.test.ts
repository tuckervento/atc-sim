// Release times (PLAN 3B.1; PRD §4.4; release.ts): a share of departures get one at check-in, set
// from their expected taxi-out plus a late offset, on a whole minute, with a ±5-minute window.

import { describe, expect, it } from 'vitest';
import testAirport from '../../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../airport/graph.ts';
import { loadAirport } from '../airport/load.ts';
import { KNOT_MPS, TAXI_SPEED_KT } from './movement.ts';
import { drawRelease, expectedTaxiOutS, RELEASE_WINDOW_S, releaseWindow, retimedReleaseTick } from './release.ts';
import { createRng } from './rng.ts';
import { resolveRoute } from './route.ts';
import { addAircraft, createSim, drainEvents, step, TICK_HZ } from './sim.ts';
import { parseTerse } from './terse.ts';

const TEST = indexAirport(loadAirport(testAirport));

describe('release times', () => {
  it('draws one for the share, from check-in plus the expected taxi-out plus a late offset in range, on a whole minute; the window is ±5 min', () => {
    expect(RELEASE_WINDOW_S).toBe(300);
    const rng = createRng(1);
    const [checkIn, expectedS, lateS] = [12_345, 400, [0, 900] as const];
    const draws = Array.from({ length: 20_000 }, () => drawRelease(rng, 0.3, checkIn, expectedS, lateS));
    const given = draws.filter((d) => d !== null);
    expect(Math.abs(given.length / draws.length - 0.3)).toBeLessThan(0.01);
    const earliest = checkIn + expectedS * TICK_HZ;
    for (const tick of given) {
      expect(tick % (60 * TICK_HZ)).toBe(0);
      expect(tick).toBeGreaterThanOrEqual(earliest);
      expect(tick).toBeLessThan(earliest + (lateS[1] + 60) * TICK_HZ);
    }
    // The offsets cover the range, not one end of it.
    const late = given.map((t) => (t - earliest) / TICK_HZ);
    expect(Math.min(...late)).toBeLessThan(120);
    expect(Math.max(...late)).toBeGreaterThan(lateS[1] - 120);
    expect(Array.from({ length: 1000 }, () => drawRelease(rng, 0, checkIn, expectedS, lateS)).every((d) => d === null)).toBe(true);
  });

  it("expects a taxi-out from a ramp exit to the nearest front hold of a departing line, at the taxi speed: TEST's T1 exit 7 to 27's, no longer than 3A.1's 'taxi 27 via 7 A A9' and no shorter than the straight line", () => {
    const sim = createSim(TEST, { seed: 1 });
    const s = expectedTaxiOutS(sim, 'rb7');
    const mps = TAXI_SPEED_KT * KNOT_MPS;
    const parsed = parseTerse('X1 taxi 27 via #7 A A9');
    if (!parsed.ok || parsed.command.type !== 'transmission') throw new Error('parse');
    const taxi = parsed.command.instructions[0];
    if (taxi?.type !== 'taxi') throw new Error('no taxi');
    const route = resolveRoute(TEST, taxi, { node: 'rb7', arrivedVia: null, terminal: null });
    if (route.type !== 'path') throw new Error(`the route doesn't resolve: ${JSON.stringify(route)}`);
    const [from, hold] = [TEST.nodes.get('rb7'), TEST.nodes.get('a9H')];
    if (!from || !hold) throw new Error('nodes');
    expect(s * mps).toBeLessThanOrEqual(route.lengthM + 1e-6);
    expect(s * mps).toBeGreaterThanOrEqual(Math.hypot(hold.x - from.x, hold.y - from.y));
    // 27 is TEST west's only departing end; east departs 9 (a1H) instead.
    expect(expectedTaxiOutS(createSim(TEST, { seed: 1, configuration: 'east' }), 'rb7')).not.toBe(s);
  });

  it('are drawn at check-in: with share 1 the check-in event and the aircraft carry the same release, in range; with share 0, none; the destination rides along (TEST T1-2)', () => {
    const checkIn = (share: number) => {
      const lateS = [0, 900] as const;
      const sim = createSim(TEST, { seed: 3, releases: { share, lateS } });
      addAircraft(sim, { callsign: 'JBU1', type: 'A321', airline: 'JBU', destination: 'BOS', at: { kind: 'gate', gate: 'T1-2' } });
      for (let t = 0; t < 10 * 60 * TICK_HZ; t++) {
        step(sim, 1);
        const event = drainEvents(sim).find((e) => e.type === 'check-in');
        if (event?.type !== 'check-in') continue;
        const ac = sim.world.aircraft.find((a) => a.callsign === 'JBU1');
        if (!ac) throw new Error('no JBU1');
        return { sim, event, ac, lateS };
      }
      throw new Error('no check-in');
    };
    const given = checkIn(1);
    const { event, ac, sim, lateS } = given;
    expect(ac.destination).toBe('BOS');
    expect(event.release).not.toBeNull();
    expect(ac.release).toEqual(event.release);
    const tick = event.release?.tick ?? NaN;
    const earliest = event.tick + expectedTaxiOutS(sim, 'rb7') * TICK_HZ;
    expect(tick % (60 * TICK_HZ)).toBe(0);
    expect(tick).toBeGreaterThanOrEqual(earliest);
    expect(tick).toBeLessThan(earliest + (lateS[1] + 60) * TICK_HZ);
    const none = checkIn(0);
    expect(none.event.release).toBeNull();
    expect(none.ac.release).toBeNull();
    // Release times have their own generator: drawing one moves nothing else.
    expect(none.event.tick).toBe(event.tick);
  });
});

describe('the release window (3B.2)', () => {
  it('opens RELEASE_WINDOW_S before the release and closes as long after', () => {
    expect(releaseWindow({ tick: 6000 })).toEqual({ opensTick: 6000 - RELEASE_WINDOW_S * TICK_HZ, closesTick: 6000 + RELEASE_WINDOW_S * TICK_HZ });
  });

  it('a missed window gets the first whole minute at least 10 minutes after the miss', () => {
    // 600 ticks a minute: 9000 + 6000 is on one; 9001 + 6000 rounds up to the next.
    expect(retimedReleaseTick(9000)).toBe(15000);
    expect(retimedReleaseTick(9001)).toBe(15600);
  });
});
