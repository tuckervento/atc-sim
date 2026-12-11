// The end-of-session report (Phase 3, 3A.5; PRD §4.8): how the session ended, the time played,
// departures and arrivals at gate (each and both: total, average an hour, 15-minute peak an hour),
// unauthorized crossings, gridlocks and tows called (3A.8), missed release windows and the ATC delay
// (3B.6). Pure. A later task adds uncaught pilot mistakes (3C.3).

import type { Rates, ScoreView } from '../../sim/score.ts';
import { getDelays, getGridlocks, getMissedReleases, getScore, getTows, getUnauthorizedCrossings, TICK_HZ, type AircraftDelay, type DelayCause } from '../../sim/sim.ts';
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
  /** Missed release windows, and how many were the player's (3B.6). */
  missed: { total: number; yours: number };
  /** Each aircraft's delay (3B.6). */
  delays: readonly Readonly<AircraftDelay>[];
}

const CAUSE: Record<DelayCause, string> = {
  answer: 'waiting for you',
  handoff: 'no handoff',
  hold: 'held',
  crossing: 'crossings',
  tug: 'tugs',
  line: 'stuck in line',
  'gate-hold': 'gate holds',
  'missed-window': 'missed windows',
};

/** How many of the delay's causes its row names. */
const CAUSES_SHOWN = 3;

/** The ATC delay's row: the total, whole minutes, and its biggest causes of a minute or more. */
function delayText(delays: ReportInput['delays']): string {
  const minutes = (ticks: number) => Math.round(ticks / TICK_HZ / 60);
  const causes = (Object.keys(CAUSE) as DelayCause[])
    .map((cause) => ({ cause, ticks: delays.reduce((sum, d) => sum + (d.player[cause] ?? 0), 0) }))
    .sort((a, b) => b.ticks - a.ticks);
  const shown = causes.filter((c) => minutes(c.ticks) > 0).slice(0, CAUSES_SHOWN);
  const total = `${minutes(causes.reduce((sum, c) => sum + c.ticks, 0))} min`;
  return shown.length === 0 ? total : `${total} (${shown.map((c) => `${CAUSE[c.cause]} ${minutes(c.ticks)}`).join(', ')})`;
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
      { label: 'Missed release windows', value: input.missed.total === 0 ? '0' : `${input.missed.total} (yours: ${input.missed.yours})` },
      { label: 'ATC delay', value: delayText(input.delays) },
    ],
  };
}

/** The report for an ended session; null while it runs. */
export function sessionReport(session: Session): Report | null {
  const outcome = sessionOutcome(session);
  if (outcome === null) return null;
  const missed = getMissedReleases(session.sim);
  return reportFrom({
    outcome,
    score: getScore(session.sim, session.openedTick),
    openedTick: session.openedTick,
    unauthorizedCrossings: getUnauthorizedCrossings(session.sim).length,
    gridlocks: getGridlocks(session.sim).length,
    tows: getTows(session.sim).length,
    missed: { total: missed.length, yours: missed.filter((m) => m.yours).length },
    delays: getDelays(session.sim),
  });
}
