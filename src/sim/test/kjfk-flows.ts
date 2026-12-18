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
      // wrong way. No other route out of VA kept the flows (Q, 2026-11-17). Since runway-configs 1.3
      // "VA R:A" does, 90.3° onto A, and the bot's routes don't use this.
      edge: 'w1356437398-n5326590474-n1744034741',
      from: 'n5326590474',
      reason: "T7's VA stub (Q, 2026-11-17)",
    },
  ],
  forbidInwardWayOuts: true,
  alongside: [
    {
      // Q from B/Q to A/MB/Q (103 m) and B from B/Q to B/MB/P, both south-east from B/Q. South of
      // B/Q, B curves back toward Q (they meet again at MB), 5-34 m apart: one waiting on Q,
      // coming up it, has its wing over B's lane as B's flow goes south past it, and neither can
      // move again (C3 seed 1, tick 11,313; traffic.test.ts, "a waiter beside a narrow wedge").
      // Since 2026-11-21 that's the player's to prevent (Q), so the bot takes them as one lane.
      a: { edge: 'w5786123-n1743999301-n45345623', from: 'n45345623' },
      b: { edge: 'w5786355-n45349123-n45345623', from: 'n45345623' },
      reason: 'Q beside B, south of B/Q (1.14)',
    },
  ],
  avoid: [
    {
      // The unnamed connector from F (n9328972991) toward A runs within 21.7 m of F's next segment
      // west of the F/A junction: two 4R arrivals, one on each, met side by side at the same speed
      // (3A.14 sweep, load 0.8 seed 2, JBU9053 and DAL5807). Same-way traffic, so an alongside pair
      // can't keep them apart; the bot takes F to A instead. Only the 4s, 4s-4L and 4s-31L (runway-configs 3.5,
      // 3.6), landing 4R by the same exits, send arrivals that way.
      edge: 'w403530912-n4058789627-n9328972991',
      configurations: ['4s', '4s-4L', '4s-31L'],
      reason: 'connector beside F, west of F/A (3A.14)',
    },
    {
      // J between J/K (n1743802426) and B/J (n45354745), the K/B/J triangle's J side. 22R's arrivals
      // going up it met 31L departures coming down B onto K's line (runway-configs 3.2, soak seeds 1
      // and 2): each saw the other about a second before contact. The bot takes K north to A instead.
      // In play the triangle is the player's to manage (Q, 3.2). Only the 22s land 22R and depart K. 4s-31L
      // (runway-configs 3.6) brings 4L's arrivals up J the same way while 31L departures come down B to cross at K.
      edge: 'w5786911-n1743802426-n45354745',
      configurations: ['22s', '4s-31L'],
      reason: 'J side of the K/B/J triangle (runway-configs 3.2)',
    },
  ],
};
