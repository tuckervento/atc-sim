// The status bar's text (Phase 3 PLAN 3A.6; PRD §5): the clock (the session's time of day, 3B.1,
// and the time elapsed, as the log writes it), the runway configuration in use,
// tower's pending crossing requests, the traffic manager's notices (3B.5), the live counts, and
// the ATIS letter (3C.1; its readout is atis.ts). Pure: no DOM.

import { configurationIdOf } from '../../airport/graph.ts';
import { crossingRequests, gateMetering, listAircraft, TICK_HZ } from '../../sim/sim.ts';
import { counterRows, type CounterValues } from './counters.ts';
import { formatSimTime } from './event-log.ts';
import type { Session } from './session.ts';
import { timeOfDay } from './time-of-day.ts';

export interface StatusBar {
  /** The current ATIS letter, which opens its readout: "ATIS O ▸". null: the session has no ATIS (pilots' mistakes off, 3C.2). */
  atis: string | null;
  /** The session's time of day (time-of-day.ts): "14:12". */
  clock: string;
  /** The time since the sim's start, as the log writes it: "12:34". */
  elapsed: string;
  /** Each runway end in use and its roles: "31L DEP/ARR · 31R ARR". */
  config: string;
  /** Crossings asked of tower and not yet approved: "TWR: DAL4 36 requested · JBU12 36 held". */
  tower: string;
  /** The traffic manager's notices (3B.5): "GROUND STOP ATL until 14:52 · NEW RELEASE DAL4 15:07". Empty: none. */
  notice: string;
  /** Departures out against metering's limit (3A.15): "OUT 8/10"; `holding` while ramp keeps departures at their gates (shown orange). */
  out: { text: string; holding: boolean };
  /** The live counters on one line (counters.ts): "DEP 12 ARR 15 · 27 · 14.2/h · peak 20.0/h · unauth 0". */
  counts: string;
}

const PLACEHOLDER = '—';
/** How long a new release time shows, seconds; after that it's on the strip. */
const NEW_RELEASE_S = 120;
/** How many held departures a ground stop's notice names before "+n". */
const NAMED_HELD = 3;

export function statusBar(session: Session): StatusBar {
  return {
    atis: session.sim.world.atis && `ATIS ${session.sim.world.atis.letter} ▸`,
    clock: timeOfDay(session.startOfDayMin, session.sim.world.tick),
    elapsed: formatSimTime(session.sim.world.tick / TICK_HZ),
    config: configText(session),
    tower: towerText(session),
    notice: noticeText(session),
    out: outText(session),
    counts: countsText(session.counters.read()),
  };
}

function configText(session: Session): string {
  const id = configurationIdOf(session.airport);
  const config = session.airport.configurations.find((c) => c.id === id);
  if (!config) return 'no runway configuration';
  return config.runways
    .map((r) => {
      const roles = [r.roles.includes('departures') ? 'DEP' : null, r.roles.includes('arrivals') ? 'ARR' : null].filter((x) => x !== null);
      return `${r.end} ${roles.join('/')}`;
    })
    .join(' · ');
}

function towerText(session: Session): string {
  const pending = crossingRequests(session.sim).filter((r) => r.state !== 'approved');
  if (pending.length === 0) return `TWR: ${PLACEHOLDER}`;
  return `TWR: ${pending.map((r) => [r.callsign, ...r.runways, r.state].join(' ')).join(' · ')}`;
}

function noticeText(session: Session): string {
  const { tick, trafficManager } = session.sim.world;
  if (!trafficManager) return '';
  const { groundStop, newRelease } = trafficManager;
  const at = (t: number) => timeOfDay(session.startOfDayMin, t);
  return [
    ...(groundStop ? [`GROUND STOP ${groundStop.destination} until ${at(groundStop.untilTick)}${heldNames(session)}`] : []),
    ...(newRelease && tick - newRelease.tick < NEW_RELEASE_S * TICK_HZ ? [`NEW RELEASE ${newRelease.callsign} ${at(newRelease.releaseTick)}`] : []),
  ].join(' · ');
}

/** The departures a ground stop holds, " (DAL4, JBU12)": still on the ground, at most NAMED_HELD, then "+n". Empty with none. */
function heldNames(session: Session): string {
  const held = listAircraft(session.sim).filter((a) => a.groundStopped && !a.airborne);
  if (held.length === 0) return '';
  const names = held.slice(0, NAMED_HELD).map((a) => a.callsign).join(', ');
  return ` (${names}${held.length > NAMED_HELD ? ` +${held.length - NAMED_HELD}` : ''})`;
}

/** "OUT 8/10" (3A.15): departures out of their gates against metering's limit; holding while ramp keeps departures at their gates. */
function outText(session: Session): { text: string; holding: boolean } {
  const { out, limit, holding } = gateMetering(session.sim);
  return { text: `OUT ${out}/${limit}`, holding };
}

/** Why the Auto speed has the game at 1× (3A.26): "1× · DAL4 +2 need you", from session.ts `rateOf`'s list. Empty: it doesn't. */
export function speedCue(slowedFor: readonly string[]): string {
  const [first, ...more] = slowedFor;
  if (first === undefined) return '';
  return more.length === 0 ? `1× · ${first} needs you` : `1× · ${first} +${more.length} need you`;
}

export function countsText(v: CounterValues | null): string {
  // counterRows formats each value: placeholders before the first observe, rates to one place.
  const [dep, arr, total, rate, peak, unauth] = counterRows(v).map((r) => r.value);
  return `DEP ${dep} ARR ${arr} · ${total} · ${rate}/h · peak ${peak}/h · unauth ${unauth}`;
}
