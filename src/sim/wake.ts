// Wake turbulence separation between departures on one runway (PLAN 1.14a; sources and reasoning
// in docs/research/wake-turbulence.md). Tower applies the radar wake minima, which FAA JO
// 7110.65BB 3-9-6 allows "in lieu of the time interval requirements" provided "the appropriate
// radar separation exists at or prior to the time an aircraft becomes airborne" (Q, 2026-11-17).
// Whether JFK tower is authorized to do so wasn't verified.
//
// - WAKE_CATEGORY: each type's Consolidated Wake Turbulence (CWT) category, from FAA JO 7360.1K
//   (page date 06/12/2025), Appendix A, read 2026-11-17. Our E175 is listed there as E75L/E75S
//   (the ERJ-170-200), both G.
// - WAKE_MINIMUM_NM: 7110.65BB 5-5-4 g's table, leader then follower, read 2026-11-17 from the
//   HTML edition (captioned there TBL 5-5-3, "Directly Behind"). A pair not in it has no wake
//   minimum. Row C's placement under followers E–I is my reading of the page (the extraction lost
//   its blank cells).

import type { AircraftTypeCode } from './aircraft-types.ts';

export type WakeCategory = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'I';

export const WAKE_CATEGORY: Readonly<Record<AircraftTypeCode, WakeCategory>> = {
  E175: 'G',
  A320: 'F',
  A321: 'F',
  B738: 'F',
  B739: 'F',
  B763: 'C',
  B789: 'B',
  A333: 'B',
  A359: 'B',
  B77W: 'B',
  A388: 'A',
};

export const WAKE_MINIMUM_NM: Readonly<Partial<Record<WakeCategory, Readonly<Partial<Record<WakeCategory, number>>>>>> = {
  A: { B: 5, C: 6, D: 6, E: 7, F: 7, G: 7, H: 8, I: 8 },
  B: { B: 3, C: 4, D: 4, E: 5, F: 5, G: 5, H: 5, I: 5 },
  C: { E: 3.5, F: 3.5, G: 3.5, H: 5, I: 5 },
  D: { B: 3, C: 4, D: 4, E: 5, F: 5, G: 5, H: 5, I: 5 },
  E: { I: 4 },
};

export const NM_M = 1852;

/** The wake minimum behind `leader` for `follower`, meters; null if there is none. */
export function wakeMinimumM(leader: AircraftTypeCode, follower: AircraftTypeCode): number | null {
  const nm = WAKE_MINIMUM_NM[WAKE_CATEGORY[leader]]?.[WAKE_CATEGORY[follower]];
  return nm === undefined ? null : nm * NM_M;
}
