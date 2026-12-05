import { describe, expect, it } from 'vitest';
import { RADIO_FX_DEFAULT, type RadioFxSettings } from '../game/radio-fx.ts';
import { SLIDERS, TRIM_SLIDERS, withTrim } from './controls.ts';

describe('SLIDERS', () => {
  it('has one slider for every numeric setting, and each default is in its range', () => {
    const numeric = Object.entries(RADIO_FX_DEFAULT)
      .filter(([, v]) => typeof v === 'number')
      .map(([k]) => k)
      .sort();
    expect(SLIDERS.map((s) => s.key).sort()).toEqual(numeric);
    for (const s of SLIDERS) {
      const v = RADIO_FX_DEFAULT[s.key];
      expect(v, s.key).toBeGreaterThanOrEqual(s.min);
      expect(v, s.key).toBeLessThanOrEqual(s.max);
      expect(s.step, s.key).toBeGreaterThan(0);
    }
  });

  it('has trim sliders whose ranges hold unity (0 dB) and a mid-band centre', () => {
    expect(TRIM_SLIDERS.map((s) => s.key)).toEqual(['gainDb', 'eqHz', 'eqDb']);
    const range = (k: string) => TRIM_SLIDERS.find((s) => s.key === k) as { min: number; max: number };
    expect(range('gainDb').min).toBeLessThan(0);
    expect(range('gainDb').max).toBeGreaterThan(0);
    expect(range('eqDb').min).toBeLessThan(0);
    expect(range('eqDb').max).toBeGreaterThan(0);
    expect(range('eqHz').min).toBeLessThanOrEqual(1000);
    expect(range('eqHz').max).toBeGreaterThanOrEqual(3000);
  });
});

describe('withTrim', () => {
  const base: RadioFxSettings = { ...RADIO_FX_DEFAULT, trims: { Gary: { gainDb: -2, eqHz: 2000, eqDb: 1 } } };

  it('adds or replaces one voice trim and leaves the rest', () => {
    const added = withTrim(base, 'Rob', { gainDb: 3, eqHz: 1500, eqDb: 0 });
    expect(added.trims).toEqual({ Gary: { gainDb: -2, eqHz: 2000, eqDb: 1 }, Rob: { gainDb: 3, eqHz: 1500, eqDb: 0 } });
    const replaced = withTrim(added, 'Gary', { gainDb: 1, eqHz: 2000, eqDb: 1 });
    expect(replaced.trims.Gary).toEqual({ gainDb: 1, eqHz: 2000, eqDb: 1 });
    expect(replaced.trims.Rob).toEqual(added.trims.Rob);
  });

  it('drops a trim set back to 0 dB gain and 0 dB EQ, and never changes its input', () => {
    const dropped = withTrim(base, 'Gary', { gainDb: 0, eqHz: 2000, eqDb: 0 });
    expect(dropped.trims).toEqual({});
    expect(base.trims.Gary).toEqual({ gainDb: -2, eqHz: 2000, eqDb: 1 });
  });
});
