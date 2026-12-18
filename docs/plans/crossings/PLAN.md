# PLAN: Runway crossings: room, groups, unused runways

_Drafted: 2026-12-18_

## Goal

A crossing tower approves never strands its aircraft on the runway: other aircraft stop short of the crosser's room
until it's clear. The player can ask tower to cross several aircraft at once, and crosses runways the configuration
doesn't use without asking tower. 4s-31L sizing seeds 1 and 2 (36 / 30) no longer lock up at K, the full soak has been
compared, and Q has played it, so runway-configs 3.6 can go on.

## Context

**Why.** `investigations/crossing-room.md` (facts and five theories). Tower approves a crossing when there's room beyond
the runway (`roomBeyond`, `src/sim/tower.ts`), checked once, at approval. In 4s-31L, ground's aircraft taxiing up the
K4 line (or 4L's own line on K) close into that room; the crosser stops with its body on 31L, which holds the K4 line's
takeoff (`runway-occupied`), which holds the queue. Runway-configs 3.6 is Blocked on this whole effort (Q, 2026-12-18;
`docs/plans/runway-configs/STATUS.md`, Blocked).

**Q's decisions (2026-12-18)**
- **Pilots stop for an approved crosser's room.** Aircraft taxiing into it stop short until the crosser is clear. This is
  a pilot rule about something only tower knows: the reasoning that dropped rule 7, the exit guards' pilot hold, on
  2026-11-21 (`exit-guards.ts` header; `investigations/1.14-rules-and-load.md`). Q chose it here knowing that. Record it
  in the headers you touch, so nobody "fixes" it back.
- **Groups: the player picks several.** Shift-select several aircraft (`src/web/game/selection.ts` already does
  multi-select) and press R once; tower approves the set. The player still clears each pilot with its own `cross` (PRD
  §4.5, [Q]).
- **Unused runways: still stop, ground says cross.** At a hold line for a runway the configuration doesn't use, pilots
  still stop and need the player's `cross` (FAA 7110.65 ¶3-7-2: an explicit clearance for every runway), but no tower
  request is needed, and it's never unauthorized.
- **Tower crossing 4R arrivals over 4L: left out** (BACKLOG, task 1).

**Draft defaults Q approved with the plan (2026-12-18), not separately decided.** Raise again at the task's approval
gate if the work shows a reason.
- No dev switches for these changes.
- A group is any selected aircraft crossing the same runways, at any hold lines, never two from opposite sides of one
  runway node (task 4).
- No map cue for the room; the card gives the reason (task 2).
- The room is kept from approval, so the queue never closes up; if the player doesn't clear the crosser, the queue waits
  up to the 60 s lapse (task 2).

**Where things are**
- Crossing requests, approvals, `roomBeyond`: `tower.ts` ("Crossing requests"); `trackApprovals` (lapse, entry, use).
- Stops at hold lines: `stops.ts` (`useCrossing`), `movement.ts`. See-and-avoid: `traffic.ts`. Gridlock: `rules.ts`
  (`blockedBy` graph).
- Unauthorized crossings: `rules.ts` (`checkCrossings`).
- Waiting states and who owns a delay: `waiting.ts` (`crossing`: not-requested / requested / held), `delay.ts`, the
  card's text `src/web/game/card.ts`.
- The request command: `commands.ts` (`CrossingRequest`), `terse.ts`, `docs/terse-syntax.md`; the R key in `main.ts`
  (`primary(selection)` today). Tower's lines: `src/voice/lines.ts`, `event-log.ts`.
- The bot asks at every runway hold (`src/sim/test/bot.ts` header, "Crossings"). A task that adds something the bot
  meets updates the bot in the same task (CLAUDE.md).
- PRD §4.5 holds the crossing rules. "Tower owns every runway" and "one request key … selects an aircraft" are
  [Proposal]; "player passes the clearance by voice", the 60 s lapse and "unauthorized" are [Q]. Each task updates its
  own PRD lines, tagged [Q] with the date.

**Gotchas**
- `roomBeyond` looks only at bodies on the crosser's own edges and nodes; see-and-avoid also stops for a body near a
  node ahead (theory 3: EIN953's tail 24 m from K/K4). The room check and the room stop must use the same test as
  see-and-avoid, or the crosser stops for something the check didn't see.
- A stop for the room must set `blockedBy` to the crosser, or the gridlock check can't see a cycle through it.
- `reservations.ts` promises that see-and-avoid never adds a wait the ramp's deadlock check doesn't know. Ramp movements
  must not stop for a room unless the reservation engine knows about it.
- The 4s-31L repro (after task 1): `npm run soak-sweep -- --loads 1 --seeds 1-2 --config 4s-31L --minutes 120
  --releases 0.4 --traffic-manager peak --jobs 2` (the smoke's settings; the sweep's defaults have no releases and no
  traffic manager, and don't strand). Seed 1: FIN4199, EIN953, AFR2576, JBU8581 and AIC5335 unmoved since t58799,
  zapped at t64801 (108 min). Seed 2: JBU2077 (the K4 line's front), TAP5972, JBU1590 unmoved since t20399, zapped at
  44 min. Both runs sort as **no failure**: the strand shows only in the zap list, so a smoke file would pass. (The
  4s-31L smoke files can't be run by name while `vitest.smoke.config.ts` doesn't include them.)
- Related, not in scope: BACKLOG's "a departure can wait out a crossing that's waiting on it" (P.18, seed 3). If the
  room rule clears it, say so in STATUS.

**Checks** (CLAUDE.md): every task, typecheck, `npm test`, `npm run test:smoke`. A task that changes how aircraft
behave also runs `npm run test:soak`, takeoffs and zaps compared to the last run. The `31s` and `4s` smoke takeoff
counts stay the same seed for seed unless the task says why not.

## Non-Goals

- Tower crossing 4R arrivals over 4L itself (BACKLOG).
- 3.6's own remaining work: sizing, the 4s-31L smoke in the routine set, the browser. That stays in runway-configs.
- A voice or terse form that clears a group in one radio call. Each pilot still gets its own `cross`.
- Changing tower's exit choice, the line overflow, or the 60 s lapse.

## Tasks

- [ ] **1 — Commit 3.6's partial work; smoke back on 4s-4L**
  - Scope: Q gives verdicts on the two new 4s-31L trips (T4 KF and KG to the K4 line,
    `src/sim/test/kjfk-route-verdicts.ts`). `vitest.smoke.config.ts` back to `smoke-4s-4L-0[123]`, the 4s-31L smoke
    files kept. Commit 3.6's files individually (runway-configs STATUS's Blocked entry lists them), not the tree's
    unrelated edits (phase3 PLAN/STATUS, the PRD's card line, BACKLOG's 3C.4, spend-log). Point the runway-configs
    Blocked entry at this plan. Add a BACKLOG entry: tower crossing 4R arrivals over 4L (Q, 2026-12-18).
  - Depends on: none
  - Acceptance: typecheck exit 0; `npm test` all pass (route-audit's lock included); smoke passes with 31s, 4s and
    4s-4L takeoffs equal to the last committed run seed for seed; `git show --stat HEAD` lists only 3.6's files;
    4s-31L seed 1 still strands (the repro is kept; the sweep in Gotchas).
  - Context: The only task needing Q before it starts (the verdicts). No behaviour change.

- [ ] **2 — Pilots stop short of an approved crosser's room**
  - Scope: From approval until the crosser's body is clear of the runway's area (or the approval lapses or is
    cancelled), the room beyond (its length plus spacing on its route past the area, as `roomBeyond` measures) is
    kept: a taxiing aircraft other than the crosser stops short of it, with `blockedBy` the crosser. The approval check
    uses the same test, so tower approves only room it can keep. `waiting.ts` and the card give the reason ("holding
    for DAL4's crossing"). Bot only if it now meets something new; PRD §4.5 line; headers of `traffic.ts`, `tower.ts`,
    `exit-guards.ts`.
  - Depends on: 1
  - Acceptance: New unit tests on TEST.json, each seen failing first: a queue closing up into an approved crosser's
    room stops short and the crosser crosses and stops clear of the area; the room is released when the crosser is
    clear, and on lapse; a stop for a room shows in the gridlock graph. The 4s-31L repro, seeds 1 and 2 (the sweep in
    Gotchas): no aircraft stopped with its body on 31L at K, no K4-line front zapped. Full soak, takeoffs and zaps compared; any
    31s/4s smoke takeoff change explained.
  - Context: Theory 2 (the gap a stopped follower keeps vs `SPACING_M`) decides how much room is enough; check it in
    the code first. Ramp movements: see Gotchas.

- [ ] **3 — Unused runways are ground's to cross**
  - Scope: A crossing needs tower only if its target's `areas` (`targetAt`) include a runway in the session's
    configuration, so a hold line whose way across touches 4L's area still does. `checkCrossings` doesn't count the
    rest as unauthorized. R targets the next crossing that needs tower; `request-crossing <unused>` gets
    `crossing-unable` with the reason. `waiting.ts`, `delay.ts` and the card name the wait as the player's ("give
    cross"), not "no crossing requested". The bot gives `cross` directly at such holds. PRD §4.5 ("tower owns every
    runway"), `docs/terse-syntax.md`. TEST.json gets a configuration that leaves 18/36 unused, for the tests.
  - Depends on: 1
  - Acceptance: Unit tests, each seen failing first: a cleared crossing of an unused runway with no approval is not
    unauthorized; one through an in-use runway's area still is; R skips to the next crossing that needs tower; the
    waiting state. The soak's `crossingWaitsS` shows no requests for runways a configuration doesn't use (31s:
    4L/22R, 4R/22L; 4s: 13L/31R). Full soak, takeoffs and zaps compared.

- [ ] **4 — Request a crossing for several aircraft at once**
  - Scope: `CrossingRequest` carries several callsigns (a contract change: `commands.ts`, `terse.ts`,
    `docs/terse-syntax.md`); R sends every selected aircraft. Tower answers the set once: all approved or all held,
    each with its own `CrossingApproval` (lapse, entry and the unauthorized check stay per aircraft). Rooms are counted
    cumulatively where members share the way beyond. Members approaching the same runway node from opposite sides are
    never approved together. Tower's line names them all. The bot requests as a group when two or more of its aircraft
    wait for the same crossing.
  - Depends on: 2
  - Acceptance: Parser tests for the group form. Tower tests, each seen failing first: a set at one hold approved with
    room for all, held with room for only some; an opposite-side pair held. A session test that R with two selected
    sends one request. Full soak, takeoffs, zaps and crossing waits compared.
  - Context: What counts as a set is a draft default (Context): same runways, any hold lines.

- [ ] **5 — Q plays the crossings; 3.6 unblocked**
  - Scope: Q plays the 4s and 4s-31L at peak with the new rules. Record Q's verdict on each of 2–4 in STATUS; fixes Q
    asks for made or logged; runway-configs STATUS's 3.6 Blocked entry cleared.
  - Depends on: 2, 3, 4
  - Acceptance: Q's verdicts recorded; runway-configs STATUS shows 3.6 unblocked with a pointer here.

## Parallelizable Tracks

After 1, tasks 2 and 3 are independent (different rules; both touch `waiting.ts`, the card and the bot). 4 waits on 2.
