# STATUS

_Last updated: 2026-12-05 (P.13 done: Q accepts the playtest; the plan is complete)_

## Snapshot

**20 of 21 tasks done, and P.15 was replaced (by P.18 and P.19): the plan is complete.**
- **P.13 is done.** Q, 2026-12-05: "the playtest is complete, changes look good and should be
  accepted". Next is reconciling the drift report (`2026-11-21_DRIFT_REPORT.md`) with the PRD,
  then a Phase 3 plan.

Earlier snapshot, kept for the record:
- P.21 is done. A pilot's own call waits for quiet: 2.5 s after a readback or Q's mic (Q's turn,
  to correct), and 10 s after another pilot's call Q hasn't answered. Readbacks aren't held.
- P.20 is done. After a refused taxi, `neg via …` corrects that taxi, so its destination stands.
- `npm test` 904 of 904; the soak 10 of 10.
- Left: **P.13, Q's playtest**, under way. P.21 hasn't been heard in the browser: the voice server
  wasn't running, and starting it spends Q's keys.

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
- **Wave 2, checks after the merges** (main at 9b7cb30), verified by me:
  - After P.4 and P.3: typecheck exit 0, `npm test` 845 of 845, soak 10 of 10 (620 s).
  - After P.6 and its four test updates: typecheck exit 0, **`npm test` 860 of 860** (100
    files), **soak 10 of 10, exit 0** (599 s).
- [x] P.4 — The path ahead of selected aircraft, and occupied taxiway segments — done 2026-11-23
  (agent H, d06d99c; merge 6eaaaf3) — verified:
  - **The code:** `src/sim/paths.ts`, with `trackAhead` and `occupiedSegments`, read only.
  - **Tests:** `paths.test.ts`, 9 tests, each red first (most by stubbing to `[]`):
    - a cleared taxi's path shrinks, and is empty at the end
    - a pushback runs back to its push point, then the taxi-out (red: the first version ran the
      push the wrong way)
    - a taxi-in ends at the gate
    - mid-segment, through a two-edge node, across a junction, and holding short each give the
      right segments
    - two aircraft on one segment give it once
    - none at a gate, on a ramp lane, on a runway or on final
  - **In Chrome** (me, KJFK seed 5): WJA3571 and ANA7953 selected.
    - WJA3571's white dashed path runs G → Z → 31L. ANA7953's orange path crosses 31R at W to
      T7.
    - Zoomed in, a pale band (`#8fa3b8`) shows the segment WJA3571 occupies on G.
    - At 6:27 there was none: it was still on G's ramp lane, which shares the taxiway's name
      (ramp lanes are left out by design).
- [x] P.3 — A panel card for each selected aircraft — done 2026-11-23 (agent G, 935ea4f; merge
  389829c) — verified:
  - **Tests:** `card.test.ts`, 28 tests:
    - corrected taxi, location, crossings, handoff, hold position
    - every `WaitReason` and `DepartureHold` kind
    - a waiting time
  - **In Chrome** (me, KJFK seed 5): two cards, edged white and orange. For example:
    - "WJA3571 · B738 · T4 · departure · → runway 31L / talking to ground / where: on G, toward
      B/G / › taxi 31L via G"
    - ANA7953 at W: "at the hold line for runway 31R, no crossing requested (T asks tower)
      (waiting 0:00)"
- [x] P.6 — The three junctions Q found — done 2026-11-23 (agent I: probe 3f66342, fixes
  11222c4; merge 9108bbc; test updates 9b7cb30) — verified:
  - **The probe:** `investigations/playtest-junctions.md` has 12 cases. Q decided on four rules:
    - no bridge rule; instead, the refusal names the taxiway that joins the two
    - the clearly shorter completion wins, at least 3× (`CLEARLY_SHORTER`)
    - a turn said on the first item gets 2.13's look-ahead
    - NA's ramp lane can lead out along either NA or N
  - **New tests in `route-kjfk.test.ts`, red first** (the shortest-way cases made red by setting
    the ratio to 1e9):
    - B/Z: "…: F joins them (via B F Z)"
    - `B U A VV` 380 m; `B U A VA` 479 m (was 6.6 km)
    - `A F Z` from DA 2,480 m
    - `A A4` from F 1,037 m (was 5.9 km)
    - `L:F` first item: `A F` (was "F doesn't go left…")
    - `R:A A4` first item
    - `A F` northbound reaches T5
    - a close two-way case stays ambiguous
    - NA "via B"
    - G's refusal names the 4L/22R crossing
  - **The bot's routes are unchanged:** all 908 (every departure handoff × lane × 31L/31R, and
    every exit × type × entrance) dumped before and after, 0 diff lines (agent I).
  - The 2.13 whole-KJFK sweep and P.5's stub sweep still pass.
  - No airport data changed, so there's no FAA diagram check. The new paths are shown to Q.
- [x] P.7 — Ramp entrances that can take an arrival — done 2026-11-23 (me, inline on main) —
  verified:
  - **The code:**
    - `entrancesFor(sim, cs)` (`ramp.ts`, next to `gatesFor`): each entrance serving the
      arrival's terminal, with `gatesFor` from that entrance
    - the card line in `cardsOf`
    - `Scene.entrances`
    - diamonds in `draw.ts`: filled in the arrival colour where open; hollow `#9aa4ae` where not
    - `main.ts` sets them with the gate highlight
  - **Tests, red first where noted:**
    - `ramp.test.ts`, TEST T2 full: rhTB and rhTC, no gates. Red: `entrancesFor is not a
      function`.
    - `ramp.test.ts`, KJFK T1 B77W: the union over entrances equals `gatesFor`. Green on first
      run.
    - `ramp.test.ts`, a departure and an arrival with a gate: `[]`. Green on first run.
    - `card.test.ts`: "no gate free at T2 right now" with T2 full. Red: the line was missing.
      None with a gate free.
    - `scene.test.ts`: the entrances come from `rampHandoffs`. Red: `undefined`.
  - The KJFK T8 S-versus-NC case wasn't reproduced: its setup is the seed-666 scenario, more
    than a few lines.
  - **In Chrome** (KJFK seed 5): EVA5194 (B77W, T1) just landed and selected. Three filled
    diamonds at T1's entrances, beside its gate rings; no warning line, since T1 has gates.
    - No full terminal came up, so the hollow diamond is only covered by its test.
  - `npm run typecheck` exit 0; **`npm test` 868 of 868** (a quiet rerun); **`npm run
    test:soak` 10 of 10, exit 0** (700 s).
- [x] Card wording: the runway it's on isn't said twice — done 2026-11-23 (Q's ask, after
  P.7's Chrome check) — verified:
  - It was "on runway 13R/31L, toward Y (runway 13R/31L)" and "… toward runway 13R/31L
    south-east of K".
  - `onRunway` in `card.ts` drops that runway from any "(runway …)" bracket, and turns a
    junction named after it into "on runway X, south-east of K".
  - **Tests** (`card.test.ts`), each red first:
    - "on runway 9/27, toward D"
    - "on runway 9/27, toward J (runway 18/36)"
    - "on runway 18/36, south of J (runway 9/27)"
    - "on runway 18/36, north of A"
  - **In Chrome:** EVA5194 reads "where: on runway 13R/31L, north-west of Y".
  - **The same for taxiways** (Q's ask, after the freeze fix): "on J, toward J (runway 4L/22R)"
    now reads "on J, toward runway 4L/22R".
    - `onWay` handles both a taxiway and a runway. A junction named after the way it's on loses
      the repeat. An intersection name like "A/TC" stays.
    - Test: "on A, toward runway 18/36" and "on A, west of runway 18/36". Red first: "toward A
      (runway 18/36)".
    - `npm test` 870 of 870.
    - In Chrome (seed 42069, AIC2376 crossing 4L on J): "on J, toward runway 4L/22R", then "on
      J, north-west of runway 4L/22R".

- [x] **Fix: the game froze in Q's P.13 play** — done 2026-11-23 (Q's go-ahead) — verified:
  - **What Q saw** (seed 42069, 5:31): the clock stopped and nothing moved, but the UI and the
    radio still answered. The console showed `AIC2376: holding short, but its next stop is end`,
    from `waitingOf` (`waiting.ts:62`) via the card refresh (`main.ts`).
  - **Cause:**
    - *Immediate:* "cross 4L" applies at once, but the status is the last tick's. Until the next
      tick the aircraft reads holding-short, though its hold line is no longer a stop. My P.1
      code threw on that.
    - *Systemic:* only the sim step in the frame loop was under the try. A card error stopped
      the loop silently, so no tick ever ran again and every refresh threw.
    - *Root:* P.1 failed loudly on a state I hadn't checked is reachable between a command and
      the next tick.
  - **Fix:**
    - `waitingOf`: holding-short whose stop is no longer at the nose is released, so not
      waiting. Other mismatches still throw.
    - `main.ts`: the overlay work is under its own try. The first error shows in the panel, "A
      display error (the sim runs on; reload to clear)", and the console, and the loop runs on.
  - **Checked:** "stopped for traffic, but blocked by no one" has no such gap. `blockedBy` is
    only written with the status (`movement.ts:167`), never by a command.
  - **Test** (`waiting.test.ts`): cross 27 given while holding short; `waitingOf` before the next
    tick is null. Red first with Q's exact error, `DAL4: holding short, but its next stop is end`.
  - `npm run typecheck` exit 0; **`npm test` 869 of 869**.
  - **In Chrome**, replaying Q's sequence typed (seed 42069): AIC2376 selected at J, T,
    approved, "cross 4L". The clock went on 4:58 → 5:10; no error; the card dropped its wait.
  - No soak run: `waitingOf` is only called by the cards, never by the sim or the bot.

- [x] P.14 — No arrival call once already handed off — done 2026-11-23 (agent J, a836e4f; merge
  66a65e0) — verified:
  - **The change:** `speakCalls` (`voice.ts`) skips an `arrived` call when the destination is a
    runway and the aircraft is handed to tower, or a ramp entrance and it's handed to ramp. The
    event log is untouched.
  - **Tests (`voice.test.ts`):**
    - handed to tower: not aired, logged. Red: "Ground, Delta four, holding short two seven at
      Alpha niner." was aired.
    - handed to ramp: not aired, logged. Red: the entrance call was aired.
    - without the handoff, and with a handoff to the other facility: still aired.
  - **Not heard live:** no voice run. That's for Q's play.
- [x] P.16 — Calling a pilot drops their queued calls — done 2026-11-23 (agent J, 0502f6a; merge
  66a65e0) — verified:
  - **The change:** `Radio.dropQueued(callsign)` drops that flight's queued calls (clips
    released). The one airing, a cut one waiting to replay, and readbacks stay.
    `speaker.transmission()` drops the queued calls of every callsign in the batch's events
    before queuing, which covers the T key (`crossing-requested`).
  - **Tests:**
    - `radio.test.ts`: two. Red: `radio.dropQueued is not a function`.
    - `voice.test.ts`: three.
      - "DAL4 hold" drops DAL4's queued call; the readback airs and BAW2's call stays. Red:
        DAL4's call aired after the readback.
      - an airing call finishes.
      - "DAL4 request-crossing" drops DAL4's queued call.
  - **Not heard live:** no voice run.
- [x] P.17 — Keys 1, 2, 4 set the speed — done 2026-11-23 (me, fa433b5) — verified:
  - `hotkeys.test.ts`, red first: "expected null to be 'speed-1'".
  - **In Chrome:** key 4 lit 4× and ran 12 sim seconds in 3 real ones; key 1 ran 3.
- **Wave 3's full suite on main** (66a65e0, after P.17): `npm test` **881 of 881**. No soak: no
  sim code merged (P.15 wasn't).
- [ ] **P.15 — replaced, not done** (Q, 2026-11-23).
  - Agent K built data-file exit weights (branch `worktree-agent-a89b30f61537efcc1`, 071823c, not
    merged). They stopped because "U1–U3" doesn't match a usable 31R exit:
    - the exits on U2 and U3 sit beyond the braking range
    - there's no exit onto U1
  - Q's end state instead: a player-set priority list (P.19) and a new rollout model that makes
    far exits practical (P.18).
  - K's branch is dropped (Q). Its code stays on the branch if weights are wanted later.

- [x] P.18 — Rollout: brake early, hold a fast speed, brake into the exit — done 2026-11-23 (me,
  inline) — verified:
  - **Measured first** (`tools/rollout-occupancy.ts`, `investigations/rollout-model.md`):
    - "brake early, then roll at 30, 40 or 60 kt" made every exit *slower* than the old steady
      braking
    - "brake to V, hold it, brake into the exit" saved 0–8 s
    - curves were worked through by hand; the logarithmic one costs about 27%
  - **Q's pick (2026-11-23): Q's model at 100 kt.** `BRAKE_MPS2` 3.0 to `ROLLOUT_KT` 100, hold,
    3.0 into the exit (harder only if the exit needs it).
  - The old model and its 0.5 m/s² speed-up after touchdown are gone. `rolloutKt` stays a
    `TowerOptions` field, for measuring.
  - **Tests** (`tower.test.ts`): two new ones, made red by breaking the code on purpose. Setting
    `BRAKE_MPS2` to 1.2 broke "holds 100 kt"; removing the hold broke both.
    - the profile: never faster than touchdown speed; the first second brakes at least at its rate
      and at most 3.5; at least one landing holds 100 kt; no faster than the exit's speed at its
      node
    - the measured time matches the sim's stepped run within 0.2 s
  - Existing tests: none changed (76 of 76 tower and bot tests at once).
  - **Checks:** `npm run typecheck` exit 0; **`npm test` 883 of 883**; **`npm run test:soak` 10 of
    10, exit 0** (706 s).
  - **The 0.75 sweep** against the old model: all 10 seeds 180 min, no failure, 0 go-arounds.
    Takeoffs 834 → 840, landings 889 → 890, zaps 18 → 15.
  - **One new kind of zap, logged open** (Q: "commit and log it"). At seed 3, THY2797 was held by
    tower for 10 minutes at the 31L hold.
    - Tower held it behind JAL1822's crossing at Z, under 1.14's turn-taking.
    - The crossing was held in turn for departing traffic, then landing traffic, then "no room
      beyond the runway". That's possibly THY2797 itself, a mutual wait: unverified.
    - The replay script and next steps are in `investigations/rollout-model.md`, and the item is
      in BACKLOG.md.

- [x] P.19 — Tower's exit priorities, set by the player — done 2026-11-23 (me, inline on main) —
  verified:
  - **The command:** `tower exits 31R U2 U3 C5` sets the list; `tower exits 31R` clears it.
    - It's a new `Command`, `exit-priorities`, parsed in `terse.ts`.
    - It's kept in `TowerState.exitPriorities` and set by `setExitPriorities` (tower.ts).
    - It's logged as `Tower exits 31R: U2 C5` / `… cleared` / `… unable: <reason>`.
    - It's shown in the side panel as `Tower exits · 31R: U2 C5`.
  - **The pick:** in `decideLanding`, the first listed name with a plan in `clear` (usable ≤ 3.5
    m/s², way out clear), else today's pick.
  - **Tests, each red first** (by its missing code, or by breaking the code on purpose, then
    reverting):
    - `terse.test.ts`, 4: set, clear, case and `#`, the errors. Red: "expected callsign … got
      'tower'".
    - `tower.test.ts`, 5:
      - U2 listed: seeds 1–5 all commit to `x31R-U2`. Red: `x31R-D1`.
      - U2's way out occupied (DAL9 on U, off the runway): `U2 C5` takes C5; `U2` alone takes
        the unlisted pick. Red with `leadOffClear` ignored (took U2), and with only the first name
        used (took W).
      - set then cleared: the same `stateHash` as never set, seeds 1–5. Red with clearing keeping
        an empty entry.
      - the random draw is still made with a list: the same RNG state at commit, seeds 1–3. Red
        with the draw made only when there's no list.
      - the refusals and their exact reasons: unknown name, unnamed exit, MB (not configured), a
        name twice, 4L (not landing), TEST east's 9 (departures only); set and replace order. Red
        with the unknown-name check disabled.
    - `event-log.test.ts`, 1: the three lines. Red: no lines.
    - `card.test.ts`, 1: `exitPrioritiesText`. Red: "not a function".
  - **Checks:**
    - `npm run typecheck` exit 0
    - **`npm test` 894 of 894** (100 files, run alone)
    - **`npm run test:soak` 10 of 10, exit 0** (542 s, run alone)
    - No existing test's body edited: two import lines gained a name.
  - **In Chrome** (KJFK seed 5, 4×):
    - `tower exits 31R U2 C5` at 4:26. The panel shows `Tower exits · 31R: U2 C5`, and so does the
      log.
    - ANA7953 cleared 31R at **U2** (6:05). WJA7466 cleared at **C5** (16:44), because ANA7953
      was still on U2's way out. Its card: "on U, south of U1 · no instructions", left there by
      me.
    - 31L (no list) took MC and MD.
    - `ANA7953 tower exits 31R` (the pre-filled callsign) was refused with the new message, and
      nothing changed.
    - `tower exits 31R` cleared it, and the panel line hid. No console errors but the absent
      voice server.

- [x] P.20 — "Negative, via …" keeps the destination of a refused taxi — done 2026-11-23 (me,
  inline on main) — verified:
  - **The change** (`apply.ts`, `world.ts`):
    - A taxi the pilot can't follow is kept as `Aircraft.refusedTaxi`.
    - A route correction while it's kept corrects it, resolved from where the aircraft is. Its
      destination and hold-shorts stand unless given.
    - It's cleared by an applied taxi or route correction, by line-up and the hand to ramp, and
      after the next transmission (not a say-again alone).
    - A refused correction of it becomes the new refused taxi.
  - **Tests**, `sim.test.ts`, "a correction after a refused taxi (P.20)", 7 tests, on TEST from
    `aC`, with `taxi 27 via F` as the real refusal. Each was red first, by its missing code or by
    breaking the code on purpose, then reverting:
    - no clearance before: `neg via A` goes to 27 and holds short at `aH1`. Red: "no taxi
      clearance to correct".
    - flying a ramp T2 clearance: `neg via A` goes to 27, not T2. Red with the refused taxi not
      kept.
    - the refused taxi's `hs TC` stands. Red with the hold-shorts defaulting to `[]`.
    - a refused correction keeps 27. Red with a refused correction forgetting it.
    - after `DAL4 hold` (a transmission), `neg via A` is "no taxi clearance to correct". Red with
      no clearing after a transmission.
    - after `DAL4 say-again`, it still corrects to 27. Red with say-again counted.
    - a refused then an applied taxi in one transmission: `neg via A` corrects the applied T2.
      Red with the applied taxi not clearing it.
  - **Checks:**
    - `npm run typecheck` exit 0
    - **`npm test` 901 of 901** (100 files, run alone)
    - **`npm run test:soak` 10 of 10, exit 0** (547 s, run alone)
    - No existing test edited.
  - **In Chrome** (KJFK seed 5, paused at 6:08):
    - `JBU6330 taxi 31L via Q`: unable, "reaching Q means crossing runway 13L/31R on D …".
    - `neg via B` and `neg via B K`: each unable, "… doesn't lead to runway **31L**'s departure
      line", so 31L stood through each refusal.
    - `neg via A F Z`: applied. The card reads "→ runway 31L · taxi 31L via A F Z", and the map
      draws the route down Z to 31L.
  - `docs/terse-syntax.md`, "Corrections": a paragraph "After a refused taxi".

- [x] P.13 — Q's playtest — done 2026-12-05 (Q) — verified by Q, in play:
  - **Q's verdict, 2026-12-05:** "the playtest is complete, changes look good and should be
    accepted". It's one verdict for all of it: notes 1–8 and P.12, and P.14 and P.16–P.21, which
    came from the play. Q didn't give per-note verdicts, so none are recorded here.
  - Note 1's "target time" isn't built: it needs Phase 3's release times (PLAN, Context, "Naming").
  - New notes from the play became P.14–P.21, all in this plan, so none went to BACKLOG.md.
    (BACKLOG.md's sim item, the departure that waits out a crossing, came from P.18's sweep, not
    from play.)
  - Committed after P.21 and before this, on main and outside this plan: the radio-fx plan,
    R.1–R.5 (`docs/plans/radio-fx/`).

- [x] P.21 — Pilots don't call while an exchange is going on — done 2026-11-23 (me, inline on
  main) — verified:
  - **The change** (`src/voice/radio.ts`):
    - `TURN_HOLD_MS = 2_500` and `ANSWER_HOLD_MS = 10_000`.
    - In `pump()`, a queued pilot call starts:
      - at `lastLineEnd + ANSWER_HOLD_MS` when the last line to end was a pilot's call and the mic
        hasn't come up since
      - otherwise at `max(lastLineEnd, lastMicUp) + TURN_HOLD_MS`
    - Readbacks (reply slots) and a line cut by pause keep `LINE_GAP_MS` / `MIC_GAP_MS`.
    - The headers of `radio.ts` and `voice.ts` say so.
    - **Q's revision, after review:** 10 s everywhere at first. Q: "the pause after a completed
      exchange should be shorter (i.e. when it's allowing me to make corrections), 2-3 seconds".
      So it was split: the turn hold is 2.5 s, and the answer hold stays 10 s.
  - **New tests**, `radio.test.ts`, "Radio: pilots wait out an exchange (P.21)", 3:
    - a call queued during a readback waits `TURN_HOLD_MS` after it ends. Red before: it aired at
      +0.5 s; red with the answer hold used for all.
    - keying up 1 s after a readback (a transmission with no answer) holds it `TURN_HOLD_MS` from
      the release. Red with the mic ignored.
    - a call on a quiet frequency plays at once. Red with a hold from "now".
  - **Covered by existing tests, checked by mutation, not duplicated:**
    - a call holding the next call `ANSWER_HOLD_MS`: the renamed first test, the pause test and
      the P.16 test. Red with the turn hold used for all.
    - after a call the player keyed up over, only the turn hold: the mid-line test. Red without
      the "keyed up since" check.
    - readbacks and a cut line not held: with every clip treated as a call, 4 tests fail
  - **Existing tests changed (Q's OK, in the approved plan).** Only the time a *call* is expected,
    or the clock advanced further:
    - `radio.test.ts`:
      - "plays one line at a time…": renamed "…a pilot's call waits ANSWER_HOLD_MS after
        another's (P.21…)"
      - "puts the addressed pilot's readback ahead…"
      - "lets a pilot mid-line play through…": renamed "…the next call waits TURN_HOLD_MS after
        release (P.21)"
      - "stops audio at once on pause…"
      - "doesn't hold the frequency for a transmission with no answer": none() now comes after
        the hold, so it still shows that only the slot held the call
      - "drops a speaker's queued calls (P.16)"
    - `transmit.test.ts`: "drops a tap and a hold the page lost focus during…": the call airs at
      release + `TURN_HOLD_MS`, not + `MIC_GAP_MS`. Renamed "…pilots' calls wait only out the
      exchange (P.21)".
  - **Checks:**
    - `npm run typecheck` exit 0
    - **`npm test` 904 of 904** (100 files, run alone)
    - **`npm run test:soak` 10 of 10, exit 0** (621 s, run alone, on the first 10 s version). Not
      rerun for the split: the soak never builds a `Radio` (it's built only in `voice-setup.ts`
      and three test files).
    - After the split: typecheck exit 0, **`npm test` 904 of 904**.
  - **Not checked in the browser.** The voice server was down. Without it the game runs "Voice
    off" with no radio at all, and starting it spends Q's keys. Hearing it is Q's, in play.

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

- **Wave 2: run as three parallel worktree agents** (Q's ask). The agents ran only the tests
  they touched (wave 1's lesson); I ran the full suite and the soak after merging. No load
  timeouts this time.
- **P.3:**
  - Instructions are shown in console syntax, through `toTerse`. Crossings show the sim's runway
    ids (`cross 18/36`), not what's typed (`36`).
  - The location reads "on X, toward <junction>" or "at <junction>".
  - The waiting lines are my wording, for Q to judge in play, e.g. "(T asks tower)".
  - Most of the 28 tests weren't red first. The corrected-taxi test got a mutation check.
- **P.4:**
  - `ramp.ts`'s `departureTracks` is now exported, for the pushback path.
  - On final, the path ahead is the whole track.
  - A body only occupies an edge it strictly overlaps.
  - The occupied band is a thin 5 px line at 0.7 opacity: subtle at full-airport zoom, for Q to
    judge.
- **P.6:**
  - Q chose no bridge rule (keep naming the joining taxiway). The refusal names it instead
    (`JOIN_MAX_M` 300 m; with none or several joiners, the old text).
  - **The shortest rule reaches further than the probe's list** (Q: keep). A junction within
    60 m that's at least 3× shorter wins even when the first junction would complete the route,
    in both `walkItem` and `leadOut`. Shared path tails are stripped before comparing.
  - NA: its two taxiways leave about 11° either side of the unnamed lane, so either can be the
    lead-out (Q: keep). From lane N, it's N.
  - Four existing tests were updated, with Q's OK (9b7cb30):
    - "both ways along A complete the route" now expects a path
    - 2.13's `C1 U1 U A VA` is 31 nodes, not 70
    - two `route.test.ts` refusals carry the "E2 joins them" wording
  - **Not tested:** the "more than one joiner" case.

- **P.7: the "no gate free" warning is a card line, not a `WaitReason`.** PLAN said "P.1's status
  gains it". But a wait exists only while the aircraft is stopped, and this warning matters most
  while it's on final or still taxiing in.
  - It shows for an arrival with no gate yet whose every serving entrance has no gate for it.
  - It stops once the aircraft is waiting at the entrance, where "awaiting gate assignment"
    takes over.
- **P.7: a full `npm test` run during the soak failed 7 tests** (193 s, against the usual
  ~75 s). That's load: wave 1's lesson, repeated by me. Rerun quietly with Q's OK: 868 of 868.
  Don't run the suite while the soak runs.

- **P.18:**
  - **The default exit pool is unchanged.** It's still the exits the old steady braking reaches at
    1.2–3.5 m/s² (`requiredMps2`). Far exits come in only through P.19's priority list.
  - **Near exits still brake at the 3.5 maximum from touchdown.** That's `rolloutStep`'s older
    stopping reserve (able to stop by `stopAt` at 1.5 m/s²), found while testing. Softening it is
    left for Q.
  - **A curving lead-off can bring an aircraft to its exit node below the exit's speed** (31R
    U2311). The test checks "no faster than" the exit's speed.
  - **Dropped:** a `--rollout-kt` flag for `soak-sweep`, since Q picked from the per-exit numbers.
  - **Two of my edit scripts misfired** (a mismatched indent, a comment line). Each was reported
    to Q before retrying, per RULE 0.
  - **A "tick-ahead" fix was tried and reverted.** It was aimed at the 3.5 braking, but that came
    from the stopping reserve, not the braking curve.

- **P.19** (decisions PLAN left open; my calls, in the approved plan):
  - **Unnamed exits can't be listed** (31R's four, e.g. `x31R-U1787`). The player has no name
    for them. Tower still uses them in its own pick.
  - **A name covers every configured exit of that end with that taxiway name, nearer first**
    (31R's D: D1, then D2).
  - **Typed only.** `readTerse` already refuses a non-transmission, so voice can't set it.
  - **Tower's random draw is always made**, so setting a list doesn't shift the session's later
    draws. With no list the pick is today's, draw for draw.
  - **Listed exits skip the 1.2 m/s² "too slow" floor.** Far exits are the point. A slow far
    exit can push the next arrival around: that's the player's call (Q's hazard rule).
  - **Checked when set, against the configuration.** It refuses a name with no configured exit
    there (31L's MB isn't in `31s`), a name twice (not in the plan; added), and an end not landing
    arrivals.
  - **"A listed unusable exit is skipped" has no scenario test.** No configured named exit at
    KJFK (31s, A320 and A388) or TEST (west 27) has `planExit` null on an empty field, and TEST
    east's 18 can't take arrivals at all. Such an exit is dropped from `clear` exactly as an
    occupied one is, which is tested. A `__fixtures__` override with a too-near exit could pin
    it, if Q wants.
  - **One of my test setups was wrong first.** I parked the blocker at U2's first node, and its
    body lay on 31R, so tower sent JBU1 around ("DAL9 on the runway"). Reported to Q, then moved
    the blocker onto U, and the test asserts it's off every runway.
  - **Console slip:** the console pre-fills the selected callsign, so `DAL4 tower exits …` gets
    its own error, "'tower exits' starts the line, without a callsign".

- **P.20** (decisions PLAN left open; my calls, in the approved plan):
  - **Kept until the next transmission to that aircraft.** "Negative" answers the exchange just
    before it, so an old refusal never takes over a later `neg` meant for the clearance being
    flown.
    - A say-again-only transmission doesn't end it.
    - A crossing request (a key) doesn't touch it.
    - A new refusal in the same transmission is kept for the next one.
  - **A refused correction of it becomes the refused taxi**, so the destination stands for the
    next try (seen in Chrome: two wrong routes, then the right one).
  - **Corrected from where the aircraft is** (`rerouteFromHere`): the refused taxi was never
    flown, so there's no progress to keep.
  - **The readback, voice prompt and command format are unchanged.** The readback names only the
    corrected parts, as any `neg` does.
  - **Also cleared at the hand to ramp** (`ramp.ts`), beside line-up. The plan named only
    line-up; both reset the clearance there.

- **P.21** (PLAN's open points, settled in the approved plan):
  - **Two holds (Q's revision):**
    - 2.5 s after a readback or the mic: Q's turn, to correct. Q said 2–3 s; I took the middle.
    - 10 s after a pilot's call Q hasn't keyed up over since: time to answer it.
  - **Which calls want an answer:** all of them. Every pilot call asks for something (check-in,
    clear of runway, holding short, still holding short).
  - **Tower's calls:** none are on the radio (P.12).
  - **Talking to another aircraft doesn't end the window:** it's activity, so it holds calls too.
    In a busy session, waiting calls get in only after 10 s of quiet. That's to check in play;
    P.16 still drops a pilot's queued calls when Q calls them.
  - **Real time:** the holds are real time, as all radio timing is (×4 in game time at 4×). After
    resume, calls wait the hold that applied to the last line before the pause.
  - **The event log** shows each call at once. Only the audio waits.
  - **Planned new tests 3 and 4 weren't added as new tests.** Existing tests already pin them
    exactly, and mutations show they fail without the rule.

## Next Up

- Nothing: the plan is complete. Q, 2026-12-05: next is reconciling the drift report
  (`2026-11-21_DRIFT_REPORT.md`) with the PRD, outside this plan.
