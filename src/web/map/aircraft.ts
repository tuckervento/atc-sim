// The map's aircraft layer input: a small render type, and the adapter from the sim's view.
// The map draws `MapAircraft` only, so it doesn't depend on the sim's internals and mock
// aircraft are just values.

import type { Point } from '../../airport/types.ts';
import type { AircraftView } from '../../sim/sim.ts';

/** What the map colors an aircraft by (PRD §5). */
export type AircraftRole = 'departure' | 'arrival' | 'delayed';

export const AIRCRAFT_ROLES: readonly AircraftRole[] = ['departure', 'arrival', 'delayed'];

/** One aircraft as the map draws it. */
export interface MapAircraft {
  callsign: string;
  /** ICAO type designator, e.g. "A320". */
  type: string;
  /** The nose, in the airport's local frame (meters east, north). */
  nose: Point;
  /**
   * The body's heading, degrees true, clockwise from north: the shape is drawn back from the nose
   * along it (the sim's `bodyHeadingDeg`, the axis from the main gear to the nose, which the
   * collision footprint lies along too). null: no heading; drawn as a marker, not a shape.
   */
  headingDeg: number | null;
  lengthM: number;
  wingspanM: number;
  role: AircraftRole;
  /** Where it's going, as the label shows it: a runway ("31L"), a terminal ("T4"), a pad. */
  destination: string;
  /** The player's tug (3A.8): on its way, or towing it back (drawn at the nose). Absent: none. */
  tug?: 'coming' | 'towing';
}

/** What the sim's `AircraftView` doesn't carry yet, so the caller supplies it. */
export interface MapAircraftExtras {
  destination: string;
  /** Shown as 'delayed' in place of its role. The sim doesn't track delay yet (PRD §4.4, Phase 3). */
  delayed: boolean;
  /** The player's tug for it (3A.8), if any. Optional: null or left out, none. */
  tug?: 'coming' | 'towing' | null;
}

export function fromAircraftView(view: AircraftView, extras: MapAircraftExtras): MapAircraft {
  return {
    callsign: view.callsign,
    type: view.type,
    nose: [view.nose[0], view.nose[1]],
    headingDeg: view.bodyHeadingDeg,
    lengthM: view.lengthM,
    wingspanM: view.wingspanM,
    role: extras.delayed ? 'delayed' : view.role,
    destination: extras.destination,
    ...(extras.tug ? { tug: extras.tug } : {}),
  };
}
