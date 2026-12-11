// The soak's percentile (soak.ts): nearest rank, as the soak line reports crossing waits.

import { describe, expect, it } from 'vitest';
import type { RunResult } from './run.ts';
import { percentile, simFaults, SOAK_MINUTES, steadyPerHour } from './soak.ts';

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

describe("the soak's gate (simFaults; 1.14, Q 2026-11-22: sim faults by their cause alone)", () => {
  const stuck = (callsign: string, bound: 'unmoved' | 'ramp-accepted to gate') => ({ callsign, bound, since: 1, tick: 6001, state: 'ground/idle' });
  const run = (over: { failure?: string | null; minutes?: number; jammed?: ReturnType<typeof stuck>[]; rolledOutside?: RunResult['rolledOutside'] } = {}) => ({
    failure: over.failure ?? null,
    minutes: over.minutes ?? SOAK_MINUTES,
    report: { jammed: over.jammed ?? [] },
    rolledOutside: over.rolledOutside ?? [],
  });

  it('passes a full run with no failure and nothing jammed, whatever it zapped', () => {
    expect(simFaults(run())).toEqual([]);
  });

  it('fails on a failure (a collision, a gridlock with tower or ramp in it, lost, an unauthorized crossing, the bot throwing, too many zaps)', () => {
    expect(simFaults(run({ failure: 'session ended at tick 9' }))).toEqual(['session ended at tick 9']);
    expect(simFaults(run({ failure: 'gridlock at tick 9: DAL4, JBU11 (origin mixed)' }))).toEqual(['gridlock at tick 9: DAL4, JBU11 (origin mixed)']);
  });

  it("fails on a stuck bound only tower or ramp can break, though the aircraft was zapped", () => {
    expect(simFaults(run({ jammed: [stuck('AAL1', 'ramp-accepted to gate')] }))).toEqual(['jammed: AAL1, ramp-accepted to gate, since tick 1, ground/idle']);
  });

  it('fails on a departure that began its takeoff roll outside its release window (3B.7, PRD §9.3)', () => {
    expect(simFaults(run({ rolledOutside: [{ callsign: 'DAL4', tick: 9000, releaseTick: 13000 }] }))).toEqual(['rolled outside its release window: DAL4 at tick 9000, release 13000']);
  });

  it('fails a run that stopped short of its minutes', () => {
    expect(simFaults(run({ minutes: 90 }))).toEqual([`ran 90.0 of ${SOAK_MINUTES} min`]);
    // The smoke check's are shorter.
    expect(simFaults(run({ minutes: 60 }), 60)).toEqual([]);
  });
});
