import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readLog, voiceReport } from './voice-report.ts';

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'voice-session.jsonl');

describe('voice-report', () => {
  it('prints the latency per stage and end to end against the targets, the counts, and the spend and its rate, for a fixture log', () => {
    const text = voiceReport(readLog(readFileSync(FIXTURE, 'utf8')), 'voice-session.jsonl');
    expect(text).toBe(
      [
        'Session log: voice-session.jsonl',
        '6.0 min, 2026-11-22T20:00:00.000Z to 2026-11-22T20:06:00.000Z (wall time, pause included)',
        '',
        'Transmissions: 4. Understood 3, not understood 1. Answered on the air 3 (timed 3, audio never played 0), no reply 1.',
        'Interpreter: json (4 transmissions).',
        'Radio airings: 6 (pilot 5, tower 1), 1 cut by pause, 0 replayed from audio already heard.',
        '',
        'Latency (nearest rank; targets PRD §6.3)',
        'stage               n   median      p95  target',
        'speech-to-text      3   0.20 s   0.30 s  median ≤ 0.3 s: ok',
        'interpreter         3   1.50 s   2.50 s  median ≤ 1.5 s: ok',
        'voice first byte    5   0.18 s   0.25 s  median ≤ 0.2 s: ok',
        'end to end          3   1.80 s   3.20 s  median ≤ 2.0 s: ok; p95 ≤ 3.0 s: over',
        '',
        'Spend (estimated at list prices): $0.0065 over 12 requests, 1 failed',
        '  speech-to-text $0.0006, interpreter $0.0006, voices $0.0053',
        '  $0.065/hr of wall time: under the $5/hr soft cap (hard cap $10/hr)',
      ].join('\n'),
    );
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
