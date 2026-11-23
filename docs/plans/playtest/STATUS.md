# STATUS

_Last updated: 2026-11-23 (wave 1 done: P.2, P.5, P.8, P.9, P.10, P.11, P.12; P.3 next)_

## Snapshot

8 of 13 tasks done: P.1, P.2, P.5, P.8, P.9, P.10, P.11 and P.12.
- **Wave 1** ran in parallel subagents (Q's ask) and merged into main (5af641d).
- After all the merges:
  - `npm test` **808 of 808** on a quiet machine
  - the soak 10 of 10
  - paid checks and Chrome checks passed
  - spend $0.070 in all
- Left: P.3 (cards) and P.4 (path and occupied segments), both unblocked now; P.6 (junctions,
  unblocked); P.7 (needs P.3); P.13 (Q's playtest).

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
- **Wave 1, checks after all five merges** (main at 5af641d), verified by me:
  - `npm run typecheck` exit 0
  - **`npm test` 808 of 808** (98 files, 74 s), run with no other vitest process running
  - **`npm run test:soak` 10 of 10, exit 0** (662 s)
  - The agents' `npm test` timeouts (7 at most) didn't recur: see Deviations.
- [x] P.5 — The first taxi knows where the aircraft is — done 2026-11-23 (agent C, 0befa48;
  merge 69ba667) — verified:
  - **The fix:** `resolveVia` takes `current` from the ramp handoff's single named stub
    (`rampStubName`) when the aircraft arrived on a ramp lane.
  - **The sweep** (`route-kjfk.test.ts`): 46 cases, 12 departure handoffs × their lanes × 31L and
    31R, built from the bot's routes. "With the stub" and "without the stub" give the same path
    or the same refusal.
    - Red first: 25 of 46 differed, e.g. "taxiway A can't be reached from VV south-west of A",
      "taxiways OUTER and Z don't meet".
    - After: 42 match, and 4 differ, asserted exactly (Deviations).
  - **The F refusal** names F, never OUTER/HEAVY/INNER. Red first: "taxiways OUTER and FA don't
    meet".
  - `route.test.ts`'s lane/stub "7" test passes unedited.
  - The soak, after merge: above.
- [x] P.9 — Route names checked against the airport — done 2026-11-23 (agent D, 8a6210b;
  merge 8f8a88b) — verified:
  - **The code:** `src/voice/route-names.ts`. `readTerse(text, onFrequency, airport?)` checks
    taxi and correction `via` names; `transmit.ts` and voice-regression pass the airport.
  - **Tests:**
    - `BJ` → `B J` (red first: `…via L:BJ Z`)
    - `CC1` → `C C1`, also in a correction
    - an invented name, `QQ` / `ZX9`, is refused. Red first: `QQ` was split into `Q Q` until
      parts had to differ.
    - `EEE`, which splits two ways, is refused
  - **The paid regression** (me, main checkout, 2.14 committed): `npm run voice-regression --
    --audio spikes/voice-loop/test-set/audio --variant terse`: **29 of 33 exact** (bar: 29),
    31 of 33 valid, **$0.0361**.
- [x] P.10 — A transmission naming no flight gets "station calling Ground" — done 2026-11-23
  (agent D, 919068f; merge 8f8a88b) — verified:
  - **The rule:** in the terse prompt and its checklist; a bare `?` is not understood with a null
    callsign. `? say-again` is unchanged.
  - **Tests:** `prompt.test.ts` (red first: the rule was missing, KJFK and TEST) and
    `answer.test.ts` (bare `?`; red first on its reason).
  - **The paid check** (me): `npm run interp-check -- --variant terse --transcripts
    tools/interp-check/no-callsign.txt`. **5 of 5 answered `?`**, each read as "not understood,
    no pilot named", **$0.0006**. So no reader check is needed.
- [x] P.2 — Shift+click selects several aircraft, each in its own colour — done 2026-11-23
  (agent A, 4bc6154, committed by me with Q's OK; merge 43e398f) — verified:
  - **Tests:** `selection.test.ts` 9 of 9.
  - **In Chrome** (me, KJFK seed 5, paused, real pointer events on the data blocks; colours read
    from the canvas):
    - plain click SAS812, then Shift+click JAL1948 and WJA3571: white, orange `#ff9f1c`, violet
      frames, and the console reads `WJA3571`
    - Shift+click WJA3571 drops it, and the console moves to JAL1948
    - a plain click on JAL1948 leaves only it, still orange
    - a click on empty map clears all; Esc clears all
  - Screenshot shown to Q.
- [x] P.8 — Start at the first call — done 2026-11-23 (agent B, b4bffda; merge fbd652e) —
  verified:
  - **Test:** `session.test.ts`, KJFK seeds 1–10: the opening tick is the first call's tick; the
    radio got exactly that one event. Red first: `seed 1: expected +0 to be 2385`. Also the same
    tick twice for one seed, and a loud throw with no call.
  - **In Chrome** (me): seed 5 opened with `4:12 SAS812 taxiing on NA` as the first log line;
    3.2 s after load the clock read 4:15.
  - `docs/phase1-manual-test.md` rewritten for the new start. `manual-test.test.ts` unchanged
    and green.
- [x] P.11 — "lima" for "left" — done 2026-11-23 (agent F's search; no code):
  - **The counts** (`investigations/2.10-voice-play.md`, "P.11: lima for left, counted"):
    - before 2.14: 9 of about 20 runway "left"s heard "lima", all right after a runway number
      ("thirty one lima")
    - 0 of 10 turn "left on"s were misheard
    - after 2.14: 0 of 15
  - **Q's decision: nothing yet.** Q: "i spent a while saying 'thirty one lima' before i
    realized i was supposed to be saying 'left'": theory 1's cause d, the phrasing.
- [x] P.12 — Tower's crossing answers are text only; tower's voice becomes a pilot's — done
  2026-11-23 (agent E, aa71d7a; merge 5af641d) — verified:
  - **Tests:**
    - each of the four crossing events: no radio line, no speak request, and the same log text.
      Red first: each aired a `speaker: "tower"` line in Daniel's voice.
    - a pilot call after one still airs. Red first: 8 lines, not 4.
    - Daniel is assignable to a pilot. Red via a temporary re-filter, reverted.
    - a legacy `'tower'` session-log row still parses
  - **In Chrome with the voice server** (me, KJFK seed 5): ANA7953 holding short of 31R at W,
    selected, T. The log has `7:27 TWR: ANA7953 cross 31R at W approved`.
    - The session log (`voice-logs/session-2026-11-23T18-27-06.864Z.jsonl`) has 9 line rows,
      all speaker `pilot`; none for the approval.
    - Daniel voiced ANA7953.
    - $0.0312 for the run, plus $0.0019 for the server's warm-up.
  - `grep -rn "TOWER_VOICE\|'tower'"` leaves only:
    - the legacy session-log speaker
    - the facility or controller `'tower'` (handoffs)
    - the event log's `LogKind`
    - none of them a radio speaker
  - BACKLOG's "splice tower's crossing approvals" is marked superseded.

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
- **Wave 1: run as parallel subagents** (Q 2026-11-23: "whatever tasks can be parallelized into
  subagents"), not iterate-plan's one task a cycle.
  - One approved plan covered all of them.
  - Five worktree agents (P.9 and P.10 in one, since they share files) and one search agent.
  - I did the merges, the paid checks and the Chrome checks myself, in the main checkout.
- **Wave 1: the agents' test timeouts were load.**
  - A, B, C and D each saw 1–7 `Test timed out` failures in heavy sim and soak tests they never
    touched (`ramp-safety`, `tower-capacity`, `tower-safety`, `bot`, `scoring-path`). Up to 20
    vitest processes were running at once.
  - Q okayed committing P.2 and checking at merge. After all the merges, with no other vitest
    process running, `npm test` was 808 of 808.
  - **Lesson:** a wave's agents shouldn't each run the full suite at the same time.
- **Wave 1: I ran each merge's typecheck, then one full suite at the end, not a full suite per
  merge as planned.** E was still running its tests, and per-merge suites would have recreated
  the load.
- **P.2:**
  - The palette is white, orange, violet, aqua, tan. Aqua is the closest to the role blue and
    green: Q to judge in play.
  - With all five colours in use, a new selection takes the colour given out longest ago.
  - A plain click on an already selected aircraft keeps its colour.
  - When an aircraft leaves, the console isn't re-prefilled, so a half-typed line isn't
    overwritten.
  - 4 of the 9 tests weren't red first.
- **P.5:**
  - **4 sweep cases still differ, asserted exactly:** G to 31L, and F's three lanes to 31R. There
    the stub itself crosses 4L/22R, so without naming the stub the route names no crossing, and
    `leadOut` refuses, as it does anywhere on the field.
    - Q (2026-11-23): keep it; the stub must be named there.
    - G's refusal wording ("G doesn't reach Z in the direction of travel") doesn't say it's a
      runway crossing. That's for P.6.
  - **NA falls back to the old rule.** Two names meet at its node (NA, N), so "via B" still needs
    N. Q: fix it in P.6, by the taxiway the lane leads into.
  - Untested behaviour change: "via VV:left A" from VV now says "already on taxiway VV, so it
    can't turn left onto it".
- **P.8:**
  - The opening log lines come back as `Session.openingLines`: the session keeps no list of log
    lines (`session.log` is the held-state only).
  - At seed 5 the session opens at 4:12 on `SAS812 taxiing on NA`.
  - 2 of the 3 tests weren't red first.
- **P.9:**
  - The module is `route-names.ts`; `names.ts` was taken, by the radio's names.
  - Only route items are checked: not hold-short targets, crossing places or destinations.
  - The JSON reader is unchanged.
  - Two of Fact 3's cases are out: `U1 R:U1` (a name said twice, refused by the sim) and `NB` (a
    real ramp lane).
  - **The regression set uses two invented names**, KC (line 21) and KK (line 22), both marked
    **[?]** in its `script.md`.
    - The name check now refuses them, as the sim would have, so those lines can't score while
      it's on. 29 of 33 holds anyway.
    - Line 22 was also misheard ("sit tight" → "zip tie" → `ZT`).
    - The fixture's expected answers need real KJFK names: for Q.
- **P.12:**
  - E edited these existing tests, all pinning tower's voice:
    - `lines.test.ts`: the tower rows, now in the silent list; the callback test deleted
    - `voice-assign.test.ts`: the tower assertions; the "free voice" test's second half rewritten
      to be pool-agnostic (Q's OK)
    - `voice.test.ts`: four `TOWER_VOICE` assertions removed; "T is the player asking tower" now
      expects nothing more on air
  - `NEARBY_COUNT` is 4 → 5, pool minus one (Q's OK).
  - `LineRow.speaker` is typed `Speaker | 'tower'`, for old logs.
- **Seen in P.12's Chrome run, not from this wave:** ANA7953's "clear of 31R at D" was cut when
  the readback of my taxi preempted it, then re-aired whole (clip 5, `cut` set, then again). That
  looks like 2.4's readbacks-first rule. Not investigated.
- **Chrome checks run on `npm run dev` at port 5173:** the voice server only accepts that origin
  (`DEV_ORIGINS`, `src/server/server.ts:17`). My first run on 5199 couldn't connect.

## Next Up

- P.3 — A panel card for each selected aircraft (P.1 and P.2 are done). P.4 and P.6 are
  unblocked too, and can run beside it.
