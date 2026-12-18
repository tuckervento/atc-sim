// KJFK landing 4L and departing 31L, from Z's line and from K's, which starts past the crossing with
// 4L/22R (runway-configs 2.2). Built in memory from 2.1's approved ids (docs/airports/KJFK-notes.md,
// "The six new configurations"): K's line is in the data since 3.2; 4L's exits come with 3.5.

import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { indexAirport, withConfiguration, type AirportIndex } from '../../airport/graph.ts';
import { loadAirport } from '../../airport/load.ts';

const CONFIGURATION = {
  id: 'past-crossing',
  name: 'Land 4L, depart 31L',
  runways: [
    { end: '4L', roles: ['arrivals'] },
    // 31L's lines as before 3.2: its own four, and K's (not KD's or KE's).
    { end: '31L', roles: ['departures'], departureLines: ['line31L', 'line31L-JA', 'line31L-JB', 'line31L-Z', 'line31L-K'] },
  ],
};

/** 4L's first unnamed exit, and J, both past the crossing. */
const EXITS = [
  { id: 'x4L-U1298', runwayEnd: '4L', node: 'n4058549598', edge: 'w403505037-n4058549598-n4058549608' },
  { id: 'x4L-J', runwayEnd: '4L', taxiway: 'J', node: 'n2994352441', edge: 'w5786911-n4058549608-n2994352441' },
];

export const KJFK_PAST_CROSSING: AirportIndex = indexAirport(
  withConfiguration(
    loadAirport(kjfkBase, {
      ...kjfkOverrides,
      runwayExits: { add: [...kjfkOverrides.runwayExits.add, ...EXITS] },
      configurations: { add: [...kjfkOverrides.configurations.add, CONFIGURATION] },
    }),
    CONFIGURATION.id,
  ),
);

/** Where a departure starts on each line's taxiway, and what it's told. */
export const FROM_K = { at: { kind: 'node', node: 'n1743722042', arrivedVia: 'w1355659410-n1743802426-n1743722042' }, clearance: 'taxi 31L via K, monitor tower' } as const;
export const FROM_Z = { at: { kind: 'node', node: 'n4057398125', arrivedVia: 'w162541297-n4057398125-n46547996' }, clearance: 'taxi 31L via Z, monitor tower' } as const;
