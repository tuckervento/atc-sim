# PLAN: Review fixes: the soak's word, the player's bill, the voice loop

_Drafted: 2026-12-17_

## Goal

Nineteen findings from the 2026-12-17 review are fixed or measured. A soak pass means what it says:
it plays the game's own traffic, its checks can fail, and a change in takeoffs or zaps fails it until
someone accepts the change. The player is billed only for waits they caused and can see who needs
them, the speed shown is the speed run, and the voice loop answers sooner, pays only for lines that
air, and never leaves the frequency silent or says "say again" for a reason it could name.

## Context

**Source.** `investigations/review-2026-12-17.md`. This plan covers the items below; the numbers are
that file's. Each item there says how far it was checked (read, measured, suspected, or a reviewer's
unchecked reading).

| Task | File item | What |
|---|---|---|
| 1.1 | 10 | An arrival ramp has accepted is billed to the player |
| 1.2 | 11 | One wait makes every gate hold the player's |
| 1.3 | 18 | Nothing shows who is waiting on the player |
| 1.4 | 22 | 8× drops sim time silently |
| 1.5 | 16 | A missed window judged by a fixed 60 s guess |
| 1.6, 1.7 | 23 | Map and queries redone every frame |
| 2.1 | 26 | "Taxi via X Y" gets "say again" |
| 2.2 | 29 | Cold prompt cache on the first transmission |
| 2.3 | 30 | Pilot calls fetched when queued |
| 2.4 | 31 | Nothing in the browser times out |
| 2.5 | 32 | Hosted prompt mismatch gives "say again" |
| 2.6 | 33 | An empty transcript goes through the interpreter |
| 3.1 | 1 | Scoring-path checks can't fail |
| 3.2 | 3 | The soak plays a different game |
| 3.3, 3.4 | 2 | The soak forgives zaps, no baseline |
| 4.1 | 38 | See-and-avoid's whole-aircraft hull |
| 5.1 | 43 | The resolver's second search always runs |
| 5.2 | 47 | README and BACKLOG point at the wrong state |
| 5.3 | 49 | Tools and a test read from `spikes/` |

**Q's decisions (2026-12-17)**
- A gate hold is the player's only if it wouldn't exist without them.
- Strips mark and time the aircraft that need the player, and keep their order (by first call).
- "Taxi via X Y" with no destination or hold-short: the pilot says what's missing. A route still ends
  at a destination or a limit (PRD §7).
- The soak itself switches to the game's traffic, and its figures are rebaselined.
- The soak fails against a baseline recorded in the repo.
- The soak tasks (Phase 3) and Phase 4 wait until runway-configs' final soak (its 4.1,
  `docs/plans/runway-configs/PLAN.md`) is done, so that plan's seed-for-seed comparisons stay valid.
  Phases 1, 2 and 5, and task 3.1, can start now.

**Defaults taken in drafting** (Q saw them and approved the plan; each is revisable)
- 1.4: a hidden tab pauses and stays paused until the player resumes.
- 1.7: done only if 1.6 measures `drawMap` over 6 ms at the median at peak.
- 2.2: the prompt is primed once, when voice attaches. No re-prime after a long idle.
- 2.4: deadlines sit just above the server's own.
- 2.6: a silent key press still gets "station calling Ground, say again".
- 3.3: the baseline match is exact, since the sim is deterministic.
- 4.1: decided by soak figures and Q's verdict, with no dev switch.

**Where things are**
- Wait reasons: `src/sim/waiting.ts` (`WaitReason`, `reasonOf`). Whose a wait is: `src/sim/delay.ts`
  (`ownCharge`, `chargeOf`, `needsPlayer`, `missIsPlayers`). Metering: `src/sim/metering.ts`.
- Strips: `src/web/game/strips.ts` (`Strip`, `stripsOf`), drawn by `refreshStrips` in
  `src/web/main.ts`, styled in `src/web/index.html` (`.side .strip`). The card's wait text:
  `src/web/game/card.ts`.
- Frame loop: the frame function in `src/web/main.ts`, `advance` and `rateOf` in
  `src/web/game/session.ts`, `src/web/game/clock.ts`, `src/web/game/status-bar.ts`. Map:
  `src/web/map/map-view.ts`, `draw.ts`.
- Voice: `src/voice/` (prompt, answer, lines, radio, protocol), `src/server/` (connection, airports,
  cloud), browser side `src/web/game/transmit.ts`, `voice-client.ts`, `voice-setup.ts`,
  `radio-audio.ts`.
- Soak: `src/web/soak/` (`run.ts`, `soak.ts`, `traffic.ts`, `scoring-path.test.ts`), harness
  `src/sim/test/harness.ts`, bot `src/sim/test/bot.ts`. The game's traffic is built in
  `createSession`, `src/web/game/session.ts`.
- Swept hulls: `sweptStretches` in `src/sim/footprint.ts`, used by `src/sim/traffic.ts` (four places)
  and `src/sim/tow.ts`.

**Rules carried over** (CLAUDE.md)
- Every task: typecheck, `npm test`, `npm run test:smoke`. A task that changes how aircraft behave
  also runs `npm run test:soak`.
- Other sessions share this checkout. Before running tests, look for a running vitest and check the
  load; a timeout seen under load proves nothing.
- A task that adds something the bot meets updates the bot in the same task.
- Source files open with a header stating the module's rules. Keep it true.
- Raise `PROTOCOL_VERSION` for a wire change: page and server deploy separately.
- No task needs a paid voice run. Where a figure can only come from one, the task says so and leaves
  it to Q's next voice session.
- PLAN checkboxes are a drafting aid and are never ticked. Progress is in STATUS.

## Non-Goals

- The review's other 30 items, among them: stale crossing clearances (12), the tug key (20), the sim
  running on after a collision (21), replaying a session (7), running smoke in CI (5).
- Sorting strips by wait, or showing approval and release deadlines (19).
- Accepting a taxi with no destination or limit.
- Mistakes, ATIS or ground stops in the soak: the bot doesn't correct pilots, and ground stops are the
  player's to ask for.
- A fallback from one voice provider to the other, rate limits on the hosted server, or microphone
  pre-roll.
- 3B.12 (the report says why a gate hold) in `docs/plans/phase3/PLAN.md`. Task 1.2 changes whose a
  hold is; saying why stays there.
- Drawing release windows at the measured average taxi speed instead of 20 kt
  (`src/sim/release.ts`). It would change the traffic and every soak figure. Open for Q, after the
  baseline.
- The slow ticks when ramp chooses gates (BACKLOG, "Freezes when ramp chooses gates").
- Bringing the PRD up to date (review item 46).

## Tasks

### Phase 1: What the player is billed for and shown

- [ ] **1.1 — A wait on ramp isn't a wait on the player**
  - Scope: a new `WaitReason` for an arrival that is still ground's, handed to ramp, with a gate
    assigned and not yet taken in (its ramp record's phase is `called`). `reasonOf` in
    `src/sim/waiting.ts` returns it before the `instructions` fall-through; `ownCharge` in
    `src/sim/delay.ts` charges it to the system; `needsPlayer` leaves it out;
    `src/web/game/card.ts` says so in words.
  - Depends on: none
  - Acceptance: a new test in `src/sim/waiting.test.ts` puts an arrival at its ramp entrance, handed
    to ramp, with a gate assigned and its way in blocked by another ramp movement. `waitingOf`
    returns the new reason, `chargeOf` is the system's, and `needsPlayer` doesn't list it. The same
    test fails on the code as it is today. Smoke takeoffs are the same seed for seed (nothing moves
    differently).
  - Context: ramp takes the arrival out of `ramp.waiting` when it assigns a gate
    (`src/sim/ramp.ts`, `callArrivals`), so today it misses the `gate` branch and lands on
    `instructions` (`waiting.ts`, the end of `reasonOf`), which is charged as `answer`.

- [ ] **1.2 — A gate hold is the player's only if it wouldn't exist without them**
  - Scope: `src/sim/metering.ts`. Replace `backupCause`'s one answer for every hold with a cause per
    held departure: count the departures out without those that have waited `PLAYER_WAIT_S` on the
    player; the held departures that would then have had room, oldest `readyTick` first, are the
    player's, and the rest are traffic's. Which departures are released doesn't change. The
    `metering` event's cause is `player` while any hold is.
  - Depends on: none
  - Acceptance: tests in the metering test file, with capacity 10: (a) 10 out, none waiting on the
    player, 2 held: both traffic's; (b) 10 out, 2 of them waiting 30 s on the player, 3 held: the 2
    oldest are the player's, the third traffic's; (c) the player then answers one: one hold becomes
    traffic's and the other stays the player's, with one closed-and-reopened record, not three.
    Smoke takeoffs are the same seed for seed.
  - Context: today one such departure makes every hold the player's, and every open hold is closed
    and reopened when the cause changes (`backupCause`, `meterDepartures`). Q, 2026-12-15: "it's
    hard for me to understand what's causing the gate holds".

- [ ] **1.3 — Strips mark and time who needs the player**
  - Scope: `Strip` in `src/web/game/strips.ts` gains what the aircraft needs (a taxi, a handoff to
    tower or ramp, a crossing request) and since when, from the same sim query Auto speed uses
    (`needsPlayer`; extend it to return the reason and tick, so the two can't disagree).
    `refreshStrips` in `src/web/main.ts` draws it as a highlighted strip with the need in words and
    a running clock; styles in `src/web/index.html`. Order unchanged.
  - Depends on: 1.1
  - Acceptance: tests in `src/web/game/strips.test.ts`: checked in with no taxi, it needs a taxi,
    since the check-in tick; after the taxi, nothing; stopped at a runway hold line with no request,
    a crossing; after the request, nothing; at its ramp entrance not handed off, a handoff; holding
    short of a taxiway, nothing (Q, 2026-12-11: occupied, not waiting). Strip order equals today's
    for the same session. By eye in `npm run dev`: a new check-in's strip is highlighted and its
    clock counts.
  - Context: the sim already computes this; its only use in `src/web` is the dev-only Auto speed
    (`rateOf` in `session.ts`). Playtest B: "didn't realize the aircraft was waiting at the ramp for
    me to hand it off".

- [ ] **1.4 — The speed shown is the speed run, and a hidden tab pauses**
  - Scope: `advanceClock` in `src/web/game/clock.ts` also returns the ticks it dropped. The session
    keeps the rate achieved over the last second, and the status bar shows it beside the picked
    speed while it is more than a tenth under (for example "8× (5×)"). The page pauses the session
    and the radio when the tab is hidden, and stays paused until the player resumes. Correct the
    comment on `MAX_TICKS_PER_FRAME` in `session.ts`.
  - Depends on: none
  - Acceptance: `clock.test.ts`: a 500 ms frame at 8× runs 8 ticks and reports 32 dropped. A session
    test: after ten such frames the achieved rate reads under the picked one. A status-bar test for
    the text. By eye: at 8× in a peak session the cue appears during a slow stretch; switching tabs
    and back shows PAUSED with no audio having played.
  - Context: ticks past the cap are dropped without a trace; the speed button still reads 8×.

- [ ] **1.5 — A missed window is judged by tower's own estimate**
  - Scope: `missIsPlayers` in `src/sim/delay.ts`. Where tower calls a miss from its line-up estimate
    (`src/sim/tower.ts`, `rollStart` in the line-up decision), pass that estimate in and judge
    against it; keep `toRunwayTicks` plus `FRONT_S` only for a miss called before tower has one.
    Correct the comment on `TAXI_AVERAGE_MPS` in `delay.ts`, which labels 10.3 as knots.
  - Depends on: none
  - Acceptance: tests in `src/sim/delay.test.ts`: (a) a departure taken by tower with time in hand,
    whose roll estimate falls after the close because of an arrival, with 20 s of player delay
    earlier: not the player's; (b) the same with the estimate inside the window but for 90 s the
    player caused: the player's. Case (a) fails on today's code. Smoke takeoffs are the same seed
    for seed.
  - Context: today `lateBy` is at least one tick whenever tower calls the miss more than 60 s before
    the close, so any earlier player delay makes it "yours". Release windows themselves are drawn at
    20 kt (`src/sim/release.ts`, `expectedTaxiOutS`); changing that is a non-goal.

- [ ] **1.6 — A frame at peak, measured, and nothing recomputed between ticks**
  - Scope: measure first: per frame at KJFK peak, the time in the sim, in `drawMap` and in the
    overlay queries, at 1× and 8×, written to `investigations/`. Then, in the frame function in
    `src/web/main.ts`: `committedExits`, `occupiedSegments`, `trackAhead` and the status bar are
    recomputed only when the sim's tick has changed; a frame where nothing changed (paused or ended,
    same selection and view) asks for no redraw; and a one-tick frame takes one snapshot, not two
    (`advance` in `src/web/game/session.ts`).
  - Depends on: none
  - Acceptance: the note holds median and 95th-percentile frame times before and after, over the
    same 60 s of the same seed. A session test: one tick in a frame takes one snapshot. A test of
    the frame's changed-or-not decision: paused with nothing changed, no redraw is asked for; a new
    selection while paused, one is. By eye: the map, exits, lit segments and selected paths look as
    before at 1× and 8×.
  - Context: the sim changes 10 times a second; at 1× and 60 frames a second, five frames in six
    draw the same state.

- [ ] **1.7 — The airport drawn once per view**
  - Scope: only if 1.6's figures show `drawMap` over 6 ms at the median at peak; otherwise close
    this task with that figure. The layers of `drawMap` (`src/web/map/draw.ts`) that depend only on
    the airport and the view (pavement, runways, areas, gates, places, labels) are drawn to an
    offscreen canvas when the view or size changes, and copied each frame; aircraft, selection,
    exits, paths and highlights are drawn over it.
  - Depends on: 1.6
  - Acceptance: 1.6's measurement repeated: `drawMap`'s median at peak is under half of what it was.
    By eye against `docs/screenshots/kjfk-live.png` at the same view: the same picture. Panning,
    zooming and resizing each redraw the airport.
  - Context: `drawMap` repaints all 1,308 KJFK edges on every call (`map-view.ts`, `redraw`). The
    6 ms line is a drafting proposal; Q may set another.

### Phase 2: The voice loop

- [ ] **2.1 — The pilot says what's missing from a taxi with no limit**
  - Scope: the terse parser's failure for a taxi with a route and no destination or `hs`
    (`parseOpenTaxi` in `src/sim/terse.ts`) gets a kind that code can read. `readTerse` in
    `src/voice/answer.ts` carries it on the not-understood result, and the addressed pilot answers
    with a new line in `src/voice/lines.ts` asking for the destination or a hold-short, in two or
    three wordings, in place of "say again". The event log says the same in words.
  - Depends on: none
  - Acceptance: `src/voice/answer.test.ts`: `DAL4 taxi via A B`, with DAL4 on frequency, is not
    understood, names DAL4 and carries the missing-limit kind. A lines test: the line asks for a
    destination or hold-short, has no "say again", and no digit. A voice test: nothing is applied
    to the sim.
  - Context: 5 of 38 transmissions in `voice-logs/session-2026-12-11T21-55-20.861Z.jsonl` failed
    this way.

- [ ] **2.2 — The first transmission finds the prompt already cached**
  - Scope: when voice attaches, the page sends one `interpret` with the session's real prompt, a
    context with no flights and an empty transcript, and discards the answer: nothing is applied,
    aired or logged as a transmission. It goes through the budget and the hosted limits as any
    request does.
  - Depends on: none
  - Acceptance: a test with a fake server: exactly one `interpret` carrying the session's prompt
    arrives before any key press; its answer airs nothing and changes no aircraft. A
    `connection.test.ts` case: the hosted limits accept it. Not checked here: the saving itself,
    which needs a paid session; compare the first transmission's interpreter time with the median
    in `npm run voice-report` after Q's next one.
  - Context: the warm-up sends a throwaway prompt (`warmUp` in `src/server/cloud.ts`), which warms
    the connection only. **[Unverified]** how long the provider keeps the cached prompt; a re-prime
    after a long idle is left out until that is known. If 2.6 lands first, this request must not be
    caught by its empty-transcript rule: it doesn't go through the transmitter's queue.

- [ ] **2.3 — A pilot's call is fetched when it is next to air**
  - Scope: `src/voice/radio.ts`. `say` queues the call without loading it; the load happens when the
    call is at the head with nothing ahead of it, which is when its hold starts. A readback still
    loads when answered. `dropQueued` releases only what was loaded. Update the header.
  - Depends on: none
  - Acceptance: `radio` tests with the fake sink: three calls queued give one load; the second loads
    when the first ends; a dropped call that was never loaded is neither loaded nor released; a
    readback loads at once. With the fake clock, each call starts at the same time as before the
    change.
  - Context: a call waits at least 2.5 s at the head (`TURN_HOLD_MS`), longer than the voices' first
    byte (about 0.16–0.25 s). The review's voice reviewer measured 17–20% of speech characters
    never aired in two long sessions.

- [ ] **2.4 — The browser gives up on a request that doesn't answer**
  - Scope: `src/web/game/voice-client.ts`: a deadline on a speech-to-text turn's end and on
    `interpret`, each just over the server's own (5 s and 15 s), failing through the existing path
    so the player hears "station calling Ground, say again". `src/web/game/radio-audio.ts`: a
    deadline on a line's first audio, after which the line is skipped and logged as a failed line
    is today. `flush` in `src/web/game/transmit.ts`: a throw while applying a transmission still
    settles its reply slot. Update the note in `src/voice/radio.ts`'s header: a slot still has no
    timeout; the requests behind it do.
  - Depends on: none
  - Acceptance: with a fake socket that never answers and fake timers: `interpret` rejects at its
    deadline, the slot is settled, the say-again line airs, and the next transmission goes through.
    A line whose audio never starts is skipped at its deadline and the next line airs. A throw
    inside `flush` leaves a later line able to air.

- [ ] **2.5 — Page and server know when they disagree**
  - Scope: `hello` in `src/voice/protocol.ts` carries, in public mode, a short hash per airport of
    that airport's allowed prompts and hint lists (`requestLimitsFor` in `src/server/airports.ts`).
    The page computes the same for its own airport and, on a difference, turns voice off with the
    existing "reload the page" message (the protocol check in `voice-client.ts`) before sending
    anything. Raise `PROTOCOL_VERSION`.
  - Depends on: none
  - Acceptance: `connection.test.ts`: `hello` carries a hash for each airport under limits, and none
    in local mode. `voice-client.test.ts`: a different hash rejects with the reload message and no
    request is sent; the same hash connects. `airports.test.ts`: renaming one taxiway changes that
    airport's hash.
  - Context: the hosted check is whole-string equality (`checkLimits` in
    `src/server/connection.ts`), so a page left open across a deploy gets "say again" for every
    transmission. The hash runs in the browser and in Node: no `crypto` import in `src/voice/`.

- [ ] **2.6 — An empty transcript doesn't reach the interpreter**
  - Scope: in the transmission's work in `src/web/game/transmit.ts`, a transcript that is empty
    after trimming is settled at once as not understood with no flight named, so "station calling
    Ground, say again" airs as it does today, with no `interpret` request and no "the transmission
    failed" log line.
  - Depends on: none
  - Acceptance: a `transmit.test.ts` case with a fake server: an empty transcript sends no
    `interpret`, the station-calling line airs, and the session log row has an empty `heard`.
  - Context: the review's voice reviewer counted 15 of 412 logged transmissions empty, each costing
    about a second.

### Phase 3: The soak's word

_3.2 to 3.4 start after runway-configs 4.1 (`docs/plans/runway-configs/PLAN.md`). 3.1 can start now._

- [ ] **3.1 — Scoring-path checks that can fail**
  - Scope: `src/web/soak/scoring-path.test.ts`. Run long enough that handoffs are old enough to
    judge (60 minutes against the 30-minute bounds, which stay Q's), and assert that the number
    judged is above zero for tower and for ramp. If the run is too slow for `npm test`, keep the
    30-minute run there and move the long one under the soak config, saying so in the file.
  - Depends on: none
  - Acceptance: with `late()`'s result forced non-empty by leaving one handoff unscored in the
    test's own data, the test fails; restored, it passes. The log line reports how many handoffs
    were judged, and it isn't zero.
  - Context: today the run and the bounds are both 30 minutes, so only a handoff at tick 0 could
    qualify. Touches no sim code.

- [ ] **3.2 — The soak plays the game's traffic**
  - Scope: move the traffic that `createSession` builds (`src/web/game/session.ts`: the level's
    rates, turnarounds, warm start and callsigns) into one function in `src/web/game/traffic.ts`
    that the game and `src/web/soak/run.ts` both call, at the peak. `src/web/soak/traffic.ts` loses
    `departShare: 0`. Update the bot for what it now meets (turnaround departures under new
    callsigns, gates full from the start). Run the full soak; record each seed's line in STATUS.
  - Depends on: none (and runway-configs 4.1, outside this plan)
  - Acceptance: a test in `src/web/soak/traffic.test.ts`: for one seed at the peak, the soak's first
    50 flights and its warm-start gates equal the game session's. In a 180-minute run, at least one
    turnaround departure takes off. `npm run test:soak` has run on all ten seeds, and each either
    passes or has its fault written up in `investigations/` with Q's verdict on it.
  - Context: this may surface sim faults the old traffic never reached; that is the point. Each one
    is logged, and Q decides whether it is fixed here or gets its own task. Every earlier takeoff
    and zap figure stops being comparable. Two callers of one function is fewer than the three
    examples usually wanted before extracting; the reason here is that the soak and the game must
    not be able to differ.

- [ ] **3.3 — A baseline the soak fails against**
  - Scope: a file in `src/web/soak/` holding, for each configuration, seed and run length, the
    takeoffs by runway end and the zaps (callsign and bound). `soak()` in `src/web/soak/soak.ts`
    fails when a run differs from it, naming the seed and both figures, or when there is no entry.
    A script rewrites the file from a run; an update is committed with its reason. Update
    CLAUDE.md's "Checks for each task" to say the soak now does this comparison.
  - Depends on: 3.2
  - Acceptance: `src/web/soak/soak.test.ts`: a result one takeoff under its entry fails with a
    message naming the seed and both counts; an equal one passes; a seed with no entry fails and
    says how to record one. `npm run test:smoke` and `npm run test:soak` pass against the recorded
    file.
  - Context: the sim is deterministic, so the match is exact; a tolerance would hide real changes.
    `MAX_ZAPS` stays as the stop for a runaway.

- [ ] **3.4 — Every baseline zap read and classed**
  - Scope: for each zap in 3.3's file, replay it and class it: the bot's own play, capacity, or a
    sim fault. The class and a one-line reason go beside the entry; each sim fault gets an
    `investigations/` note and Q's say on a task.
  - Depends on: 3.3
  - Acceptance: no zap in the baseline file is without a class and a reason, and a test fails on
    one that is. Q has seen the list.
  - Context: Phase 3 STATUS has carried "the soak's zaps (60 at full peak), still not read one by
    one"; 3.2 changes which zaps there are, so they are read once, here. Earlier readings:
    `investigations/1.14-zap-sweep.md`.

### Phase 4: See-and-avoid's hull

- [ ] **4.1 — Sweeps part by part, measured against the baseline**
  - Scope: `sweptStretches` in `src/sim/footprint.ts` hulls each part of the aircraft (fuselage,
    wing, tailplane) over a stretch separately, as `src/sim/reservations.ts` does for its own
    sweeps, and its callers in `src/sim/traffic.ts` and `src/sim/tow.ts` take the parts. Run smoke
    and the full soak; put takeoffs, zaps, gridlocks and collisions beside 3.3's baseline in STATUS.
  - Depends on: 3.3
  - Acceptance: a `footprint` test: over a straight stretch the new shape contains every sampled
    footprint, and leaves out a point ahead of the wingtip that the old hull included. The
    comparison table is in STATUS. Q's verdict: kept, with the baseline updated in the same commit,
    or reverted, with the figures kept in `investigations/`.
  - Context: the `reservations.ts` header records moving off the whole hull because it refused a
    way the aircraft cleared (seed 666's EVA1126). Whether the same hull in see-and-avoid causes
    waits and gridlocks is unmeasured; this task measures it. Related: 3A.22 and 3A.23 in
    `docs/plans/phase3/PLAN.md`.

### Phase 5: Loose ends

- [ ] **5.1 — The resolver's second search, measured**
  - Scope: time `resolveRoute` over the trips `npm run audit-routes` already generates for KJFK,
    and count its calls for one click-routed taxi (`src/sim/say-route.ts`). Write the figures to
    `investigations/`. If a resolve is over 2 ms at the median, or a click-route over 16 ms, skip
    the far search where it cannot change the answer (the near path is already under three times a
    lower bound on any route), leaving every audit verdict the same. Either way, correct the
    comment above the two searches in `resolveVia` (`src/sim/route.ts`), which says the far look
    runs only where the first fails.
  - Depends on: none
  - Acceptance: the note has the figures. If the code changed: `npm run audit-routes` output is
    identical before and after, the route tests pass, and the figure improved. If it didn't: the
    note says so against the thresholds, and the comment is corrected.
  - Context: the far search's result is needed whenever the near one finds a path, to tell whether
    it is three times shorter (`clearlyShorter`), so it can't just be dropped. Read
    `investigations/playtest-junctions.md` before touching `route.ts`.

- [ ] **5.2 — README and BACKLOG say where things stand**
  - Scope: `README.md`'s plan link points at a new short index, `docs/plans/README.md`: one line
    per plan folder, whether it's finished or active, and where its next step is (its STATUS, "Next
    Up"). `BACKLOG.md`: the entries marked Done, In PLAN, Taken up or Superseded move, whole, under
    a "Picked up" heading at the end, so the header's "not yet scheduled" is true of what's above
    it.
  - Depends on: none
  - Acceptance: the README link opens the index, and the index lists every folder under
    `docs/plans/`. Above "Picked up", `grep -cE '^- \*\*(Done|In PLAN|Taken up|Superseded)'
    BACKLOG.md` counts none. No entry's text is lost: the file's word count is the same before and
    after, apart from the new heading.
  - Context: PLAN checkboxes are never ticked, by design; don't "fix" them. Docs only: the checks
    for this task are a read-through, not the test suite.

- [ ] **5.3 — Nothing outside `spikes/` reads from it**
  - Scope: `spikes/voice-loop/test-set/script.md` is copied to `tools/voice-regression/` and
    `src/server/voice-regression.test.ts` reads it there. The ignored audio that tools read or
    write (`test-set/audio/`, `samples/`, and the probe's `results/pacing/`) gets a home outside
    `spikes/`, ignored the same way, with `src/server/smoke.ts`, `tools/voice-regression/run.ts`,
    `src/web/radio-bench/bench.ts` and `src/server/pacing-probe.ts` pointed at it. Existing local
    recordings are moved, never deleted. CLAUDE.md's line on `spikes/` then holds for data as well
    as imports.
  - Depends on: none
  - Acceptance: `grep -rnE "'spikes'|spikes/" src tools --include=*.ts` shows comments only.
    `npm test` passes with `spikes/` temporarily renamed. The radio bench still finds its clips in
    `npm run dev`.
  - Context: the recordings are Q's voice and are ignored by git, so a move is local and can't be
    undone from the repo: list each folder before and after, and ask Q before moving.
    `spikes/voice-loop/results/live/spend-log.jsonl` has shown 7 uncommitted lines since
    2026-11-23; ask Q whether to commit them before moving anything near it.

## Parallelizable Tracks

- Phases 1, 2 and 5 share no files with each other's tasks beyond `src/web/main.ts` (1.3, 1.4 and
  1.6 each touch it in different places), and none with runway-configs' remaining work. Every task
  in them is independent except 1.3 after 1.1 and 1.7 after 1.6.
- 3.1 is independent of everything.
- After runway-configs 4.1: 3.2, then 3.3, then 3.4 and 4.1 in either order.
