// The end-of-session report (Phase 3, 3A.5; PRD §4.8): how the session ended, the time played,
// departures and arrivals at gate (each and both: total, average an hour, 15-minute peak an hour),
// unauthorized crossings, gridlocks and tows called (3A.8). Pure. Later tasks add rows: missed
// release windows and ATC delay (3B.6), uncaught pilot mistakes (3C.3).

import type { Rates, ScoreView } from '../../sim/score.ts';
import { getGridlocks, getScore, getTows, getUnauthorizedCrossings, TICK_HZ } from '../../sim/sim.ts';
import { formatSimTime } from './event-log.ts';
import { sessionOutcome, type Session, type SessionOutcome } from './session.ts';

/** A row: a count with its rates, or a single value. */
export type ReportRow = { label: string; total: number; perHour: number | null; peakPerHour: number } | { label: string; value: string };

export interface Report {
  title: string;
  /** How it ended, one line each. */
  ended: string[];
  rows: ReportRow[];
}

export interface ReportInput {
  outcome: SessionOutcome;
  /** The score as of the end, averaged from the opening (getScore(sim, openedTick)). */
  score: ScoreView;
  openedTick: number;
  unauthorizedCrossings: number;
  /** Gridlocks logged (3A.8: they no longer end the session). */
  gridlocks: number;
  /** Tugs the player called (3A.8). */
  tows: number;
}

export function reportFrom(input: ReportInput): Report {
  const { outcome, score } = input;
  const at = formatSimTime(outcome.tick / TICK_HZ);
  const rates = (label: string, r: Rates): ReportRow => ({ label, total: r.total, perHour: r.perHour, peakPerHour: r.peakPerHour });
  return {
    title: outcome.by === 'player' ? `Session over at ${at}` : outcome.text.title,
    ended: outcome.by === 'player' ? ['You ended it.'] : outcome.text.details,
    rows: [
      { label: 'Played', value: formatSimTime((outcome.tick - input.openedTick) / TICK_HZ) },
      rates('Departures', score.departures),
      rates('Arrivals at gate', score.arrivals),
      rates('Total', score.combined),
      { label: 'Unauthorized crossings', value: String(input.unauthorizedCrossings) },
      { label: 'Gridlocks', value: String(input.gridlocks) },
      { label: 'Tows', value: String(input.tows) },
    ],
  };
}

/** The report for an ended session; null while it runs. */
export function sessionReport(session: Session): Report | null {
  const outcome = sessionOutcome(session);
  if (outcome === null) return null;
  return reportFrom({
    outcome,
    score: getScore(session.sim, session.openedTick),
    openedTick: session.openedTick,
    unauthorizedCrossings: getUnauthorizedCrossings(session.sim).length,
    gridlocks: getGridlocks(session.sim).length,
    tows: getTows(session.sim).length,
  });
}
