# STATUS

_Last updated: 2026-12-20 (Task 1)_

## Snapshot

1 of 8 tasks done. A held crossing keeps its turn when someone taxiing past takes its room for a moment; in 22L-22R no
departure gets past one any more. Task 2 is next.

## Completed

- [x] 1 — A held crossing keeps its turn — done 2026-12-20 — verified:
  - **The rule** (`src/sim/tower.ts`): tower remembers the last tick only runway traffic held the crossing
    (`CrossingRequestState.turnTick`, plain data in `World`), and the turn lasts `CROSSING_TURN_S` 30 s past it.
  - **Two new tests** in `tower.test.ts`: the turn is kept while one taxies past (seen failing on the old code), and lost 30 s
    after the room goes for good (seen failing with no limit, where DAL2 never lined up, and with no memory). "Held for room"
    and both `takingTurns` tests pass unchanged.
  - **22L-22R, 120 min, departures past a crossing due its turn:** seed 1 8 → 0, seed 2 10 → 0. Mean crossing wait 49 → 37 s
    and 55 → 35 s; longest 369 → 152 s and 304 → 116 s.
  - typecheck exit 0; `npm test` **1600 of 1600** (1598 + 2).
  - Smoke **13 of 13**, collisions 0, gridlocks 0. **New takeoff baselines** (old): 31s 69, 60, 60 (69, 61, 61); 4s 55, 56, 55
    (55, 55, 56); seed 1 of 4s-31L 55 (54), 22L-22R 36 (38), 22s 54 (56), 13s 44 (44), 13L-22L 44 (44), 4s-4L 36 (37).
    In all 624 (630).
  - 31s soak **10 of 10**, no sim faults: takeoffs 1,009 (1,002), by seed 111, 98, 101, 103, 105, 92, 98, 95, 91, 115; zaps 12
    (17).
  - 4s-31L, seeds 1-3, 120 min: 55, 56, 55 takeoffs (54, 55, 57), no zaps before or after.
  - **Not run:** the long soak of the other seven configurations.

## In Progress

## Blocked

## Deviations & Decisions

- **The turn outlives the room by 30 s, not for good** (1; in the plan Q approved, 2026-12-20). PLAN left the memory open. At 10 s three
  departures still got past in four runs; 30, 60 and no limit gave the same four runs. No limit can lock up: the room fills with a
  line waiting on the very departure held back (the second test shows it).
- **One new zap in the 22L-22R smoke** (1): seed 1, BAW3709, stopped at T8's NB ramp entrance from 108 min. It had crossed 22R at
  about 102 min, and no crossing or departure was in its way. It looks like BACKLOG's "No way back from a closed ramp entrance";
  the cause wasn't checked.
- **PRD not edited** (1): §4.5's "held only for want of room" already covers it. Q's uncommitted PRD and BACKLOG edits are still to be
  settled before Task 5, which changes the PRD.

## Next Up

- 2 — A landing releases a crossing once it can't reach it
