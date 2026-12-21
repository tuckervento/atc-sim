// The session's URL parameters beyond 1.7's `?airport=` (map/airports.ts). Pure.

import { configurationIdOf } from '../../airport/graph.ts';
import type { Airport } from '../../airport/types.ts';
import { METER_PER_END, OUT_PER_END, type OutPerEnd } from '../../sim/metering.ts';
import { MISSED_WINDOWS, type MissedWindows } from '../../sim/release.ts';
import { LOG_DETAILS, type LogDetail } from './event-log.ts';
import { DEFAULT_LEVEL, TRAFFIC_LEVELS, type TrafficLevel } from './traffic.ts';

export type SeedParamResult = { ok: true; seed: number } | { ok: false; message: string };

/** The sim's RNG keeps 32 bits of the seed (src/sim/rng.ts), so larger seeds would repeat smaller ones. */
const MAX_SEED = 2 ** 32 - 1;

/** `?seed=<whole number>` from a query string (`location.search`). Absent or empty: 1. */
export function parseSeedParam(search: string): SeedParamResult {
  const raw = new URLSearchParams(search).get('seed') ?? '';
  if (raw === '') return { ok: true, seed: 1 };
  const seed = /^[0-9]+$/.test(raw) ? Number(raw) : NaN;
  if (!(seed <= MAX_SEED)) return { ok: false, message: `Bad seed "${raw}": use a whole number from 0 to ${MAX_SEED}, e.g. ?seed=7.` };
  return { ok: true, seed };
}

/** Which interpreter reads spoken transmissions (2.10): terse output, the default (Q, 2026-11-22), or strict JSON. */
export type InterpMode = 'json' | 'terse';

export type InterpParamResult = { ok: true; interp: InterpMode } | { ok: false; message: string };

/** `?interp=terse|json` (dev only). Absent or empty: terse, which Q chose after playing both (2.10). */
export function parseInterpParam(search: string): InterpParamResult {
  const raw = new URLSearchParams(search).get('interp') ?? '';
  if (raw === '' || raw === 'terse') return { ok: true, interp: 'terse' };
  if (raw === 'json') return { ok: true, interp: 'json' };
  return { ok: false, message: `Bad interp "${raw}": use json or terse, e.g. ?interp=terse.` };
}

export type MissesParamResult = { ok: true; misses: MissedWindows } | { ok: false; message: string };

/** `?misses=strict|late|short` (dev only, 3B.11): what a missed release window costs (release.ts). Absent or empty: strict, until Q has played all three. */
export function parseMissesParam(search: string): MissesParamResult {
  const raw = new URLSearchParams(search).get('misses') ?? '';
  if (raw === '') return { ok: true, misses: 'strict' };
  if ((MISSED_WINDOWS as readonly string[]).includes(raw)) return { ok: true, misses: raw as MissedWindows };
  return { ok: false, message: `Bad misses "${raw}": use strict, late or short, e.g. ?misses=late.` };
}

export type OutParamResult = { ok: true; outPerEnd: OutPerEnd } | { ok: false; message: string };

/**
 * `?out=5|8|10` (dev only, playtest-2026-12-20 4): how many departures may be out for each departing runway
 * before ramp holds the rest at their gates (metering.ts). Absent or empty: METER_PER_END, until Q has picked.
 */
export function parseOutParam(search: string): OutParamResult {
  const raw = new URLSearchParams(search).get('out') ?? '';
  if (raw === '') return { ok: true, outPerEnd: METER_PER_END };
  const outPerEnd = OUT_PER_END.find((n) => String(n) === raw);
  if (outPerEnd === undefined) return { ok: false, message: `Bad out "${raw}": use ${orList(OUT_PER_END.map(String), 'or')}, e.g. ?out=8.` };
  return { ok: true, outPerEnd };
}

export type AutoSpeedParamResult = { ok: true; autoSpeed: 'on' | 'off' } | { ok: false; message: string };

/**
 * `?autospeed=on|off` (dev only, 3A.26): whether the page offers the Auto speed (session.ts `rateOf`),
 * on from the start. Absent or empty: off, until Q has played it.
 */
export function parseAutoSpeedParam(search: string): AutoSpeedParamResult {
  const raw = new URLSearchParams(search).get('autospeed') ?? '';
  if (raw === '' || raw === 'off') return { ok: true, autoSpeed: 'off' };
  if (raw === 'on') return { ok: true, autoSpeed: 'on' };
  return { ok: false, message: `Bad autospeed "${raw}": use on or off, e.g. ?autospeed=on.` };
}

export type LogParamResult = { ok: true; log: LogDetail } | { ok: false; message: string };

/** `?log=full|quiet` (dev only, 3A.25): how much the event log says (event-log.ts). Absent or empty: full, until Q has played both. */
export function parseLogParam(search: string): LogParamResult {
  const raw = new URLSearchParams(search).get('log') ?? '';
  if (raw === '') return { ok: true, log: 'full' };
  if ((LOG_DETAILS as readonly string[]).includes(raw)) return { ok: true, log: raw as LogDetail };
  return { ok: false, message: `Bad log "${raw}": use full or quiet, e.g. ?log=quiet.` };
}

export type PauseCapParamResult = { ok: true; pauseCapMs: number | null } | { ok: false; message: string };

/** Q's pick (hosted-voice, Task 9), for dev and the hosted build alike. */
const DEFAULT_PAUSE_CAP_MS = 150;

/**
 * `?pausecap=<ms>` (dev only, 3D.2): pauses inside a line shortened to this (src/voice/pause-cap.ts).
 * Absent or empty: the default. `off`: null, the voices as they come.
 */
export function parsePauseCapParam(search: string): PauseCapParamResult {
  const raw = new URLSearchParams(search).get('pausecap') ?? '';
  if (raw === '') return { ok: true, pauseCapMs: DEFAULT_PAUSE_CAP_MS };
  if (raw === 'off') return { ok: true, pauseCapMs: null };
  const ms = /^[0-9]+$/.test(raw) ? Number(raw) : NaN;
  if (!(ms >= 1 && ms <= 1000)) return { ok: false, message: `Bad pausecap "${raw}": use a whole number of ms from 1 to 1000, or off, e.g. ?pausecap=150.` };
  return { ok: true, pauseCapMs: ms };
}

/** Whether the radio's lines play through the radio chain (radio-fx PLAN, R.4). */
export type RadioFxMode = 'on' | 'off';

export type RadioFxParamResult = { ok: true; radioFx: RadioFxMode } | { ok: false; message: string };

/** `?radiofx=on|off` (dev only). Absent or empty: on, which Q chose after playing both (R.5, 2026-12-05). */
export function parseRadioFxParam(search: string): RadioFxParamResult {
  const raw = new URLSearchParams(search).get('radiofx') ?? '';
  if (raw === '' || raw === 'on') return { ok: true, radioFx: 'on' };
  if (raw === 'off') return { ok: true, radioFx: 'off' };
  return { ok: false, message: `Bad radiofx "${raw}": use on or off, e.g. ?radiofx=on.` };
}

/** How often pilots make mistakes (PRD §4.1, §4.6): chosen at setup (3A.4), made by the sim (mistakes.ts, 3C.2). */
export const ERROR_RATES = ['off', 'low', 'medium', 'high'] as const;
export type ErrorRate = (typeof ERROR_RATES)[number];
/** Off, and so no ATIS either (Q, 2026-12-16; low before). */
export const DEFAULT_ERROR_RATE: ErrorRate = 'off';

/**
 * The chance that a pilot gets a taxi, or the ATIS letter at check-in, wrong. Q (2026-12-16) picked
 * about 1–2, 4 and 8 mistakes an hour at their pace: some 95 taxis an hour, 4 in 5 of which can go
 * wrong (mistakes.ts MAX_TRIES), and 26 check-ins.
 */
export const MISTAKE_CHANCE: Readonly<Record<ErrorRate, number>> = { off: 0, low: 0.015, medium: 0.039, high: 0.078 };

/** What the setup screen chooses (3A.4). */
export interface Setup {
  seed: number;
  level: TrafficLevel;
  /** A configuration id of the airport; undefined only for an airport with none. */
  config: string | undefined;
  errors: ErrorRate;
  /** Ground stops (3B.5; Q: "hard mode"). Off by default. */
  groundStops: boolean;
  /** Handoffs made with nothing said (3B.9, an assist). Off by default, until Q has played both. */
  autoHandoffs: boolean;
}

export type SetupParamsResult = { ok: true; setup: Setup; skip: boolean } | { ok: false; message: string };

/** "a, b or c". */
function orList(xs: readonly string[], last: string): string {
  return xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${last} ${xs.at(-1)}`;
}

/**
 * The setup from `?seed=`, `?level=`, `?config=`, `?errors=` (3A.4), `?groundstops=` (3B.5) and `?handoffs=` (3B.9), each
 * defaulting when absent or empty. `skip`: the URL has a seed, so the session starts without the setup screen (as links
 * from before 3A.4 do, and as Start leaves the URL: a reload replays the session).
 */
export function parseSetupParams(search: string, airport: Airport): SetupParamsResult {
  const params = new URLSearchParams(search);
  const seed = parseSeedParam(search);
  if (!seed.ok) return seed;
  const level = params.get('level') || DEFAULT_LEVEL;
  if (!Object.hasOwn(TRAFFIC_LEVELS, level)) {
    return { ok: false, message: `Bad level "${level}": use ${orList(Object.keys(TRAFFIC_LEVELS), 'or')}, e.g. ?level=busy.` };
  }
  const ids = airport.configurations.map((c) => c.id);
  const config = params.get('config') || configurationIdOf(airport);
  if (config !== undefined && !ids.includes(config)) {
    return { ok: false, message: `Bad config "${config}": ${airport.id} has ${orList(ids, 'and')}, e.g. ?config=${ids[0] ?? ''}.` };
  }
  const errors = params.get('errors') || DEFAULT_ERROR_RATE;
  if (!(ERROR_RATES as readonly string[]).includes(errors)) {
    return { ok: false, message: `Bad errors "${errors}": use ${orList(ERROR_RATES, 'or')}, e.g. ?errors=low.` };
  }
  const groundStops = params.get('groundstops') || 'off';
  if (groundStops !== 'on' && groundStops !== 'off') return { ok: false, message: `Bad groundstops "${groundStops}": use on or off, e.g. ?groundstops=on.` };
  const handoffs = params.get('handoffs') || 'said';
  if (handoffs !== 'auto' && handoffs !== 'said') return { ok: false, message: `Bad handoffs "${handoffs}": use auto or said, e.g. ?handoffs=auto.` };
  return { ok: true, setup: { seed: seed.seed, level: level as TrafficLevel, config, errors: errors as ErrorRate, groundStops: groundStops === 'on', autoHandoffs: handoffs === 'auto' }, skip: (params.get('seed') ?? '') !== '' };
}

/**
 * The URL query for `setup` at `airportId`: what Start writes, so a reload replays the session.
 * `previous`'s other parameters (the dev switches: interp, radiofx) follow, in their
 * order, so Start doesn't drop them (3D.1).
 */
export function setupSearch(airportId: string, setup: Setup, previous = ''): string {
  const q = new URLSearchParams({ airport: airportId, seed: String(setup.seed), level: setup.level });
  if (setup.config !== undefined) q.set('config', setup.config);
  q.set('errors', setup.errors);
  q.set('groundstops', setup.groundStops ? 'on' : 'off');
  q.set('handoffs', setup.autoHandoffs ? 'auto' : 'said');
  for (const [key, value] of new URLSearchParams(previous)) if (!q.has(key)) q.append(key, value);
  return `?${q.toString()}`;
}

/**
 * `search` without its seed, the rest kept in order: a URL with a seed skips the setup screen, so
 * after a wrong voice password this is what lets a reload ask again. '' when nothing is left.
 */
export function searchWithoutSeed(search: string): string {
  const q = new URLSearchParams(search);
  q.delete('seed');
  const rest = q.toString();
  return rest === '' ? '' : `?${rest}`;
}
