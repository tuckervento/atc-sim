// The soak's percentile (soak.ts): nearest rank, as the soak line reports crossing waits.

import { describe, expect, it } from 'vitest';
import { percentile, steadyPerHour } from './soak.ts';

describe("the soak line's percentile", () => {
  it('is the nearest-rank value: p95 of 1..20 is 19, of one value that value, of none NaN', () => {
    const xs = Array.from({ length: 20 }, (_, i) => 20 - i);
    expect(percentile(xs, 0.95)).toBe(19);
    expect(percentile([42], 0.95)).toBe(42);
    expect(percentile([], 0.95)).toBeNaN();
  });
});

describe("the soak line's steady-state rate", () => {
  it('counts only what happened after the first 20 min, per hour of the rest: 3 after 20 of 80 min is 3 an hour', () => {
    // Ticks at 10 Hz: 5, 19.9, 20, 50 and 79 min.
    const ticks = [5, 19.9, 20, 50, 79].map((m) => m * 600);
    expect(steadyPerHour(ticks, 80)).toBeCloseTo(3, 9);
    expect(steadyPerHour([], 180)).toBe(0);
    expect(steadyPerHour([600], 10)).toBeNaN();
  });
});
