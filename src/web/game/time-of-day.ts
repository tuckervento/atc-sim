// The session's time of day (PLAN 3B.1, Q 2026-12-07): the status bar's clock and release times
// ("REL 14:52", "…a fourteen fifty-two release") are in it; the event log keeps the elapsed m:ss.
// A session opens at SESSION_START_MIN on a whole minute, so a release on a whole sim minute is a
// whole clock minute. Fixed for now: both the session (Session.startOfDayMin) and the radio
// (voice.ts, made before the session) read it here; when the setup screen sets it, it goes to both.

import { TICK_HZ } from '../../sim/sim.ts';

/** When a session opens, minutes after midnight local: 14:00 (mine, for now). */
export const SESSION_START_MIN = 14 * 60;

/** The time of day at `tick` of a session that opened at `startOfDayMin`: "14:52", 24-hour, the minute it's in. */
export function timeOfDay(startOfDayMin: number, tick: number): string {
  if (!Number.isInteger(startOfDayMin) || startOfDayMin < 0 || startOfDayMin >= 24 * 60) throw new Error(`start of day: expected a minute 0–1439, got ${startOfDayMin}`);
  if (!(tick >= 0)) throw new Error(`time of day: expected a tick ≥ 0, got ${tick}`);
  const minute = (startOfDayMin + Math.floor(tick / TICK_HZ / 60)) % (24 * 60);
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}
