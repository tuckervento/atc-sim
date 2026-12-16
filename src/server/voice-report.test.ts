import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readLog, voiceReport } from './voice-report.ts';

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'voice-session.jsonl');

describe('voice-report', () => {
  it('prints the latency per stage and end to end, the counts, and the spend and its rate, for a fixture log (from before 3D.2: no pipeline times)', () => {
    const text = voiceReport(readLog(readFileSync(FIXTURE, 'utf8')), 'voice-session.jsonl');
    expect(text).toBe(
      [
        'Session log: voice-session.jsonl',
        '6.0 min, 2026-11-22T20:00:00.000Z to 2026-11-22T20:06:00.000Z (wall time, pause included)',
        '',
        'Transmissions: 4. Understood 3, not understood 1. Answered on the air 3 (timed 3, audio never played 0), no reply 1.',
        'Interpreter: json (4 transmissions).',
        'Radio airings: 6 (pilot 5, tower 1), 1 cut by pause, 0 replayed from audio already heard.',
        'Gaps mid-line: not measured (the log is from before 3D.2).',
        '',
        'Latency (nearest rank; targets PRD §6.3)',
        'stage               n   median      p95  target',
        'speech-to-text      3   0.20 s   0.30 s  median ≤ 0.3 s: ok',
        'interpreter         3   1.50 s   2.50 s  median ≤ 1.5 s: ok',
        'voice first byte    5   0.18 s   0.25 s  median ≤ 0.2 s: ok',
        'pipeline            0        —        —  no data: the log is from before 3D.2',
        'release to answer   3   1.80 s   3.20 s  waits for the frequency included, for comparison',
        '',
        'Spend (estimated at list prices): $0.0065 over 12 requests, 1 failed',
        '  speech-to-text $0.0006, interpreter $0.0006, voices $0.0053',
        '  $0.065/hr of wall time: under the $5/hr soft cap (hard cap $10/hr)',
      ].join('\n'),
    );
  });

  it("puts the pipeline's time (3D.2) against the targets, with release to answer beside it", () => {
    // JBU11's answer (3.2 s release to answer) waited 1.5 s behind another line.
    const fixture = readFileSync(FIXTURE, 'utf8').replace('"endToEndMs":1800', '"endToEndMs":1800,"pipelineMs":1800').replace('"endToEndMs":3200', '"endToEndMs":3200,"pipelineMs":1700').replace('"endToEndMs":1000', '"endToEndMs":1000,"pipelineMs":1000');
    const text = voiceReport(readLog(fixture), 'voice-session.jsonl');
    expect(text).toContain(
      [
        'pipeline            3   1.70 s   1.80 s  median ≤ 2.0 s: ok; p95 ≤ 3.0 s: ok',
        'release to answer   3   1.80 s   3.20 s  waits for the frequency included, for comparison',
      ].join('\n'),
    );
  });

  it('counts the airings with gaps mid-line (3D.2), by voice, with their silence', () => {
    const lines = readFileSync(FIXTURE, 'utf8')
      .split('\n')
      .map((l) => {
        if (!l.includes('"kind":"line"')) return l;
        const row = JSON.parse(l) as { clip: number; cut: number | null };
        // Gary's first line has two gaps (0.3 s); Rob's line, cut and replayed, one in its replay.
        const gaps = row.clip === 1 ? [2, 300] : row.clip === 3 && row.cut === null ? [1, 120] : [0, 0];
        return JSON.stringify({ ...row, gaps: gaps[0], gapMs: gaps[1] });
      })
      .join('\n');
    const text = voiceReport(readLog(lines), 'voice-session.jsonl');
    expect(text).toContain(['Gaps mid-line: 2 of 6 airings, 0.42 s of silence in all.', '  Daniel 0 of 1; Derrick 0 of 1; Gary 1 of 2 (0.30 s); Rob 1 of 2 (0.12 s)'].join('\n'));
  });

  it('counts a replayed airing (2.12) as an airing with no request: no spend and no voice first byte', () => {
    // DAL4's say-again: "Holding position, Delta four." again, from the audio already heard.
    const replay = { at: '2026-11-22T20:01:10.000Z', kind: 'line', clip: 6, speaker: 'pilot', callsign: 'DAL4', voice: 'Gary', text: 'Holding position, Delta four.', start: 69000, end: 71100, cut: null, replayed: true };
    const text = voiceReport(readLog(`${readFileSync(FIXTURE, 'utf8')}${JSON.stringify(replay)}\n`), 'voice-session.jsonl');
    expect(text).toContain('Radio airings: 7 (pilot 6, tower 1), 1 cut by pause, 1 replayed from audio already heard.');
    expect(text).toContain('voice first byte    5   0.18 s   0.25 s');
    expect(text).toContain('Spend (estimated at list prices): $0.0065 over 12 requests, 1 failed');
    expect(text).toContain('  speech-to-text $0.0006, interpreter $0.0006, voices $0.0053');
  });

  it("says which interpreter read the transmissions (2.10); a row from before 2.10, with no mark, is json's", () => {
    const fixture = readFileSync(FIXTURE, 'utf8');
    expect(voiceReport(readLog(fixture), 'voice-session.jsonl')).toContain('Interpreter: json (4 transmissions).');
    const terse = fixture.replaceAll('"interp":"json"', '"interp":"terse"');
    expect(voiceReport(readLog(terse), 'voice-session.jsonl')).toContain('Interpreter: terse (4 transmissions).');
    const mixed = fixture.replace('"interp":"json"', '"interp":"terse"').replace(/,"interp":"json"\}/, '}');
    expect(voiceReport(readLog(mixed), 'voice-session.jsonl')).toContain('Interpreter: json (3 transmissions), terse (1 transmission).');
  });

  it('refuses a log line that is not JSON or has no kind, naming its line', () => {
    expect(() => readLog('{"at":"x","kind":"session","maxSpendUsd":1}\nnot json\n')).toThrow('line 2 is not JSON');
    expect(() => readLog('{"at":"x"}\n')).toThrow('line 1 has no kind');
  });
});
