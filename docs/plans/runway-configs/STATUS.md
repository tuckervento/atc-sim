# STATUS

_Last updated: 2026-12-20 (4.2)_

## Snapshot

**Complete: 19 of 19 tasks done** (4.1a was added in 4.1). The junction work (Phase 1) and the groundwork (Phase 2) are finished: 22 of the audit's 69
failures are left, all accepted. All six new configurations are in and playable: land 22L, depart 22R (3.1, peak 26
arrivals and 20 departures an hour); the 22s (3.2, peak 15 + 15 and 30); the 13s (3.3, peak 32 and 25); 13L-22L (3.4, peak 20 + 12 and 25, against Q's ~60 arrivals:
one departing runway's metering holds it there); 4s-4L (3.5, peak 18 + 10 and 22, 4L interleaving landings and
takeoffs); and 4s-31L (3.6, peak 24 + 12 and 30, 31L from the K4 line, KD and KE). ATIS centres its wind between the
landing runways. The setup screen offers all eight, grouped by the wind their landing runways suit (3.7). The
full soak of all eight passed 78 of 80 seeds (4.1); the two failures are collisions in 4s-31L, logged. Two pilots no longer stop for each
other for good at a junction (4.1a). Soaked again, the 22s are 9 of 10: seed 1 now meets the logged K/B/J collision. Q played the
six new ones and accepted them (4.2).

## Completed

- [x] 1.1 — Audit every junction and trip — done 2026-12-16 — verified:
  - **The tool:** `npm run audit-routes` exits 0 in about 12 s with 0 unclassified; two runs gave identical
    output. 1,196 turns: 853 work plainly, 1 needs a side, 14 go the long way round, 17 ask which way, 45
    are refused, 266 aren't real turns. Both configurations' trips are covered (1,340).
  - **The list:** 67 numbered failures (62 turns, 5 trip groups), each with its command and answer, in
    `investigations/junction-audit.md` and on `dist/maps/KJFK-audit.html`.
  - **The three known cases** are tests in `src/sim/test/route-audit.test.ts` (7 tests): W/C6 refused;
    `via B Z` refused naming F; B to G at B/G refused coming down B.
  - **Against the sim:** 7 failures across every turn class, sent through `applyCommand`, got the answer
    the audit gives.
  - **The sheet,** in headless Chrome: 67 badges and 67 entries match the printed table, clicking one
    selects and zooms, and no console errors. `render-airport` came out byte-identical after its page code
    moved to `tools/airport-import/sheet.ts`, before the marks layer was added; the plain sheet still opens
    with no marks.
  - typecheck exit 0; `npm test` **1445 of 1445**; smoke **6 of 6** (took off: 31s 72, 52, 60; 4s 52, 50, 56).
  - **Not run:** the long soak; no sim code or airport data changed.

- [x] 1.2 — Triage with Q, and lock the result — done 2026-12-16 — verified:
  - **Q's verdicts:** 47 to fix, 20 accepted, in `src/sim/test/kjfk-route-verdicts.ts` (77 turn keys; the 114
    failing trips by place). By cause, with what each fix was tried on, in `investigations/junction-audit.md`.
  - **The lock** (`route-audit.test.ts`, 9 tests): fails on a failure with no verdict, one that fails another
    way, or an entry that works now. Deleting #14's entry from the real file made `npm test`'s check fail and
    name it; the file was then restored, byte-identical.
  - `npm run audit-routes` exits 0 and shows a verdict on all 67, also on the map sheet (headless Chrome: 67
    entries match the table, no console errors).
  - **Zulu, flown for Q's question** ("can 31L take off from Z?"): an A320 and a B77W, in the 31s and the 4s,
    from NA to the pad, then `taxi 31L via Z`: each took off on 31L from the pad's side.
  - typecheck exit 0; `npm test` **1447 of 1447**; smoke **6 of 6**, takeoffs as at 1.1.
  - **Not run:** the long soak; no sim code or airport data changed.

- [x] 1.3 — A sharp turn after a fork — done 2026-12-16 — verified:
  - **The 13 are gone** (#23–27, 32–34, 40, 49, 50, 56, 63): `npm run audit-routes` exits 0 with 54 failures
    (67 before), each with a verdict. #31, accepted, now needs a side said instead of going the long way.
  - **Bot routes:** 68 of 1,102 changed, as Q approved: T7's VA (8; 2.3–4.8 km shorter in the 31s, 0.5 km in
    the 4s), and 31R's W, U1787, U2, U3 and C3 to T4 and T5's F (60; 20–25 m shorter). None is longer or
    crosses more runways.
  - **Three new tests** in `route-kjfk.test.ts`: VA onto A and D onto A fail on the old router (7,381 m and
    6,660 m); SA onto B fails under a flat 120° rule.
  - typecheck exit 0; `npm test` **1450 of 1450**; `validate-airport` 0 errors, 0 warnings.
  - Smoke **6 of 6**, collisions 0, gridlocks 0. Takeoffs, seeds 1–3: 31s 72, 52, 60 → **66, 60, 57**; 4s
    52, 50, 56 → **54, 53, 58**. These are the new baselines.
  - The 31s soak **10 of 10**, collisions 0, gridlocks 0, jammed 0, lost 0; takeoffs 954 → **987**: 97, 96,
    96, 95, 105, 93, 95, 90, 106, 114. 12 zaps, one for a ground gridlock (seed 3, ITY4258 with JBU4744);
    the 954 soak has no zap count on record to compare with.
  - **Not run:** the 4s' long soak.

- [x] 1.4 — Name the HB, C5 and C6 links — done 2026-12-17 — verified:
  - **The 10 are gone** (#2, 4, 9, 11, 15, 22, 29, 55, 57, 58): `npm run audit-routes` exits 0 with 44
    failures, each with a verdict. `A HB B`, `B HB`, `V C5 B` and `W C6 R:C V B KG` (Q's, playtest A) go.
  - **Bot routes:** 16 of 1,102 changed, as Q approved: 31L to T4's HB by `B L:HB` (14, about 370 m shorter),
    31R's D2 to T5's D by `W L:C6 L:C R:D` (2, 39 m shorter). None crosses more runways.
  - **New tests, each seen failing first:** HB, and C6 (refused with the names alone), in `route-kjfk.test.ts`;
    a wait for a release and tower's bound, in `harness.test.ts`.
  - typecheck exit 0; `npm test` **1454 of 1454**; `validate-airport` 0 errors, 0 warnings.
  - Smoke **6 of 6**, collisions 0, gridlocks 0. Takeoffs, seeds 1–3: 31s 66, 60, 57 → **69, 60, 57**; 4s
    54, 53, 58 → **51, 53, 58**. These are the new baselines. Run before the harness fix, not since.
  - The 31s soak **10 of 10**, collisions 0, gridlocks 0, jammed 0, lost 0; takeoffs 987 → **998**: 110, 96,
    94, 95, 105, 92, 95, 91, 106, 114; zaps 12 → 9. Its first run was 9 of 10: see Deviations.
  - **Not run:** the 4s' long soak.

- [x] 1.5 — A taxiway that splits on its way to the place named — done 2026-12-17 — verified:
  - **12 are gone** (#7, 8, 16–19, 46, 47, 51–54), and #48 is accepted: `npm run audit-routes` exits 0 with 32
    failures, each with a verdict.
  - **Nothing that worked changes:** none of the bot's 1,102 routes; of 44,614 phrases at and before KJFK's
    splits, 90, all from asking to going.
  - **Four new tests** in `route-kjfk.test.ts`. U at A, D at B and the flown one (a B77W stops with its nose on
    U's split, then goes in to T7) fail on the old router. `penalty via Q2` still asks, and fails if the rule
    covers every destination.
  - typecheck exit 0; `npm test` **1458 of 1458**.
  - Smoke **6 of 6** and the 31s soak **10 of 10**, every seed's line the same as at 1.4 but for wall time:
    takeoffs 31s 69, 60, 57, 4s 51, 53, 58; soak 998, 9 zaps, collisions 0, gridlocks 0, jammed 0.
  - **Not run:** the 4s' long soak.

- [x] 1.6 — Look past an earlier fillet — done 2026-12-17 — verified:
  - **All 11 are gone** (#5, 6, 13, 14, 20, 21, 28, 30, 60–62), and so is #59: `npm run audit-routes` exits 0
    with 20 failures, all accepted.
  - **Nothing that worked gets worse:** none of the bot's 1,102 routes changes; of 223,740 phrases, 1,229 go
    from refused to going and 134 (`J B`, `WW B`) get at least 3 times shorter.
  - **Two new tests** in `route-kjfk.test.ts` (`B G hs A`; `J B hs K` with `WW B hs V`), each failing before the
    change. The verdicts test catches the 4 broken trips to T1's NA when 200 m is used as the first look.
  - typecheck exit 0; `npm test` **1460 of 1460**.
  - Smoke **6 of 6** and the 31s soak **10 of 10**, every seed's line the same as at 1.5 but for wall time:
    soak 998 takeoffs, 9 zaps, collisions 0, gridlocks 0, jammed 0.
  - **Not run:** the 4s' long soak.

- [x] 2.1 — The map sheet: exits and lines for all six — done 2026-12-17 — verified:
  - **Q approved all six runways** (22L, 22R, 13L, 4L, 13R, 31L): 22 exits in order and 13 departure lines, in
    `docs/airports/KJFK-notes.md`, "The six new configurations".
  - **Checked on an in-memory copy of the airport:** 0 errors and 0 warnings in all six; every trip works said
    plainly; a lone B77W takes off from all 13 lines.
  - **The ids:** all 111 in the notes are in the airport, and the exits and lines match the checked version, by
    script.
  - The sheet has all 35 badges and entries in a browser (`dist/maps/KJFK-configs.html`, git-ignored).
  - typecheck exit 0; `npm test` 1460 of 1460. Nothing under `src/` or `data/` changed.
  - **Not run:** smoke (in the plan Q approved), since no code or data changed.

- [x] 2.2 — A 31L takeoff past the crossing doesn't block 4L/22R — done 2026-12-17 — verified:
  - **The rule** (`dependent` in `tower.ts`): a takeoff none of whose way touches another runway's area doesn't
    depend on traffic there.
  - **Three new tests.** With a 4L arrival on short final, 31L from K lines up and rolls (fails on the old tower);
    from Z it still waits (fails if every departure is exempt). In `tower-safety.test.ts`, 4L arrivals with K
    departures over 10 seeds: no conflict, overlap, collision or gridlock (fails on the old tower).
  - **Busy traffic, in-memory configurations, 8 seeds × 60 min:** `4s-31L` takes 346 off 31L (52 before), `22s` 156
    off 22R (0 before). No overlaps, collisions or go-arounds.
  - typecheck exit 0; `npm test` **1463 of 1463**.
  - Smoke **6 of 6** and the 31s soak **10 of 10**, every seed's line the same as at 1.6 but for wall time: soak
    998 takeoffs, 9 zaps, collisions 0, gridlocks 0, jammed 0.
  - **Not run:** the 4s' long soak.

- [x] 2.3 — Departure lines chosen per configuration — done 2026-12-17 — verified:
  - **The list** (`departureLines` on `RunwayUse`) is applied once, in `indexAirport`, so the router, tower, release
    times, drawn routes and bot all follow it. The validator rejects an unknown id, another end's line, a repeat, and
    a list on an end with no departures.
  - **The router rule** (`tryWayIn`): where several lines touch a junction, one on the last taxiway named comes
    first. `DB C E` to 22R ends on E, whichever line is first in the file.
  - **Six new tests,** each failing before its change.
  - **The 31s and 4s are unchanged:** 0 of 234,150 results (typed phrases to 31L, 31R and 4L, and taxi-out
    distances), 0 of 1,102 bot routes. With 2.1's 13 lines added and those two listing their own, the routes are still
    the same.
  - typecheck exit 0; `npm test` **1469 of 1469**; KJFK validates with 0 errors and 0 warnings; `audit-routes` exits 0
    with the same 20 failures, all accepted.
  - Smoke **6 of 6** and the 31s soak **10 of 10**, every seed's line the same as at 2.2 but for wall time: soak
    998 takeoffs, 9 zaps, collisions 0, gridlocks 0, jammed 0.
  - **Not run:** the 4s' long soak.

- [x] 3.1 — `22L-22R`: land 22L, depart 22R — done 2026-12-17 — verified:
  - **The data:** 22L's exits H, J and Z; 22R's six lines, E's first; peak 26 arrivals and 20 departures an hour,
    [Unverified], sized in the sim (KJFK-notes.md, "22L-22R in the data"). No bot change.
  - **Fix 1, a stop at an unused runway's line:** it's a taxi to that runway only where the configuration departs
    from it (`graph.ts` `departsFrom`, in `route.ts`, `say-route.ts`, `route-draw.ts`).
  - **Fix 2, a spare crossing clearance:** "cross" said again for the same runway replaces the first (`apply.ts`).
    It caused an unauthorized crossing in sizing seed 5 (`investigations/3a14-4s-crossings.md`).
  - **Seven new tests,** each failing before its change: the configuration's data, a session that lands on 22L and
    takes off from 22R, a B77W off 22L held short of 4L/22R until approved, ATIS, typed and drawn hold shorts, and
    a repeated "cross".
  - **Existing tests changed, as the plan named:** setup and airports list the new configuration; 2.3's shared-junction
    tests use 22R's own lines; two drawn-route tests draw to lines of runways in use, in the 31s and the 4s.
  - typecheck exit 0; `npm test` **1478 of 1478**; KJFK validates with 0 errors and 0 warnings; `audit-routes` exits
    0 with the same 20 accepted failures, and every 22L-22R trip works said plainly.
  - **The 31s and 4s:** 0 of 1,102 bot routes changed. Of 466,212 typed and drawn phrases, the only changes are of
    the three kinds the plan expected: `taxi 22R` no longer refused for want of a line (13,736 in each); stops at 4L's
    lines in the 31s (44 typed, 44 drawn) and at 31R's in the 4s (292 and 292) now hold shorts, same path.
  - Smoke **9 of 9**: the 31s' and 4s' lines the same as at 2.3 but for wall time; 22L-22R seeds 1–3 took off 36, 35,
    36, no zaps or faults. 31s soak **10 of 10**, every line the same as at 2.3: 998 takeoffs, 9 zaps, collisions 0,
    gridlocks 0, jammed 0.
  - In the browser: the setup screen lists "Land 22L, depart 22R"; `?config=22L-22R` plays, "22L ARR · 22R DEP".
  - **Not run:** the 4s' long soak.

- [x] 3.2 — `22s`: land 22L and 22R, depart 22R and 31L — done 2026-12-17 — verified:
  - **The data:** 22R's exits (unnamed at 2,204 m, J, K4, K2, K1); 31L's lines from K, KD and KE; 31L's lines listed
    per configuration (the 31s and 4s their own four, the 22s K's three); the 22s, 22R interleaved, at 15 + 15 arrivals
    and 30 departures an hour, [Unverified]. KJFK-notes.md, "The 22s in the data".
  - **The bot** avoids J's side of the K/B/J triangle in the 22s (`kjfk-flows.ts`): without it soak seeds 1 and 2
    collide there.
  - **Six new tests,** each failing before its change: the 22s' data and each configuration's 31L lines; `taxi 31L via
    KG L:A J` ends at K's line in the 22s and at JB in the 31s and 4s (the acceptance); the bot's avoid; a session landing
    on 22L and 22R and taking off from 22R and 31L; ATIS.
  - **Existing tests changed, as the plan named:** setup and airports list the 22s; `kjfk.test.ts` reads the 31s' 31L
    lines; `departure-line.test.ts`'s refusal ends "(31L's departure lines in use: Z, JA, JB)". 2.2's fixture uses the
    data's K line.
  - typecheck exit 0; `npm test` **1483 of 1483**; KJFK validates with 0 errors and 0 warnings; `audit-routes` exits 0
    with the same 20 accepted failures, and all 642 of the 22s' trips work said plainly.
  - **The 31s and 4s:** 0 of today's bot routes changed. Of 466,212 typed and drawn phrases, only 20,834 changed, each
    a refused `taxi 31L` gaining "(31L's departure lines in use: Z, JA, JB)".
  - Smoke **9 of 9** (run twice, identical): the 31s' and 4s' lines the same as at 3.1 but for wall time; the 22s' seeds
    1 and 2 clean (54 takeoffs each, no zaps), seed 3 ending on its known collision at 113.5 min. 31s soak **10 of 10**,
    every line the same as at 3.1: 998 takeoffs, 9 zaps, collisions 0, gridlocks 0, jammed 0.
  - In the browser: `?config=22s` plays, "22L ARR · 22R DEP/ARR · 31L DEP", metering at 10.
  - **Not run:** the 4s' long soak.

- [x] 3.3 — `13s`: land 13L, depart 13R — done 2026-12-17 — verified:
  - **The data:** 13L's exits (D twice, DB, ZA, E, then the unnamed one at 2,565 m past 4L/22R); 13R's lines (`line13R`
    full length on P, `-PE`, `-PD`, `-PC`); the 13s at 32 arrivals and 25 departures an hour (Q's ILS figure),
    [Unverified]. KJFK-notes.md, "The 13s in the data".
  - **Approach holds bind by end:** an `approach` hold names `approachEnd`, required by the validator (`hold-short-
    approach-end`), and binds only where that end lands (`withApproachHolds`). KJFK's three beyond 31R name 31R.
  - **Seven new tests,** five seen failing before their change: the acceptance (the three holds bind in the 31s, not in
    the 13s); the 13s' data and 13R's lines; the validator's three cases. The session and ATIS tests went green before
    they ran, so I saw them fail in memory with the 13s taken out of the data; the loader test passed at once, after
    the loader change made for the validator test.
  - **Existing tests changed, as the plan named:** setup and airports list the 13s.
  - typecheck exit 0; `npm test` **1489 of 1489**; KJFK validates with 0 errors and 0 warnings; `audit-routes` exits 0
    with the same 20 accepted failures, and all 388 of the 13s' trips work said plainly.
  - **The 31s and 4s:** 0 of today's bot routes changed. Of 466,212 phrases, 27,472 changed, every one a `taxi 13R`:
    574 that were refused now reach 13R's lines (`taxi 13R via B P`), as `taxi 22R` and `taxi 4L` already do there (Q
    kept it); 26,898 are still refused, naming the taxiway instead of "runway 13R has no departure line".
  - Smoke **9 of 9**: the 31s' and 4s' lines the same as at 3.2 but for wall time; the 13s' seeds clean, 37-44 takeoffs,
    no zaps. 31s soak **20 of 20** on the rerun, every seed line the same as at 3.2: 998 takeoffs, 9 zaps.
  - In the browser: `?config=13s` plays, "13L ARR · 13R DEP", metering at 5.
  - **Not run:** the 4s' long soak.

- [x] 3.4 — `13L-22L`: land 13L and 22L, depart 13R — done 2026-12-17 — verified:
  - **The data:** the 13s' exits for 13L, 22L-22R's for 22L, all four 13R lines; peak 20 + 12 arrivals and 25 departures
    an hour, [Unverified], sized within metering (Q). Q's figure is about 60; one departing end takes about 22-24 an
    hour, so arrivals stop near 32. Sizing table in KJFK-notes.md, "13L-22L in the data". No bot change.
  - **ATIS:** the wind is centred on the mean of the landing ends' headings, rounded to the degree (`windHeading`):
    13L-22L 175°, so 160-210°. Every runway number 1-36 alone gives its old heading (scratch check, 0 of 36 differ).
  - **Four new tests,** each seen failing first: the data (`kjfk.test.ts`); ATIS for 13L-22L (gave 140°) and for TEST's
    west, landing 27 and 36 (gave 280°, now 300-350°); the session (lands 13L and 22L, takes off 13R), seen failing with
    the committed data put back for one run.
  - **Existing tests changed, as the plan named:** setup and airports list 13L-22L. The four KJFK ATIS tests pass unchanged.
  - typecheck exit 0; `npm test` **1493 of 1493**; KJFK validates with 0 errors and 0 warnings; `audit-routes` exits 0
    with the same 20 accepted failures, and all 514 of 13L-22L's trips work said plainly.
  - **The 31s and 4s:** `withConfiguration` for each, less its configuration list, byte-identical before and after.
  - Smoke **9 of 9**: the 31s' and 4s' lines the same as at 3.3 (69, 60, 57; 51, 53, 58); 13L-22L's seeds clean, 42, 43,
    41 takeoffs and 63, 63, 62 landings, no zaps.
  - In the browser (headless Chrome, the DevTools browser being in use): the setup screen lists "Land 13L and 22L, depart
    13R" with peak 32 and 25; `?config=13L-22L&seed=1` plays, "13L ARR · 22L ARR · 13R DEP", OUT 5/5, no console errors.
  - **Not run:** the 31s' long soak (no aircraft behaviour changes there: see the identity check), and the 4s' long soak.

- [x] 3.5 — `4s-4L`: land 4R and 4L, depart 4L — done 2026-12-17 — verified:
  - **The data:** 4L's eight exits from 2.1 (`x4L-U1298` … `x4L-H`); 4s-4L with the 4s' exits for 4R, all eight for 4L
    and both 4L lines; peak 18 + 10 arrivals and 22 departures an hour, [Unverified]; 4L interleaves (no
    `arrivalPriority`). Sizing table in KJFK-notes.md, "4s-4L in the data".
  - **Sizing:** at 32 / 25 none of four ways (interleaved or arrivals first, 20 + 12 or 16 + 16) was clean: each zapped
    stuck planes on one seed, logged in `investigations/3a20-kjfk-collisions.md`. At 28 / 22 all four were clean;
    interleaved 18 + 10 had the most takeoffs and landings (111 and 164 over seeds 1-3).
  - **The bot** avoids F's connector in 4s-4L as in the 4s (`kjfk-flows.ts`).
  - **2.2's fixture** (`kjfk-past-crossing.ts`) uses the data's two 4L exits instead of its own; `tower.test.ts` and
    `tower-safety.test.ts` pass unchanged (63 of 63).
  - **Three new tests,** each seen failing first: the data (`kjfk.test.ts`, no 4L exits); the session (lands 4R and 4L;
    T4's KG to 4L via B and K, crossing 13R/31L when approved, takes off) and ATIS ("Landing 4R and 4L, departing 4L",
    20-70°), both seen failing with the committed data put back for one run.
  - **Existing tests changed, as the plan named:** setup and airports list 4s-4L.
  - typecheck exit 0; `npm test` **1496 of 1496**; KJFK validates with 0 errors and 0 warnings; `audit-routes` exits 0
    with the same 20 accepted failures, and all 530 of 4s-4L's trips work said plainly.
  - **The 31s and 4s:** `withConfiguration` for each, less its configuration list and 4L's exits, byte-identical before
    and after.
  - Smoke **9 of 9**: the 31s' and 4s' lines the same as at 3.4 (69, 60, 57; 51, 53, 58); 4s-4L's seeds clean, 38, 34, 39
    takeoffs and 53, 55, 56 landings, as its sizing sweep.
  - In the browser (headless Chrome): the setup screen lists "Land 4R and 4L, depart 4L" with peak 28 and 22;
    `?config=4s-4L&seed=1` plays, "4R ARR · 4L DEP/ARR", OUT 5/5, no console errors.
  - **Not run:** the 31s' and 4s' long soaks (nothing changes for them: the identity check and the smoke).

- [x] 3.6 — `4s-31L`: land 4R and 4L, depart 4L and 31L — done 2026-12-18 — verified:
  - **The data** (committed partial at 38c8edb, unchanged since): 31L from `line31L-K4`, KD and KE; 4s-4L's exits; peak 24
    + 12 arrivals and 30 departures an hour, 4L interleaved, [Unverified]. KJFK-notes.md, "4s-31L in the data", and the
    K4 line under "Departing 31L past the 4L crossing".
  - **Sizing,** 6 settings × seeds 1-3 at the soak's settings: only 24 + 12 / 30 ran clean, both 4L ways; interleaved had
    54, 55, 57 takeoffs and 70 landings each, one takeoff more than arrivals first. 18 + 18 / 30 and 27 + 13 / 32 zapped
    stuck planes both ways, most at J/K and the K/B/J triangle, each placed by a probe and logged for 4.1
    (`investigations/3a20-kjfk-collisions.md`). The committed placeholder stays: `data/` has no diff from HEAD.
  - **Tests** (in the partial commit, each seen failing first): the data, the session, ATIS, routes, the bot's overflow and
    the acceptance (`tower.test.ts`: 31L from K4's line rolls with a 4L arrival on short final).
  - typecheck exit 0; `npm test` **1530 of 1530**; KJFK validates with 0 errors and 0 warnings; `audit-routes` exits 0 with
    22 failures, all accepted (#68, #69 are 4s-31L's); its 462 arrival trips all work.
  - Smoke **9 of 9**, with 4s-31L back in the routine set: 31s 69, 61, 61 and 4s 55, 55, 56, crossings task 4's seed for
    seed; 4s-31L 54, 55, 57 takeoffs, 70 landings each, 0 zaps, as its sizing sweep.
  - In the browser (headless Chrome): the setup screen lists "Land 4R and 4L, depart 4L and 31L" with peak 36 arrivals and
    30 departures; `?config=4s-31L&seed=1&level=peak` plays, "4R ARR · 4L DEP/ARR · 31L DEP", OUT 6/10. The one console
    error is the voice server's refused WebSocket (none running; the page says "Voice off").
  - **Not run:** the 31s' and 4s' long soaks (no code or data changed for them).

- [x] 3.7 — Eight choices on the setup screen — done 2026-12-18 — verified:
  - **Grouped by wind:** under "Runway configuration", five headings in the order each first appears in the data: north-west
    (31s), north-east (4s, 4s-4L, 4s-31L), south-west (22L-22R, 22s), south-east (13s), south (13L-22L). The 31s are still
    first and the default. Each choice is its data name ("Land 13L and 22L, depart 13R").
  - **Tests:** `setup.test.ts` has 2 new ones, each seen failing first (no `windGroups`): KJFK's five groups with all eight
    in order, each with its four levels and a peak equal to its data's `peakTraffic`; TEST's west → NW, east → S,
    west-27 → W. `atis.test.ts` 9 of 9 unchanged after its wind heading took a configuration.
  - typecheck exit 0; `npm test` **1532 of 1532** (1530 + 2).
  - Smoke **9 of 9**, collisions 0, gridlocks 0; takeoffs as 3.6 seed for seed: 31s 69, 61, 61; 4s 55, 55, 56; 4s-31L
    54, 55, 57.
  - **In the browser** (headless Chrome, 1280×800): `elementFromPoint` hit every one of the eight radios and Start once
    scrolled to; clicking each redrew Traffic with its peak (31s 40/41, 4s 30/31, 4s-4L 28/22, 4s-31L 36/30, 22L-22R
    26/20, 22s 30/30, 13s 32/25, 13L-22L 32/25). For each of the eight, `?config=<id>` opened setup with it selected, and
    `?config=<id>&seed=1&errors=low` started the game with the status bar and ATIS "Runways in use" naming its runways
    (e.g. "13L ARR · 22L ARR · 13R DEP", "Landing 13L and 22L, departing 13R"). No uncaught errors; the console's only
    error is the voice server's refused WebSocket (none running), once per start.
  - **The focus fix** (added after review): setup opens at scrollTop 0 with Start focused, and Enter on a fresh
    `?config=13L-22L` started the game with `config=13L-22L`. Typecheck exit 0 after it; it is DOM only, so not unit-tested.
  - **Not run:** the long soak (no sim code or data changed).

- [x] 4.1 — The full soak, all eight — done 2026-12-19 — verified:
  - **10 seeds × 180 min at each configuration's peak,** through `soak-sweep` with the soak's settings. `31s` is 10 of 10, seed for seed
    its last record. "Gridlocks" counts those with tower's or ramp's aircraft in them; nine between ground aircraft are among the zaps.

    | Configuration | Seeds passed | Takeoffs | Landings | Collisions | Gridlocks | Zaps |
    |---|---|---|---|---|---|---|
    | 31s | 10 of 10 | 1,002 | 1,169 | 0 | 0 | 17 |
    | 4s | 10 of 10 | 825 | 878 | 0 | 0 | 5 |
    | 22L-22R | 10 of 10 | 554 | 764 | 0 | 0 | 4 |
    | 22s | 10 of 10 | 843 | 887 | 0 | 0 | 31 |
    | 13s | 10 of 10 | 611 | 940 | 0 | 0 | 2 |
    | 13L-22L | 10 of 10 | 618 | 940 | 0 | 0 | 8 |
    | 4s-4L | 10 of 10 | 501 | 823 | 0 | 0 | 10 |
    | 4s-31L | 8 of 10 | 713 | 909 | 2 | 0 | 6 |

  - **Every failure sorted with Q** (`investigations/runway-configs-soak.md`: diagnoses, scenes, all 83 zaps numbered):
    - Collisions, 4s-31L seeds 5 (K/B/J) and 9 (F, Y and FA): **log.** Lanes within a wingspan that share no junction.
    - Two pilots stopping for each other for good (zaps A1-A15; also once in the 31s, unreported): **fix, 4.1a.**
    - Zaps B, C, D, E and G (64): **accept**, the bot's or capacity; read one by one in review-fixes 3.4.
    - The 22s' 31L crossings held over 10 min (F1-F3), and a ramp pushback and an arrival holding each other (H1): **log.**
  - **The placements were checked:** every run was replayed, and each configuration's totals matched the sweep's. The two collisions and a
    stand-off each reproduce from scratch with two aircraft.
  - **The routine smoke set** (Q): the 31s and 4s at seeds 1-3, seed 1 of each of the other six, and the scoring path: 13 runs, 392 s.
  - **The sweep** now reports the soak's own gate (`simFaults`) for each run, and a totals line. Seen showing a fault on a `--no-zap` run.
  - typecheck exit 0; `npm test` **1594 of 1594**. Smoke **13 of 13**: 31s 69, 61, 61 and 4s 55, 55, 56 and 4s-31L 54, as before. New
    baselines, seed 1: 22L-22R 38, 22s 56, 13s 44, 13L-22L 44, 4s-4L 37. The slow unit tests with all their seeds: 10 of 10.
  - **Existing test changed** (Q): `smoke-22s-03.smoke.ts` expected a collision at t68128; it now expects a clean run, and passes.
  - **Not run:** `npm run test:soak` itself; the sweep played its ten sessions, and no sim code changed.
- [x] 4.1a — Two pilots stop for each other and neither goes — done 2026-12-19 — verified:
  - **The rule** (`goesFirst`, `src/sim/traffic.ts`): the one already in the other's way at a junction goes first by where it is, so it keeps its turn once it
    moves. If each is in the other's way, the one that can get past goes.
  - **Three two-aircraft scenes** in `traffic-converging.test.ts`, each seen failing first: B/J in the 4s-31L (1,800 stops in 3 min), B/J in the 22s (a
    gridlock if whoever moved first keeps going), P/MD in the 31s (a gridlock without the one-sided half). The existing converging, K/B/J and B/Q tests pass unchanged.
  - **The soak reports a stand-off** (the harness's `stand-off`, jammed, so the seed fails). Seen catching the real one under the old rule, 4s-4L seed 7.
  - typecheck exit 0; `npm test` **1598 of 1598** (1594 and 4 new). Smoke **13 of 13**, every takeoff count as in 4.1. CPU time level with the old rule's
    (31s seed 1 and 4s seed 2, an hour each, twice; one of the four pairs was 6% up).
  - **The long runs, beside 4.1's:** no stand-off in 40 sessions, and no new kind of collision. Details: `investigations/runway-configs-soak.md`, finding 3.

    | Configuration | Seeds passed | Takeoffs | Landings | Collisions | Zaps |
    |---|---|---|---|---|---|
    | 31s (`npm run test:soak`) | 10 of 10 | 1,002 (was 1,002, seed for seed) | 1,170 (1,169) | 0 | 17 (17) |
    | 22s | 9 of 10 (10) | 833 (843) | 868 (887) | 1 (0) | 15 (31) |
    | 4s-4L | 10 of 10 | 504 (501) | 824 (823) | 0 | 5 (10) |
    | 4s-31L | 8 of 10 (8) | 715 (713) | 907 (909) | 2 (2) | 4 (6) |
- [x] 4.2 — Q plays them — done 2026-12-20 — verified: Q's verdict, 2026-12-20: "looks good", "i think we can call this ready". One verdict for all six,
  not one each:

    | Configuration | Verdict |
    |---|---|
    | `22L-22R` | accepted |
    | `22s` | accepted |
    | `13s` | accepted |
    | `13L-22L` | accepted |
    | `4s-4L` | accepted |
    | `4s-31L` | accepted |

## In Progress

## Blocked

## Deviations & Decisions

- **PLAN.md's junction figures are wrong** (1.1, 2026-12-16). The scratch probe behind them (1,196 turns, 81
  with no wording) never applied its angle limit, so it counted hairpins, and it started every turn at the
  junction, which hides failures like B to G. Use `investigations/junction-audit.md` instead.
- **A sixth class, "asks which way, and no side settles it"** (1.1; in the plan Q approved): 17 turns fit
  none of PLAN.md's five.
- **A turn is real up to a 120° bend** (1.1; in the plan Q approved), tower's own limit for a turn off a
  runway.
- **Taxiways joined by a third** (158 pairs, like B–Z by F) are listed, not numbered (1.1; in the plan Q
  approved): Q settled that rule in P.6.
- **Trips are numbered by where they start, or the line they can't reach** (1.1), not one by one: 114
  failing trips are 5 items.
- **PLAN.md 1.3 and 1.4 may need splitting** (1.1): the failures have at least five separate causes. Decide
  after 1.2, as PLAN.md says. → Split in 1.2.
- **1.3 and 1.4 rewritten, 1.5 and 1.6 added** (1.2, in the plan Q approved), one per cause; 4.1 now waits for
  all four.
- **HB, C5 and C6 get their links named, not a looser limit** (1.2, Q: "can we just *also* call it hb?"). Then
  plain `via A B` at HB is refused, and it's `A HB B`. Q accepted that; keeping both would need the map
  format to change.
- **Look-ahead: a narrower rule, or back to Q** (1.2). 100 m clears the 11 but breaks trips to T1's NA.
- **Quebec: the way through is `Q Q1 Q2` or `Q Q2 Q1`** (1.2, Q: enough). It uses the nearest stand lane; with
  a plane parked there, no other can be picked.
- **Accepted trips hold for every configuration** (1.2): matched by place, so `line31L-Z` and the C5, U2311 and
  U3 exits need no new verdict in Phase 3.
- **1.3's rule is narrower than PLAN.md's** (1.3; in the plan Q approved). A flat 120° lets the pilot onto the
  branch built for the other way, so SA to B would ask which way and T8's S would go 122 m further. Instead, a
  turn of 90–120° after a fork is taken only where no branch turns that side at 90° or less.
- **#48 may not clear in 1.5** (1.3; Q approved the cost). Only `via SA B hs R` still asks. If 1.5 can't settle
  it, it goes back to Q.
- **The 31s and 4s smoke takeoffs changed** (1.3; in the plan Q approved), from the new routes out of VA.
- **Existing tests changed, as the plan named** (1.3): the bot's route out of T7's VA, and Q1 onto Q as the one
  fork where two ways share a pick (both go the same way along Q).
- **Left for later** (1.3): the flow rules' exception for T7's VA (`kjfk-flows.ts`) is now unused and could be
  removed, with the two tests that know of it (`flows.test.ts`, `routes.test.ts`).
- **1.4 changed the router too** (1.4; in the plan Q approved). With the names alone, `C6 R:C` was refused: C6
  forks 300 m before C, and C north-west is straight ahead from the fork. A side that no branch turns from the
  fork may now be said of a way straight ahead from it, by the turn at the branch's end.
- **The soak's bound on tower now leaves out waits for a release** (1.4; Q, 2026-12-16: yes, as part of 1.4).
  Seed 6 failed the first soak: ANA6018 was called jammed 1.3 s after its release window opened, 20 minutes
  after tower took it. The check-in bound has left such waits out since 3B.7. A real jam is still caught.
- **`kjfk.test.ts`'s unnamed fillet is now B to F** (1.4; in the plan Q approved): its example was the HB link.
- **Naming C5 changes little in play** (1.4): `V C5 B` and `V L:B` worked before, and plain `V B` toward WW still
  goes 7.2 km round. #55 cleared because the audit counts that turn as C5's.
- **The soak on Fly.io is noted under 4.1** (Q, 2026-12-16).
- **At a split, the pilot stops at the split** (1.5; in the plan Q approved). PLAN.md says "takes the shorter".
  It does, but where the branches end at different places (U, SA, TT, Q3, U3) that alone left it committed to one
  of them: after `B U hs A`, `A A1` went 6.7 km round.
- **#48 accepted** (1.5; in the plan Q approved): `SA hs B`, then `R:B hs R`.
- **Left for later** (1.5): from a split, the next clearance has to name the taxiway it's on (`U L:A`). Without
  it, U's `L:A` turns 167°, and SA and TT ask which way. The fix tried broke 40 working phrases at DB
  (`investigations/junction-audit.md`).
- **The longer look is 200 m, and only a second try** (1.6; in the plan Q approved). It's taken only where the
  60 m look is refused or goes at least 3 times too far. PLAN.md's trial was 100 m; 200 m also clears #59, which
  Q had accepted in 1.2. #37 keeps one of its two approaches and #67 one of its four trips.
- **`B R:G` is still refused** (1.6): PLAN.md expected that test in `route-kjfk.test.ts` to change, but G doesn't
  lead to T7 from there either way.
- **Existing tests changed, as the plan named** (1.6): in `route-audit.test.ts`, B to G now works from further
  back, and the test of missing verdicts uses #12 in place of #14.
- **More than PLAN.md's candidates** (2.1, Q): 4L's unnamed exit at 2,637 m; for 22R, FB, C and the far sides of E
  and FB; PD and PC for 13R; and for 31L past the crossing all three of K, KD and KE, not one line. So 3.2's and
  3.6's "intersection line" is three lines.
- **Accepted by Q** (2.1): every 22R departure crosses 13L/31R; a plane waiting at KD or KE blocks B; K4, K2 and K1
  off 22R, and 13L's unnamed exit, are last choices.
- **2.3 gained a router rule** (2.1, Q): a line on the last taxiway named comes first. Until then 22R's lines must be
  listed with C and FB before E.
- **Only takeoffs that start past the crossing are exempt** (2.2; in the plan Q approved), not any two paths that
  miss each other there: that would let a 4L takeoff line up as soon as a 31L departure had rolled through, and
  change the 4s.
- **A short wait is left** (2.2; in the plan Q approved): while a 4L/22R plane's body is on the crossing, 31L counts
  as occupied, about 2 s per departure in busy traffic.
- **`tower-safety.test.ts`'s conflict check has a new exception** (2.2; in the plan Q approved), for such a takeoff
  and traffic on the crossing behind it. The two older scenarios pass without it.
- **`src/sim/test/kjfk-past-crossing.ts` holds K's line and two 4L exits in memory** (2.2). Once 3.2 and 3.5 add them
  to the airport data, it can use those.
- **The filter is in `indexAirport`,** not in each reader PLAN.md names (2.3; in the plan Q approved). Pass
  `withConfiguration` the loaded airport, never an indexed one's, which has lost the other lines.
- **A refusal names the lines in use only where a configuration lists them** (2.3; in the plan Q approved). So when
  3.2 gives the 31s and 4s their lists, refused `taxi 31L` calls there will end "(31L's departure lines in use: Z,
  JA, JB)". No route changes.
- **3.2 has to give the 31s and 4s a list of their own 31L lines** (2.3; noted in PLAN.md): with no list, they'd use
  K, KD and KE too.
- **22L-22R's peak is 26 arrivals and 20 departures** (3.1; in the plan Q approved), not sized against 22R alone:
  metering's 5 out per departing end gives about 20 takeoffs an hour, and three in four arrivals turn round. Letting 8
  out here is a setting to add if Q wants it after playing.
- **3.1 fixed two things the plan didn't list** (in the plan Q approved): stops at an unused runway's line (needed so
  the 31s and 4s stay as they are), and a pre-existing spare crossing clearance (found in sizing; 4.1 would fail on it).
  The first also turns the 4s' stops at 31R's line, and the 31s' at 4L's, into hold shorts.
- **The repeated-cross test is in `sim.test.ts`** (3.1), beside the other crossing tests; the plan said `apply.test.ts`,
  which doesn't exist. It checks no clearance is left over, not a later taxi.
- **The smoke run is 9 runs** (3.1): the 31s and 4s, plus the configuration being built, per PLAN.md. 3.2 swaps
  22L-22R's for its own, unless 4.1 has settled otherwise.
- **22R interleaves in the 22s** (3.2; in the plan Q approved): arrivals first was sized too and gave no more
  takeoffs and more stuck planes.
- **The 22s' peak is 15 + 15 and 30 with smoke seed 3 a known failure** (3.2; Q): sized where departures keep up, not
  lowered to 12 + 12 and 24 to pass the seeds. `soak()` takes known faults; seed 3 must end on exactly its collision
  (and the short run it causes), so a change shows. When 3A.23 is fixed it fails, and the known fault goes.
- **The K/B/J triangle is avoided by the bot, not fixed in the sim** (3.2; Q): the player's to manage in play.
  3.6 (`4s-31L`) brings 4L's arrivals up J beside K's line too.
- **The T8 trace went to `investigations/3a20-kjfk-collisions.md`**, not Phase 3's PLAN.md, which has Q's uncommitted
  edits.
- **An approach hold names its end (`approachEnd`)** (3.3; in the plan Q approved): required, so a hold without one
  fails validation instead of binding by its runway as before.
- **The 13s' peak is Q's 32 / 25** (3.3; Q): all three seeds clean there; at 26 / 20 seed 2 collided at N/Q, logged in
  `investigations/3a20-kjfk-collisions.md` for 4.1.
- **`taxi 13R` reaches 13R's lines in configurations that don't use it** (3.3; Q): the plan predicted no phrase change
  for the 31s and 4s, wrongly. It's how 22R and 4L already behave there. Refusing a runway not in use would be its own
  task.
- **The 22s' smoke left the routine set** (3.3): `vitest.smoke.config.ts` runs the configuration being built. Its
  files stay, seed 3 still expecting its collision.
- **13L-22L's peak is 20 + 12 and 25, not ~60** (3.4; Q, 2026-12-17): sized within today's metering, as the 13s were.
  A per-configuration metering limit (3.1 measured 8 out) is still the way to more, if Q wants it after playing.
- **ATIS's wind is centred between the landing runways** (3.4; Q, 2026-12-17), not on the first one's heading. KJFK's
  other five read as before; TEST's west (27 and 36) moved from 250-300° to 300-350°. Flavour only.
- **Sizing used the soak's settings** (3.4): the plan's command left out `--releases 0.4 --traffic-manager peak`, so the
  first three sweeps played a lighter game (45-48 takeoffs, not 41-43). Rerun with them, 20 + 12 still came out best, and
  its sweep matches its smoke seed for seed. Size with those flags from here on.
- **The 13s' smoke left the routine set** (3.4), as the 22s' did at 3.3.
- **4s-4L's peak is 28 / 22, stepped down from 32 / 25** (3.5; in the plan Q approved): no way of sizing was clean at 32 /
  25. 4L, landing and departing, takes off 16-22 an hour, less than a departures-only runway.
- **4L interleaves in 4s-4L** (3.5; in the plan Q approved): arrivals first was clean too at 28 / 22, with fewer takeoffs.
- **The session test asks for a crossing** (3.5): the plan expected a plain taxi, but K's way to `line4L` crosses 13R/31L,
  which still asks when not in use. The test requests it and says "cross 31L".
- **The 13L-22L smoke left the routine set** (3.5).
- **4s-31L departs 31L from a new K4 line, KD and KE, not K** (3.6, Q): every 4L departure crosses 31L at K and runs
  south on K, through the front of K's line. `line31L-K4` crosses at K, queues on K4 and lines up from KE's south side
  (h5969626555), about 330 m. It comes first in the data, so the test bot aims at it (routes.ts `goalOf` takes an end's
  first line in data order, as 3.1 noted; in 3.6 I told Q otherwise, wrongly, and corrected it).
- **The bot overflows from K4's line to KD, then KE** (3.6, Q): by length, nose to tail. It doesn't fix the lock-ups:
  they're crossings into 4L's line and past the K4 line's back, not an over-full K4 line.
- **3.6 committed partial, its smoke out of the routine set** (crossings task 1, Q, 2026-12-18): so the crossing work
  can reproduce on 4s-31L. `npm run test:smoke` runs 4s-4L's seeds again until 3.6 resumes. 4s-31L's smoke files stay,
  but vitest won't run them by name while the smoke config leaves them out; the repro is `soak-sweep` with the smoke's
  releases and traffic manager (`docs/plans/crossings/PLAN.md`, Gotchas).
- **4s-31L's peak stays at the placeholder, 24 + 12 and 30, 4L interleaved** (3.6; by the rule in the plan Q approved):
  the only setting clean on all three seeds, and it beat arrivals first by one takeoff. The plan expected
  `kjfk.test.ts`'s peak to change; with no data change it didn't, and no existing test changed.
- **The planned identity check for the 31s and 4s was skipped** (3.6): `data/` has no diff from HEAD and no code changed,
  so there was nothing to compare.
- **The 4s-4L smoke left the routine set** (3.6), and 4s-31L's came back.
- **The wind groups come from the runways, not the data** (3.7; in the plan Q approved). The heading is ATIS's
  (`windHeadingOf`, `atis.ts`: the mean of the landing ends), named on an 8-point compass, so a configuration's group and
  its ATIS wind agree and the airport format is unchanged. 13L-22L (175°) is "south", alone, not with the 13s; Q's table
  says S–SE. Quadrants would put it with the 13s but call TEST's 18 "south-west".
- **The setup screen no longer scrolls to Start when it opens** (3.7; Q, 2026-12-18: "add the focus fix too"). The card is
  1,247 px tall at 1280×800, and `start.focus()` opened it 448 px down, with the configurations out of view. Start is still
  focused, now with `preventScroll`, so Enter still starts.
- **4.1 ran on the laptop, not Fly.io** (4.1; Q, 2026-12-19): 97 min for the 80 sessions.
- **4.1's zaps are grouped, not read one by one** (4.1; Q): review-fixes 3.2 changes the soak's traffic, and its 3.4 reads them then.
- **`simFaults` and `SOAK_MINUTES` moved from `soak.ts` to `run.ts`** (4.1; not in the plan Q approved): imported from `soak.ts`, they
  brought its vitest types into the tools' typecheck. `soak.ts` re-exports them, and `soak.test.ts` is unchanged.
- **The soak doesn't see a stand-off** (4.1): it passes a seed that has one unless an aircraft is zapped. 4.1a adds a report of it.
- **Logged from 4.1, not scheduled** (Q): the 4s-31L collisions, beside Phase 3's 3A.22 and 3A.23; the 22s' long-held 31L crossings,
  to watch for in 4.2; the ramp lock at T8's S. They're in the investigation file, not Phase 3's PLAN.md, which has Q's uncommitted edits.
- **`soak()`'s `known` faults have no user now** (4.1): 22s seed 3 was the only one. Left in place.
- **4.1a's rule isn't PLAN's** ("the one let go first keeps going"; Q approved the plan, 2026-12-19): that locked 2 of 13 saved stand-offs for real, because the one
  that starts can't always get past. It also covers a one-sided form 4.1 hadn't found, where only one is in the way.
- **A stand-off fails the seed** (4.1a, in the approved plan): it's the sim's bug, never the bot's. `run.test.ts`'s list of bounds gained `standOffS`; its expectation is unchanged.
- **The 22s' seed 1 now ends on a collision** at 143.7 min (4.1a): 4.1's finding 1, logged and out of scope. Its smoke run (120 min) stops before it, so stays clean.
- **No investigation file for 4.2's playtest,** though PLAN asks for one (Q, 2026-12-20): Q's notes aren't about the configurations, and Q is handling them separately.
- **Logged and still open when the plan closed** (`investigations/runway-configs-soak.md`): the collisions at K/B/J (22s, 4s-31L) and at F, Y and FA (4s-31L); the 22s'
  31L crossings held over 10 min; a ramp pushback and an arrival holding each other at T8's S. None is scheduled.

## Next Up

- None: the plan is complete.
