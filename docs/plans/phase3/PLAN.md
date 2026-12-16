# PLAN: ATC Ground Control — Phase 3, Full session

_Drafted: 2026-12-05_

## Goal

Q plays a 30+ minute peak KJFK session end to end by voice: setup screen, traffic at the chosen
level, release times and ground stops, pilot mistakes, ATIS, strips and the radio log, tugs for
gridlock, and a trustworthy end-of-session report with delay accounting. `npm run test:soak`
passes at full peak. Mouse-drawn routes make Q's own testing faster along the way.

## Context

- **Spec:** `docs/prd/ground-control-v1.md`, reconciled 2026-12-05. Phase 3 is §10's row plus its
  "Progress" note. The reconciliation's decisions: `docs/prd/drift-2026-12-05.md` and PRD §14.
- **Tracking:** `docs/plans/phase3/STATUS.md` (iterate-plan pointed at this directory). Earlier
  plans: root `PLAN.md` (Phases 0 and 1), `docs/plans/phase2/`, `docs/plans/playtest/`,
  `docs/plans/radio-fx/`.
- **Q's ground rules from earlier plans:**
  - Q decides player-facing choices by playing. Where a choice is open, build both behind a dev
    switch and keep today's default until Q picks. The pattern: `parseInterpParam` /
    `parseRadioFxParam` (`src/web/game/params.ts`), parsed in `main.ts` under
    `import.meta.env.DEV`.
  - A hazard a scanning player could see coming is the player's, not a sim fault (PRD §4.8).
  - Airports are data: no KJFK ids in `src/sim/` or `src/web/` outside tests.
  - `npm test` never calls a provider. A paid run (`npm run voice-regression`, about $0.04) only
    where an Acceptance line names it, with the spend recorded in STATUS.
- **One command path.** Every player command, typed, spoken or drawn, goes through the same path
  (`submit()`, `src/web/game/session.ts:209`, or `applyHeard` for voice), so strips, logs and
  the report never depend on where a command came from.
- **Pilot wording stays templated.** New pilot lines in Phase 3 (the release-time call, mistakes,
  ground-stop readbacks) are built in `src/voice/lines.ts` from fixed pieces (callsign, numbers,
  names), with no free-form generation. That keeps pre-rendered voice clips possible later
  (`BACKLOG.md`, Voice, "pre-rendered pilot clips").
- **Checks for each task** (Q, 2026-12-11: the full soak after every task took most of an hour and
  found little). This replaces "The soak 10 of 10" in the Acceptance lines below, except 3B.7's and
  later playtests'.
  - **Every task:** typecheck, `npm test`, and `npm run test:smoke` (the soak's seeds 1–3, 120 min each).
    About 5 minutes.
  - **A task that changes how aircraft behave:** also the full soak, `npm run test:soak`, its
    takeoffs and zaps against the last one's. About 20 more. (Since 3B.7 it's at full peak, so it
    replaces the load-1 sweep.)
  - **A specific bug:** a targeted scan of that case, not more sweeps.
  - **Before a playtest:** the full soak. It also runs the unit suite's slow tests with all their
    seeds (`src/sim/test/deep.ts`); `npm test` runs a few.
- **The soak:** 10 seeds × 180 min, at full peak with its release times and new ones (3B.7; no
  ground stops). It gates on sim faults only (`src/web/soak/soak.ts`); stuck aircraft are zapped
  and logged. The bot (`src/sim/test/bot.ts`) issues terse commands and
  throws on any "unable". **A task that adds something the bot meets (release windows, ground
  stops, line exits) updates the bot in the same task.**
- **What exists (code map, 2026-12-05):**
  - *Routes and input:* `resolveRoute(index, taxi, start)` (`src/sim/route.ts:190`); terse syntax
    in `docs/terse-syntax.md` (e.g. `DAL4 taxi 31L via A R:KE hs B`); map clicks via `hitTest`
    (`src/web/map/hit.ts`); selection in `src/web/game/selection.ts`; path drawing in
    `src/web/map/paths.ts` and `draw.ts`.
  - *Traffic:* split. The web layer builds streams (`trafficFor`, `src/web/game/traffic.ts`;
    `TRAFFIC_RATES` keyed KJFK/TEST; `FLEETS` airline → types). The sim spawns from them
    (`towerSpawns`, tower.ts:354; `rampSpawns`, ramp.ts:348). The soak's `PEAK` is in
    `src/web/soak/traffic.ts` (31L 15, 31R 25 arrivals, 41 departures an hour). Seeded throughout.
  - *Session:* `createSession` (`session.ts:84`) never passes a configuration. The default is
    re-derived in session.ts:122, traffic.ts:126, main.ts:236 and `src/voice/context.ts:101`. No
    setup UI.
  - *Release times:* C12 commands parse and are stored on `ac.advisories` (apply.ts:84–95);
    nothing reads them but readback phrasing. Tower: `acceptDepartures` (tower.ts:532),
    `decideDepartures` (546), `lineUp` (567), `startRoll` (651); `DepartureHold` kinds in
    world.ts:292. No release check.
  - *Lines, pads, penalty box:* in data (`HoldingArea`, `DepartureLine` with `exits`; KJFK:
    `line31L` exits H and J, `line31R` exit Y, kilo and zulu pads, penalty box quebec). Routes to
    them resolve (route.ts:992–1024). No sim notion of "in line": tower owns only the aircraft at
    the front hold.
  - *Ramp:* no metering hook. `rampDecide` (ramp.ts:810) and `readyTick` are the plug point
    (ramp.ts:93 and 135 say so).
  - *ATIS:* no letter state. A check-in's `atis` is always null.
  - *Pilot mistakes:* none. Readbacks are built from the sim's `command-applied` events
    (`src/web/game/voice.ts:166–180`); commands.ts:129 says the clearance is "the version the
    pilot will fly … including any mistake". C8 corrections and `refusedTaxi` exist (apply.ts).
  - *Score:* `src/sim/rules.ts` (collision; unauthorized crossings, recorded but shown nowhere;
    gridlock, `GRIDLOCK_S` 60, ends the session); `src/sim/score.ts` (totals, 15-minute peak);
    `session-end.ts` is a banner only. No delay accounting. `MapAircraft.delayed` is hard-coded
    false (session.ts:281); `DELAYED_COLOR` exists.
  - *UI:* the side panel (`src/web/game/ui.ts`): bar, counters, exit priorities, cards
    (`card.ts`), event log (`event-log.ts`), console. CSS inline in `src/web/index.html`. Hotkeys
    in `hotkeys.ts`: Space, T, P, Esc, Enter, 1/2/4.
  - *Backward motion:* only pushback (`rampMove`, ramp.ts:1279). See-and-avoid treats a
    pushback's sweep as occupied (`traffic.ts` header).
  - *Crossing yield:* `goesFirst` in `src/sim/traffic.ts` (about line 458), clause
    `a.tower !== b.tower`. No sim option is plumbed from the URL today; one would go
    `SimOptions` (sim.ts:69) → `createSession` → `play()`.
  - *Session logs:* written only by the dev voice server (`src/server/session-log.ts`). Typed
    commands get no transmission row.
  - *Dead code:* `src/web/map/demo.ts` is imported only by its own test.
- **Worktree agents** start from origin/main, which is behind local main: a brief for one starts
  with a fast-forward-only step 0.
- **Seed 3's THY2797** (`BACKLOG.md`, Sim), a possible sim fault, may surface at full peak in
  3B.7. If it does, it's investigated there.

## Non-Goals

- Pre-rendered voice clips and a hosted, keyless build (`BACKLOG.md`, Voice). Only the
  templated-wording rule above guards them.
- Phase 4: the in-game reference, template variety, the 4s, real flight numbers and schedules
  (O-5), follow / give-way.
- Later: delay folded into the score, accents by airline region, local AI backends, LGA or PIT
  playable, runway changes mid-session.
- Voice on the hosted build.
- Changing junction yield anywhere other than 3D.1's runway-crossing switch.
- The two T7 stands' B777-300ER data.

## Tasks

### Phase 3A: The session loop

- [ ] **3A.1 — Drawn routes become terse commands**
  - Scope: a pure function beside `src/sim/route.ts`, using the airport index (airport-agnostic).
    A path drawn on the taxi graph (start, edges, ending at a runway hold, ramp entrance, pad or
    penalty box; plus hold-short and crossing marks) becomes a terse command: every taxiway named
    (PRD §7), `R:` / `L:` only where needed, `hs` and `cross` marks.
  - Depends on: none
  - Acceptance:
    - A KJFK property test over N seeded random legal paths: every generated command resolves,
      through `resolveRoute`, to exactly the drawn edges.
    - A turn direction appears only where leaving it out would resolve differently or make the
      pilot ask.
    - A TEST-airport test for the hold-short and crossing marks.

- [ ] **3A.2 — Draw routes with the mouse**
  - Scope:
    - With an aircraft selected, clicks along taxiways extend its path along the taxi graph
      (shortest way to the clicked point), previewed in its selection colour. Modifier-clicks mark
      a hold-short or a crossing. Enter or right-click sends; Esc cancels.
    - The command goes through the console's `submit()` path, and its terse text shows in the log.
    - Keys for the commands Q uses most: handoff, hold position, continue (T already requests a
      crossing).
    - Available in every build.
  - Depends on: 3A.1
  - Acceptance:
    - Unit tests: clicks snap to the graph; the path a click sequence builds; the modifier marks.
    - Manual at KJFK: a departure's taxi with a hold-short drawn and sent, then a handoff by key,
      without typing.
  - Context: drag versus click-by-click is Q's call by playing. Default: click-by-click.

- [ ] **3A.3 — Traffic levels in airport data**
  - Scope:
    - A runway configuration's peak rates move into airport data: arrivals per landing runway
      end, departures, terminal weights. KJFK's values are today's soak `PEAK` and
      `soakTraffic`'s weighting. Also the fractions for light, moderate, busy and peak (PRD §4.1).
    - `trafficFor` and `soakTraffic` read them. Remove `TRAFFIC_RATES`.
    - The list of loadable airports comes from data (an index in `data/airports/`), not
      `AIRPORT_IDS` (`src/web/map/airports.ts`). Fix `startupLines`.
    - Delete the dead `src/web/map/demo.ts` and its test.
  - Depends on: none
  - Acceptance:
    - `grep -rn "KJFK" src/web --include=*.ts` outside tests and `src/web/soak/` shows comments only.
    - The scoring-path test's `stateHash` is unchanged.
    - A test: each level's rates are its fraction of the data's peak.
    - The soak 10 of 10.

- [ ] **3A.4 — Setup screen**
  - Scope:
    - A screen before play (`src/web/game/`, `main.ts` `play()`) choosing runway configuration
      (from data), traffic level (3A.3), pilot error rate (low by default; stored on the session,
      no effect until 3C.2) and seed.
    - The chosen configuration goes through `createSession` to `createSim`; the four web and voice
      re-derivations read the session's choice.
    - URL params (`?seed=`, a new `?level=`) still work and can skip the screen.
  - Depends on: 3A.3
  - Acceptance:
    - Unit tests: a setup choice → the configuration and per-level rates passed to `createSim`.
    - `grep -rn defaultConfiguration src/web src/voice` shows only the setup default.
    - Manual: the screen appears, and a "busy" KJFK session reaches its first call.

- [ ] **3A.5 — End of session and the report**
  - Scope:
    - An "End session" control. The report (PRD §4.8 mockup) on the player's end, a collision or
      a gridlock: departures and arrivals at gate (total, average, 15-minute peak; combined and
      separately) and unauthorized crossings, which also join the live counters.
    - The report is a list of rows that later tasks extend: tows (3A.8), missed windows and ATC
      delay (3B.6), uncaught mistakes (3C.3).
    - With the voice server running, the report is also a session-log row.
  - Depends on: none
  - Acceptance:
    - A unit test: a scripted TEST session with known takeoffs, arrivals and one unauthorized
      crossing yields exactly those rows.
    - Manual: "End session" in the browser shows the report, its numbers matching the counters.

- [ ] **3A.6 — Flight strips and the status bar**
  - Scope:
    - Strips (PRD §5) for each aircraft the player is working (check-in or clear-of-runway until
      handoff), grouped Departures / Arrivals. Each shows callsign, type, runway or gate, **the
      instruction as the game understood the player** (new: a per-aircraft record of the last
      understood command, kept in the web layer, since the sim doesn't keep commands),
      hold-shorts, crossing-request state and gate status. Release and delay flags are slots 3B
      fills.
    - Clicking a strip selects the aircraft (the map's selection).
    - A status bar: clock, configuration, pending tower requests, counts. ATIS (3C.1) and notices
      (3B.5) come later.
    - Layout C per the PRD mockup. Cards stay for selected aircraft.
  - Depends on: none
  - Acceptance:
    - Unit tests for the strip model: which aircraft, grouping, text after a taxi, a correction,
      a handoff, and the same text for a typed and a drawn (3A.1) command.
    - Manual at KJFK: a check-in adds a strip, a handoff removes it, a click selects.

- [ ] **3A.7 — The radio log on a toggle**
  - Scope:
    - A transcript of the frequency (PRD §5): every aired pilot line, and every player
      transmission paired with what the game heard (voice) or its text (typed or drawn). Hidden
      by default; a key toggles it.
    - Typed and drawn transmissions also get session-log rows when the voice server runs (today
      only spoken ones do).
  - Depends on: none
  - Acceptance:
    - Unit tests on the log model: order (a player line, then its readback; back-to-back
      transmissions) and a typed line paired with its text.
    - Manual: the key toggles it.
  - Context: **open question:** whether the always-visible event log stays beside it. Default:
    it stays.

- [ ] **3A.8 — Tugs**
  - Scope:
    - A `tow` command (terse `DAL4 tow`; a tow key on the selected aircraft). After a delay (PRD
      "a few minutes"; the value is the builder's), a drawn tug pulls the aircraft backward along
      its path to the nearest node where it can turn or take another way, then leaves. The
      aircraft waits for instructions.
    - Gridlock is still detected and logged but no longer ends the session. Tows are counted (a
      report row).
    - Model the backward motion and its swept ground on pushback (`rampMove`; traffic.ts's
      pushback rule).
  - Depends on: none
  - Acceptance:
    - Sim tests on TEST: a nose-to-nose gridlock; one aircraft towed back to a node with a free
      way; the other proceeds; the tow counted; the session doesn't end; traffic gives way to the
      tow's sweep.
    - The soak 10 of 10.

- [ ] **3A.10 — Warm start: gates seeded mid-turnaround** (added 2026-12-06, Q)
  - Scope:
    - At session start, when turnarounds are on (the game; the soak has none), the ramp places
      parked aircraft at gates as if the level's traffic had already been running: per terminal,
      about its steady-state occupancy (its arrivals an hour × mean time at a gate, from
      `levelTraffic`'s `TerminalLoad`: share, type mix, `meanGateS`), each partway through its
      turnaround (remaining time drawn as in steady operation), seeded. They then leave as the
      ramp's turnarounds do: `TURNAROUND_DEPART_SHARE` depart again under a turnaround callsign,
      the rest towed.
    - Only at gates the type can leave (`canDepartFrom`), one per gate, leaving gates free for
      arrivals as the occupancy implies.
    - Plug-in: the ramp's turnarounds (`src/sim/ramp.ts`, "Turnarounds"; `sim.ts` spawning) and
      the session (`src/web/game/session.ts`); a sim option, off by default, so sim tests and the
      soak are unchanged.
  - Depends on: 3A.3
  - Acceptance:
    - A test at KJFK, moderate: gates occupied at start within ±15% of the expected occupancy; no
      two aircraft at one gate; each at a gate its type can leave.
    - A seeded session test: departures checking in over the first 60 min are within ±25% of the
      level's 20.5 an hour (today: about 4.5 an hour for the first ~45 min).
    - The soak's state hashes are unchanged (it doesn't warm-start), and the soak is 10 of 10.
  - Context: Q, 2026-12-06. At moderate, KJFK's departure streams carry about 4.5 an hour and
    turnarounds the rest, but those start about 45 min in and reach full rate only after 1–2 h
    (narrowbodies 35–60 min at the gate, widebodies 75–120). Front-loading the streams instead
    was rejected: new departures spawn at gates, so they'd fill the gates the first hour's
    arrivals need, and the rate would step down at the switch.

- [ ] **3A.9 — Playtest A**
  - Scope: Q plays KJFK from the setup screen to the end report, 20+ minutes at busy, using the
    mouse, typing and voice.
  - Depends on: 3A.1–3A.8, 3A.10
  - Acceptance: Q's verdict on each 3A task, recorded in STATUS. New notes become tasks (new ids)
    or `BACKLOG.md` entries.

- [ ] **3A.11 — Ramp keeps cleared arrivals' entrances open** (added 2026-12-09, Q, from
  playtest A)
  - Scope:
    - **A:** the ramp's gate test (`acceptableGates`, `src/sim/ramp.ts`) also protects arrivals
      ground has cleared to one of the terminal's entrances, or that are waiting at one. A gate is
      refused if, parked there, it would leave such an arrival with no gate from its entrance. This
      mirrors the existing protection for the ramp's own `taxi-in` arrivals.
    - **C:** when an arrival's entrance stops offering it a gate (cleared to it, or waiting there),
      ramp says so, with an event and a log line (e.g. "BAW9506, no gate from NC"), while the
      player can still reroute it.
  - Depends on: 3A.9
  - Acceptance:
    - A staged KJFK test of playtest A's jam: a B738 waiting at T8's NC, a B789 cleared to NC
      behind it, and the B738 handed to ramp. Over many seeds, ramp never gives the B738 a gate
      that leaves the B789 none from NC (31C did: NC 9 → 0). Seen red before the fix.
    - C's event fires when a cleared arrival's entrance closes and not otherwise (tests).
    - Equivalence hashes and the soak 10 of 10. Any change in counts is explained in STATUS.
  - Context: `investigations/t8-entrance-jam.md`. Seed 123, busy: ramp gave AAL1067 a gate after
    BAW9506 was already cleared to NC. Parked there, it shut NC to every gate a B789 fits, and
    BAW9506 couldn't turn around. Q: "it didn't feel like i caused this."

- [ ] **3A.12 — Click-routing to ramps** (added 2026-12-09, Q, from playtest A)
  - Scope: reproduce first, then fix. Q: "clicking routes can still be super temperamental and
    frustrating, often end up deselecting the route, especially for returning to ramps". Q
    thought they were clicking near a ramp area when the route was deselected.
  - Depends on: 3A.2
  - Acceptance: the cause found and written up before any fix. A test that reproduces the
    deselection, seen red, then green. Q's verdict in play.

- [ ] **3A.13 — Default exit preferences for 31R** (added 2026-12-09, Q, from playtest A)
  - Scope: per runway end in the configuration data, a default exit order that tower uses when
    the player hasn't set one (P.19's list still overrides it). I propose 31R's (and 31L's) order,
    and Q adjusts. Q: "still seeing a predominance of arrivals exiting on the north side of 31R
    … i feel like we should just hard code the correct preferences."
  - Depends on: none
  - Acceptance: a test that tower takes the data's first usable exit; the player's list still
    wins. The soak 10 of 10, with changes explained. Q's verdict in play.
  - Context: today `decideLanding` (`src/sim/tower.ts`) picks uniformly at random from the exits
    the arrival can brake for, and 31R lists 13 on both sides. The north-side exits also lead to
    awkward routes (playtest A: "taxi ramp via W C6 …" was unable because W and C6 don't meet).

- [ ] **3A.15 — Declutter** (added 2026-12-11, Q, from playtest B: "the UI is starting to get cluttered")
  - Scope:
    - A help screen (`?`): the command help under the console, and the bottom-left pane's legend
      and notes, move into it. (BACKLOG's "`?` opens a help popup", playtest A.)
    - A radio log that's easy to read: not every aircraft's lines at once. (BACKLOG's "The radio
      log follows the selection", playtest A.)
    - The ground-stop notice says whom it holds: the city's departures, often one or two (Q: "does
      the ground stop only affect some aircraft?").
    - Gate holds you can see coming: departures out against metering's limit (10 at the 31s) in
      the status bar (Q: "the gate holds were hard to anticipate").
  - Depends on: none
  - Acceptance: tests for the notice and the count; Q's verdict in play; the console and map get
    the space back.

- [ ] **3A.16 — The report says who** (added 2026-12-11, Q, from playtest B)
  - Scope: the end report's counts name their aircraft (unauthorized crossings, tows, gridlocks,
    missed windows), and the ATC delay is broken down by aircraft and cause, in sections that open
    so the summary stays short (Q: "maybe expandable sections?"). Also in the session log.
  - Depends on: none
  - Acceptance: a test: a scripted session's report lists each count's aircraft and its delays;
    Q's verdict in play.

- [ ] **3A.17 — Cancel a tug** (added 2026-12-11, Q, from playtest B: "can i cancel tug requests?")
  - Scope: a tug on its way can be called off (terse and a key; the T key again is the obvious
    one). The aircraft takes instructions at once. Whether a cancelled call still counts in the
    report's tows is Q's call. Once it's towing, not cancellable.
  - Depends on: none
  - Acceptance: tests: cancelled on its way, the aircraft taxis on; under tow, refused with a reason.

- [ ] **3A.18 — Gates for the traffic a terminal gets** (added 2026-12-11, Q, playing seed 12345:
  "a miserable T8 experience - there are so many gates, but none of these wide bodies can fit")
  - Why: traffic gives each terminal arrivals by all its stands (`levelTraffic`, `src/web/game/traffic.ts`),
    as if any stand took any aircraft. At busy, three-quarters of T8's arrivals are widebodies, which
    stay 75–120 min, and about 10 of its 35 stands can take one at once (neighbours rule each other
    out): about 8 needed on average, so any bunching queues. At peak, more than it has.
  - Scope:
    - **By size, not by terminal** (Q): each terminal gets widebody arrivals by the widebody stands it
      can fill at once, and narrowbody arrivals by its narrowbody stands; then an airline of that
      terminal flying that size. So T8 gets more narrowbodies and fewer widebodies, as JFK's T8 does.
    - **More widebodies towed off their gates** at a turnaround, as JFK does with long ones
      (`TURNAROUND_DEPART_SHARE`, today 0.8 for all). The share is mine, for Q to judge.
    - Departure streams and the warm start follow the same weighting.
  - Depends on: 3A.3, 3A.10, 3A.19 (its soak lost takeoffs to 3A.19's deadlock; re-soak on top of it)
  - Acceptance: each terminal's average use of its widebody and narrowbody stands, at busy and peak,
    measured and recorded, none chronically full; seed 12345 at T8 before and after; the soak 10 of 10;
    Q's verdict in play. Some backing up stays: it's part of the game (Q).

- [ ] **3A.19 — Neighbours that can't push** (added 2026-12-11, Q, from 3A.18's soak;
  `investigations/3a18-soak.md`)
  - Why: two departures at neighbouring gates, each one's push blocked by the other parked, both
    `ready`: neither ever goes until something else changes, for 40–110 min. Each holds one of
    metering's 10 places all that time, so the airport's other departures wait at their gates. On
    main: 2 of 10 soak seeds (T1 g632238190 ↔ g632238191, two B77Ws), and `ready` departures blocked
    by a departure up to 200 min a seed, the most on the seeds with the fewest takeoffs. 3A.18 adds
    a T4 pair (g1010401581 ↔ g1010401583, B738/B739, 110 min on seed 4). The soak doesn't see it (jammed 0).
  - Scope (Q: a separate task, both fixes):
    - **A blocked push tries its other plans.** `startPushback` (`src/sim/ramp.ts`) re-picks the plan
      only for an arrival-bound entrance; the plan is fixed at the gate (`adoptAtGate`, `choosePlan`).
      When a parked aircraft is in its way, it takes another plan whose way is clear, if there is one.
    - **No stands occupied together that can't both leave.** Wherever the ramp puts an aircraft at a gate
      that will push (arrivals' gate assignment, departures added at a gate, the warm start), it doesn't
      if that aircraft or a neighbour already there would then have no push clear of the other. Fewer
      stands usable at once: measured and recorded.
    - **A check in the soak** for departures that are each other's blocker, in the line and in
      `simFaults` (the ramp's, by its cause alone).
  - Depends on: none
  - Acceptance: tests: the T1 pair (two B77Ws) and the T4 pair (B738/B739) both push; a parked
    neighbour in the way, the other plan is taken. The soak 10 of 10 with no mutual blocks, takeoffs
    against main's 926 (expected up, not down); 3A.18 then re-soaked on top.

- [ ] **3A.20 — A wingspan from traffic on a nearby lane** (added 2026-12-12, Q, from 3A.14's sweeps;
  `investigations/3a14-4s-crossings.md`)
  - Why: see-and-avoid looks along shared nodes and edges, so two aircraft on lanes that pass within a
    wingspan without meeting can collide. The 4s found three: the connector from F toward A beside F
    west of F/A (21.7 m; the bot avoids it in the 4s), FA beside 4R (40 m; FA's `clearOf`), and the
    K/B/J triangle north of 31L (40–54 m; two B789s).
  - Scope: pilots stop for a body on a nearby lane closer than their wingspans allow, sharing no node,
    as they do for traffic ahead; one rule for every such spot. Then the 4s' `avoid` and maybe `clearOf`
    can go.
  - Depends on: 3A.14
  - Acceptance: tests at each spot above; the 4s soak (seeds 1–10, its own peak) with no collision; the
    31s soak 10 of 10.

- [ ] **3A.21 — K3, a narrowbody-only takeoff lane** (added 2026-12-12, Q, from 3A.14)
  - Scope: a departure line may carry a wingspan limit; a route to its runway uses it only for an
    aircraft that fits; the validator and the bot honour it. Then KJFK's K3 lane on 4L.
  - Depends on: 3A.14
  - Acceptance: tests: a narrowbody may be routed to K3, a widebody isn't; the 4s smoke.

- [ ] **3A.22 — Fuselage-only bodies, a dev switch** (added 2026-12-12, Q, during 3A.20: "i'm
  wondering if the collision rules are too complex. would it be simpler if we mostly ignore wing
  collisions and treated them more like regular rectangles?")
  - Why: much of see-and-avoid (`src/sim/traffic.ts`) exists because wings reach past a lane:
    half-span offsets at occupied nodes and junctions, the yielder's stop held clear of the mover's
    lane in and ways on (1.14, 3A.10, 3A.20), the box kept clear, the wider "waiter in the way goes
    first". Every spot logged so far (K/B/J, B/Q, F's connector, FA beside 4R) is lanes 5–54 m apart:
    clear for fuselages, not for widebody wings. A span-wide rectangle would be simpler geometry but
    more conservative than the footprint, and remove no rules; a fuselage-only body (length × about
    the fuselage width) is the one that could.
  - Scope:
    - **A dev switch `?bodies=full|fuselage`** (full by default, Q decides by playing), and the same in
      `soak-sweep` / `RunOptions`: the shape collisions (rules.ts) and see-and-avoid (traffic.ts) use.
    - **To decide with Q:** whether the ramp's checks (neighbouring stands, ways out, push and turn-in
      sweeps, reservations) keep full footprints; how the map draws wings that may overlap with no
      collision.
    - **Not in scope:** deleting the wing rules. If fuselage-only wins, that's a follow-up task.
  - Depends on: 3A.20 (the current model, committed first)
  - Acceptance: the 31s soak and the 4s soak in both modes: collisions, gridlocks and zaps, takeoffs,
    wall time, recorded side by side; Q plays both and picks.

- [ ] **3A.23 — A follower turning a corner behind a leader moving off** (added 2026-12-13, Q, from
  3A.20's 4s soak; `investigations/3a20-kjfk-collisions.md`)
  - Why: 4s seed 5 at its peak collides at t79433 (after 3A.20; its timing moved). AFR5355 (B77W)
    turns from B onto K behind DAL8114 (B763), which creeps off across 31L from K's hold. The
    follower's in-line stop advances with the leader along the track, but its body swinging through
    the turn reaches the leader's tail faster; the footprint rule ignores a contact beyond the
    in-line stop ("their stop already keeps them apart") until it's too late. Pre-existing: the
    isolated scene collides identically on main and with 3A.20 (3 of 12 timings).
  - Scope: the scene as a test, red first; a rule that keeps a turning follower clear of a leader
    moving off, without loosening queues through bends (why the exemption exists:
    tower-capacity.test.ts). Proposed to Q before building. 3A.22 may make it moot (a wing/tail
    contact).
  - Depends on: 3A.20; decide after 3A.22?
  - Acceptance: the scene's 3 timings clear; the 4s soak 10 of 10 with no collision; the 31s soak 10
    of 10, takeoffs not down.

- [ ] **3A.24 — 31L from the Zulu pad** (added 2026-12-15, Q, from the 4s playtest: "the zulu pad is
  broken. i can route an aircraft onto it, but it can't loop back to takeoff")
  - Why: 3B.10 refused the only way back to 31L (across 31L to the J line's front, a turn on the
    spot). The pad's way out was 31R; the 4s don't depart 31R, and 4L is 11.3 km round (BACKLOG).
  - Scope: a 31L departure line on Z's side, from the pad: hold short on Z, line up on 31L at its
    end (Z meets 31L 16–53 m from its end node: full length). In tower's 31L sequence with J, JA and
    JB, one plane. Wherever 31L departs (Q: "as long as 31L can be departure in this
    configuration"): the 31s and the 4s. 3B.10's refusal of the turn on the spot stays.
  - First: the turn from Z onto 31L, measured, against the router's limits.
  - Depends on: 3B.10, 3A.14
  - Acceptance: from the pad, `taxi 31L via Z` resolves to the new line in both configurations; a
    session test takes a plane from the pad to takeoff on 31L in the 4s; the airport validates; the
    31s soak 10 of 10 (takeoffs not down) and the 4s smoke 3 of 3. Q's verdict in play.

- [ ] **3A.25 — The event log: pinned, with room, and less in it** (added 2026-12-16, Q, from BACKLOG:
  "still seeing too much clutter on the main message log, there's only a few lines visible under the
  plane info and it's always drifting up. i at least need to pin it to the bottom or something")
  - Why: measured at 1280×720: the log follows only if it's at the bottom when a line comes, and any
    shrink (cards, strips) breaks that for good; two aircraft selected leave it 12 px. Most of what it
    says is also in the radio log: the player's commands (~150 an hour) and pilots' calls (~130).
  - Scope: it stays at the bottom whatever resizes, until the player scrolls up; a "↓ N new lines"
    button goes back; a floor of 8 lines, strips and cards shrinking for it. **A dev switch
    `?log=full|quiet`** (full until Q has played both): quiet leaves out what's in the radio log and
    the routine events (took off, at gate, turned around, towed to a hangar, a new ATIS letter).
  - Not in scope: the radio log's own scrolling; the end report's gate-hold causes (BACKLOG).
  - Depends on: 3A.15
  - Acceptance: tests of the following rule and the filter; in the browser at 1280×720 with two
    selected, no gap at the bottom and 8 lines shown. Q plays both and picks.

- [ ] **3A.26 — An 8× speed, and a speed that drops to 1× when a pilot needs you** (added 2026-12-16,
  Q, from BACKLOG: "i've been thinking we need a faster speed option, maybe 8x"; "it jumps to 1x when a
  pilot is waiting on an instruction, and back to the selected speed when all pilots are occupied
  (including hold short)")
  - Why: at 1×–4× the quiet stretches (everyone moving, nothing to say) still run at the chosen
    speed, and a pilot waiting on the player is waiting in real time at 4×.
  - Scope:
    - **First, measure** the game's own cost per tick at peak (not the soak's 4–9 ms, which includes
      the bot and the harness). 8× is 80 ticks a second, so 12.5 ms a tick on the main thread; if a
      peak tick is near that, say so before building (frames drop). `MAX_TICKS_PER_FRAME` is 8.
    - **8×**: `SPEEDS` gets 8 (`ui.ts`), a `speed-8` hotkey on `8` (`hotkeys.ts`), the help text.
    - **The mode**: a sim query `needsPlayer(sim)` (`waiting.ts`), true while an aircraft waits on an
      instruction. One list of reasons, shared with delay accounting's player causes (`delay.ts`
      `ownCharge`) so they can't disagree. Decided (Q, 2026-12-11): an aircraft stopped at a hold-short
      is occupied, not waiting (so `hold`, and a tug's wait, don't count). Decided (Q, 2026-12-16):
      `answer`, `handoff` and an unrequested `crossing` count; a staged plane not while it's delayed,
      "but as soon as they are ready to takeoff they count"; the arrival with no gate doesn't.
    - **How it shows** (Q, 2026-12-16: auto "should use whatever speed is otherwise selected"): Auto
      isn't a speed of its own. It's a toggle beside the speed buttons; the speed buttons still pick
      the speed (1, 2, 4, 8), and with Auto on the game runs at that speed while nothing needs the
      player and at 1× while `needsPlayer`. The selected speed stays lit throughout; the 1× it drops
      to is shown some other way (a cue). **A dev switch `?autospeed=on|off`** (off until Q has played
      it) for whether the toggle's there. It drops to 1× (Q, 2026-12-16).
  - Not in scope: the pause, or anything that changes the sim's tick (the mode only picks the rate).
  - Depends on: 3A.25 (same `ui.ts` bar)
  - Acceptance: tests: `needsPlayer` for each wait reason (true for the three; false at a hold-short,
    on hold, with a tug, for a gate wait); with Auto on the rate is the selected speed, or 1× while it's true, and the selected speed doesn't change; 8× runs 80 ticks a second in a
    session test. The measure recorded. Q plays with it on and off and picks.

- [ ] **3A.14 — 4L/4R configurations at KJFK** (added 2026-12-09, Q, from playtest A)
  - Scope: one or more configurations using 4L and 4R in `KJFK.overrides.json`: arrival exits,
    departure lines, hold shorts, tower positions and peak traffic. Q: "we need to start getting
    4L and 4R in the mix". Which configurations, and how a session picks one, is to be designed
    with Q first.
  - Design (Q, 2026-12-12):
    - **One configuration: land 4R, depart 4L and 31L** (Q, after checking real use: JFK's
      documented 4s flow; docs/research/airport-data.md §6.1). Its data: 4R's exits F, FA, E (FB
      beyond FA), 4L's lines on K with lanes K1 and K2 (K4 west the way out), 31L's existing lines,
      and peak traffic sized in the sim ([Unverified]). The approach holds beyond 31R bind only
      when 31R lands (a hold kind, `approach`).
    - **K3, a narrowbody-only lane** (Q): later, with a size limit on departure lines.
    - **Picked on the setup screen** (`withConfiguration`); the default stays 31s.
    - **A smoke run per configuration now; the full soak later.** The bot is written for 31L/31R
      (`HEADWAY_S`, `MAX_31R_UNACCEPTED`): it learns the 4s enough for the smoke run.
    - Built after the 3B.11 / 3C.1 / 3D.3 batch.
  - Depends on: 3A.3
  - Acceptance: the airport validates; a session test in each new configuration; a smoke run in
    the 4s (the soak's 10 of 10 there later, Q). Q's verdict in play.

### Phase 3B: Delays

- [ ] **3B.1 — Departures carry destinations and release times**
  - Scope: each departure gets a destination (data; made-up per airline is fine). A share per
    traffic level gets a release time with a ±5-minute window (PRD §4.4), set from its expected
    taxi-out. The check-in event carries it, and the pilot mentions it ("…we've got a fourteen
    fifty-two release"; the PRD tags the wording [Unverified]). The strip shows REL.
  - Depends on: 3A.3, 3A.6
  - Acceptance: seeded tests for the share and the windows; the check-in line text includes the
    release; the strip model shows it.

- [ ] **3B.2 — Tower launches only inside the window**
  - Scope: a `release` `DepartureHold` in `decideDepartures` / `lineUp`: an early aircraft at the
    front holds, and the line behind waits (PRD §4.4). A missed window gets a new, later time
    (event and log line) and is recorded for the report; attribution comes in 3B.6. The bot
    avoids handing off too early.
  - Depends on: 3B.1
  - Acceptance: tower tests: early holds, inside launches, a miss gets a later time and is
    counted. The soak 10 of 10.

- [ ] **3B.3 — Out of the departure line**
  - Scope (shrunk 2026-12-10, Q: 3D.4's open routes cover sending a plane ground controls
    anywhere). What's left, for an aircraft in a departure line:
    - **Accepted by tower at the front:** ground can get it back (the open question below).
    - **Handed off early (a stored handoff):** a taxi out of the line drops the handoff, so it
      isn't tower's again the next time it reaches a front hold.
    - **The bot** pulls out an aircraft whose release window is too far off, instead of letting
      it block the line (3B.2's JBU1460).
  - Depends on: none
  - Acceptance: KJFK tests: the third aircraft in line31L exits at J to quebec, and the one
    behind moves up; a test for the front aircraft, per the open question's answer. The soak 10
    of 10.
  - Context: **open question:** how ground takes back an aircraft tower has accepted at the front
    (tower releases it on a C6, or the player must say "contact ground"). Settle it in the task's
    plan.

- [ ] **3B.4 — Ramp metering**
  - Scope: at `rampDecide` / `readyTick`, ramp holds departures at the gate when the departure
    lines back up (the threshold is the builder's), recording gate-hold time and its cause,
    traffic or the player's congestion (PRD §8.3), for 3B.6. Pilots call only after release.
  - Depends on: none
  - Acceptance: ramp tests: a backed-up line holds pushes, a clear one releases them.
    `soak-sweep --loads 1` zap counts before and after, recorded in STATUS. The soak 10 of 10.

- [ ] **3B.5 — The traffic manager**
  - Scope: at busy and peak, it issues ground stops for a destination and new release times, some
    for aircraft already taxiing or in line (PRD §4.4, §8.5). Notices in the status bar; flags on
    strips. Tower won't launch a ground-stopped aircraft. The player tells the pilot with C12
    (already parsed and read back). The bot pulls stopped aircraft out to a pad.
  - Depends on: 3B.1, 3B.2
  - Acceptance: seeded tests: a stop at busy; an affected aircraft at the front isn't launched;
    after the lift it is; the notice and flag show. The soak 10 of 10.
  - Context: **open question:** whether pilots also report their own problems mid-taxi
    ("maintenance message", PRD §4.4, [Unverified]). Default: no.

- [ ] **3B.6 — Delay accounting**
  - Scope: per aircraft, actual time against unimpeded time. System delay (release times, ground
    stops, an occupied gate, tower's normal spacing, metering caused by traffic) against ATC
    delay (the rest), by PRD §4.4's simple rule. Each missed window attributed: would it have
    made it without the ATC delay? Report rows: total ATC delay; missed windows and "yours". The
    map's "delayed" role is live.
  - Depends on: 3B.2, 3B.4, 3B.5
  - Acceptance: PRD §9.3 delay-accounting tests, scripted TEST scenarios:
    - a release-time wait isn't charged
    - a ground stop isn't charged
    - sitting at the hold-short without a handoff is charged
    - waiting on an unrequested crossing is charged
    - a window missed because of ATC delay is the player's, and one missed without it isn't

- [ ] **3B.7 — The soak at full peak**
  - Scope: `SOAK_LOAD` to 1.0, same sim-fault rules. The scoring-path test checks takeoff within
    the release window (PRD §9.3). The bot handles whatever earlier tasks left.
  - Depends on: 3B.2, 3B.4, 3B.5
  - Acceptance: `npm run test:soak` 10 of 10 at 1.0; the scoring path's window check passes. If
    10 of 10 isn't reached, stop and report to Q with each failure classified.

- [ ] **3B.8 — Playtest B**
  - Scope: Q plays busy or peak with release times, a ground stop, and pulling aircraft out of line.
  - Depends on: 3B.1–3B.7
  - Acceptance: Q's verdict on each 3B task, recorded; new notes become tasks or backlog.

- [ ] **3B.9 — Handoffs that work** (added 2026-12-11, Q, from playtest B)
  - Scope:
    - A route drawn to the front of a departure line clears the aircraft to that runway
      (`taxi 31L via … Z`), not to a limit short of it (`… hs 13R`, which also names the wrong end).
    - A handoff to an aircraft already stopped there takes effect.
    - When tower or ramp can't take an aircraft, the pilot says why (today `contact tower` is
      accepted and nothing happens; "still with tower" was given for a runway with no departures).
    - An unauthorized crossing is noticed as it happens: on the map and in the log, so it isn't
      first seen in the report (Q: 7 in the report, "didn't even notice them").
    - **Automatic handoffs**, a setup choice beside Hard mode: an aircraft stopped at its departure
      hold goes to tower, and one at its ramp entrance to ramp, with nothing said. Q tries both
      before a default (Q decides by playing).
  - Depends on: none
  - Acceptance: tests for each; the playtest's cases (`AIC2941 taxi via G Z hs 13R`, then `contact
    tower`) now end with tower taking it. Q's verdict in play.

- [ ] **3B.10 — Staging the 31L line** (added 2026-12-11, Q, from playtest B)
  - Scope:
    - JA and JB (KJFK) as places to hold departures and take off from: tower takes one there and
      launches it, in turn with the line on Z. Data and tower.
    - Fix: a departure lining up from the far side of its hold (from Zulu) turns 180° on the spot
      (`lineUp` builds its track back the way it came). And it arrives head-on to the line's front.
  - Depends on: none
  - Acceptance: tests at KJFK: one held on JA takes off ahead of or behind the line, as tower
    sequences it; nothing turns in place. The soak 10 of 10. Q's verdict in play.

- [ ] **3B.11 — Gentler missed windows** (added 2026-12-11, Q, from playtest B: "kind of brutal")
  - Scope: a departure that misses its window at the front because of tower's own spacing goes a
    little late instead of waiting out a new time (`RELEASE_RETIME_S` 10 min) with the line behind
    it. Possibly a shorter retime too. Both behind a dev switch for Q to play.
  - Depends on: 3B.10 (staging changes how often it bites)
  - Acceptance: tests; misses after tower took the aircraft (17 in 4 probe runs) mostly gone. Q's
    pick in play.
  - Also (Q, 2026-12-12): soak seed 2 on 3A.18, 106 → 81 takeoffs, all on 31L. Missed windows 4 → 23 in
    a loop at 31L's single line: each re-timed one waits about 5 min at the front, the line behind it
    runs late, more miss. With release times and the traffic manager off: 111 → 116
    (`investigations/3a18-soak.md`, "Seed 2"). Re-check seed 2 after 3B.11.

- [ ] **3B.12 — The report: why a gate hold, and the delay that wasn't yours** (added 2026-12-16, Q,
  from BACKLOG: "it's hard for me to understand what's causing the gate holds"; and "for aircraft that
  were delayed not because of me, i'd be interested in having those numbers there too to see how
  efficient i stayed despite the delays")
  - Why: the ATC delay row counts only the player's delay (`AircraftDelay.player`, by cause). The
    system's is one number per aircraft (`systemTicks`), so the report can't say what held anyone that
    wasn't the player. A gate hold's record (`GateHold`) has only `traffic` or `player`; it doesn't say
    how many were out against what limit, or whose wait made it the player's.
  - Scope:
    - **Gate hold, why**: `GateHold` records, when it opens and when its cause changes, the count out
      and the limit (`meterCapacity`), and for a `player` cause the aircraft whose wait made it so and
      what it waited on (`backupCause`). The report's gate-hold lines say it, e.g. "held 6 min: 10 out
      against 10; JBU123 waiting on you for 2 min". The card's line may name it too.
    - **The system's delay by cause**: `chargeOf` returns the system's reason (tower's line or spacing,
      a crossing tower holds, no gate, a ground stop, a release window not yet open, a gate hold for
      traffic, behind a plane that's moving normally); `AircraftDelay` gets `system` by cause, with
      `systemTicks` kept as their sum. Nothing in the sim acts on it: it stays report-only.
    - **The report**: a row beside ATC delay for the delay that wasn't yours: total, biggest causes, and
      its aircraft in the same sections that open. A line putting the two side by side (your minutes
      of all the minutes stopped, the share), so how you did against the delays is readable. No score
      (3B.6's rule: reported, never scored). Open for Q: the share as a percentage, or per movement.
  - Not in scope: changing who a delay is charged to; the metering threshold.
  - Depends on: 3B.6, 3A.16
  - Acceptance: tests: a seeded delay of each system cause lands under it, and the causes sum to
    `systemTicks`; at the same seed the player's numbers are unchanged; a gate hold's record has its
    count, limit and (for the player's) the aircraft; the report row and lines. The soak 10 of 10,
    takeoffs unchanged. Q reads a report from a played session.

### Phase 3C: ATIS and pilot mistakes

- [ ] **3C.1 — ATIS**
  - Scope: a current letter that changes now and then (seeded). The status bar shows it; a click
    opens the readout (PRD §5: time, wind, visibility, sky, temperature, altimeter, runways in use
    from the configuration, a NOTAM or two; flavor only). Departures check in with the current
    letter (`checkIn`, ramp.ts:1318; lines.ts:281). C9 still works.
  - Depends on: 3A.6
  - Acceptance: tests: the letter advances on schedule; a check-in carries it; the readout names
    the configuration's runways. Manual: the click opens the readout.

- [ ] **3C.2 — Pilots make mistakes**
  - Scope: at the session's error rate (3A.4), a readback can be wrong: wrong
    taxiway, wrong turn direction, a missed hold-short, an old ATIS letter (PRD §4.6). Not a wrong
    runway (Q, 2026-12-16). With mistakes off, the session has no ATIS (Q, 2026-12-16). The mistake
    is in what the sim applies, so the readback (built from `command-applied`) says it and the
    aircraft flies it. A C8 correction fixes it. Rate 0 means none.
  - Depends on: 3A.4, 3C.1
  - Acceptance: a test per mistake type: with a seeded mistake, the readback text shows it and
    the aircraft flies it; a correction before acting fixes it. At rate 0 every existing test is
    unchanged. The soak runs at rate 0, 10 of 10.

- [ ] **3C.3 — Uncaught mistakes are counted**
  - Scope: a "caught" rule per mistake type (PRD §4.6: a correction before the aircraft acts on
    the wrong part). Uncaught mistakes are recorded in rules, with a report row.
  - Depends on: 3C.2, 3A.5
  - Acceptance: PRD §9.3 rule-check tests for each type, caught and uncaught.

- [ ] **3C.4 — The card's instructions: the pilot's or the player's (dev switch)**
  - Scope: `?card=pilot|player`. `pilot` is today's card (the pilot's understanding: mistakes
    show on screen). `player` shows 3A.6's as-understood record (mistakes caught by ear). The
    default stays `pilot` until Q picks.
  - Also the selected aircraft's route on the map, which shows the mistake too (found in 3C.2).
  - Depends on: 3A.6, 3C.2
  - Acceptance: a test: with a seeded mistake, the two modes' card text differs as described;
    without one, it's the same.

- [ ] **3C.5 — Playtest C**
  - Scope: Q plays with mistakes on, in both card modes, and checks ATIS.
  - Depends on: 3C.1–3C.4
  - Acceptance: Q's verdict on each 3C task and the card default, recorded.

### Phase 3D: Carry-overs from the reconciliation

- [ ] **3D.1 — Crossers obey without second-guessing (dev switch)**
  - Scope: `?crossers=obey|yield`, through `SimOptions` → `createSession` → `play()`. In `obey`,
    an aircraft on a crossing clearance doesn't yield to tower's movers at runway crossing nodes
    (`goesFirst`'s tower clause; `approachesOf`). Junction yield elsewhere is unchanged. Default
    stays `yield` until Q picks (PRD §4.5). In `obey`, the bot holds a crosser whose approval
    tower cancelled.
  - Depends on: none
  - Acceptance: tests: in `obey`, a crosser on an approved crossing proceeds into an arrival's
    path; in `yield`, existing tests unchanged. The soak 10 of 10 in `yield`; one `obey` soak run,
    reported, not gated.
  - Context: an approval lapses when an arrival commits over it (`tower.ts`). In `obey`, that
    lapse becomes a collision risk the player must catch from the `TWR: … cancelled` log line:
    the intended stake. Report how it plays.

- [ ] **3D.2 — Time the pipeline, not the frequency**
  - Scope: latency as PRD §6.3 now defines it: release to the answer's first audio, not counting
    time behind other lines, the pilots' holds or a pause (`src/web/game/transmit.ts` around
    lines 151 and 188–198; `src/voice/radio.ts`). `npm run voice-report` prints both the new
    measure and the old.
  - Depends on: none
  - Acceptance: unit tests with a fake clock: a reply queued behind a 3 s line measures
    processing only; a 5 s pause is excluded; on a clear frequency the two measures are equal.
  - Widened (Q, 2026-12-13): **the pauses inside a line** Q hears, "three (pause) one right". Find
    where they come from (audio arriving late, or the voices' own pauses) with a paid probe, and
    fix by what it shows. Q picked from the probe's findings: shorten the pauses as the audio streams
    (a dev switch), and test writing runway names differently. Acceptance: the probe's numbers and
    WAVs; the fix's tests; Q's ear in play.

- [ ] **3D.3 — Interpreter accuracy to 90%**
  - Scope: prompt and route-name tuning against the Phase 0 set. The latest run's 4 misses are in
    `docs/plans/phase2/STATUS.md`, 2.15.
  - Depends on: none
  - Acceptance: two consecutive
    `npm run voice-regression -- --audio spikes/voice-loop/test-set/audio --variant terse` runs
    at ≥ 30 of 33, spend recorded. If $1 of runs doesn't get there, stop and report.

- [ ] **3D.4 — Open routes: taxi to a clearance limit** (added 2026-12-09, Q, from playtest)
  - Scope: the design is `docs/plans/phase3/open-routes-design.md` (approved by Q 2026-12-09);
    build what it describes. In short:
    - "Taxi via A, B, hold short of C" with no destination: `Destination` gains `kind: 'limit'`.
      The aircraft taxis the vias, stops short of C, reports "holding short of C", and waits
      ("awaiting instructions"). "Continue" there is refused. A runway can be the limit.
    - Typed `taxi via A B hs C`: the last target is the limit. Spoken and drawn routes say the same.
      A drawn route that ends off a destination pulls back to its last named junction.
    - At a taxiway junction with no hold line in the data (≈98% of them), any taxiway hold-short,
      not just a limit, stops a fixed distance (start ~50 m) before the junction instead of at the
      previous graph node. Runway hold-shorts and the data's own hold lines are unchanged.
  - Depends on: 3D.1. It shares stop and movement code and is in progress in the same working
    tree. Start from main after it's committed.
  - Acceptance:
    - The design's test list ("Left to the builder"), each run and passing: the resolver (taxiway
      and runway limits, unable, ambiguous, the same stop as an ordinary hold-short), the terse
      round-trip, say-route pull-back, the new stop distance, and a session test that stages a
      31R arrival on the ring road and then routes it on to T4.
    - Re-baselined deliberately, each change explained in STATUS: hold-short stop positions in
      existing tests. The soak 10 of 10.
    - Voice: limit cases added to the regression set, offline checks passing. Live runs only with
      Q's go-ahead, not gated.
  - Context: Q's playtest, 2026-12-07: "as the ground control, I feel like I should be able to
    send a plane anywhere … it feels limiting that my route given to a plane always needs to end in
    their final terminal." Used for staging out of the way and for giving a long route in pieces.

### Phase 3E: Acceptance

- [ ] **3E.1 — A 30+ minute peak session, by voice**
  - Scope: Q plays KJFK at peak from setup to the end report, by voice.
  - Depends on: 3A.9, 3B.8, 3C.5, 3D.1–3D.4
  - Acceptance: Q's verdict. From the session's log: latency median and p95 (3D.2's measure)
    against 2.0 s and 3.0 s, and $/hr at peak against $5 and $10. The soak 10 of 10 at full peak
    (3B.7).

## Parallelizable Tracks

- 3D.1, 3D.2 and 3D.3 depend on nothing: any time, beside anything. 3D.4 follows 3D.1 (shared
  stop/movement code), then runs beside 3B.
- 3A.1 → 3A.2 (mouse) is independent of the rest of 3A; doing it first speeds up every playtest.
- 3A.5, 3A.6, 3A.7 and 3A.8 are independent of each other and of 3A.3 → 3A.4. They all touch
  `ui.ts` and `index.html`: merge-conflict risk only.
- 3A.10 (warm start) needs only 3A.3: beside 3A.4–3A.8, before 3A.9.
- 3B.3 and 3B.4 can run beside 3B.1 → 3B.2.
