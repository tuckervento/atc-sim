// Callsigns as pilots and controllers say them (PRD §8.5): the airline's radio name, the flight
// number in group form (Q, 2026-11-22), then "heavy" or "super" by the aircraft's FAA weight
// class. "JBU1123" in an A320 is "JetBlue eleven twenty-three"; "BAW175" in a B77W is
// "Speedbird one seventy-five heavy".
//
// Radio names are airline data (data/airlines.json), shared by every airport. Checked against
// Wikipedia's list of airline codes (2026-11-22): 18 of the 34 match its telephony column; the
// other 16 weren't on the part of the page that could be read (Phase 2 STATUS, 2.2).

import airlines from '../../data/airlines.json' with { type: 'json' };
import type { AircraftTypeCode } from '../sim/aircraft-types.ts';
import { flightNumberSpoken, nameSpoken } from './spoken.ts';

export interface Airline {
  /** For reading: "British Airways". */
  name: string;
  /** As said on the radio: "Speedbird". */
  radio: string;
}

/** By ICAO designator. */
export const AIRLINES: Readonly<Record<string, Airline>> = airlines;

export type WeightClass = 'super' | 'heavy' | 'medium';

/**
 * Each type's FAA weight class, from docs/research/wake-turbulence.md (FAA 7360.1K Appendix A,
 * marked Verified there). Heavy aircraft say "heavy" after their callsign, and the A380 "super"
 * (7110.65 2-4-20, as I understand it: the FAA's page refused a fetch, 2026-11-22).
 */
export const WEIGHT_CLASS: Readonly<Record<AircraftTypeCode, WeightClass>> = {
  A388: 'super',
  B77W: 'heavy',
  A359: 'heavy',
  A333: 'heavy',
  B789: 'heavy',
  B763: 'heavy',
  A320: 'medium',
  A321: 'medium',
  B738: 'medium',
  B739: 'medium',
  E175: 'medium',
};

const SUFFIX: Readonly<Record<WeightClass, string>> = { super: ' super', heavy: ' heavy', medium: '' };

/** `callsign` in `type` as said: an airline flight ("DAL4"), or an N-number spelled out. */
export function callsignSpoken(callsign: string, type: AircraftTypeCode): string {
  const flight = /^([A-Z]{3})(\d{1,4})$/.exec(callsign);
  let said: string;
  if (flight) {
    const [, code = '', number = ''] = flight;
    const airline = AIRLINES[code];
    if (!airline) throw new Error(`no radio name for airline ${code} (${callsign}): add it to data/airlines.json`);
    said = `${airline.radio} ${flightNumberSpoken(Number(number))}`;
  } else if (/^N\d[0-9A-Z]{0,4}$/.test(callsign)) {
    said = nameSpoken(callsign);
  } else {
    throw new Error(`can't read '${callsign}' as an airline and flight number, or an N-number`);
  }
  return `${said}${SUFFIX[WEIGHT_CLASS[type]]}`;
}
