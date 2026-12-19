// The ATIS readout (Phase 3 PLAN 3C.1; PRD §5): what the status bar's letter opens. The letter and
// when it changed are the sim's (sim/atis.ts, `world.atis`); the weather here is flavor made from
// the session's seed and the letter, and moves nothing in the sim. Pure: no DOM.

import type { Airport, RunwayConfiguration } from '../../airport/types.ts';
import { configurationIdOf } from '../../airport/graph.ts';
import { atisOf } from '../../sim/atis.ts';
import { createRng, nextFloat, nextInRange, type Rng } from '../../sim/rng.ts';
import type { Session } from './session.ts';
import { timeOfDay } from './time-of-day.ts';

export interface AtisReadout {
  letter: string;
  /** "John F. Kennedy International Airport information Oscar" (with the letter, not its word). */
  heading: string;
  lines: ReadonlyArray<{ label: string; value: string }>;
  closing: string;
}

/** Mixed into the session's seed for the weather's generator. Any fixed value. */
const WEATHER_SEED_MIX = 0x3e47a115;

/** The runway number (31 for "31L") times ten: the heading its wind is chosen around. */
function runwayHeading(end: string): number {
  const number = Number.parseInt(end, 10);
  if (!(number >= 1 && number <= 36)) throw new Error(`runway end '${end}': expected a number 01–36 first`);
  return number * 10;
}

const pick = <T>(rng: Rng, items: readonly T[]): T => {
  const item = items[Math.floor(nextFloat(rng) * items.length)];
  if (item === undefined) throw new Error('pick: nothing to pick from');
  return item;
};

/** [Builder] Sky, as an ATIS reads it; ceilings in feet. */
const SKIES = ['Sky clear', 'Few clouds at 4,500', 'Scattered clouds at 3,500', 'Scattered clouds at 2,500, broken at 5,000', 'Broken clouds at 2,000', 'Overcast at 1,500'] as const;
/** [Builder] Visibility, statute miles; mostly good. */
const VISIBILITIES = [10, 10, 10, 10, 8, 6, 5] as const;
/** [Builder] NOTAMs that contradict nothing the sim does: no closed taxiways or runways. */
const NOTAMS = [
  'Bird activity reported in the vicinity of the airport',
  'Crane erected two miles northeast of the airport, lighted',
  'Obstruction light out of service on the antenna south of the airport',
  'Pilots, read back all runway hold short instructions',
] as const;

function runwaysText(airport: Airport): string {
  const config = airport.configurations.find((c) => c.id === configurationIdOf(airport));
  if (!config) throw new Error(`${airport.id} has no runway configuration to name`);
  const ends = (role: 'arrivals' | 'departures') => config.runways.filter((r) => r.roles.includes(role)).map((r) => r.end);
  const list = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items.join(''));
  const [landing, departing] = [ends('arrivals'), ends('departures')];
  return [landing.length > 0 ? `Landing ${list(landing)}` : null, departing.length > 0 ? `departing ${list(departing)}` : null]
    .filter((x) => x !== null)
    .join(', ')
    .replace(/^d/, 'D');
}

/**
 * The heading the wind blows from, roughly: the mean of the landing ends' headings (else of the first end in use's),
 * so where two landing runways point differently (13L and 22L: 175°) neither gets a tailwind (runway-configs 3.4, Q).
 * Rounded to the degree, so landing ends that share a heading give exactly that heading. The setup screen groups its
 * configurations by it too (runway-configs 3.7), so the group a configuration is under and its ATIS wind agree.
 */
export function windHeadingOf(config: RunwayConfiguration): number {
  const landing = config.runways.filter((r) => r.roles.includes('arrivals'));
  const ends = landing.length > 0 ? landing.map((r) => r.end) : config.runways.slice(0, 1).map((r) => r.end);
  if (ends.length === 0) throw new Error(`configuration '${config.id}' has no runway in use to make a wind for`);
  const radians = ends.map((e) => (runwayHeading(e) * Math.PI) / 180);
  const x = radians.reduce((sum, r) => sum + Math.cos(r), 0);
  const y = radians.reduce((sum, r) => sum + Math.sin(r), 0);
  if (Math.hypot(x, y) < 1e-6) throw new Error(`configuration '${config.id}': landing ${ends.join(' and ')} point opposite ways, so no wind suits them`);
  return (Math.round((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360;
}

/** The current ATIS in full. Throws if the session has none (the status bar then has no button for it). */
export function atisReadout(session: Session): AtisReadout {
  const { letter, sinceTick } = atisOf(session.sim);
  const rng = createRng((session.seed ^ WEATHER_SEED_MIX ^ Math.imul(letter.charCodeAt(0), 0x9e3779b1)) | 0);
  // From 20° left to 30° right of the landing runways' heading: for 31 (310°), 290–340°.
  const config = session.airport.configurations.find((c) => c.id === configurationIdOf(session.airport));
  if (!config) throw new Error(`${session.airport.id} has no runway configuration to make a wind for`);
  const degrees = Math.round((windHeadingOf(config) + nextInRange(rng, -20, 30)) / 10) * 10;
  // 10–360, as a wind is read: north is 360.
  const direction = ((degrees + 359) % 360) + 1;
  const speed = Math.round(nextInRange(rng, 4, 16));
  const gust = nextFloat(rng) < 0.3 ? speed + Math.round(nextInRange(rng, 5, 12)) : null;
  const temp = Math.round(nextInRange(rng, 6, 26));
  const dew = temp - Math.round(nextInRange(rng, 2, 8));
  const altimeter = (2970 + Math.floor(nextFloat(rng) * 61)) / 100;
  const lines = [
    { label: 'Time', value: timeOfDay(session.startOfDayMin, sinceTick) },
    { label: 'Wind', value: `${String(direction).padStart(3, '0')}° at ${speed} knots${gust === null ? '' : `, gusts ${gust}`}` },
    { label: 'Visibility', value: `${pick(rng, VISIBILITIES)} statute miles` },
    { label: 'Sky', value: pick(rng, SKIES) },
    { label: 'Temperature', value: `${temp}°C, dew point ${dew}°C` },
    { label: 'Altimeter', value: altimeter.toFixed(2) },
    { label: 'Runways in use', value: runwaysText(session.airport) },
    { label: 'NOTAMs', value: [pick(rng, NOTAMS.slice(0, 3)), NOTAMS[3]].join('. ') + '.' },
  ];
  return {
    letter,
    heading: `${session.airport.name} information ${letter}`,
    lines,
    closing: `Advise on initial contact you have information ${letter}.`,
  };
}
