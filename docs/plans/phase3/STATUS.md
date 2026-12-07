# STATUS

_Last updated: 2026-12-06 (3A.5 done; 3A.6 next)_

## Snapshot

5 of 27 tasks done: 3A.1–3A.5.
- 3A.5 is done: "End session" (two clicks) stops the session for good and shows the report over
  the map: how it ended, time played, departures, arrivals at gate and both (total, average an
  hour, 15-minute peak an hour), unauthorized crossings; New session or Close. A collision or
  gridlock shows the same report in place of the old banner. Averages count from the opening
  (Q); the live counters show unauthorized crossings.
- `npm test` 993 of 993; typecheck exit 0. No soak: the sim's score default is unchanged.
- Next: 3A.6, strips and the status bar. (3A.10 any time before 3A.9.)

## Completed

- [x] 3A.5 — End of session and the report — done 2026-12-06 (me, inline on main; uncommitted) —
  verified:
  - **The code:**
    - `src/sim/score.ts` `scoreView(score, nowTick, fromTick = 0)` and `getScore(sim, fromTick?)`:
      averages over the time since `fromTick`; the default as before.
    - `src/web/game/session.ts`: `openedTick` (the first call, or 0), `endByPlayer` (stops the
      session for good: `advance` steps nothing after, whatever the controls say),
      `sessionOutcome` (player, or collision or gridlock with the banner's text).
    - `counters.ts`: `Counters.opened(tick)` (createSession calls it): averages from the opening;
      `unauthorizedCrossings` and its row.
    - New `src/web/game/report.ts`: `reportFrom` (pure) and `sessionReport(session)`; rows a count
      with its rates, or a single value, for later tasks to append to.
    - `ui.ts`: "End session", armed by the first click for 3 s ("Really end? (click again)");
      `setEnded` disables pause, speed and End. `main.ts`: the report card on either end (it
      replaces the collision/gridlock banner and its CSS), a log line for the player's end, and
      the report row to the session log (`GameVoice.logRow`). `index.html`: the card's CSS.
    - `src/voice/session-log.ts`: a `report` browser row, parsed field by field.
  - **Tests** (each red first): `score.test.ts` 1, `counters.test.ts` 1, `session.test.ts` 3
    (opened tick; the player's end stops the clock and says so; a collision's outcome carries the
    banner text), `report.test.ts` 2, `session-log.test.ts` 1; `manual-test.test.ts` now ends as
    the player and checks the report (departures 1, arrivals 1, total 2, unauthorized 0).
  - **Existing tests changed:** `counters.test.ts`'s two row tests gain the unauthorized row (in
    the approved plan); `counters-score.test.ts`'s three value tests gain
    `unauthorizedCrossings: 0` and the sixth row value. Not named in the plan: the same change,
    a sibling file; the diffs were only the new field (checked before editing).
  - **Checks:** typecheck exit 0; **`npm test` 993 of 993** (run alone).
  - **In the browser** (dev, no voice server; Chrome DevTools): KJFK seed 5 at 4× for 15 s; End →
    "Really end? (click again)"; End again → "Session over", disabled; the clock held at 5:19 two
    seconds apart; the card: "Session over at 5:19 / You ended it.", Played 1:06 (from the 4:13
    opening), departures, arrivals and total 0, unauthorized 0; the log's last line "5:19 Session
    over at 5:19: you ended it."; New session → `?airport=KJFK`, the setup screen. The card was
    then made nearly opaque (the map showed through the numbers in the screenshot).

- [x] 3A.4 — Setup screen — done 2026-12-06 (me, inline on main, 300e835) — verified:
  - **The code:**
    - `src/airport/graph.ts`: `configurationIdOf(airport)`, the one place the configuration is
      picked (replacing 7 copies in session.ts, traffic.ts, main.ts, voice/context.ts,
      voice/names.ts), and `withConfiguration(airport, id)`, a copy using the chosen one.
    - `src/web/game/params.ts`: `ERROR_RATES` (off, low, medium, high; default low),
      `parseSetupParams` (`?seed=`, `?level=`, `?config=`, `?errors=`; `skip` when the URL has a
      seed), `setupSearch`.
    - New `src/web/game/setup.ts`: `setupChoices` (pure) and `showSetup` (the card); CSS in
      `index.html`.
    - `session.ts`: `errors` kept on the session (no effect until 3C.2); and a session with no
      live traffic opens at 0:00 even with `startAtFirstCall` (below).
    - `main.ts`: reads the setup, shows the screen when the URL has no seed, writes the choice
      with `history.replaceState`, plays the configured airport; a session that can't start shows
      the error page.
  - **Tests** (each red first): `graph.test.ts` 2, `params.test.ts` 4, `setup.test.ts` 2,
    `session.test.ts` 2 (TEST's east: no traffic, said so, the tower in east so 27 takes no
    arrivals, the error rate kept; KLGA and TEST-east open at 0:00 with `startAtFirstCall`).
  - **Existing test changed** (Q: "change the test that way"): `session.test.ts`'s P.8 test
    "throws, naming the seed, when no call comes within 30 sim minutes" reached the limit through
    KLGA, which now opens at 0:00; it reaches it through TEST with live traffic and no terminals,
    same assertion.
  - **Checks:** typecheck exit 0; **`npm test` 985 of 985** (run alone); `grep -rn
    "defaultConfiguration ??" src/web src/voice`: none (the helper is in `src/airport/`).
  - **In the browser** (dev, no voice server, nothing paid; Chrome DevTools): `?airport=KJFK` shows
    the card (defaults moderate, low, seed 1; light 10 arrivals and 10.3 departures an hour …
    peak 40 and 41); busy and seed 7, Start → URL `?airport=KJFK&seed=7&level=busy&config=31s&errors=low`,
    the session opens at `3:38 AIC9202 taxiing on KF`; reload → no card, the same opening line;
    `?airport=KJFK&seed=5` → no card, `4:12 SAS812 taxiing on NA` (the manual test doc's);
    `?airport=TEST&seed=1&config=east` and `?airport=KLGA&seed=1` → the map, "No live traffic …"
    at 0:00 (both were blank pages before the fix below).

- [x] 3A.3 — Traffic levels in airport data — done 2026-12-06 (me, inline on main, 0a2ab2e)
  — verified:
  - **The code:**
    - `RunwayConfiguration.peakTraffic` (`src/airport/types.ts`), read by the loader (a new
      `numRecord` field reader in `load.ts`) and checked by the validator
      (`configuration-peak-traffic-invalid`: a rate for each arrival end and no other, all > 0).
    - Data: KJFK's 31s `{31L: 15, 31R: 25}`, 41 departures (the soak's old `PEAK`; cited in
      `docs/airports/KJFK-notes.md`); TEST's west `{27: 8, 36: 8}`, 24. KLGA none (map only).
    - `src/web/game/traffic.ts`: `TRAFFIC_LEVELS` (¼ ½ ¾ 1), `DEFAULT_LEVEL` moderate,
      `peakTrafficOf`, `levelRates`, and `levelTraffic`: the soak's traffic code moved here
      unchanged, with departure streams at `max(0, departures − turnaroundShare × arrivals)`.
      `TRAFFIC_RATES` is gone. The session plays `levelTraffic` at its level with
      `TURNAROUND_DEPART_SHARE`; the soak is `levelTraffic` with 0.
    - `src/web/soak/traffic.ts`: `PEAK` gone; `peakRates(airport)` reads the data. Its callers
      (`soak.ts`, `tools/soak-sweep.ts`, and four tests) use it.
    - `src/web/map/airports.ts`: `AIRPORT_IDS` is the base files in `data/airports/`
      (`airportIdsOf`), sorted: KJFK, KLGA, TEST.
    - Deleted `src/web/map/demo.ts` and its test (only its test imported it).
  - **The soak's traffic is unchanged:** `stateHash` of `runSession` at KJFK, 10 min, before the
    change and after: peak seed 1 `fcf83607`, peak seed 2 `03fd6b03`, 0.75 seed 3 (zapping)
    `4af583cd`, all identical. And a test: `levelTraffic` with no turnarounds gives exactly
    `soakTraffic`'s flights.
  - **Tests** (each red first): validation 1; levels 5 (`traffic.test.ts`: the fractions; the
    peak from data, KLGA none; peak with 80% turnarounds: arrivals 15/25, streams 9 an hour,
    shares equal the soak's; moderate: 7.5/12.5, streams 4.5; no turnarounds equals the soak);
    `airportIdsOf` 2.
  - **Existing tests changed** (in the approved plan, or with Q's OK when they failed):
    - `validate.test.ts`, the unknown-end case: its patch also sets a peak for 31L, so only the
      unknown end is wrong (Q: "make the fixture change").
    - `traffic.test.ts`: the `TRAFFIC_RATES` keys test removed (the data test covers it).
    - `session-turnaround.test.ts`: `trafficFor` with zero rates (turnaround numbers don't depend
      on rates). `session.test.ts`: KLGA's line is now "…Its data gives configuration 22-13 no
      peak traffic."
    - **The Phase 1 manual test** (`manual-test.test.ts` and `docs/phase1-manual-test.md`;
      Q: "re-derive the manual test"): seed 5's departure is unchanged (WJA3571); its arrival
      on 31R at D is now JBU7953 for T5 (was ANA7953 for T7; same number, same landing at
      4:53). New route `taxi ramp T5 via W L:B R:DA L:A R:F`, still crossing 31R at W, in at F:
      by A4, ramp's way to its gate is behind JBU6330 (a T5 departure the script leaves
      waiting), and it never parked. Steps reordered by when their cues come; times 5:31 … 11:11.
    - `say-route.test.ts`'s random-walk test: a `60_000` timeout (6.5 s under the full suite;
      Q: "fix the timeout").
  - **Checks:** typecheck exit 0; **`npm test` 975 of 975** (run alone); **`npm run test:soak`
    10 of 10**, exit 0, 656 s; `grep -rn KJFK src/web --include=*.ts` outside tests and the soak:
    two comments only.

- [x] 3A.2 — Draw routes with the mouse — done 2026-12-06 (me, inline on main, 4d314d3) —
  verified:
  - **The code:**
    - `src/sim/sim.ts` `routeStartOf(sim, callsign)`: apply.ts's own `routeStartOf`, exported (no
      behaviour change).
    - New `src/web/game/route-draw.ts` (pure): `nearestNode`, `startDraft`, `extendTo` (shortest
      way on open taxiways, no reversing, no reused edge, no unnamed run back onto the taxiway it
      left), `undo`, `toggleMarkAt` (crossing at a runway hold line, else hold-short), `trimTo`
      (from where the aircraft is now), `sendText` (→ `sayRoute` → `toTerse`), `draftShape`.
    - `hotkeys.ts`: H hold, C continue, M monitor (tower for a departure, ramp for an arrival);
      while drawing, Enter sends, Esc drops, Backspace undoes a leg.
    - `map-view.ts`: clicks carry the world point and Option; right-click calls `onSecondary`
      (the browser menu only kept away while drawing); `setDraft`. `draw.ts`: the draft layer
      (solid line in the selection color, outlined hold-short bars, crossing rings, a red cross
      where it can't be said). `main.ts` wires it; `ui.ts`'s hint line lists the keys.
  - **Tests** (each red first): `routeStartOf` 2 (`sim.test.ts`); `route-draw.test.ts` 16 (snap,
    legs, undo, marks, trim, send through a TEST session with the taxi and crossing applied and no
    unable, the shape, and KJFK below); `hotkeys.test.ts` 2.
  - **Checks:** typecheck exit 0; **`npm test` 971 of 971** (run alone). No soak: the only sim
    change is an export.
  - **In the browser** (dev build, no voice server, nothing paid; driven through Chrome DevTools
    with synthetic pointer events at nodes' screen points, the map fitted): KJFK seed 5, paused at
    4:17. SAS812 selected by click; four clicks along the bot's route (N, A, J, Z to 31L);
    Option-clicks for a hold-short before J and the 4L/22R crossing; Enter → log
    `› SAS812 taxi 31L via N A J Z hs J, cross 4L at J`, the card shows both, and the dashed path
    ahead lies on the drawn line; M → `› SAS812 monitor tower`; a new draft dropped by Esc, the
    aircraft still selected. **First try refused** (below, "a leg stays on its taxiway"); fixed
    test first, then sent. **Not tried in the browser:** right-click send, Backspace, H, C (unit
    tested; same wiring as Enter and M).

- [x] 3A.1 — Drawn routes become terse commands — done 2026-12-06 (me, inline on main, 8131611) —
  verified:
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

- **3A.2** (2026-12-06):
  - **A leg stays on its taxiway** (found in the browser; Q: "fix the leg search and the
    hold-short bar"): the shortest way along A from N cut an unnamed fillet and came back onto A
    (`N N A · A …`). No clearance can say that (the resolver uses an unnamed connector only to
    turn onto a *different* taxiway), so `sayRoute` refused it. The leg search now never takes an
    unnamed run back onto the taxiway it left. Test: at KJFK, clicks at the bot's junctions from
    NA give exactly the bot's path, and it's sent (red before: `N N A · A …`).
  - **Hold-short bar outlined** (same message): white on its white line it vanished at full view;
    now outlined in the background color, 18×6 px, axis-aligned (not across the line): Q to judge.
  - **Drawing is for the primary selected aircraft,** and only on ground's frequency; otherwise a
    click is selection, as before. A click near no node deselects, as before.
  - **Observed, not changed: `hs <taxiway>` holds a whole edge early at KJFK.** `hs J` on SAS812's
    route holds at node 12, the A/KE junction, not at A/J (node 13): the resolver puts a taxiway
    hold-short at the node *before* the first node on that taxiway (route.ts:1210–1218). A typed
    `hs J` does the same; it predates Phase 3. A candidate task for Q.

- **3A.3** (2026-12-06):
  - **Q's picks** (this cycle's plan): levels light ¼, moderate ½, busy ¾, peak 1 of the data's
    peak; the game at moderate until 3A.4; and a level means the same traffic in the game as in
    the soak: the level's departures include the game's turnarounds (80% of arrivals), the
    streams make up the rest, and arrivals go to terminals by gate share (1.14's F1). Before, the
    game ran about 12 arrivals and 25 departures an hour at KJFK, terminals picked uniformly.
  - **`trafficFor` kept as it was; the soak's code moved beside it as `levelTraffic`.** PLAN and
    the approved plan said `trafficFor` itself would change. Keeping it as the base flight
    generator left its tests untouched and made the soak identical by construction.
  - **The airport list is the data folder** (the glob the app already loads airports by), not an
    index file as PLAN said: the folder already is one. The list's order is now alphabetical
    (KJFK, KLGA, TEST; was TEST, KJFK, KLGA): the legend's airport links follow it.
  - **For playtest A:** at moderate, departure streams are about 4.5 an hour at KJFK; the rest
    come as turnarounds, about an hour after their arrivals land, so a session's first hour has
    fewer departures than later.

- **Plan revision, 2026-12-06: 3A.10 added** (Q: "add 3A.10"). Warm start, gates seeded
  mid-turnaround, so a session's departures run at its level's rate from the start (at moderate,
  KJFK's streams alone are about 4.5 an hour until turnarounds come, 45 min to 2 h in). Before
  playtest A: 3A.9 now depends on it. Front-loading the streams instead was rejected (they'd take
  the gates the first hour's arrivals need, and step down at the switch).

- **3A.4** (2026-12-06):
  - **The session's airport carries the chosen configuration** (`withConfiguration`), so every
    reader follows it with no plumbing: the map's runways in use, the legend, the tower (its
    default is the airport's), traffic, voice. PLAN said the re-derivations would read the
    session's choice; they were 7, now one helper.
  - **The URL is the session** (in the approved plan): Start writes `seed`, `level`, `config`,
    `errors`; a URL with `seed=` starts without the screen. Pre-3A.4 links keep working.
  - **No live traffic opened a blank page since P.8** (found in the browser; Q: "fix it as part of
    3A.4"): `startAtFirstCall` ran to a first call that can't come and threw after 30 sim minutes;
    `main.ts` didn't catch it. KLGA had been blank since 2026-11-23, unnoticed; the setup screen
    now offers such configurations (TEST's east). Now it opens at 0:00 with its "no live traffic"
    line, and a session that fails to start shows the error page.
  - **Pilot mistakes are off, low, medium, high** (low the default, PRD §4.1), kept on the session
    and in the URL; 3C.2 gives them their rates.

- **3A.5** (2026-12-06):
  - **Q's picks** (this cycle's plan): averages count from when the session opened (its first
    call), for the report and the live counters, so the minutes nobody played don't pull them
    down; "End session" takes two clicks.
  - **The player's end is the web session's, not the sim's:** the sim's session state stays
    running (its ends are collision and gridlock, rules.ts); the web session stops advancing. A
    command typed after the end still applies to the frozen sim (nothing moves): left as is.
  - **The report replaces the collision/gridlock banner**, carrying its text; the banner's CSS
    went with it.

## Next Up

- **3A.6 — Flight strips and the status bar** (PLAN.md, Phase 3A). Depends on nothing. 3A.10 (warm
  start) can go any time before playtest A (3A.9).
