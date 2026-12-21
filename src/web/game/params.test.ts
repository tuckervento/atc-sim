import { describe, expect, it } from 'vitest';
import testAirport from '../../../data/airports/TEST.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import { parseAutoSpeedParam, parseInterpParam, parseLogParam, parseMissesParam, parseOutParam, parsePauseCapParam, parseRadioFxParam, parseSeedParam, parseSetupParams, searchWithoutSeed, setupSearch } from './params.ts';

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

describe('parseMissesParam (3B.11: what a missed release window costs)', () => {
  it('gives strict, the default until Q has played all three, when absent or empty, and the mode named', () => {
    expect(parseMissesParam('')).toEqual({ ok: true, misses: 'strict' });
    expect(parseMissesParam('?seed=5&misses=')).toEqual({ ok: true, misses: 'strict' });
    expect(parseMissesParam('?misses=strict')).toEqual({ ok: true, misses: 'strict' });
    expect(parseMissesParam('?seed=5&misses=late')).toEqual({ ok: true, misses: 'late' });
    expect(parseMissesParam('?misses=short&level=busy')).toEqual({ ok: true, misses: 'short' });
  });

  it('refuses anything else, saying what to use', () => {
    for (const bad of ['LATE', 'on', 'x']) {
      expect(parseMissesParam(`?misses=${bad}`)).toEqual({ ok: false, message: `Bad misses "${bad}": use strict, late or short, e.g. ?misses=late.` });
    }
  });

  it('survives Start: setupSearch keeps it among the other parameters', () => {
    const setup = { seed: 9, level: 'light', config: 'east', errors: 'high', groundStops: false, autoHandoffs: false } as const;
    expect(setupSearch('TEST', setup, '?airport=TEST&misses=late&seed=3')).toBe('?airport=TEST&seed=9&level=light&config=east&errors=high&groundstops=off&handoffs=said&misses=late');
  });
});

describe('parseOutParam (playtest-2026-12-20 4: how many departures may be out for each departing runway)', () => {
  it('gives 5, the default until Q has picked, when absent or empty, and the limit named', () => {
    expect(parseOutParam('')).toEqual({ ok: true, outPerEnd: 5 });
    expect(parseOutParam('?seed=5&out=')).toEqual({ ok: true, outPerEnd: 5 });
    expect(parseOutParam('?out=5')).toEqual({ ok: true, outPerEnd: 5 });
    expect(parseOutParam('?seed=5&out=8')).toEqual({ ok: true, outPerEnd: 8 });
    expect(parseOutParam('?out=10&level=busy')).toEqual({ ok: true, outPerEnd: 10 });
  });

  it('refuses anything else, saying what to use', () => {
    for (const bad of ['7', '05', '8.0', '-5', 'x']) {
      expect(parseOutParam(`?out=${bad}`)).toEqual({ ok: false, message: `Bad out "${bad}": use 5, 8 or 10, e.g. ?out=8.` });
    }
  });

  it('survives Start: setupSearch keeps it among the other parameters', () => {
    const setup = { seed: 9, level: 'light', config: 'east', errors: 'high', groundStops: false, autoHandoffs: false } as const;
    expect(setupSearch('TEST', setup, '?airport=TEST&out=8&seed=3')).toBe('?airport=TEST&seed=9&level=light&config=east&errors=high&groundstops=off&handoffs=said&out=8');
  });
});

describe('parseAutoSpeedParam (3A.26: the Auto speed, for Q to try)', () => {
  it('gives off, the default until Q has played it, when absent or empty, and the one named', () => {
    expect(parseAutoSpeedParam('')).toEqual({ ok: true, autoSpeed: 'off' });
    expect(parseAutoSpeedParam('?seed=5&autospeed=')).toEqual({ ok: true, autoSpeed: 'off' });
    expect(parseAutoSpeedParam('?autospeed=off')).toEqual({ ok: true, autoSpeed: 'off' });
    expect(parseAutoSpeedParam('?seed=5&autospeed=on')).toEqual({ ok: true, autoSpeed: 'on' });
  });

  it('refuses anything else, saying what to use', () => {
    for (const bad of ['ON', '8', 'x']) {
      expect(parseAutoSpeedParam(`?autospeed=${bad}`)).toEqual({ ok: false, message: `Bad autospeed "${bad}": use on or off, e.g. ?autospeed=on.` });
    }
  });
});

describe('parseLogParam (3A.25: how much the event log says)', () => {
  it('gives full, the default until Q has played both, when absent or empty, and the one named', () => {
    expect(parseLogParam('')).toEqual({ ok: true, log: 'full' });
    expect(parseLogParam('?seed=5&log=')).toEqual({ ok: true, log: 'full' });
    expect(parseLogParam('?log=full')).toEqual({ ok: true, log: 'full' });
    expect(parseLogParam('?seed=5&log=quiet')).toEqual({ ok: true, log: 'quiet' });
  });

  it('refuses anything else, saying what to use', () => {
    for (const bad of ['QUIET', 'off', 'x']) {
      expect(parseLogParam(`?log=${bad}`)).toEqual({ ok: false, message: `Bad log "${bad}": use full or quiet, e.g. ?log=quiet.` });
    }
  });
});

describe('parsePauseCapParam (3D.2: pauses inside a line, shortened)', () => {
  it('gives 150 ms, the default Q picked (hosted-voice, Task 9), when absent or empty, and the cap named, in ms', () => {
    expect(parsePauseCapParam('')).toEqual({ ok: true, pauseCapMs: 150 });
    expect(parsePauseCapParam('?seed=5&pausecap=')).toEqual({ ok: true, pauseCapMs: 150 });
    expect(parsePauseCapParam('?pausecap=150')).toEqual({ ok: true, pauseCapMs: 150 });
    expect(parsePauseCapParam('?seed=5&pausecap=80')).toEqual({ ok: true, pauseCapMs: 80 });
  });

  it('gives no cap (the voices as they come) when off', () => {
    expect(parsePauseCapParam('?seed=5&pausecap=off')).toEqual({ ok: true, pauseCapMs: null });
  });

  it('refuses anything else, saying what to use', () => {
    for (const bad of ['0', '-5', '1.5', 'on', '5000']) {
      expect(parsePauseCapParam(`?pausecap=${bad}`)).toEqual({ ok: false, message: `Bad pausecap "${bad}": use a whole number of ms from 1 to 1000, or off, e.g. ?pausecap=150.` });
    }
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

describe('parseSetupParams (3A.4): the setup screen\'s choices from the URL', () => {
  const TEST = loadAirport(testAirport);
  const parse = (q: string) => parseSetupParams(q, TEST);

  it("defaults: seed 1, moderate, the airport's configuration, no pilot mistakes, no ground stops; and the screen shows (no seed in the URL)", () => {
    expect(parse('?airport=TEST')).toEqual({ ok: true, setup: { seed: 1, level: 'moderate', config: 'west', errors: 'off', groundStops: false, autoHandoffs: false }, skip: false });
  });

  it('reads each choice, and skips the screen only when the URL has a seed', () => {
    expect(parse('?seed=7&level=busy&config=east&errors=off&groundstops=on&handoffs=auto')).toEqual({ ok: true, setup: { seed: 7, level: 'busy', config: 'east', errors: 'off', groundStops: true, autoHandoffs: true }, skip: true });
    expect(parse('?level=peak')).toMatchObject({ ok: true, skip: false });
  });

  it('says what a bad value should be', () => {
    expect(parse('?level=huge')).toEqual({ ok: false, message: 'Bad level "huge": use light, moderate, busy or peak, e.g. ?level=busy.' });
    expect(parse('?config=north')).toEqual({ ok: false, message: 'Bad config "north": TEST has west, east and west-27, e.g. ?config=west.' });
    expect(parse('?errors=lots')).toEqual({ ok: false, message: 'Bad errors "lots": use off, low, medium or high, e.g. ?errors=low.' });
    expect(parse('?groundstops=yes')).toEqual({ ok: false, message: 'Bad groundstops "yes": use on or off, e.g. ?groundstops=on.' });
    expect(parse('?handoffs=on')).toEqual({ ok: false, message: 'Bad handoffs "on": use auto or said, e.g. ?handoffs=auto.' });
    expect(parse('?seed=x')).toMatchObject({ ok: false });
  });

  it('setupSearch writes the choices back, and they read back the same, now skipping the screen', () => {
    const setup = { seed: 9, level: 'light', config: 'east', errors: 'high', groundStops: true, autoHandoffs: true } as const;
    const q = setupSearch('TEST', setup);
    expect(q).toBe('?airport=TEST&seed=9&level=light&config=east&errors=high&groundstops=on&handoffs=auto');
    expect(parse(q)).toEqual({ ok: true, setup, skip: true });
    // Turned off again from a URL that had it on, it's off.
    expect(parse(setupSearch('TEST', { ...setup, groundStops: false }, q))).toMatchObject({ setup: { groundStops: false } });
  });
});

describe('setupSearch', () => {
  it("keeps the URL's other parameters (dev switches), after the setup's own, so Start doesn't drop them (3D.1)", () => {
    const setup = { seed: 9, level: 'light', config: 'east', errors: 'high', groundStops: false, autoHandoffs: false } as const;
    const q = setupSearch('TEST', setup, '?airport=TEST&radiofx=off&seed=3&interp=json');
    expect(q).toBe('?airport=TEST&seed=9&level=light&config=east&errors=high&groundstops=off&handoffs=said&radiofx=off&interp=json');
    expect(parseRadioFxParam(q)).toEqual({ ok: true, radioFx: 'off' });
  });
});

describe('searchWithoutSeed', () => {
  it("drops the seed and keeps every other parameter, so the URL shows the setup screen again (a wrong voice password)", () => {
    const setup = { seed: 9, level: 'light', config: 'east', errors: 'high', groundStops: false, autoHandoffs: false } as const;
    const q = searchWithoutSeed(setupSearch('TEST', setup, '?radiofx=off'));
    expect(q).toBe('?airport=TEST&level=light&config=east&errors=high&groundstops=off&handoffs=said&radiofx=off');
    expect(parseSetupParams(q, loadAirport(testAirport))).toMatchObject({ ok: true, skip: false, setup: { seed: 1, level: 'light', config: 'east' } });
  });

  it('gives an empty string when the seed was the only parameter', () => {
    expect(searchWithoutSeed('?seed=3')).toBe('');
  });
});
