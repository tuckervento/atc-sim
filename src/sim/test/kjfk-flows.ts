// KJFK's one-way flows for the test bot (Q, 2026-11-17): A, the inner ring round the central
// terminal area, clockwise; B, the outer, counter-clockwise. That's IVAO's KJFK SOP (a
// flight-sim source, unverified for the real airport). Test data, not airport data (flows.ts).

import type { FlowSpec } from './flows.ts';

export const KJFK_FLOWS: FlowSpec = {
  rings: [
    { taxiway: 'A', dir: 'clockwise' },
    { taxiway: 'B', dir: 'counterclockwise' },
  ],
  exceptions: [
    {
      // A/VA to A/VA, 21 m. T7's VA stub forks onto A only at an angle built for going
      // counter-clockwise, and VA continues across A: "VA L:A VA …" takes this piece of A the
      // wrong way. No other route out of VA keeps the flows (Q, 2026-11-17).
      edge: 'w1356437398-n5326590474-n1744034741',
      from: 'n5326590474',
      reason: "T7's VA stub (Q, 2026-11-17)",
    },
  ],
  forbidInwardWayOuts: true,
};
