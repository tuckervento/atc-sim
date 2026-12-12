// Turnaround times (3A.18; Q, 2026-12-11): narrowbodies 30–60 min, widebodies 50–90; picked evenly
// at light and moderate, and on a curve toward the shorter end at busy and peak.

import { describe, expect, it } from 'vitest';
import { drawGateTimeS, gateTimeMeanS, TURNAROUND_NARROWBODY_S, TURNAROUND_WIDEBODY_S, TURNAROUND_WIDEBODY_DEPART_SHARE, TURNAROUND_DEPART_SHARE } from './ramp.ts';
import { createRng } from './rng.ts';

const MIN = 60;

describe('time at the gate', () => {
  it('ranges: narrowbodies 30–60 min, widebodies 50–90; widebodies towed 1 in 3, narrowbodies 1 in 5 (Q)', () => {
    expect(TURNAROUND_NARROWBODY_S).toEqual([30 * MIN, 60 * MIN]);
    expect(TURNAROUND_WIDEBODY_S).toEqual([50 * MIN, 90 * MIN]);
    expect(TURNAROUND_DEPART_SHARE).toBe(0.8);
    expect(TURNAROUND_WIDEBODY_DEPART_SHARE).toBeCloseTo(2 / 3, 9);
  });

  for (const span of [TURNAROUND_NARROWBODY_S, TURNAROUND_WIDEBODY_S]) {
    const [lo, hi] = span;
    const draws = (shape: 'even' | 'short') => {
      const rng = createRng(7);
      return Array.from({ length: 4000 }, () => drawGateTimeS(rng, span, shape));
    };
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

    it(`${lo / MIN}–${hi / MIN} min, evenly: inside the range, centred on its middle`, () => {
      const xs = draws('even');
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(lo);
      expect(Math.max(...xs)).toBeLessThanOrEqual(hi);
      expect(mean(xs)).toBeCloseTo((lo + hi) / 2, -2);
      expect(gateTimeMeanS(span, 'even')).toBeCloseTo((lo + hi) / 2, 6);
    });

    it(`${lo / MIN}–${hi / MIN} min, toward the short end: inside the range, most in its first half, the mean as gateTimeMeanS says`, () => {
      const xs = draws('short');
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(lo);
      expect(Math.max(...xs)).toBeLessThanOrEqual(hi);
      expect(xs.filter((x) => x < (lo + hi) / 2).length / xs.length).toBeGreaterThan(0.75);
      expect(Math.abs(mean(xs) - gateTimeMeanS(span, 'short')) / (hi - lo)).toBeLessThan(0.02);
      expect(gateTimeMeanS(span, 'short')).toBeLessThan(lo + (hi - lo) * 0.35);
    });
  }
});
