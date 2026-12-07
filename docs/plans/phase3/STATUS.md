# STATUS

_Last updated: 2026-12-06 (3A.1 done; 3A.2 next)_

## Snapshot

1 of 26 tasks done: 3A.1.
- 3A.1 is done: `sayRoute` (`src/sim/say-route.ts`) says a drawn path as a taxi, with its
  hold-shorts and crossings, and keeps it only if the sim's resolver follows exactly the drawn
  edges. It said all 1,397 bot paths at KJFK, and 435 of 500 random ones; the rest get a reason
  and the path index where they fail.
- `npm test` 951 of 951; typecheck exit 0. No soak: nothing in the sim's runtime changed.
- Next: 3A.2, drawing routes with the mouse.

## Completed

- [x] 3A.1 — Drawn routes become terse commands — done 2026-12-06 (me, inline on main;
  uncommitted) — verified:
  - **The code:** new `src/sim/say-route.ts`, `sayRoute(index, start, drawn, marks)` →
    `{ ok, instructions, taxi, path }` or `{ ok: false, reason, at }`. Nothing else changed; the
    bot (`src/sim/test/routes.ts`) is untouched.
  - **Tests,** `src/sim/say-route.test.ts`, 12:
    - **Every bot path at KJFK:** 1,397 paths (departures off every entrance and ramp lane,
      arrivals off every configured exit, 30 seeded mid-taxiway starts; to each departure line,
      arrival entrance and holding area). All said; each resolves to exactly the drawn edges.
    - **500 seeded random paths** (a random walk of up to 8 steps, then the bot to a random
      goal): 435 said, every one resolving exactly; 65 not said, each with an `at` on the path.
    - **Turns only where needed:** 449 turns said on the bot paths; without any one, the
      clearance resolves elsewhere or is ambiguous.
    - **Round trip:** `parseTerse(toTerse(tx))` deep-equals `tx` on every bot path.
    - **Marks at TEST** (a T1 departure out of entrance 7 to 27): a hold-short before C says
      `hs C` and holds at that index; one at hold line hAW says `hs 18`; a crossing mark there
      says `cross 18 at A` after the taxi; three refusals (no hold there, a crossing off a hold
      line, hold-short and cross of the same runway); applied in a TEST sim with no `unable`,
      the aircraft stops at aTB and has the crossing `{runways: ['18/36'], at: 'A'}`; a path
      ending mid-taxiway can't be said.
    - **Can't be said at KJFK:** a real case from the random walks (on B, the drawn path reaches
      WW later through a connector; "B WW" turns at the first junction): `ok: false`, `at` 0,
      reason "…first junction…".
  - **Red first / mutations,** each restored after:
    - test 1 failed on its first run: 13 bot paths (below, "turns by geometry"), then 10 more
      (a turn guessed onto the taxiway the aircraft is on)
    - `offAt` treating any path as followed: tests 1 and 2 fail
    - the drop-unneeded-turns pass disabled: the turns test fails
    - holding-area names not uppercased: the round trip fails
    - the hold point matched off by one: 2 marks tests fail
  - **Checks:** `npm run typecheck` exit 0; **`npm test` 951 of 951** (106 files, run alone).
    The first full run had 2 failures, both in the new test file, reported to Q before fixing
    (Q: "make both fixes and rerun"): an event type `'command-unable'` that doesn't exist (it's
    `'unable'`, so that check couldn't fail), and test 1 timing out at 5 s under the parallel
    suite (8.0 s; about 4 s alone), now given `60_000` as `scoring-path.test.ts` does.
  - **Not run:** the soak. Nothing in the sim's runtime imports the new module.

## In Progress

## Blocked

## Deviations & Decisions

- **3A.1** (2026-12-06):
  - **A new module, not shared with the bot** (in the approved plan): the bot's `judge`
    (`src/sim/test/routes.ts`) does the same job wound through its search steering. Q's rule is
    three uses before extracting; this is the second. A third use makes the two a shared module.
  - **Turns by geometry, then dropped where not needed.** The plan said: start with no turns and
    repair one at a time. That failed 13 bot paths: the resolver reports an ambiguity where two
    whole routes part, which can be well before the item whose turn settles it (KJFK x31R-D2:
    without "left on A", it's "ambiguous onto C" at the start), and some paths need two turns
    set together (x31R-V: "right on VA" and "left on A"; either alone is worse). So each item
    first gets the turn the drawn path takes by the resolver's own geometry (`turnPicks`), then
    a repair pass over every item, then each turn the resolution doesn't need is dropped until
    none is. No turn is guessed onto the taxiway the aircraft is already on.
  - **The via names every taxiway on the path, including a departure line's own** (TEST: `7 A A9`
    to 27, where 27's line runs along A9). The PRD's route names every taxiway, and the bot does
    the same. A controller might leave the line's taxiway out: trimming trailing names the
    resolution doesn't need is a small follow-up, if Q wants it after playing 3A.2.
  - **A hold-short's target is found by the resolver**, not by naming rules: the candidate (a
    runway with a hold line there, else a taxiway meeting the next node) whose resolved hold
    point is exactly the mark. A taxiway hold-short holds at the first junction with that
    taxiway, so a mark anywhere else can't be said. A runway hold-short is said by the runway's
    first end designator (`18` for 18/36).

## Next Up

- **3A.2 — Draw routes with the mouse** (PLAN.md, Phase 3A). Depends on 3A.1, done.
