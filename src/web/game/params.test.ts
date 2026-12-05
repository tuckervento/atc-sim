import { describe, expect, it } from 'vitest';
import { parseInterpParam, parseRadioFxParam, parseSeedParam } from './params.ts';

describe('parseSeedParam', () => {
  it('reads ?seed=<whole number>, default 1', () => {
    expect(parseSeedParam('?airport=KJFK')).toEqual({ ok: true, seed: 1 });
    expect(parseSeedParam('?airport=KJFK&seed=')).toEqual({ ok: true, seed: 1 });
    expect(parseSeedParam('?airport=KJFK&seed=42')).toEqual({ ok: true, seed: 42 });
    expect(parseSeedParam('?seed=0')).toEqual({ ok: true, seed: 0 });
    expect(parseSeedParam('?seed=4294967295')).toEqual({ ok: true, seed: 4294967295 });
  });

  it("says what's wrong with a seed that isn't a whole number from 0 to 4294967295 (the sim's RNG uses 32 bits)", () => {
    for (const bad of ['abc', '1.5', '-3', '4294967296', '1e3', ' 7']) {
      expect(parseSeedParam(`?seed=${encodeURIComponent(bad)}`)).toEqual({
        ok: false,
        message: `Bad seed "${bad}": use a whole number from 0 to 4294967295, e.g. ?seed=7.`,
      });
    }
  });
});

describe('parseInterpParam (2.10: try the json and terse interpreters)', () => {
  it('gives terse, the default since Q chose it (2.10), when absent or empty, and the mode named', () => {
    expect(parseInterpParam('')).toEqual({ ok: true, interp: 'terse' });
    expect(parseInterpParam('?seed=5&interp=')).toEqual({ ok: true, interp: 'terse' });
    expect(parseInterpParam('?interp=json')).toEqual({ ok: true, interp: 'json' });
    expect(parseInterpParam('?seed=5&interp=terse')).toEqual({ ok: true, interp: 'terse' });
  });

  it('refuses anything else, saying what to use', () => {
    expect(parseInterpParam('?interp=TERSE')).toEqual({ ok: false, message: 'Bad interp "TERSE": use json or terse, e.g. ?interp=terse.' });
    expect(parseInterpParam('?interp=x')).toEqual({ ok: false, message: 'Bad interp "x": use json or terse, e.g. ?interp=terse.' });
  });
});

describe('parseRadioFxParam (radio-fx R.4: the radio chain, on or off)', () => {
  it('gives on, the default since Q played both (R.5), when absent or empty, and the state named', () => {
    expect(parseRadioFxParam('')).toEqual({ ok: true, radioFx: 'on' });
    expect(parseRadioFxParam('?seed=5&radiofx=')).toEqual({ ok: true, radioFx: 'on' });
    expect(parseRadioFxParam('?radiofx=on')).toEqual({ ok: true, radioFx: 'on' });
    expect(parseRadioFxParam('?seed=5&radiofx=off')).toEqual({ ok: true, radioFx: 'off' });
  });

  it('refuses anything else, saying what to use', () => {
    for (const bad of ['ON', '1', 'x']) {
      expect(parseRadioFxParam(`?radiofx=${bad}`)).toEqual({ ok: false, message: `Bad radiofx "${bad}": use on or off, e.g. ?radiofx=on.` });
    }
  });
});
