# STATUS

_Last updated: 2026-11-23 (P.1 done: the sim says what an aircraft is waiting on; P.2 next)_

## Snapshot

1 of 13 tasks done.
- **P.1 is done.** `waitingOf(sim, callsign)` (`src/sim/waiting.ts`, re-exported from `sim.ts`)
  says what an aircraft is waiting on and since when. `AircraftView` has its `terminal`.
- The sim moves exactly as before. A 0.75 sweep of seeds 1–10 is identical before and after.
- Nothing shows any of it yet: that's P.3's card.

## Completed

- [x] P.1 — The sim says what an aircraft is doing and why it's waiting — done 2026-11-23 —
  verified:
  - **`src/sim/waiting.test.ts`: 10 of 10 pass**, on TEST:
    - `instructions`: added idle, and an arrival clear of the runway; null on final
    - `handoff` to tower and to ramp
    - `departure-queue` with tower's `beat`, `runway-occupied JBU11`, `rolling`, `spacing`
      (`untilTick` ≤ the roll's tick) and `arrival BAW175`
    - `traffic` behind LEAD1
    - `crossing`: not-requested → requested → held with "traffic on final", one `sinceTick`
      throughout
    - `hold-short` (target taxiway A); `hold-position`; `gate` (T2, both gates taken)
    - null while taxiing and after "continue"
  - **Red first:** three were red before their code, each for the predicted reason:
    - the first test: `waitingOf` didn't exist
    - the queue test: `hold` was null, not `beat`
    - the crossing test: `reason` was null, not "traffic on final"
    - The rest weren't red first: see Deviations.
  - `npm run typecheck` exit 0. **`npm test` 780 of 780** (97 files); no existing test edited.
  - **The no-op check:** `npm run soak-sweep -- --loads 0.75 --seeds 1-10 --out …` on HEAD
    (6e463e8) before any edit, and again after.
    - All 10 printed run and zap lines are identical, wall time aside.
    - All 10 JSON records are identical field by field, wall time aside: counts, takeoffs and
      landings by runway, zaps, stuck, go-arounds, the longest crossing wait.
    - Baseline: 10 of 10 run 180 min, no failure; 18 zaps across seeds 3–10.
  - **`npm run test:soak`: 10 of 10 pass, exit 0** (729 s).

## In Progress

## Blocked

## Deviations & Decisions

- **P.1: "since when" means "since it stopped"** (my call; PLAN said "the tick its wait began").
  - One record, `Aircraft.stoppedSince`, is set by a pass after movement (`trackStopped`, next to
    `checkStillHolding`).
  - Every reason at one stop shares it. A crossing not requested, then requested, then held is
    one wait of "2:10", not three short ones.
  - "Stopped" is `v === 0` or status `stopped-for-traffic`, so an aircraft creeping up behind
    traffic still counts as waiting.
- **P.1: a query, not a view field.** `waitingOf` is separate from `AircraftView`.
  `listAircraft` runs every frame in the app and every tick in the soak's bot. `waitingOf` runs
  only when something asks: P.3, for its selected aircraft.
- **P.1: where the reasons come from** (nothing in the sim reads these records):
  - **Tower's departure holds** are recorded where tower decides, as `TowerDeparture.hold`
    (`DepartureHold`, world.ts), set at every early return in `decideDepartures`, `lineUp` and
    `startRoll`, and cleared when it lines up or rolls.
  - `departureBlocked` returns these objects, where it used to return strings. Its two callers
    only test for null, and nothing else read the strings.
  - `landingBlocked` keeps its strings: they're go-around reasons in events.
  - **A held crossing's reason** is `CrossingRequestState.reason`, updated each tick while it's
    held. The `crossing-held` call still goes out once.
  - `designators` (tower.ts) and `departureHold` (still-holding.ts) are now exported, for
    `waiting.ts`.
- **P.1: `behind` has no scenario test.**
  - It's tower's head-of-line rule ("only the first in line for a runway end may line up").
  - TEST and KJFK each have one departure line per runway end with one front hold, so two
    departures can't both wait at a hold for the same end.
  - Kept because another airport's data could reach it.
- **P.1: seven of the ten tests weren't red first** (Q's protocol asks for each).
  - I wrote `waiting.ts`'s reason logic, from the approved plan's table, before those tests,
    while the baseline sweep ran. The sweep forbade sim edits, so the module was written as a
    new file.
  - The tests that stage reasons it already handled went green on their first run: handoff,
    traffic, hold-short and hold-position, gate, arrival-clear. So did the tower `spacing` and
    `arrival` tests, written after the tower recording; their outcomes were predicted before
    running.
  - The three whose code came after went red first (Completed).

## Next Up

- P.2 — Shift+click selects several aircraft, each in its own colour
