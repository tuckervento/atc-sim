# STATUS

_Last updated: 2026-12-21 (Task 7)_

## Snapshot

7 of 8 tasks done. The crossing work is in (1-3), `?out=8` or `?out=10` lets Q try more departures out (4), the Auto speed is there
for everyone, off at the start (5), the end report has the ATC delay per flight and the real time played (6), and pausing
shows the report so far (7). Only task 8 is left: Q's playtest and the out limit.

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

- [x] 3 — A 70 s approach window (PLAN says 60) — done 2026-12-21 — verified:
  - **The change:** `CROSSING_WINDOW_S` 80 → 70 in `src/sim/tower.ts`, with the reasoning and figures in its header.
  - **One new test** in `tower.test.ts`: an arrival 65 s out holds a crossing and one 75 s out doesn't (seen failing at 80).
  - **Before and after**, 22s, 4s-31L and 4s-4L, seeds 1-3, 120 min, no releases or traffic manager. "Reply" is how long after
    tower's approval the bot says "cross"; the soak's bot has none, so the others ran in a throwaway copy:

    | Reply | Window | Go-arounds | Mean wait (22s, 4s-31L, 4s-4L) | Takeoffs | Zaps |
    |---|---|---|---|---|---|
    | 0 s | 80 | 0 | 49 s (64, 37, 71) | 461 | 1 |
    | 0 s | **70** | 0 | 48 s (63, 35, 71) | 464 | 0 |
    | 0 s | 60 | 0 | 45 s (51, 35, 70) | 461 | 0 |
    | 10 s | 80 | 0 | 56 s (66, 46, 79) | 458 | 3 |
    | 10 s | **70** | 1 | 50 s (57, 41, 69) | 458 | 2 |
    | 10 s | 60 | 5 | 43 s (47, 33, 68) | 454 | 3 |
    | 15 s | 80 | 0 | 55 s (71, 43, 80) | 455 | 3 |
    | 15 s | **70** | 2 | 52 s (59, 43, 71) | 457 | 3 |

    Every go-around was in the 22s: a crosser still on 22R when the arrival had to decide. No unauthorized crossings. One
    collision, 4s-31L seed 3 at 60 s with a 10 s reply (105 min): the logged one at K/B/J, with no runway in it.
  - typecheck exit 0; `npm test` **1603 of 1603** (1602 + 1).
  - Smoke **13 of 13**, no collisions or unauthorized crossings. **New takeoff baselines** (task 2's): seed 1 of 22s 55 (54) and
    4s-4L 38 (37); the other ten the same. In all 624 (622); zaps 6 (8), none new.
  - Full soak **21 of 21**, the 31s **10 of 10**: the same takeoffs (1,003) and zaps (11) as task 2, seed for seed.

- [x] 4 — Try 5, 8 or 10 out per runway — done 2026-12-21 — verified:
  - **The option:** `SimOptions.outPerEnd` (`src/sim/metering.ts` `OUT_PER_END`, default `METER_PER_END` 5), set by the dev switch
    `?out=5|8|10`. An option on `Sim`, so `World` and its hash are unchanged. The soak runner takes it too (`run.ts`).
  - **Eight new tests**, seven seen failing: capacity with one and two departing runways, a departure held at 5 and let go at 8, the
    switch's values and its message for a bad one, the session, the status bar's `OUT 0/8`, the soak runner. The eighth, that the switch
    survives Start, passed at once: `setupSearch` already keeps it.
  - typecheck exit 0; `npm test` **1611 of 1611** (1603 + 8).
  - Smoke **13 of 13**: takeoffs (624) and zaps (6) the same as task 3's, seed for seed.
  - In the browser, the 31s at the peak: `OUT 7/16` with `?out=8`, `OUT 7/10` with no switch, and for `?out=7`
    `Bad out "7": use 5, 8 or 10, e.g. ?out=8.`
  - **Each limit**, seeds 1-3, 120 min, at the peak with releases and the traffic manager, as the smoke. No collisions, go-arounds or sim
    faults in the 18. The runs at 5 matched the smoke where they share a seed. "Held" is flights held at the gate by metering:

    | | Out | Takeoffs (by seed) | Zaps | Held | Held, minutes (the player's) | Missed release windows | ATC delay |
    |---|---|---|---|---|---|---|---|
    | 31s | 5 | 188 (69, 59, 60) | 4 | 160 | 1,388 (134) | 21 | 415 min |
    | 31s | 8 | 200 (68, 63, 69) | 1 | 36 | 82 (31) | 41 | 420 min |
    | 31s | 10 | 202 (68, 64, 70) | 2 | 0 | 0 | 39 | 262 min |
    | 22L-22R | 5 | 108 (36, 36, 36) | 1 | 58 | 293 (17) | 7 | 114 min |
    | 22L-22R | 8 | 112 (38, 37, 37) | 0 | 14 | 55 (1) | 10 | 123 min |
    | 22L-22R | 10 | 109 (38, 35, 36) | 0 | 2 | 6 (0) | 10 | 61 min |

- [x] 5 — Auto speed for everyone — done 2026-12-21 — verified:
  - **The change:** the Auto button and `A` are always there and start off (`toggleAuto` in `src/web/game/session.ts`). `?autospeed` is gone;
    an old link with it opens normally, with Auto off. The help screen's Keys now list `A`. PRD §5 and its decision table updated.
  - **One new test** in `session.test.ts` (seen failing first): off at the start, 80 ticks a second at 8× with DAL4 waiting, 10 once
    toggled, 80 toggled back; nothing changes once the session is over. The switch's two tests went with it.
  - typecheck exit 0; `npm test` **1610 of 1610** (1611 - 2 + 1).
  - Smoke **13 of 13**, no collisions or unauthorized crossings: takeoffs (624) the same as task 4's seed for seed, zaps the same in all (6).
  - **In the browser**, a production build at 1280×800, KJFK seed 12345, busy, headless Chrome with real clicks and keys: the button is
    unlit at the start; a click and `A` each turn it on and off; at 8×, 8 sim seconds a second with it off and 1 with it on, saying
    "1× · JBU7831 +1 need you"; `A` in the console only types; the controls fit the panel in two rows; no page errors.
  - **Not tried:** the hosted site itself, or a build with voice.

- [x] 6 — Average delay and real time in the report — done 2026-12-21 — verified:
  - **The change:** "Played" reads `5:22 (0:40 real time)`, and a new row under ATC delay reads `ATC delay per flight  3.4 min (10 flights)`
    (`src/web/game/report.ts`). The session keeps `realS` and `called` (`session.ts`), outside `World`. PRD §4.8's list and sample updated.
  - **Four new tests**, each seen failing without what it checks: the average over delayed and undelayed callers, without one held at its gate
    that never called; no row when none has called; real time at 8× with a pause, and none added after the end (the player's or a
    collision's); a flight still counted once it has left the frequency.
  - typecheck exit 0; `npm test` **1614 of 1614** (1610 + 4).
  - Smoke **13 of 13**, no collisions or unauthorized crossings: takeoffs (624) the same as task 5's seed for seed, zaps the same in all (6).
  - **In the browser**, a production build at 1280×800, KJFK seed 12345, busy, headless Chrome with real clicks and keys: 40.3 s at 8× by a
    stopwatch, without a 15 s pause, reads 0:40; the 10 flights are the ten calls in the log; every row fits on one line; no page errors.
  - **Not tried:** a computer that sleeps with the game unpaused; that time might count as played.

- [x] 7 — The report while paused — done 2026-12-21 — verified:
  - **The change:** pausing opens "So far, at 9:45", a card over the map with the end report's rows. Minimize makes it a "Report so far" button
    beside "Fit airport"; the next pause opens the way it was left. Resuming or ending removes it. `reportSoFar` (`src/web/game/report.ts`)
    and `sessionReport` share one set of figures. PRD §4.8 has a line on it.
  - **Three new tests:** the title and rows while still playing (seen failing); the paused rows equal the end report's at the same tick, with
    12 minutes of unanswered calls (seen failing); a tug called while paused counts, and there's no report so far once it's over
    (seen failing without that rule).
  - typecheck exit 0; `npm test` **1617 of 1617** (1614 + 3).
  - Smoke **13 of 13**: takeoffs (624) the same as task 6's seed for seed, zaps the same in all (6); no collisions, gridlocks or
    unauthorized crossings.
  - **In the browser**, a production build at 1280×800, KJFK seed 12345, busy, an aircraft selected, headless Chrome with real clicks and
    keys: open, minimized, reopened, resumed and paused again both ways; strips take clicks while it's minimized, and
    the pointer reaches the map where the card was; Tows went 0, 1,
    0, 1 as a tug was called, called off and called again; ending while paused leaves only the end report, with the same rows; no page errors.
    The card stops above the corner box with the radio log open and at 480 px high, where it scrolls.
  - **Not tried:** the pause a hidden tab makes (the same code path), or a build with voice.

## In Progress

## Blocked

## Deviations & Decisions

- **70 s, not PLAN's 60** (3; Q, 2026-12-21). 60 passes PLAN's test as written, no more go-arounds than at 80, but only because the
  bot says "cross" at once. With a reply after 10 s, as a player might, it gave five go-arounds against none at 80, and 70 gave
  one.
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

- **Reading the limits, for Task 8** (4). At 10 the 31s never held a departure, so there 10 is the same as no metering. The 31s' extra
  takeoffs are from seeds 2 and 3; at 5, seed 3 had three zaps, so its 848 held minutes may owe something to those jams. Missed release
  windows about doubled in the 31s at 8 and 10; why wasn't traced. Three seeds a cell, played by the bot, which answers at once. The
  three zaps at 8 and 10 are all in 31s seed 2: THY7916 at both, as at 5, and DAL3374 at 10 (too long behind one aircraft).
  None was traced.
- **A slow test close to its limit** (4): `session.test.ts`, "opens a second session on the same seed", timed out once in `npm test` (5.7 s
  against 5 s) while headless browsers ran beside it. Alone it takes 1.7 s, the same on the commit before; in a quiet full run, 4.2 s.
  Left as it is.

- **The help screen lists `A`** (5; in the plan Q approved). PLAN didn't mention the help.
- **`npm run build` empties `dist/`** (5), which also holds the map sheets (`dist/maps/`) and soak output (`dist/soak/`). The check built to
  a folder outside the repo instead: `npx vite build --outDir <folder>`.
- **The walkthrough branch still has `?autospeed`** (5): `worktree-walkthrough` passes `offerAuto` in `main.ts` and edits the same help
  lines, so its merge will conflict there.

- **The average has its own row** (6; in the plan Q approved). PLAN has it in the ATC delay row, which is nearly full.
- **Total ÷ flights can be a little above the average** (6; in the plan Q approved): a departure held at its gate that never called ground is in
  the total, not the average.

- **A pop-up over the map, not beside it** (7; Q, 2026-12-21: "a pop-up over the map, which can be minimized into a button"). PLAN had it
  beside the map; a column there would have shrunk the whole-airport view to about 60%.
- **The next pause opens the way the last was left** (7; in the plan Q approved). PLAN left it open.
- **The walkthrough branch** (7) changes `main.ts` and `index.html` too, so its merge may conflict there, and pausing in a lesson would open
  this card.

## Next Up

- 8 — Q plays it and picks the limit.
