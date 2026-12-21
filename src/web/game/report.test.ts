// The end-of-session report (3A.5, PRD §4.8): pure, from the outcome, the score and the counts.

import { describe, expect, it } from 'vitest';
import { initialScore, scoreView } from '../../sim/score.ts';
import { TICK_HZ, type AircraftDelay, type UncaughtMistake } from '../../sim/sim.ts';
import { reportFrom } from './report.ts';

const MINUTE = 60 * TICK_HZ;
const delay = (player: AircraftDelay['player']): AircraftDelay => ({ callsign: 'DAL1', role: 'departure', player, systemTicks: 0, release: null, lateRelease: null });

describe('reportFrom', () => {
  it('ended by the player: how, the time played, each kind and both with total, average and 15-minute peak an hour, unauthorized crossings, gridlocks and tows (3A.8)', () => {
    const score = initialScore();
    score.departures.push({ tick: 10 * MINUTE, callsign: 'D1' }, { tick: 12 * MINUTE, callsign: 'D2' });
    score.arrivals.push({ tick: 11 * MINUTE, callsign: 'A1' });
    // Opened at 4:00, ended at 34:00: 30 minutes played.
    const report = reportFrom({ outcome: { by: 'player', tick: 34 * MINUTE }, score: scoreView(score, 34 * MINUTE, 4 * MINUTE), openedTick: 4 * MINUTE, realS: 12 * 60 + 5.9, called: new Set(['DAL1', 'UAL2']), unauthorizedCrossings: 1, gridlocks: 1, tows: 2, missed: { total: 3, yours: 1 }, delays: [delay({ line: 600 * 20, answer: 600 * 5 }), delay({ handoff: 600 * 7, 'gate-hold': 600 * 10 }), delay({})] });
    expect(report.title).toBe('Session over at 34:00');
    expect(report.ended).toEqual(['You ended it.']);
    expect(report.rows).toEqual([
      { label: 'Played', value: '30:00 (12:05 real time)' },
      { label: 'Departures', total: 2, perHour: 4, peakPerHour: 8 },
      { label: 'Arrivals at gate', total: 1, perHour: 2, peakPerHour: 4 },
      { label: 'Total', total: 3, perHour: 6, peakPerHour: 12 },
      { label: 'Unauthorized crossings', value: '1' },
      { label: 'Gridlocks', value: '1' },
      { label: 'Tows', value: '2' },
      { label: 'Missed release windows', value: '3 (yours: 1)' },
      // The three biggest causes (3B.6).
      { label: 'ATC delay', value: '42 min (stuck in line 20, gate holds 10, no handoff 7)', details: ['DAL1 25 min: stuck in line 20, waiting for you 5', 'DAL1 17 min: gate holds 10, no handoff 7'] },
      { label: 'ATC delay per flight', value: '21.0 min (2 flights)' },
    ]);
  });

  it('the delay rows with nothing to report (3B.6): 0 and 0 min; under a minute in all, no causes', () => {
    const rows = (delays: AircraftDelay[]) => reportFrom({ outcome: { by: 'player', tick: MINUTE }, score: scoreView(initialScore(), MINUTE, 0), openedTick: 0, realS: 90, called: new Set<string>(), unauthorizedCrossings: 0, gridlocks: 0, tows: 0, missed: { total: 0, yours: 0 }, delays }).rows.slice(-2);
    expect(rows([])).toEqual([
      { label: 'Missed release windows', value: '0' },
      { label: 'ATC delay', value: '0 min' },
    ]);
    expect(rows([delay({ answer: 200 })])[1]).toEqual({ label: 'ATC delay', value: '0 min' });
  });

  it("ended by a collision: the banner's title and lines say how", () => {
    const text = { title: 'Session over at 12:00: collision', details: ['DAL1 and DAL2 collided near A.', 'Origin: player — both were yours.'], log: '' };
    const report = reportFrom({ outcome: { by: 'collision', tick: 12 * MINUTE, text }, score: scoreView(initialScore(), 12 * MINUTE, 0), openedTick: 0, realS: 90, called: new Set<string>(), unauthorizedCrossings: 0, gridlocks: 0, tows: 0, missed: { total: 0, yours: 0 }, delays: [] });
    expect(report.title).toBe('Session over at 12:00: collision');
    expect(report.ended).toEqual(text.details);
    expect(report.rows[0]).toEqual({ label: 'Played', value: '12:00 (1:30 real time)' });
  });

  it('still being played (playtest-2026-12-20 7): so far, with nothing on how it ended, and the rows of a session ended at that tick', () => {
    const score = initialScore();
    score.departures.push({ tick: 10 * MINUTE, callsign: 'D1' });
    const input = { score: scoreView(score, 34 * MINUTE, 4 * MINUTE), openedTick: 4 * MINUTE, realS: 725, called: new Set(['DAL1']), unauthorizedCrossings: 1, gridlocks: 0, tows: 2, missed: { total: 1, yours: 1 }, delays: [delay({ line: 5 * MINUTE })] };
    const report = reportFrom({ ...input, outcome: { by: 'playing', tick: 34 * MINUTE } });
    expect(report.title).toBe('So far, at 34:00');
    expect(report.ended).toEqual([]);
    expect(report.rows).toEqual(reportFrom({ ...input, outcome: { by: 'player', tick: 34 * MINUTE } }).rows);
  });

  const base = { outcome: { by: 'player' as const, tick: 40 * MINUTE }, score: scoreView(initialScore(), 40 * MINUTE, 0), openedTick: 0, realS: 90, called: new Set<string>(), unauthorizedCrossings: 2, gridlocks: 1, tows: 1, missed: { total: 2, yours: 1 }, delays: [] as AircraftDelay[] };
  const detailsOf = (rows: ReturnType<typeof reportFrom>['rows'], label: string) => rows.find((r) => r.label === label)?.details;

  it('3A.16: each count names its aircraft with the time as the log has it: crossings with the runway, tows, gridlocks with their aircraft, missed windows saying yours', () => {
    const { rows } = reportFrom({
      ...base,
      who: {
        crossings: [{ tick: 12 * MINUTE + 30 * TICK_HZ, callsign: 'DAL1', runway: '22L' }, { tick: 20 * MINUTE, callsign: 'UAL2', runway: '4R and 4L' }],
        tows: [{ tick: 15 * MINUTE, callsign: 'AAL3' }],
        gridlocks: [{ tick: 30 * MINUTE, callsigns: ['DAL1', 'UAL2'] }],
        missed: [{ tick: 25 * MINUTE, callsign: 'JBU4', yours: true }, { tick: 26 * MINUTE, callsign: 'JBU5', yours: false }],
      },
    });
    expect(detailsOf(rows, 'Unauthorized crossings')).toEqual(['12:30 DAL1 crossed 22L', '20:00 UAL2 crossed 4R and 4L']);
    expect(detailsOf(rows, 'Tows')).toEqual(['15:00 AAL3']);
    expect(detailsOf(rows, 'Gridlocks')).toEqual(['30:00 DAL1, UAL2']);
    expect(detailsOf(rows, 'Missed release windows')).toEqual(['25:00 JBU4 (yours)', '26:00 JBU5']);
  });

  it('3A.16: the ATC delay by aircraft, biggest first, each with its minutes and causes; an aircraft under a minute is left out', () => {
    const named = (callsign: string, player: AircraftDelay['player']): AircraftDelay => ({ ...delay(player), callsign });
    const { rows } = reportFrom({
      ...base,
      delays: [
        named('SMALL1', { answer: 30 * TICK_HZ }),
        named('MID2', { hold: 5 * MINUTE, crossing: 2 * MINUTE }),
        named('BIG3', { line: 10 * MINUTE, tug: 20 * TICK_HZ, answer: 2 * MINUTE }),
        named('NONE4', {}),
      ],
    });
    expect(detailsOf(rows, 'ATC delay')).toEqual(['BIG3 12 min: stuck in line 10, waiting for you 2', 'MID2 7 min: held 5, crossings 2']);
  });

  it('the ATC delay per flight (playtest-2026-12-20 6): over every flight that called ground, delayed or not; one held at its gate that never called is in the total only', () => {
    const named = (callsign: string, player: AircraftDelay['player']): AircraftDelay => ({ ...delay(player), callsign });
    const { rows } = reportFrom({
      ...base,
      // LATE1's gate hold came before it called: its delay all the same.
      delays: [named('LATE1', { line: 4 * MINUTE, 'gate-hold': 2 * MINUTE }), named('LATE2', { answer: 3 * MINUTE }), named('GATE3', { 'gate-hold': 20 * MINUTE })],
      called: new Set(['LATE1', 'LATE2', 'FINE4', 'FINE5']),
    });
    // 9 min over 4 flights, not over the 2 delayed, nor with GATE3's 20.
    expect(rows.slice(-2)).toMatchObject([
      { label: 'ATC delay', value: '29 min (gate holds 22, stuck in line 4, waiting for you 3)' },
      { label: 'ATC delay per flight', value: '2.3 min (4 flights)' },
    ]);
  });

  it('no flight has called ground: no delay per flight, even with one delayed at its gate', () => {
    const { rows } = reportFrom({ ...base, delays: [delay({ 'gate-hold': 5 * MINUTE })] });
    expect(rows.map((r) => r.label)).not.toContain('ATC delay per flight');
    expect(rows.at(-1)).toMatchObject({ label: 'ATC delay', value: '5 min (gate holds 5)' });
  });

  it('3A.16: a row with nothing to list has no details at all, so the card has nothing to open', () => {
    const { rows } = reportFrom({ ...base, unauthorizedCrossings: 0, gridlocks: 0, tows: 0, missed: { total: 0, yours: 0 }, who: { crossings: [], tows: [], gridlocks: [], missed: [] }, delays: [delay({ answer: 20 * TICK_HZ })] });
    expect(rows.filter((r) => 'details' in r)).toEqual([]);
  });

  it("3C.3: uncaught pilot mistakes, each with what was said and what the pilot did; a 0 with nothing to open; no row in a session without mistakes", () => {
    const row = (mistakes?: UncaughtMistake[]) => reportFrom({ ...base, ...(mistakes && { mistakes }) }).rows.find((r) => r.label === 'Uncaught pilot mistakes');
    expect(row([
      { kind: 'taxiway', said: 'A', heard: 'B', tick: 12 * MINUTE + 30 * TICK_HZ, callsign: 'DAL4' },
      { kind: 'turn', taxiway: 'B', said: 'right', heard: 'left', tick: 18 * MINUTE, callsign: 'JBU12' },
      { kind: 'hold-short', said: 'C', tick: 24 * MINUTE, callsign: 'UAL2' },
      { kind: 'atis', said: 'V', heard: 'U', tick: 31 * MINUTE, callsign: 'SAS9' },
    ])).toEqual({
      label: 'Uncaught pilot mistakes',
      value: '4',
      details: ['12:30 DAL4 took B, not A', '18:00 JBU12 turned left on B, not right', '24:00 UAL2 missed hold short of C', '31:00 SAS9 taxied with ATIS U, not V'],
    });
    expect(row([])).toEqual({ label: 'Uncaught pilot mistakes', value: '0' });
    expect(row()).toBeUndefined();
  });
});
