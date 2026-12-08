// The session's time of day (time-of-day.ts, PLAN 3B.1).

import { describe, expect, it } from 'vitest';
import { TICK_HZ } from '../../sim/sim.ts';
import { SESSION_START_MIN, timeOfDay } from './time-of-day.ts';

const MIN = 60 * TICK_HZ;

describe('the time of day', () => {
  it('opens at 14:00, counts whole minutes from the start, pads, and wraps at midnight', () => {
    expect(timeOfDay(SESSION_START_MIN, 0)).toBe('14:00');
    expect(timeOfDay(SESSION_START_MIN, MIN - 1)).toBe('14:00');
    expect(timeOfDay(SESSION_START_MIN, 5 * MIN)).toBe('14:05');
    expect(timeOfDay(SESSION_START_MIN, 52 * MIN + 30 * TICK_HZ)).toBe('14:52');
    expect(timeOfDay(23 * 60 + 58, 3 * MIN)).toBe('00:01');
    expect(timeOfDay(9 * 60, 0)).toBe('09:00');
    expect(() => timeOfDay(24 * 60, 0)).toThrow(/start of day/);
  });
});
