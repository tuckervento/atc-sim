import { describe, expect, it } from 'vitest';
import { parseLogRow, type LineRow, type ReportLogRow, type TransmissionRow, type TypedRow } from './session-log.ts';

/** A deep copy, so the parser is handed a fresh object, not the fixture. */
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

const transmission: TransmissionRow = {
  kind: 'transmission',
  n: 1,
  heard: 'delta four hold position',
  callsign: 'DAL4',
  command: 'DAL4 hold',
  notUnderstood: null,
  answer: [{ event: 'command-applied', text: null }],
  readback: 'Holding position, Delta four.',
  voice: 'Rob',
  releasedAt: 1000,
  from: 1000,
  firstSample: 2800,
  endToEndMs: 1800,
  pipelineMs: 1800,
  stt: { connectMs: 400, readyBeforeRelease: true, finalMs: 120, audioMs: 1500, usd: 0.0002 },
  interpreter: { ms: 1500, serverMs: 1300, newConnection: false, usd: 0.0001 },
  error: null,
  interp: 'json',
};

const line: LineRow = { kind: 'line', clip: 3, speaker: 'pilot', callsign: 'DAL4', voice: 'Rob', text: 'Ground, Delta four, at Kilo Echo.', start: 500, end: 3100, cut: null, replayed: false, gaps: 0, gapMs: 0 };

describe('parseLogRow', () => {
  it('accepts a transmission row and a line row, deep-equal', () => {
    expect(parseLogRow(copy(transmission))).toEqual(transmission);
    expect(parseLogRow(copy(line))).toEqual(line);
    const failed: TransmissionRow = { ...transmission, heard: null, callsign: null, command: null, notUnderstood: 'speech-to-text: socket closed', answer: [], readback: null, voice: null, from: null, firstSample: null, endToEndMs: null, pipelineMs: null, stt: null, interpreter: null, error: 'speech-to-text: socket closed' };
    expect(parseLogRow(copy(failed))).toEqual(failed);
  });

  it("still loads a line row from before P.12, whose speaker is 'tower'; any other speaker is refused", () => {
    const legacy: LineRow = { ...line, speaker: 'tower', text: 'Delta four, crossing three six approved.' };
    expect(parseLogRow(copy(legacy))).toEqual(legacy);
    expect(() => parseLogRow({ ...line, speaker: 'ground' })).toThrow(/speaker/);
  });

  it('refuses an unknown kind, an extra or missing field, and a field of the wrong type', () => {
    expect(() => parseLogRow({ ...line, kind: 'audio' })).toThrow(/kind/);
    expect(() => parseLogRow({ ...line, pcm: 'AAAA' })).toThrow(/pcm/);
    const { text: _text, ...noText } = line;
    expect(() => parseLogRow(noText)).toThrow(/text/);
    expect(() => parseLogRow({ ...line, start: '500' })).toThrow(/start/);
    expect(() => parseLogRow({ ...transmission, stt: { ...transmission.stt, samples: [1, 2] } })).toThrow(/samples/);
    expect(() => parseLogRow({ ...transmission, answer: [{ event: 'unable', text: 7 }] })).toThrow(/answer/);
    expect(() => parseLogRow([line])).toThrow(/object/);
  });

  it("carries a line's replayed mark (2.12): a line already heard, with no request; a line row without one, or not true or false, is refused", () => {
    const replayed: LineRow = { ...line, clip: 4, start: 4000, end: 6600, replayed: true };
    expect(parseLogRow(copy(replayed))).toEqual(replayed);
    const { replayed: _replayed, ...unmarked } = line;
    expect(() => parseLogRow(unmarked)).toThrow('row.replayed is missing');
    expect(() => parseLogRow({ ...line, replayed: 'yes' })).toThrow('row.replayed must be true or false');
  });

  it("carries a line's gaps (3D.2): how many, and their silence in ms; a line row without them is refused", () => {
    const gappy: LineRow = { ...line, gaps: 2, gapMs: 295 };
    expect(parseLogRow(copy(gappy))).toEqual(gappy);
    const { gaps: _gaps, gapMs: _gapMs, ...unmarked } = line;
    expect(() => parseLogRow(unmarked)).toThrow('row.gaps is missing');
    expect(() => parseLogRow({ ...line, gapMs: null })).toThrow('row.gapMs');
  });

  it("carries a transmission's pipeline time (3D.2), a number or null; a row without one is refused", () => {
    const { pipelineMs: _pipelineMs, ...unmarked } = transmission;
    expect(() => parseLogRow(unmarked)).toThrow('row.pipelineMs is missing');
    expect(() => parseLogRow({ ...transmission, pipelineMs: '1.8 s' })).toThrow('row.pipelineMs');
  });

  it("carries a transmission's interpreter (2.10): json or terse; a row without one, or with another, is refused", () => {
    const terse: TransmissionRow = { ...transmission, interp: 'terse' };
    expect(parseLogRow(copy(terse))).toEqual(terse);
    const { interp: _interp, ...unmarked } = transmission;
    expect(() => parseLogRow(unmarked)).toThrow('row.interp is missing');
    expect(() => parseLogRow({ ...transmission, interp: 'tool' })).toThrow('row.interp');
  });

  it('accepts the end-of-session report row (3A.5), deep-equal; a row with a count and no rates is refused', () => {
    const report: ReportLogRow = {
      kind: 'report',
      title: 'Session over at 34:00',
      ended: ['You ended it.'],
      rows: [
        { label: 'Played', value: '30:00' },
        { label: 'Departures', total: 2, perHour: 4, peakPerHour: 8 },
        { label: 'Arrivals at gate', total: 0, perHour: null, peakPerHour: 0 },
      ],
    };
    expect(parseLogRow(copy(report))).toEqual(report);
    expect(() => parseLogRow({ ...report, rows: [{ label: 'Departures', total: 2 }] })).toThrow(/perHour/);
  });

  it('3A.16: a report row carries each row\'s details, a list of lines; old rows without them stay valid; a non-list is refused', () => {
    const report: ReportLogRow = {
      kind: 'report',
      title: 'Session over at 34:00',
      ended: ['You ended it.'],
      rows: [
        { label: 'Tows', value: '1', details: ['15:00 AAL3'] },
        { label: 'Departures', total: 2, perHour: 4, peakPerHour: 8, details: ['a', 'b'] },
        { label: 'Gridlocks', value: '0' },
      ],
    };
    expect(parseLogRow(copy(report))).toEqual(report);
    expect(() => parseLogRow({ ...report, rows: [{ label: 'Tows', value: '1', details: '15:00 AAL3' }] })).toThrow(/details/);
  });

  it('accepts a typed transmission row (3A.7), deep-equal; one with an extra field, or no answer, is refused', () => {
    const typed: TypedRow = {
      kind: 'typed',
      text: 'DAL4 taxi 31L via A R:KE hs B',
      callsign: 'DAL4',
      answer: [{ event: 'command-applied', text: null }, { event: 'unable', text: 'DAL4 unable (taxi): no such taxiway' }],
    };
    expect(parseLogRow(copy(typed))).toEqual(typed);
    expect(parseLogRow(copy({ ...typed, text: '? say-again', callsign: null }))).toEqual({ ...typed, text: '? say-again', callsign: null });
    expect(() => parseLogRow({ ...typed, heard: 'delta four' })).toThrow('row.heard is not a field');
    const { answer: _answer, ...noAnswer } = typed;
    expect(() => parseLogRow(noAnswer)).toThrow('row.answer is missing');
  });
});
