# PLAN: Playtest fixes, 2026-12-20

_Drafted: 2026-12-20_

## Goal

Crossings are granted as soon as the runway traffic is out of the way, and a held one gets its turn. Auto speed, live statistics, average delay and real play time are in the game. Q has picked how many departures may be out.

## Context

- Q's notes come from playing the runway configurations, 2026-12-20. Q's decisions: Auto is offered always and starts off; the out limit is tried at 5, 8 and 10 per departing runway; a landing should release a crossing as a takeoff does.
- **Tower** (`src/sim/tower.ts`; read its header first): `crossingBlocked` says why a crossing waits, `activeMovements` what is using a runway, and `departureBlocked` and `onlyRunwayTraffic` decide turns.
- **Measured:** 90-minute soak runs at the peak, seeds 1–2, five configurations. Average over the nine that ran in full:

  | Change | Average wait |
  |---|---|
  | Today | 61 s |
  | Task 1 | 50 s |
  | Tasks 1 and 2 (passing only) | 52 s |
  | Tasks 1, 2 and 3 | 45 s |

  The tenth, 22s seed 1, hit the logged K/B/J collision with task 3 in. The "turning off" half of task 2 isn't measured yet.
- **Page:** `report.ts`, `session.ts`, `params.ts` and `ui.ts` in `src/web/game/`, and `src/web/main.ts`. The hosted build reads no dev switches.
- `docs/prd/ground-control-v1.md` and `BACKLOG.md` have uncommitted edits of Q's. Settle those before a task changes either file.
- Every task: typecheck, `npm test`, `npm run test:smoke`. Tasks 1–3 also run `npm run test:soak`, and may move takeoff baselines.

## Non-Goals

- When a takeoff releases a crossing: Q is happy with it.
- The logged collisions at K/B/J and F/Y/FA.
- Tower crossing 4R arrivals over 4L itself (BACKLOG).

## Tasks

- [ ] **1 — A held crossing keeps its turn**
  - Scope: in `tower.ts`, a crossing held for runway traffic no longer loses its turn because there's briefly no room beyond the runway. One held for lack of room throughout still doesn't take a turn. Any memory this needs is plain data in `World`.
  - Depends on: none
  - Acceptance: a failing test first, where an aircraft passes beyond the runway just as the second departure is ready, and the crossing still goes before it. The existing "held for room" test (`tower.test.ts:957`) passes unchanged. In 22L-22R seeds 1 and 2, no departure lines up past a crossing that's due its turn, except where room was missing throughout.
  - Context: 21 of 21 extra departures traced slipped past this way; AIC5173 waited 369 s. "No room" exists because a crossing can be waiting on those very departures (4s-31L's K4 line; `investigations/crossing-room.md`).

- [ ] **2 — A landing releases a crossing once it can't reach it**
  - Scope: in `crossingBlocked`, a landed aircraft stops counting once its tail is past the crossing by a margin, or its nose has left the centreline for an exit before it. Update the header's "No crossing downfield behind a landing aircraft".
  - Depends on: none
  - Acceptance: failing tests first, one per case, each showing when approval comes. One more shows that an aircraft still rolling toward the crossing holds it. No collision or unauthorized crossing in the 31s soak, nor in three seeds each of the 22s, 4s-31L and 4s-4L.

- [ ] **3 — A 60 s approach window**
  - Scope: `CROSSING_WINDOW_S` from 80 to 60, with its reasoning in the header.
  - Depends on: 1, 2
  - Acceptance: waits and go-arounds before and after, in the 22s, 4s-31L and 4s-4L, three seeds each. No more go-arounds than at 80. If there are more, it stays at 80.
  - Context: at 45 s there were 5 go-arounds against none. The bot relays a clearance at once; a player takes longer.

- [ ] **4 — Try 5, 8 or 10 out per runway**
  - Scope: a sim option for `METER_PER_END` (`metering.ts`), set by a dev switch `?out=5|8|10`. Default 5.
  - Depends on: none
  - Acceptance: tests for the capacity with one and two departing runways, the status bar's `OUT n/limit`, and a bad value's message. With no switch, smoke takeoffs are unchanged. Two-hour runs at each limit in the 31s and 22L-22R, listing takeoffs, zaps and gate holds.

- [ ] **5 — Auto speed for everyone**
  - Scope: the Auto button and `A` are always there, in the hosted build too, and off at the start. Remove `?autospeed`, and update the PRD's "behind a dev switch".
  - Depends on: none
  - Acceptance: tests that it starts off and toggles. Checked in the browser on a production build.

- [ ] **6 — Average delay and real time in the report**
  - Scope: ATC delay also shows the average per aircraft, over every flight that called ground, not just the delayed ones. "Played" also shows real time, leaving out pauses.
  - Depends on: none
  - Acceptance: report tests with delayed and undelayed flights and with none. A session test at 8× with a pause in it.

- [ ] **7 — The report while paused**
  - Scope: pausing shows the report so far, beside the map rather than over the traffic, and it can be closed. Resuming removes it. The end report is unchanged.
  - Depends on: none (nicer after 6)
  - Acceptance: tests that the paused figures match the end report's at the same tick. Checked in the browser at 1280×800 with an aircraft selected.

- [ ] **8 — Q plays it and picks the limit**
  - Scope: Q plays the crossings, the pause report and each out limit. The chosen limit becomes the default, and the switch goes.
  - Depends on: 1, 2, 3, 4, 5, 6, 7
  - Acceptance: Q's verdicts are in STATUS. The 31s soak is 10 of 10 at the chosen limit.
