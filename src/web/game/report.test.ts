// The end-of-session report (3A.5, PRD §4.8): pure, from the outcome, the score and the counts.

import { describe, expect, it } from 'vitest';
import { initialScore, scoreView } from '../../sim/score.ts';
import { TICK_HZ } from '../../sim/sim.ts';
import { reportFrom } from './report.ts';

const MINUTE = 60 * TICK_HZ;

describe('reportFrom', () => {
  it('ended by the player: how, the time played, each kind and both with total, average and 15-minute peak an hour, unauthorized crossings, gridlocks and tows (3A.8)', () => {
    const score = initialScore();
    score.departures.push({ tick: 10 * MINUTE, callsign: 'D1' }, { tick: 12 * MINUTE, callsign: 'D2' });
    score.arrivals.push({ tick: 11 * MINUTE, callsign: 'A1' });
    // Opened at 4:00, ended at 34:00: 30 minutes played.
    const report = reportFrom({ outcome: { by: 'player', tick: 34 * MINUTE }, score: scoreView(score, 34 * MINUTE, 4 * MINUTE), openedTick: 4 * MINUTE, unauthorizedCrossings: 1, gridlocks: 1, tows: 2 });
    expect(report.title).toBe('Session over at 34:00');
    expect(report.ended).toEqual(['You ended it.']);
    expect(report.rows).toEqual([
      { label: 'Played', value: '30:00' },
      { label: 'Departures', total: 2, perHour: 4, peakPerHour: 8 },
      { label: 'Arrivals at gate', total: 1, perHour: 2, peakPerHour: 4 },
      { label: 'Total', total: 3, perHour: 6, peakPerHour: 12 },
      { label: 'Unauthorized crossings', value: '1' },
      { label: 'Gridlocks', value: '1' },
      { label: 'Tows', value: '2' },
    ]);
  });

  it("ended by a collision: the banner's title and lines say how", () => {
    const text = { title: 'Session over at 12:00: collision', details: ['DAL1 and DAL2 collided near A.', 'Origin: player — both were yours.'], log: '' };
    const report = reportFrom({ outcome: { by: 'collision', tick: 12 * MINUTE, text }, score: scoreView(initialScore(), 12 * MINUTE, 0), openedTick: 0, unauthorizedCrossings: 0, gridlocks: 0, tows: 0 });
    expect(report.title).toBe('Session over at 12:00: collision');
    expect(report.ended).toEqual(text.details);
    expect(report.rows[0]).toEqual({ label: 'Played', value: '12:00' });
  });
});
