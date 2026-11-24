# PLAN: ATC Ground Control — Playtest fixes

_Drafted: 2026-11-23_

## Goal

Q plays a KJFK session and signs off on each of Q's playtest notes:
- the session starts at the first call
- selected aircraft (one, or several with Shift) each show, in their own colour, a panel card
  saying what the aircraft is doing and why it's waiting, and their path ahead
- every taxiway segment with an aircraft on it is lit
- an arrival's usable ramp entrances are drawn
- a departure's first taxi doesn't need the taxiway it's already on
- Q's refused routes at three KJFK junctions are accepted
- three voice fixes from 2.10's play are in
- tower's crossing answers are in the log, not on the radio

The typed console and the Pages build keep working.

## Context

- **Q's playtest notes (2026-11-23), the source for this plan:**
  1. an info window for the selected aircraft: the instructions it's following, where it is, its
     target time, who it's talking to (ground, tower, ramp), and what it's waiting on (crossing
     approval, can't go forward, instructions, a gate, a takeoff slot)
  2. instructions shown as the pilot understood them, not as typed or said
  3. a first taxi needs the taxiway the aircraft is already on
  4–6. B–F–Z, B–U–V (arrivals to T7) and F–A at T5 refuse commands
  7. too slow to start: start each seed where an aircraft first needs an instruction
  8. "RAMP: X waiting for a gate" comes too late; highlight the entrances, not only the gates
  Plus BACKLOG.md's path display (Q, 2026-11-23: selected aircraft only; Shift+click selects
  more, each in its own colour; every occupied taxiway segment lit in a muted colour), and fixes
  2–4 of `investigations/2.10-voice-play.md`, and tower's crossing answers made text only
  (Q, 2026-11-23).
- **Naming:** this isn't the PRD's Phase 3 ("Full session", PRD §14). That one comes next, with
  release times, the traffic manager and delay accounting, which give flights their target times
  (Q's note 1). Real airline schedules are the PRD's O-5 (a research item).
- **Tracking:** `docs/plans/playtest/STATUS.md` (iterate-plan pointed at this directory). Phase
  1's PLAN and STATUS stay at the root, Phase 2's in `docs/plans/phase2/`.
  - Phase 2's 2.11 (Q's voice run) and 2.14 (Nova-3 punctuation, Q's own session, in flight in
    `src/server/deepgram.ts`) are Phase 2's.
  - No task here edits `src/server/deepgram.ts` until 2.14 is committed.
- **Q's rule for hazards:** a hazard a player scanning moving traffic could see coming is the
  player's (the bot's in the soak), not a sim fault. P.3, P.4 and P.7 make those hazards
  visible. They don't change who's at fault.
- **The sim has what to show, mostly unexposed:**
  - `AircraftView` (`src/sim/sim.ts:361-399`) has: controller, status, clearance (`taxi`,
    `path`, `distanceM`), crossings, holdPosition, blockedBy, advisories.
  - Missing from the view: the aircraft's terminal (`Aircraft.terminal`, world.ts:411) and
    `awaitingHandoffSince`.
  - No reason for waiting is stored:
    - tower's reasons are private (`departureBlocked`, tower.ts:555-577)
    - crossing requests are in `world.tower.requests`
    - the departure queue is `world.tower.departures`
    - ramp's waiting arrivals are `world.ramp.waiting`
    - traffic stops set only `blockedBy` (movement.ts:167)
- **"What the pilot understood" is the sim's state, not the text:** the command isn't kept.
  `clearance.taxi` is the effective taxi, with corrections and hold-shorts merged (apply.ts).
  Readbacks are built the same way, from `command-applied` events (`src/web/game/voice.ts:160`).
- **Web:**
  - All CSS is inline in `src/web/index.html`. The side panel is `buildSidePanel`
    (`src/web/game/ui.ts:36`): bar, counters, log, console.
  - Selection is one callsign today: `selected` and `select()` in `src/web/main.ts:66-104`.
    Clicks come from `hitTest` (`src/web/map/hit.ts`), the selection ring and frame from
    `drawSelection` (draw.ts:177), and the gate highlight from `highlightGates` (main.ts:100).
  - The map only gets `MapAircraft` (`src/web/map/aircraft.ts:14`).
  - The pattern for drawing sim state: the exit cue (`committedExits`, sim.ts:428;
    draw.ts:122-153; set each frame at main.ts:154).
- **Routing:**
  - `resolveRoute` (`src/sim/route.ts:190`), `resolveVia` :222, `leadOut` :344, `walkItem` :591.
    2.13's 60 m look-ahead lives in `walkItem` and doesn't apply in `leadOut`.
  - Tests: `route.test.ts` (TEST airport), `route-kjfk.test.ts`.
  - The bot always names the first taxiway (`src/sim/test/routes.ts:10`).
- **Airport data:**
  - `data/airports/KJFK.overrides.json`'s `edges.patch` / `add` / `remove` (semantics:
    `src/airport/load.ts:12-24`). Every KJFK data change is cited in
    `docs/airports/KJFK-notes.md`, as Q14's are.
  - Check changes on `npm run render-airport -- KJFK` (`dist/maps/KJFK.html`, ids on hover).
  - Airports are data: no KJFK ids in `src/sim/` or `src/web/` outside tests.
- **Voice:**
  - `npm test` never calls a provider.
  - `npm run voice-regression -- --audio spikes/voice-loop/test-set/audio --variant terse`
    costs about $0.04. Run it only where an Acceptance line names it, and record the spend in
    STATUS. Its default variant is json, so pass `--variant terse` (terse is the game's).
- **The soak:** `npm run test:soak` (10 seeds at 0.75, sim faults only) stays green after every
  task that changes `src/sim/`.

## Non-Goals

- The PRD's Phase 3: schedules, release times, the traffic manager, delay accounting, strips.
- The drift report (`2026-11-21_DRIFT_REPORT.md`): PRD reconciliation is its own pass.
- The PRD's spoken "gate occupied" call (§4.3 step 5). Q, 2026-11-23: the entrance highlight
  and the panel line are enough.
- Nova-3 punctuation (2.14) and 2.11.
- Drawing paths for unselected aircraft (they show only as occupied segments, P.4).
- Changing who yields at a junction, or the soak gate.
- Making the bot drop the first taxiway it names (it keeps working either way).

## Tasks

- [ ] **P.1 — The sim says what an aircraft is doing and why it's waiting**
  - Scope: `src/sim/`. Add to `AircraftView` (or a `statusOf(sim, callsign)` query next to it):
    - its terminal
    - a single waiting reason, one of:
      - awaiting instructions (ground's, no clearance; at the departure hold with no handoff),
        and since when
      - holding short of a runway: crossing not requested / requested / held
      - stopped for traffic, with the blocker
      - awaiting a gate (in `ramp.waiting`)
      - in the departure queue, with tower's reason (expose `departureBlocked`'s reasons)
      - none
    - Each reason carries the tick its wait began, so the panel can show how long.
    - Derived from existing state. Nothing in the sim's behaviour changes.
  - Depends on: none
  - Acceptance:
    - New tests in `src/sim/` (TEST airport where possible), one per reason, each red first.
      Each builds the state and checks the reason and its start tick, and for traffic and tower
      the named blocker.
    - `npm run typecheck` exit 0; `npm test` green with no existing test edited;
      `npm run test:soak` green.
  - Context: P.3 and P.7 read this. Keep the reasons a closed union, so the panel can word them.

- [ ] **P.2 — Shift+click selects several aircraft, each in its own colour**
  - Scope: `src/web/main.ts`, `src/web/map/`. Selection becomes an ordered set:
    - a click on an aircraft without Shift selects just that aircraft, dropping any others
    - Shift+click adds an unselected aircraft or removes a selected one
    - a click on the map that hits no aircraft clears all, as Esc does
    - an aircraft that leaves the sim drops out
    - Each selected aircraft gets a colour from a fixed palette, kept while it stays selected.
      The palette avoids the role colours. The ring and data block frame (`drawSelection`) use
      it.
    - The console's callsign and the gate highlight follow the most recently clicked aircraft.
  - Depends on: none
  - Acceptance:
    - Unit tests for the selection set as a pure module:
      - click on an aircraft with several selected leaves only it
      - Shift+click add / Shift+click remove
      - click on empty map / Esc clear all
      - an aircraft leaving the sim drops out
      - colours stay stable while selected and are reused after
    - In Chrome at KJFK: three aircraft selected, screenshot. Q looks at it.
  - Context: P.3 and P.4 draw in these colours.

- [ ] **P.3 — A panel card for each selected aircraft**
  - Scope: `src/web/game/` and `src/web/index.html`. A fixed area in the side panel (Q's pick)
    with one card per selected aircraft, in P.2's order and edged in its colour. Updated about
    once a second, from P.1 and `AircraftView`:
    - callsign, type, terminal, role, destination
    - who it's talking to (ground, tower, ramp)
    - where it is, in words, from `junctionName` / the edge's name ("on B, north of F")
    - the active instructions as the sim holds them:
      - route, hold-shorts, crossings, hold position, handoff
      - worded from `clearance.taxi`, never from the typed or heard text (Q's note 2)
    - the waiting reason, worded, with how long it has waited ("waiting 2:10")
    - No selection shows nothing. Many selections scroll, and the log keeps room.
  - Depends on: P.1, P.2
  - Acceptance:
    - Unit tests for the wording function: a taxi with a correction shows the corrected route,
      not the original text; each waiting reason has its line.
    - In Chrome at KJFK seed 5:
      - WJA3571 selected before and after a taxi, then while holding short, with screenshots
      - two aircraft selected, screenshot
    - Q looks at it.
  - Context: the target time Q asked for comes with the PRD's Phase 3 release times. Until then
    the card shows time spent waiting (Q, 2026-11-23).

- [ ] **P.4 — The path ahead of selected aircraft, and occupied taxiway segments**
  - Scope:
    - `src/sim/`:
      - a query giving an aircraft's track ahead as polylines. A ground-cleared aircraft uses
        `clearance.path` past `distanceM`. Ramp and tower movements (pushback, taxi-in,
        rollout, line-up) use their track ahead, as `committedExits` does for exits.
      - a query giving the occupied taxiway segments: for every aircraft on a taxiway, moving or
        stopped, the segment it's on, from the junction behind it to the junction ahead. A
        junction is a node where the taxiway meets another. An aircraft spanning a junction
        occupies both segments.
    - `src/web/map/`:
      - for each selected aircraft, draw its whole path ahead in its P.2 colour, in the exit
        cue's dashed style
      - draw every occupied segment in one muted colour, less bold than the selection colours
        and the paths, under them
  - Depends on: P.2
  - Acceptance:
    - Sim tests, each red first:
      - a cleared taxi's path shrinks as it moves, and is empty once it stops at the end
      - a pushback and a taxi-in each have a track
      - an aircraft mid-segment occupies exactly that junction-to-junction segment; one across a
        junction occupies both; one holding short still occupies its segment; one on a ramp lane
        or a runway occupies no taxiway segment
    - In Chrome at KJFK seed 5: two selected aircraft, one taxiing out and one taxiing in, plus
      other traffic, with screenshots. Q looks at it.
  - Context: Q, 2026-11-23: the segment, not the whole named taxiway (whole taxiways like A and B
    would light most of the field at peak), and any aircraft on it, not only moving ones.

- [ ] **P.5 — The first taxi knows where the aircraft is**
  - Scope: `src/sim/route.ts`.
    - At a ramp handoff, the aircraft's way out along the entrance's named stub counts as the
      taxiway it's on, whatever the ramp lane is called: unnamed, OUTER/HEAVY/INNER at F, or H at
      A10. So "taxi 31L via A …" from VV works as "via VV A …" does.
    - Naming the stub keeps working.
    - A refusal never names a ramp lane.
  - Depends on: none
  - Acceptance:
    - A sweep test in `route-kjfk.test.ts`: for every departure-use ramp handoff and each runway,
      a route that names the stub and the same route without it either resolve to the same path,
      or both refuse with the same reason.
    - The TEST-airport case at `route.test.ts:439-449` passes unedited.
    - typecheck, `npm test` and the soak green.
  - Context:
    - Today `resolveVia` takes `current` from the arrived edge's name (route.ts:227).
    - `leadOut` walks only unnamed edges or ones named `current` (:348-354).
    - Measured refusals:
      - "taxiway A can't be reached from VV south-west of A" (unnamed lane)
      - "taxiways OUTER and A don't meet" (F)

- [ ] **P.6 — The three junctions Q found**
  - Scope: investigation first, in `investigations/playtest-junctions.md`:
    - Q hit most of these in typed sessions before voice, which weren't logged. So the commands
      are reconstructed, not found:
      - probe each junction on HEAD with the commands a controller would give, in both
        directions, with and without turns, and from where traffic comes from (departures from
        T5/T7, arrivals to T5/T7)
      - list each refusal or odd path with its message
      - `investigations/2.10-voice-play.md` has two of B–U's from the voice sessions
    - **Bring Q the list.** Q picks the ones that match what Q hit, and the path Q expected for
      each. 2.13 or P.5 may have fixed some already.
    - Then, for each junction, decide whether it's a data fix (name or add an edge, cited in
      `KJFK-notes.md` against the FAA diagram) or a routing rule, and fix it in
      `data/airports/KJFK.overrides.json` and/or `src/sim/route.ts`.
    - The junctions:
      - B–F–Z: B and Z share no node. The unnamed fillet `w403530911-n45298965-n4058789617` and
        73 m of F join them. Q: "it should really be that unnamed section to the left to do
        straight B–Z".
      - B–U–V toward T7: U and V don't meet. Routes through U's fork at A go round A or are
        ambiguous.
      - F–A at T5: northbound "A F" takes the fillet right; "F:left" as the first item fails
        (2.13's look-ahead isn't in `leadOut`).
  - Depends on: P.5 (the F–A case's first-item failure is in `leadOut`, which P.5 changes)
  - Acceptance:
    - The investigation has, for each junction: the commands probed, what each did on HEAD, Q's
      picks with the expected paths, and the cause (data or routing).
    - Each of Q's picks resolves to Q's expected path, as a test in `route-kjfk.test.ts`, red
      first.
    - Any data change is drawn on `render-airport`, and Q confirms it against the FAA diagram.
    - Q confirms the paths at the end.
    - 2.13's whole-KJFK sweep (:271) still passes. typecheck, `npm test` and the soak green.
  - Context: never guess what Q meant. A junction where no probe reproduces a problem goes back to
    Q as that, not as "fixed".

- [ ] **P.7 — Ramp entrances that can take an arrival**
  - Scope:
    - `src/sim/`: a query, per ramp entrance serving an arrival's terminal, giving the gates
      reachable from it (a loop over `gatesFor(sim, cs, entranceId)`, ramp.ts:1008). P.1's status
      gains "no gate free at the terminal" for an arrival that isn't yet at an entrance.
    - `src/web/map/`: draw ramp entrances (they're not in the `Scene` today). For the most
      recently clicked arrival, its terminal's entrances get two styles: one with a gate it can
      take, one with none. This sits beside today's gate highlight (main.ts:100-104).
    - P.3's card words the new status.
  - Depends on: P.1, P.3
  - Acceptance:
    - A sim test on KJFK T8: with the entrance-S case from
      `investigations/ramp-stuck-arrivals-seed666.md`, the entrances with and without gates match
      `gatesFor` per entrance.
    - A sim test: an arrival on final whose terminal has no gate free shows the new status.
    - In Chrome: an arrival on final selected, with a screenshot of the entrances and its card.
      Q looks at it.

- [ ] **P.8 — Start at the first call**
  - Scope: `src/web/game/session.ts` / `main.ts`.
    - At session start, run the sim headless (`step`) until the first event where a pilot calls
      ground. Then snapshot, so the map and `previous`/`current` match.
    - The log keeps the lines up to there. The radio plays only the call itself, not the backlog.
    - The clock shows the real sim time.
  - Depends on: none
  - Acceptance:
    - A test over KJFK seeds 1–10: the session opens at the tick of the first ground call, which
      is the log's last line and the radio's first. A second session on the same seed opens at
      the same tick.
    - In Chrome at KJFK seed 5: the first call arrives within a second of load.
    - Phase 1's manual test (`docs/phase1-manual-test.md`) is updated for the new start.
  - Context:
    - Gotcha: `step(session.sim, N)` alone leaves `previous`/`current` stale and leaves the
      events to the next `advance`.
    - Today the first call comes about 2–4 minutes in (traffic.ts:174).

- [ ] **P.9 — Route names checked against the airport**
  - Scope: `src/voice/answer.ts` (`readTerse`). After parsing, every route name must be a
    taxiway at the airport.
    - A name that isn't one, but splits into ones that exist and connect (`BJ` → `B J`; `CC1` →
      `C C1`), is split.
    - Otherwise the answer is "say again".
  - Depends on: none
  - Acceptance:
    - Tests in `answer.test.ts`, each red first: Fact 3's cases (`BJ`, `CC1`, `U1 R:U1`) and an
      invented name.
    - One `voice-regression --variant terse` run, after 2.14 is committed, scoring at least
      2.10's 29 of 33, with the spend in STATUS.

- [ ] **P.10 — A transmission naming no flight gets "station calling Ground"**
  - Scope: `src/voice/prompt.ts` (terse rules :74-118), plus a reader check if the model can't
    be relied on. A transmission with no callsign gets `?`, never a guessed flight.
  - Depends on: none
  - Acceptance:
    - Prompt tests for the rule.
    - A paid text-only check: 5 transcripts with no callsign, sent through the interpreter, all
      answer `?` (~$0.01, spend in STATUS).
    - If any guess a flight, add the reader check and test it.

- [ ] **P.11 — "lima" for "left"**
  - Scope:
    - The free search from 2.10's theory 1: the 2.9/2.10 regression transcripts and
      `voice-logs/`, for "lima" where the script says "left".
    - Write it up in `investigations/2.10-voice-play.md`.
    - Bring it to Q with a recommended fix, e.g. a `left` hint, or reading `lima` as left before
      a runway number or after a taxiway.
    - Build the fix Q picks.
  - Depends on: none
  - Acceptance:
    - The findings section, with counts.
    - Q's decision recorded in STATUS.
    - If a fix is built, its tests, red first.

- [ ] **P.12 — Tower's crossing answers are text only; tower's voice becomes a pilot's**
  - Scope: `src/web/game/voice.ts`, `src/voice/lines.ts`, `src/voice/voice-assign.ts`, and
    whatever else carries tower as a speaker:
    - Tower's answers to crossing requests go in the event log as today, but never on the radio.
      That's `crossing-approved` (with its "Ground, Tower, …" callback), `crossing-held`,
      `crossing-unable` and `crossing-cancelled`. No speak request is made for them.
    - These are tower's only spoken lines (`lines.ts:344-354`), so tower stops being a speaker.
      Remove the dead code: `TOWER_VOICE`, the `tower` speaker and its voice choice
      (`voice.ts:133`), `lines.ts`'s tower line builder and the callback wording, and any
      tower-only warm-up or session-log handling.
    - Daniel (ElevenLabs), tower's voice since Q's call of 2026-11-22, joins `PILOT_VOICES`. The
      ElevenLabs share then has Daniel, Rob and Russell.
    - Pilots' lines and the event log's text are otherwise unchanged.
  - Depends on: none
  - Acceptance:
    - Tests, red first:
      - in `voice.test.ts`, each of the four events gives its log line and no radio line or
        speak request, and a pilot's call queued after one still airs
      - in the voice-assign tests, Daniel can be assigned to a pilot, and neighbouring flights
        still get unlike voices
    - `grep -rn "TOWER_VOICE\|'tower'" src/voice src/web/game` finds no speaker use left. Any hit
      is a sim or log concept, named in STATUS.
    - In Chrome at KJFK seed 5 with the voice server:
      - a crossing requested with T is approved in the log, nothing plays, and the session log
        has no tower speak row
      - a flight voiced by Daniel is heard, if one comes up in the session (otherwise say so)
    - typecheck and `npm test` green.
  - Context:
    - Q, 2026-11-23: "a waste of airtime and money". On the voice: "retaining the voice like that
      would be dead code — repurpose it into another pilot voice option, otherwise remove it".
    - Fallback: if Daniel can't serve as a pilot, e.g. warm-up or cost makes it a poor fit, remove
      it from `VOICES` instead and say why in STATUS.
    - It supersedes BACKLOG.md's deferred "splice tower's crossing approvals": mark that item
      superseded.
    - A held crossing approved later is now silent, so the player sees it in the log, and in
      P.3's card once P.1 and P.3 are in.

- [ ] **P.13 — Q's playtest**
  - Scope: Q plays KJFK, by voice or typing, for at least 20 minutes and checks each of the 8
    notes and P.12.
  - Depends on: P.1–P.12
  - Acceptance: Q's verdict on each note recorded in STATUS. New notes go to BACKLOG.md.

### Added from P.13's play (Q, 2026-11-23: "do them now")

- [ ] **P.14 — No arrival call once already handed off**
  - Scope: `src/web/game/voice.ts` (and `src/voice/lines.ts` if needed). Two calls stay in the
    event log but aren't spoken:
    - a departure's "holding short of 31L at Z" at its departure hold, when it has already been
      handed to tower ("monitor/contact tower")
    - an arrival's "at the T7 ramp entrance W", when it has already been handed to ramp
  - Q: "i tend to tell pilots they can monitor [tower] as they make their way down the final
    taxiway. i don't need them to tell me when they're holding short of the runway they're
    about to depart from"; and "off the radio, still in log. the same should be done for
    aircraft arriving to their ramp that have already been told to switch".
  - Depends on: none
  - Acceptance: tests (red first):
    - each call isn't aired when handed off before arriving, and is still logged
    - without the handoff, each is aired as today

- [ ] **P.15 — 31R arrivals mostly take U1–U3**
  - Scope:
    - airport data: a weight per arrival exit in a runway configuration, beside `arrivalExits`
      (`src/airport/types.ts`), loaded and validated
    - `src/sim/tower.ts` `decideLanding`: picks among the in-range exits by weight, with the one
      random draw it makes today
    - `KJFK.overrides.json`: the 31s, U1–U3 weighted about 4× the others (cited in
      `KJFK-notes.md`)
  - Q: "the 31R arrivals should highly prefer the U1-U3 exits, it seems to always pick whiskey on
    the right and that adds an unnecessary runway crossing"; "weighted, mostly U".
  - Depends on: none
  - Acceptance:
    - a test that over many 31R landings at KJFK the U exits are taken about 4× as often as the
      others, among those in range
    - no weights means today's uniform pick, and the same draws, so TEST's tests are unchanged
    - `npm run test:soak` green
    - the 31R capacity test still passes
    - if any existing test's exact exit changes, stop and report

- [ ] **P.16 — Calling a pilot drops their queued calls**
  - Scope: `src/voice/radio.ts`, `src/web/game/voice.ts`. When the player transmits to a flight,
    that flight's calls still waiting in the radio queue are dropped. One already airing finishes.
    The log is unchanged.
  - Q: "if i'm getting ahead of the pilots, i might call out a crossing before the pilot has
    actually had a chance to ask. if i call a pilot it should cancel any queued messages from
    them".
  - Depends on: none
  - Acceptance: tests (red first):
    - a queued call from DAL4 is dropped when the player calls DAL4
    - the readback still airs
    - another flight's queued call stays
    - one already airing isn't cut

- [ ] **P.17 — Keys 1, 2, 4 set the speed**
  - Scope: `src/web/game/hotkeys.ts`, `src/web/main.ts`. 1, 2 and 4 set 1×, 2× and 4× (and the
    buttons show it), not while typing in the console.
  - Q: "i want to press 1 2 and 4 to automatically make the game switch to those speeds".
  - Depends on: none
  - Acceptance:
    - `hotkeys.test.ts`: 1/2/4 map to the speeds, and nothing in a text field (red first)
    - in Chrome, pressing 4 shows 4× and the clock runs faster

### Replacing P.15 (Q, 2026-11-23)

P.15's data weights are dropped. Q: "an ideal endstate is i am able to tell the tower which exits i
would like them to prioritize, and they will always pick them if they meet the other conditions
and are not occupied". That's P.19. P.18 makes far exits practical.

- [ ] **P.18 — Rollout: brake early, then roll at a runway speed**
  - Scope: `src/sim/tower.ts` (the rollout plan and the exit choice's braking test, around
    `ROLLOUT_DECEL_*` and `planExit` / `decideLanding`).
    - Today: one constant deceleration from touchdown to the exit's speed at the exit. Exits
      needing under 1.2 m/s² are left out, as too slow.
    - The new model: brake from touchdown at a fixed rate (about autobrake MED) down to a runway
      rollout speed. Roll at that speed. Then slow to the exit's turn speed (`EXIT_SPEEDS_KT`) in
      time for the exit.
    - An exit is usable if it can be made braking no harder than the maximum, so far exits come
      back in.
    - Q: "it should be touchdown at high speed with braking covering a lot of ground at first
      while the plane is still at high speed, until it comes down to the fastest taxi speed it
      can, at which point it travels that speed the rest of the way".
    - Landing long on purpose isn't modelled (not normal practice).
  - **Measure first (Q's pick):**
    - runway occupancy, threshold to clear, per 31L and 31R exit
    - 31R capacity (`tower-capacity.test.ts`)
    - a 0.75 soak sweep
    - at rollout speeds of 30, 40 and 60 kt
    - Q picks the speed from the numbers.
  - Depends on: none
  - Acceptance:
    - the measurements in `investigations/rollout-model.md`, and Q's pick in STATUS
    - tests, red first: a far exit is now usable; occupancy per exit matches the model's own
      arithmetic
    - existing tests that pin the old model (e.g. "braking between 1.2 and 3.5 m/s²") are
      changed only with Q's OK
    - `npm run test:soak` green at the chosen speed

- [ ] **P.19 — Tower's exit priorities, set by the player**
  - Scope:
    - A console command for a standing, ordered priority list per runway end. For example
      `tower exits 31R U2 U3 C5` sets it, and `tower exits 31R` clears it. Use the terse
      parser's command form.
    - The list is kept in the sim's state and shown in the side panel.
    - Tower always takes the first listed exit that's usable and clear, under the P.18 model and
      `leadOffClear` (Q: "not occupied"). Otherwise it picks as today.
    - Exits are named as the map labels them; unnamed exits need a spoken name or are left out:
      the plan says which.
  - Depends on: P.18 (the choice runs through the new usability test; both edit `decideLanding`)
  - Acceptance:
    - tests, red first: a listed usable and clear exit is always taken; a listed one that's
      occupied or unusable is skipped for the next; no list means today's pick; the command
      parses, sets, clears and errors clearly on an unknown exit
    - in Chrome: set a list for 31R and watch a few landings take it

### Added from P.13's play: radio (Q, 2026-11-23)

Q: "two radio feedbacks that would greatly improve the experience".

- [ ] **P.20 — "Negative, via …" keeps the destination of a refused taxi**
  - Today: a taxi the pilot can't follow (unable, or ambiguous) leaves the clearance it had before.
    So `neg via …` then either says "no taxi clearance to correct", or corrects the *old*
    clearance's destination.
  - Q: "if the route doesn't work, or they misinterpret me, i should be able to just say the route
    again without telling them 'taxi 31l' again"; "i still say 'negative, via ..' and say the
    correct route, but the destination stands even if it wasn't available given the previous
    (incorrect) route".
  - Scope:
    - `src/sim/apply.ts` (`applyTaxi`, `applyCorrection`), and the aircraft state in
      `src/sim/world.ts` (covered by the state hash)
    - the pilot keeps the last taxi it was given and couldn't follow
    - a correction right after that corrects that taxi: its destination (and its hold-shorts)
      stand unless the correction gives new ones
    - once a taxi or correction is applied, the refused one is forgotten
    - the misread-readback case already works (the readback is the clearance); it's kept as is
  - Open, for the task's plan:
    - does a refused one expire (time, or the next unrelated instruction)?
    - does the voice prompt's `neg` wording need a line about it?
  - Depends on: none
  - Acceptance: tests, red first:
    - with no clearance: an unable `taxi 31L via X`, then `neg via A B`, gives a clearance to
      31L via A B
    - with a clearance to the ramp: an unable `taxi 31L via X`, then `neg via …`, goes to 31L,
      not the ramp
    - after a refused taxi then an applied one, `neg via` corrects the applied one
    - existing correction tests unchanged

- [ ] **P.21 — Pilots don't call while an exchange is going on**
  - Today (`src/voice/radio.ts`): a queued pilot call airs 0.5 s after a readback ends
    (LINE_GAP_MS), so a pilot can call between the readback and the player's next word.
  - Q: "they should follow FAA etiquette - they won't call me until i've finished an exchange with
    another aircraft"; asked what counts: "readback + my turn, but holding for long time (10s)".
  - Scope: `src/voice/radio.ts` (and `src/web/game/voice.ts` for which calls want an answer):
    - after a readback, other pilots' calls wait up to 10 s
    - the player keying up in that time continues the exchange (the window starts again after
      the next readback)
    - a pilot's own call that wants an answer ("ready to taxi") holds the frequency up to 10 s for
      the player's answer
    - readbacks are never held
  - Open, for the task's plan:
    - which calls want an answer
    - whether tower's calls (crossing approved / hold) wait too
    - whether the window ends early when the player talks to a different aircraft (that starts a
      new exchange anyway)
    - a consequence to check in play: in a busy session, queued calls only get in after 10 s of
      quiet. P.16 already drops a pilot's queued calls once the player calls them.
  - Depends on: none (P.20 is sim-only, so the two don't share files)
  - Acceptance:
    - `radio.test.ts`, red first:
      - a call queued during a readback waits 10 s after it
      - keying up within 10 s keeps it waiting
      - after 10 s of quiet it airs
      - a pilot's call that wants an answer holds others for 10 s
      - readbacks aren't held
    - existing radio tests changed only where they pin the 0.5 s gap after a readback, with Q's OK

## Parallelizable Tracks

- **Sim and UI:** P.1 and P.2 → P.3 → P.7. P.4 needs only P.2. P.2, P.3, P.4 and P.7 all touch
  `main.ts` and `src/web/map/draw.ts`: merge-conflict risk only.
- **Routing:** P.5 → P.6.
- **Start:** P.8.
- **Voice:** P.9, P.10, P.11, P.12. P.9 and P.10 both touch `src/voice/`, lightly. P.9's paid
  run waits for 2.14.
