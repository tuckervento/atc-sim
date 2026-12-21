// The session's report (Phase 3, 3A.5; PRD §4.8), at its end and, so far, while it's paused
// (playtest-2026-12-20 7), with the same figures: how the session ended, the time played (the
// game's, and real time without pauses), departures and arrivals at gate (each and both: total, average an hour, 15-minute peak an hour),
// unauthorized crossings, gridlocks and tows called (3A.8), missed release windows and the ATC delay
// (3B.6), and uncaught pilot mistakes (3C.3). Pure.
//
// The ATC delay per flight (playtest-2026-12-20 6) is over every flight that called ground, delayed or
// not. The sim's delays can't say which those are: they leave out a flight never delayed, and have
// departures held at their gates that never called. One of those is in the total, not the average.

import type { Rates, ScoreView } from '../../sim/score.ts';
import { getDelays, getGridlocks, getMissedReleases, getScore, getTows, getUnauthorizedCrossings, getUncaughtMistakes, TICK_HZ, type AircraftDelay, type DelayCause, type UncaughtMistake } from '../../sim/sim.ts';
import { designators } from '../../sim/tower.ts';
import { formatSimTime } from './event-log.ts';
import { sessionOutcome, type Session, type SessionOutcome } from './session.ts';

/** A row: a count with its rates, or a single value. */
export type ReportRow = (
  | { label: string; total: number; perHour: number | null; peakPerHour: number }
  | { label: string; value: string }
) & {
  /** What the row's number is made of, one line each (3A.16); absent when there is nothing to list. */
  details?: string[];
};

export interface Report {
  title: string;
  /** How it ended, one line each; empty while it's played. */
  ended: string[];
  rows: ReportRow[];
}

export interface ReportInput {
  /** How it ended, or that it's still being played, as of `tick`. */
  outcome: SessionOutcome | { by: 'playing'; tick: number };
  /** The score as of `outcome.tick`, averaged from the opening (getScore(sim, openedTick)). */
  score: ScoreView;
  openedTick: number;
  /** Real time played, seconds, without pauses (Session.realS). */
  realS: number;
  unauthorizedCrossings: number;
  /** Gridlocks logged (3A.8: they no longer end the session). */
  gridlocks: number;
  /** Tugs the player called (3A.8). */
  tows: number;
  /** Missed release windows, and how many were the player's (3B.6). */
  missed: { total: number; yours: number };
  /** Each aircraft's delay (3B.6). */
  delays: readonly Readonly<AircraftDelay>[];
  /** Every flight that called ground (Session.called): what the delay per flight is over. */
  called: ReadonlySet<string>;
  /** The pilot mistakes the player didn't catch (3C.3). Absent in a session without mistakes: no row. */
  mistakes?: readonly Readonly<UncaughtMistake>[];
  /** Which aircraft the counts are of (3A.16); without it the rows list none. */
  who?: ReportWho;
}

/** The aircraft behind the report's counts, with the tick each happened at. */
export interface ReportWho {
  /** `runway` as tower says it (the end in use), already joined if it took more than one. */
  crossings: { tick: number; callsign: string; runway: string }[];
  tows: { tick: number; callsign: string }[];
  gridlocks: { tick: number; callsigns: string[] }[];
  missed: { tick: number; callsign: string; yours: boolean }[];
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

/** The ATC delay per flight's row: over the flights that called ground, their own delay only. No row when none has. */
function perFlight(delays: ReportInput['delays'], called: ReadonlySet<string>): ReportRow[] {
  if (called.size === 0) return [];
  const ticks = delays.filter((d) => called.has(d.callsign)).flatMap((d) => Object.values(d.player)).reduce((a, b) => a + b, 0);
  const average = (ticks / called.size / TICK_HZ / 60).toFixed(1);
  return [{ label: 'ATC delay per flight', value: `${average} min (${called.size} ${called.size === 1 ? 'flight' : 'flights'})` }];
}

/** The delay row's lines: each aircraft of a minute or more, biggest first, with its causes of a minute or more. */
function delayLines(delays: ReportInput['delays']): string[] {
  const minutes = (ticks: number) => Math.round(ticks / TICK_HZ / 60);
  return delays
    .map((d) => {
      const causes = (Object.keys(CAUSE) as DelayCause[])
        .map((cause) => ({ cause, ticks: d.player[cause] ?? 0 }))
        .sort((a, b) => b.ticks - a.ticks);
      return { callsign: d.callsign, ticks: causes.reduce((sum, c) => sum + c.ticks, 0), causes: causes.filter((c) => minutes(c.ticks) > 0) };
    })
    .filter((d) => d.ticks >= 60 * TICK_HZ)
    .sort((a, b) => b.ticks - a.ticks)
    .map((d) => `${d.callsign} ${minutes(d.ticks)} min${d.causes.length === 0 ? '' : `: ${d.causes.map((c) => `${CAUSE[c.cause]} ${minutes(c.ticks)}`).join(', ')}`}`);
}

/** What the pilot did, and what they'd been told: "took B, not A". */
function mistakeText(m: UncaughtMistake): string {
  switch (m.kind) {
    case 'taxiway':
      return `took ${m.heard}, not ${m.said}`;
    case 'turn':
      return `turned ${m.heard} on ${m.taxiway}, not ${m.said}`;
    case 'hold-short':
      return `missed hold short of ${m.said}`;
    case 'atis':
      return `taxied with ATIS ${m.heard}, not ${m.said}`;
  }
}

/** A row's lines, or nothing at all when there are none, so a row with nothing to list doesn't open. */
function listed(lines: string[]): { details?: string[] } {
  return lines.length === 0 ? {} : { details: lines };
}

/** The report's title, and how the session ended. */
function heading(outcome: ReportInput['outcome']): Pick<Report, 'title' | 'ended'> {
  const at = formatSimTime(outcome.tick / TICK_HZ);
  switch (outcome.by) {
    case 'playing':
      return { title: `So far, at ${at}`, ended: [] };
    case 'player':
      return { title: `Session over at ${at}`, ended: ['You ended it.'] };
    case 'collision':
      return { title: outcome.text.title, ended: outcome.text.details };
  }
}

export function reportFrom(input: ReportInput): Report {
  const { outcome, score } = input;
  const time = (tick: number) => formatSimTime(tick / TICK_HZ);
  const who = input.who;
  const rates = (label: string, r: Rates): ReportRow => ({ label, total: r.total, perHour: r.perHour, peakPerHour: r.peakPerHour });
  return {
    ...heading(outcome),
    rows: [
      { label: 'Played', value: `${formatSimTime((outcome.tick - input.openedTick) / TICK_HZ)} (${formatSimTime(input.realS)} real time)` },
      rates('Departures', score.departures),
      rates('Arrivals at gate', score.arrivals),
      rates('Total', score.combined),
      { label: 'Unauthorized crossings', value: String(input.unauthorizedCrossings), ...listed((who?.crossings ?? []).map((c) => `${time(c.tick)} ${c.callsign} crossed ${c.runway}`)) },
      ...(input.mistakes ? [{ label: 'Uncaught pilot mistakes', value: String(input.mistakes.length), ...listed(input.mistakes.map((m) => `${time(m.tick)} ${m.callsign} ${mistakeText(m)}`)) }] : []),
      { label: 'Gridlocks', value: String(input.gridlocks), ...listed((who?.gridlocks ?? []).map((g) => `${time(g.tick)} ${g.callsigns.join(', ')}`)) },
      { label: 'Tows', value: String(input.tows), ...listed((who?.tows ?? []).map((t) => `${time(t.tick)} ${t.callsign}`)) },
      { label: 'Missed release windows', value: input.missed.total === 0 ? '0' : `${input.missed.total} (yours: ${input.missed.yours})`, ...listed((who?.missed ?? []).map((m) => `${time(m.tick)} ${m.callsign}${m.yours ? ' (yours)' : ''}`)) },
      { label: 'ATC delay', value: delayText(input.delays), ...listed(delayLines(input.delays)) },
      ...perFlight(input.delays, input.called),
    ],
  };
}

/** The report for an ended session; null while it runs. */
export function sessionReport(session: Session): Report | null {
  const outcome = sessionOutcome(session);
  return outcome === null ? null : reportAsOf(session, outcome);
}

/** The report so far, for a session still being played (paused, on the page); null once it has ended. */
export function reportSoFar(session: Session): Report | null {
  return sessionOutcome(session) === null ? reportAsOf(session, { by: 'playing', tick: session.sim.world.tick }) : null;
}

/** Both reports, from the one set of figures: the sim's, as they stand. */
function reportAsOf(session: Session, outcome: ReportInput['outcome']): Report {
  const sim = session.sim;
  const missed = getMissedReleases(sim);
  const crossings = getUnauthorizedCrossings(sim);
  const gridlocks = getGridlocks(sim);
  const tows = getTows(sim);
  return reportFrom({
    outcome,
    score: getScore(sim, session.openedTick),
    openedTick: session.openedTick,
    realS: session.realS,
    unauthorizedCrossings: crossings.length,
    gridlocks: gridlocks.length,
    tows: tows.length,
    missed: { total: missed.length, yours: missed.filter((m) => m.yours).length },
    delays: getDelays(sim),
    called: session.called,
    ...(session.errors === 'off' ? {} : { mistakes: getUncaughtMistakes(sim) }),
    who: {
      crossings: crossings.map((c) => ({ tick: c.tick, callsign: c.callsign, runway: designators(sim, c.runways).join(' and ') })),
      tows: tows.map((t) => ({ tick: t.tick, callsign: t.callsign })),
      gridlocks: gridlocks.map((g) => ({ tick: g.tick, callsigns: g.aircraft.map((a) => a.callsign) })),
      missed: missed.map((m) => ({ tick: m.tick, callsign: m.callsign, yours: m.yours })),
    },
  });
}
