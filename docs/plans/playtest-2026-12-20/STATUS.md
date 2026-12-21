# STATUS

_Last updated: 2026-12-21 (Task 2)_

## Snapshot

2 of 8 tasks done. A held crossing keeps its turn (1), and a landing releases a crossing once it has passed it or turned off
short of it (2). Over nine seeds of the 22s, 4s-31L and 4s-4L, the mean crossing wait went from 54 to 49 s with task 2.
Task 3 is next.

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
- [x] 2 — A landing releases a crossing once it can't reach it — done 2026-12-21 — verified:
  - **The rule** (`src/sim/tower.ts`, `landingCanReach`): a landed aircraft stops counting once its tail is past the crossing by
    the crosser's half-span plus 20 m, or its nose is off the centerline at an exit short of the crossing by its own half-span
    more. Nothing new in `World`.
  - **Tests** in `tower.test.ts`: passing (43.6 s late on the old code), turning off (24.9 s late with the rule off), and still
    rolling holds it (it can't fail on the old code; with no margin it does, for 8 ticks).
  - typecheck exit 0; `npm test` **1602 of 1602** (1600 + 2).
  - Smoke **13 of 13**, no collisions, gridlock failures or unauthorized crossings. **New takeoff baselines** (task 1's): 31s 69,
    59, 60 (69, 60, 60); 4s 55, 56, 55 (same); seed 1 of 4s-31L 53 (55), 4s-4L 37 (36), 22L-22R 36, 22s 54, 13s 44, 13L-22L 44
    (all same). In all 622 (624).
  - Full soak **21 of 21**, the 31s **10 of 10**, no collisions or unauthorized crossings: takeoffs 1,003 (1,009), by seed 111, 97,
    101, 108, 104, 96, 90, 91, 91, 114; zaps 11 (12). A first run overnight timed out because the Mac slept; the rerun gave
    the same ten seed lines.
  - 22s, 4s-31L and 4s-4L, seeds 1-3, 120 min, no releases or traffic manager: no collisions, unauthorized crossings, go-arounds
    or sim faults. Before → after:

    | | Takeoffs | Zaps | Crossings | Mean wait | Longest |
    |---|---|---|---|---|---|
    | 22s | 174 → 172 | 0 → 0 | 84 → 85 | 75 → 64 s | 235 → 220 s |
    | 4s-31L | 168 → 166 | 0 → 1 | 312 → 301 | 38 → 37 s | 198 → 224 s |
    | 4s-4L | 121 → 123 | 1 → 0 | 100 → 101 | 85 → 71 s | 234 → 221 s |
    | All | 463 → 461 | 1 → 1 | 496 → 487 | 54 → 49 s | 235 → 224 s |

    Two of the nine got slightly worse on the mean: 22s seed 2 (78 → 80 s) and 4s-31L seed 2 (41 → 44 s).

## In Progress

## Blocked

## Deviations & Decisions

- **Two existing tests changed beyond the approved plan** (2; Q agreed to each, 2026-12-21). Both had the old rule written in:
  - `tower.test.ts`, the KJFK KE crossing: approval now comes as AAL100 lands, not once it's clear. KE is 98 m inside 31L's
    threshold, so it touches down already past it.
  - `tower-safety.test.ts`, the runway-conflict check: an approved crosser that a landed aircraft can't reach is no longer a
    conflict. Overlaps, collisions and gridlocks are checked as before.
- **Why departures already seemed to work** (2; Q asked): a takeoff releases a crossing at lift-off, wherever the crossing is, and
  that comes soon after it passes. Departures on an intersecting runway already went once an arrival had passed.
- **Zaps that weren't there on task 1's code** (2), traced; none came from a crossing released early. 22s smoke seed 1: two
  gridlocks, taxi routes meeting head-on on K/J (EVA4847, TAP3063) and on Z (JBU9553, QTR3712). 31s seed 2: THY7916 at T1's
  closed NA entrance (BACKLOG, "No way back from a closed ramp entrance"). 4s-31L seed 1: ANA466, 10 minutes behind QTR3712 in a
  slow but moving line for 31L at K.

- **The turn outlives the room by 30 s, not for good** (1; in the plan Q approved, 2026-12-20). PLAN left the memory open. At 10 s three
  departures still got past in four runs; 30, 60 and no limit gave the same four runs. No limit can lock up: the room fills with a
  line waiting on the very departure held back (the second test shows it).
- **One new zap in the 22L-22R smoke** (1): seed 1, BAW3709, stopped at T8's NB ramp entrance from 108 min. It had crossed 22R at
  about 102 min, and no crossing or departure was in its way. It looks like BACKLOG's "No way back from a closed ramp entrance";
  the cause wasn't checked.
- **PRD not edited** (1): §4.5's "held only for want of room" already covers it. Q's uncommitted PRD and BACKLOG edits are still to be
  settled before Task 5, which changes the PRD.

## Next Up

- 3 — A 60 s approach window
