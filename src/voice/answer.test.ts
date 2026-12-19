import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { loadAirport } from '../airport/load.ts';
import { readAnswer, readTerse } from './answer.ts';

const ON_FREQUENCY = new Set(['DLH405', 'DAL4']);

/** A valid answer: Phase 0's line 05 (DLH405 taxi 31L via L:A R:KE hs 31R K), as JSON. */
const VALID = {
  type: 'transmission',
  callsign: 'DLH405',
  instructions: [
    {
      type: 'taxi',
      to: { kind: 'runway', name: '31L' },
      via: [{ taxiway: 'A', turn: 'left' }, { taxiway: 'KE', turn: 'right' }],
      holdShort: [{ kind: 'runway', name: '31R' }, { kind: 'taxiway', name: 'K' }],
    },
  ],
};

/** VALID with its first instruction replaced. */
const withInstruction = (instruction: unknown, callsign: unknown = 'DLH405') => JSON.stringify({ ...VALID, callsign, instructions: [instruction] });

const correction = (parts: Record<string, unknown>) => ({ type: 'correction', to: null, via: null, turns: [], holdShort: null, cross: null, ...parts });

function notUnderstood(text: string) {
  const read = readAnswer(text, ON_FREQUENCY);
  if (read.ok) throw new Error(`expected not understood for ${text}, got ${read.terse}`);
  return read;
}

describe('readAnswer', () => {
  it('reads a valid answer, with its terse form', () => {
    expect(readAnswer(JSON.stringify(VALID), ON_FREQUENCY)).toEqual({ ok: true, command: VALID, terse: 'DLH405 taxi 31L via L:A R:KE hs 31R K' });
  });

  it("gives not understood for Phase 0's garbled answer, and for JSON with the same junk after it", () => {
    // The terse replay's one garbled answer (spikes/voice-loop/results/live/terse-replay-…jsonl).
    expect(notUnderstood('DLH405 taxi 31L via L:A R:KE hs 31R K”】【')).toMatchObject({ callsign: null, reason: expect.stringContaining("isn't JSON") });
    expect(notUnderstood(`${JSON.stringify(VALID)}K”】【`)).toMatchObject({ callsign: null, reason: expect.stringContaining("isn't JSON") });
  });

  it('gives not understood for empty text and for JSON that is not an object', () => {
    expect(notUnderstood('')).toMatchObject({ callsign: null, reason: 'no answer text' });
    expect(notUnderstood('   ')).toMatchObject({ callsign: null, reason: 'no answer text' });
    expect(notUnderstood('null').callsign).toBeNull();
    expect(notUnderstood('[]').callsign).toBeNull();
  });

  it('gives not understood for missing, extra or wrong keys', () => {
    const { instructions: _, ...noInstructions } = VALID;
    expect(notUnderstood(JSON.stringify(noInstructions)).reason).toContain('$: keys');
    expect(notUnderstood(JSON.stringify({ ...VALID, heard: 'x' })).reason).toContain('$: keys');
    expect(notUnderstood(JSON.stringify({ ...VALID, type: 'command' })).reason).toContain('$.type');
    expect(notUnderstood(withInstruction({ type: 'hold-position', reason: 'traffic' })).reason).toContain('$.instructions[0]: keys');
  });

  it('gives not understood for an unknown instruction type, and for no instructions', () => {
    expect(notUnderstood(withInstruction({ type: 'line-up-and-wait' })).reason).toContain('unknown instruction type');
    expect(notUnderstood(JSON.stringify({ ...VALID, instructions: [] })).reason).toContain('at least 1');
  });

  it('gives not understood for a runway destination with no name', () => {
    const taxi = { ...VALID.instructions[0], to: { kind: 'runway', name: null } };
    expect(notUnderstood(withInstruction(taxi)).reason).toContain('$.instructions[0].to.name');
  });

  it('gives not understood for a correction with both via and turns, or with no parts', () => {
    const both = correction({ via: [{ taxiway: 'A', turn: null }], turns: [{ taxiway: 'KE', turn: 'right' }] });
    expect(notUnderstood(withInstruction(both)).reason).toContain('both via and turns');
    expect(notUnderstood(withInstruction(correction({}))).reason).toContain('at least one part');
  });

  it('gives not understood for a null callsign with anything but say-again', () => {
    expect(notUnderstood(withInstruction(VALID.instructions[0], null)).reason).toContain('unknown-station');
    expect(readAnswer(withInstruction({ type: 'say-again' }, null), ON_FREQUENCY)).toMatchObject({ ok: true, terse: '? say-again' });
  });

  it('gives not understood for names and values out of format', () => {
    const lower = { ...VALID.instructions[0], via: [{ taxiway: 'ke', turn: null }] };
    expect(notUnderstood(withInstruction(lower)).reason).toContain('uppercase name');
    expect(notUnderstood(withInstruction({ type: 'cross', runways: ['04L'], at: null })).reason).toContain('runway like 31L');
    expect(notUnderstood(withInstruction({ type: 'handoff', mode: 'monitor', facility: 'tower', frequency: '119.10' })).reason).toContain('MHz');
    expect(notUnderstood(withInstruction({ type: 'release-time', time: '1452' })).reason).toContain('HH:MM');
    expect(notUnderstood(withInstruction({ type: 'expect-delay', minutes: 0 })).reason).toContain('whole number');
    expect(notUnderstood(JSON.stringify({ ...VALID, callsign: 'DELTA' })).reason).toContain('$.callsign');
  });

  it('names the pilot only when the answer named a flight on frequency', () => {
    const broken = { type: 'line-up-and-wait' };
    expect(notUnderstood(withInstruction(broken, 'DAL4')).callsign).toBe('DAL4');
    expect(notUnderstood(withInstruction(broken, 'DAL40')).callsign).toBeNull();
    const { callsign: _, ...noCallsign } = VALID;
    expect(notUnderstood(JSON.stringify(noCallsign)).callsign).toBeNull();
  });

  it("leaves a valid command's callsign to the sim, on frequency or not", () => {
    expect(readAnswer(JSON.stringify({ ...VALID, callsign: 'UAE202' }), ON_FREQUENCY)).toMatchObject({ ok: true, terse: expect.stringMatching(/^UAE202 /) });
  });

  it('escapes names spelled like keywords, and names that start with a digit, in the terse form', () => {
    const taxi = { type: 'taxi', to: { kind: 'hangar', name: '17' }, via: [{ taxiway: 'VIA', turn: null }], holdShort: [] };
    expect(readAnswer(withInstruction(taxi), ON_FREQUENCY)).toMatchObject({ ok: true, terse: 'DLH405 taxi hangar #17 via #VIA' });
  });
});

describe('readTerse (2.10)', () => {
  const terseNotUnderstood = (text: string) => {
    const read = readTerse(text, ON_FREQUENCY);
    if (read.ok) throw new Error(`expected not understood for ${text}, got ${read.terse}`);
    return read;
  };

  it('reads a terse answer as the command its JSON gives', () => {
    expect(readTerse('DLH405 taxi 31L via L:A R:KE hs 31R K', ON_FREQUENCY)).toEqual(readAnswer(JSON.stringify(VALID), ON_FREQUENCY));
    expect(readTerse('  DLH405 taxi 31L via L:A R:KE hs 31R K\n', ON_FREQUENCY)).toMatchObject({ ok: true });
  });

  it("gives not understood for Phase 0's garbled terse answer, naming the pilot it addressed", () => {
    expect(terseNotUnderstood('DLH405 taxi 31L via L:A R:KE hs 31R K”】【')).toMatchObject({ callsign: 'DLH405', reason: expect.stringContaining("doesn't parse") });
  });

  it("names no pilot for an answer that doesn't parse when its first word is no flight on frequency", () => {
    // A valid command to a flight off frequency is a command: the sim answers it (as readAnswer).
    expect(readTerse('UAE202 taxi 31L via A', ON_FREQUENCY)).toMatchObject({ ok: true });
    expect(terseNotUnderstood('UAE202 taxi 31L via')).toMatchObject({ callsign: null });
    expect(terseNotUnderstood('Sure! DLH405 taxi 31L via A')).toMatchObject({ callsign: null });
  });

  it('gives not understood for empty text, two lines, and a crossing request', () => {
    expect(terseNotUnderstood('  ')).toMatchObject({ callsign: null, reason: 'no answer text' });
    expect(terseNotUnderstood('DLH405 hold\nDAL4 hold')).toMatchObject({ callsign: 'DLH405', reason: expect.stringContaining('more than one line') });
    expect(terseNotUnderstood('DLH405 request-crossing')).toMatchObject({ callsign: 'DLH405', reason: expect.stringContaining('not a transmission') });
  });

  it('reads "? say-again" as the unknown station', () => {
    expect(readTerse('? say-again', ON_FREQUENCY)).toEqual({ ok: true, command: { type: 'transmission', callsign: null, instructions: [{ type: 'say-again' }] }, terse: '? say-again' });
  });
});

describe('readTerse, a transmission that names no flight (P.10)', () => {
  it('reads a bare "?" as not understood with no pilot named, so "Station calling Ground, say again" plays', () => {
    const read = readTerse('?', ON_FREQUENCY);
    expect(read).toMatchObject({ ok: false, callsign: null });
    expect(read).toMatchObject({ reason: expect.stringContaining('names no flight') });
  });

  it('still reads "? say-again" as the unknown station, and not-understood stays null with the airport given too', () => {
    expect(readTerse('? say-again', ON_FREQUENCY)).toMatchObject({ ok: true, command: { callsign: null, instructions: [{ type: 'say-again' }] }, terse: '? say-again' });
    expect(readTerse(' ?\n', ON_FREQUENCY)).toMatchObject({ ok: false, callsign: null });
  });
});

describe('readTerse, a taxi with no destination or hold-short (review-fixes 2.1)', () => {
  it("is not understood, names the pilot on frequency, and says the taxi's limit is what's missing", () => {
    expect(readTerse('DAL4 taxi via A B', ON_FREQUENCY)).toEqual({ ok: false, callsign: 'DAL4', reason: expect.stringContaining("expected 'hs' after 'B'"), missing: 'taxi-limit' });
    // Off frequency: no pilot to ask.
    expect(readTerse('UAE202 taxi via A B', ON_FREQUENCY)).toMatchObject({ ok: false, callsign: null });
    // Any other failure has nothing to ask for.
    expect(readTerse('DAL4 taxi via A B”】', ON_FREQUENCY)).not.toHaveProperty('missing');
    expect(readTerse('DAL4 hold?', ON_FREQUENCY)).not.toHaveProperty('missing');
  });
});

describe('readTerse with the airport (P.9)', () => {
  const kjfk = loadAirport(kjfkBase, kjfkOverrides);

  it('splits a name run together that is no taxiway but is two that meet (2.10 fact 3: "bravo juliet" read as BJ)', () => {
    expect(readTerse('DLH405 taxi 31L via L:BJ Z', ON_FREQUENCY, kjfk)).toMatchObject({ ok: true, terse: 'DLH405 taxi 31L via L:B J Z' });
  });

  it('splits "charlie charlie one" read as CC1 into C C1, in a correction too', () => {
    expect(readTerse('DLH405 taxi 31L via A CC1', ON_FREQUENCY, kjfk)).toMatchObject({ ok: true, terse: 'DLH405 taxi 31L via A C C1' });
    expect(readTerse('DLH405 neg via R:CC1', ON_FREQUENCY, kjfk)).toMatchObject({ ok: true, terse: 'DLH405 neg via R:C C1' });
  });

  it('refuses an invented name that splits no way, keeping the pilot when on frequency (QQ is "Q Q" only if a name could follow itself; ZX9 has no known parts)', () => {
    expect(readTerse('DLH405 taxi 31L via A QQ B', ON_FREQUENCY, kjfk)).toEqual({ ok: false, callsign: 'DLH405', reason: 'no taxiway QQ at KJFK' });
    // A pilot off frequency isn't named.
    expect(readTerse('UAE202 taxi 31L via ZX9', ON_FREQUENCY, kjfk)).toEqual({ ok: false, callsign: null, reason: 'no taxiway ZX9 at KJFK' });
  });

  it('refuses a name that splits two ways (EEE is E EE or EE E at KJFK, both meeting)', () => {
    expect(readTerse('DLH405 taxi 31L via EEE', ON_FREQUENCY, kjfk)).toEqual({ ok: false, callsign: 'DLH405', reason: 'no taxiway EEE at KJFK' });
  });
});
