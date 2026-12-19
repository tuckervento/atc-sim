import { describe, expect, it } from 'vitest';
import { achievedRate, advanceClock, initialClock, NO_PACE, notePace, type ClockOptions, type Pace } from './clock.ts';

const OPTIONS: ClockOptions = { tickS: 0.1, maxTicksPerFrame: 8 };

describe('advanceClock', () => {
  it('runs one tick per tickS of real time at 1×, and gives the fraction of the next tick for interpolation', () => {
    const { ticks, alpha } = advanceClock(initialClock(), 0.25, { speed: 1, paused: false }, OPTIONS);
    expect(ticks).toBe(2);
    expect(alpha).toBeCloseTo(0.5, 9);
  });

  it('paused: no ticks, and the banked time (so the drawn frame) stays put', () => {
    const before = advanceClock(initialClock(), 0.25, { speed: 1, paused: false }, OPTIONS);
    const paused = advanceClock(before.state, 3, { speed: 1, paused: true }, OPTIONS);
    expect(paused.ticks).toBe(0);
    expect(paused.state).toEqual(before.state);
    expect(paused.alpha).toBeCloseTo(0.5, 9);
  });

  it('catches up at most maxTicksPerFrame, and drops the rest of a backlog (a slow frame, a hidden tab)', () => {
    const slow = advanceClock(initialClock(), 5.05, { speed: 1, paused: false }, OPTIONS);
    expect(slow.ticks).toBe(8);
    // The fraction of a tick is kept; the 42 whole ticks beyond the cap are gone.
    expect(slow.state.accumulatorS).toBeCloseTo(0.05, 9);
    expect(advanceClock(slow.state, 0.05, { speed: 1, paused: false }, OPTIONS).ticks).toBe(1);
  });

  it('says how many ticks it dropped: 32 of the 40 due in a 500 ms frame at 8×; none in a normal frame or while paused', () => {
    const slow = advanceClock(initialClock(), 0.5, { speed: 8, paused: false }, OPTIONS);
    expect(slow.ticks).toBe(8);
    expect(slow.dropped).toBe(32);
    expect(advanceClock(initialClock(), 0.1, { speed: 8, paused: false }, OPTIONS).dropped).toBe(0);
    expect(advanceClock(initialClock(), 0.5, { speed: 8, paused: true }, OPTIONS).dropped).toBe(0);
  });

  it('runs sim time at the speed: 4× gives four ticks per tickS of real time', () => {
    expect(advanceClock(initialClock(), 0.1, { speed: 4, paused: false }, OPTIONS).ticks).toBe(4);
  });

  it('one real second of 60 fps frames is exactly TICK_HZ ticks, with no drift from rounding', () => {
    let state = initialClock();
    let total = 0;
    for (let frame = 0; frame < 600; frame++) {
      const step = advanceClock(state, 1 / 60, { speed: 1, paused: false }, OPTIONS);
      state = step.state;
      total += step.ticks;
    }
    expect(total).toBe(100);
  });

  it('throws for a negative or non-finite frame time: a caller bug, not something to bank', () => {
    for (const dt of [-0.01, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => advanceClock(initialClock(), dt, { speed: 1, paused: false }, OPTIONS)).toThrow(`real frame time must be finite and ≥ 0, got ${dt}`);
    }
  });
});

describe('the pace: the rate achieved over the last second', () => {
  /** `n` frames of `dtS` real seconds, each dropping `dropped` ticks, at `rate`. */
  const frames = (pace: Pace, rate: number, n: number, dtS: number, dropped: number): Pace => {
    for (let i = 0; i < n; i++) pace = notePace(pace, rate, { dtS, dropped });
    return pace;
  };

  it('is the rate asked for while nothing is dropped, and with no frames yet', () => {
    expect(achievedRate(frames(NO_PACE, 8, 60, 1 / 60, 0), OPTIONS.tickS)).toBe(8);
    expect(achievedRate(notePace(NO_PACE, 4, { dtS: 0, dropped: 0 }), OPTIONS.tickS)).toBe(4);
  });

  it('is lowered by what a slow frame drops, until that frame is a second old', () => {
    // Half a second on pace, then half a second in one frame that dropped 32 ticks (3.2 s of sim time).
    const slow = frames(frames(NO_PACE, 8, 5, 0.1, 0), 8, 1, 0.5, 32);
    expect(achievedRate(slow, OPTIONS.tickS)).toBeCloseTo(8 - 3.2, 9);
    expect(achievedRate(frames(slow, 8, 9, 0.1, 0), OPTIONS.tickS)).toBeLessThan(8);
    expect(achievedRate(frames(slow, 8, 11, 0.1, 0), OPTIONS.tickS)).toBe(8);
  });

  it('starts again at a new rate: what 8× dropped says nothing of 1×', () => {
    const slow = frames(NO_PACE, 8, 1, 0.5, 32);
    expect(achievedRate(notePace(slow, 1, { dtS: 0.1, dropped: 0 }), OPTIONS.tickS)).toBe(1);
  });
});
