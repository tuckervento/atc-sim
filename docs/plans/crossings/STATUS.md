# STATUS

_Last updated: 2026-12-18 (5, plan complete)_

## Snapshot

5 of 5 tasks done; the plan is complete. Q played the crossings and accepted tasks 2–4 (2026-12-18), and
runway-configs 3.6 is unblocked. The player can ask tower for several aircraft's crossings at once (shift-select, R):
tower answers the set together, all approved or all held, with room beyond the runway for all of them nose to
tail. The bot asks that way for a line at a hold. Smoke 9 of 9 and soak 20 of 20 with no sim faults; the soak matches
task 3 seed for seed (1,002 takeoffs, 17 zaps).

## Completed

- [x] 1 — Commit 3.6's partial work; smoke back on 4s-4L — done 2026-12-18 — verified:
  - Q's verdict on #68 (T4 KF) and #69 (T4 KG) to `line31L-K4`: accepted (`kjfk-route-verdicts.ts`;
    `investigations/junction-audit.md`, Verdicts). Checked first: the 477 m "shortest" is `KF B KE`, up KE through
    13R/31L's area to the line's hold from the runway side; every sayable route is 1,079–1,364 m.
  - `route-audit.test.ts` 10 of 10 (it was 9 of 10, with 5 unsorted keys); typecheck exit 0; `npm test` 1502 of 1502.
  - `npm run test:smoke` 9 of 9, with takeoffs equal to 3.5's seed for seed: 31s 69, 60, 57; 4s 51, 53, 58; 4s-4L 38,
    34, 39, with 53, 55, 56 landings. `vitest.smoke.config.ts` has no diff from HEAD.
  - The repro, `soak-sweep --loads 1 --seeds 1-2 --config 4s-31L --minutes 120 --releases 0.4 --traffic-manager peak`:
    seed 1 has FIN4199, EIN953, AFR2576, JBU8581 and AIC5335 unmoved since t58799 and zapped at t64801 (108 min),
    AIC5335 behind EIN953, the investigation's ticks. Seed 2 has JBU2077 (the K4 line's front), TAP5972 and JBU1590
    unmoved since t20399 and zapped at 44 min. Both sort as no failure.
  - Committed as A (3.6's files) and B (this plan): see the commits' own `git show --stat`.

- [x] 2 — Pilots stop short of an approved crosser's room — done 2026-12-18 — verified:
  - Built: `crossing-room.ts` (new); `traffic.ts` (rooms as occupants); `tower.ts` (`roomBeyond` by see-and-avoid,
    `overrunsRoom`, turn-taking by `onlyRunwayTraffic`); `waiting.ts` and `card.ts` ("holding for X's crossing"); the
    bot's shared-lane check, (a) and (b) (Deviations); headers, PRD §4.5, the investigation, BACKLOG.
  - Tests, each seen red first: 6 in `tower.test.ts`, 1 row in `card.test.ts`, 4 in `bot.test.ts`. typecheck exit 0;
    `npm test` 1513 of 1513.
  - The 4s-31L repro (the sweep, seeds 1 and 2): 55 and 55 takeoffs (task 1's runs strand at 108 and 44 min); the K4
    line never zapped; seed 1's 2 zaps (JBU1116, DAL1278, 49–50 min) are a K queue behind arrivals.
  - `npm run test:smoke` 8 of 9: the failure is the K/J/A collision, 4s-4L seed 2 at t58275, accepted as known (Q;
    BACKLOG). Takeoffs (task 1's): 31s 69, 61, 57 (69, 60, 57); 4s 53, 53, 56 (51, 53, 58); 4s-4L 37, —, 39 (38, 34,
    39). Each run first differs from HEAD 81172eb at a crossing decision (the turn-taking or a room).
  - `npm run test:soak`: 10 seeds 180 min, no sim faults; 993 takeoffs, 12 zaps (HEAD 998, 9). By seed, tree/HEAD:
    106/110, 103/96, 94/94, 99/95, 103/105, 92/92, 103/95, 87/91, 91/106, 115/114. 19 of 20: `ramp-safety`'s T4
    alley test timed out at 121.5 s under the soak's load; alone, 3 of 3 in 65 s.
  - Every new zap read (`investigations/crossing-room.md`, "The soak's new zaps"): none has a room or the turn-taking
    in it; EIN3547 was the bot's (a) and is fixed; the rest are in BACKLOG. Seed 9's drop: Q accepted it, logged to
    watch (BACKLOG, "Watch: soak seed 9's takeoffs").
  - P.18's "a departure can wait out a crossing that's waiting on it" (BACKLOG) is cleared by the turn-taking change.

- [x] 3 — Unused runways are ground's to cross — done 2026-12-18 — verified:
  - Built: `tower.ts` (`needsTower`, `crossingOnRoute`, R skips crossings that are ground's, unable "runway X isn't in
    use: no approval needed"); `rules.ts` (not unauthorized); `waiting.ts` (`unused`); `delay.ts` (the player's);
    `card.ts`; the bot crosses them itself; TEST's `west-27`; headers, PRD §4.5, `docs/terse-syntax.md`, the manual
    test's doc re-derived (one step fewer).
  - Tests, each seen red first: `rules.test.ts`, `tower.test.ts`, `waiting.test.ts`, `delay.test.ts`, a `card.test.ts`
    row, the bot's T4 departure (KJFK). Existing tests changed with Q's approval (Deviations). typecheck exit 0; `npm
    test` 1519 of 1519.
  - `npm run test:smoke` 9 of 9, no unauthorized crossings; tower's crossings only of runways in use (31s: 31L; 4s: 31L
    and 4L; 4s-4L: 4L). Takeoffs (task 2's): 31s 69, 61, 61 (69, 61, 57); 4s 52, 53, 56 (53, 53, 56); 4s-4L 37, 32,
    31 (37, —, 39). 31s seed 3 first differs at t2915, 4s seed 1 at t32135: each a direct `cross` of a runway not in
    use. 4s-4L seed 2's collision didn't recur. 4s-4L seed 3's drop is a bot gap (BACKLOG, "a departure re-timed near
    its line's front"). The smoke's zaps are HEAD's (HEAD re-run in a scratch worktree).
  - `npm run test:soak`: 10 seeds 180 min, no sim faults; 1,002 takeoffs, 17 zaps (HEAD re-run: 993, 12). By seed,
    tree/HEAD: 111/106, 103/103, 91/94, 103/99, 103/103, 92/92, 98/103, 95/87, 91/91, 115/115. Seed 9: 91. Crossings:
    31L only (HEAD: 4L 99–121 a seed too). The 5 new zaps (seed 3: EIN8310, ICE6852, AAL1985; seed 8: FIN2547,
    EIN8225) are gates and slow lines, none with a crossing in it (`investigations/crossing-room.md`, task 3's
    section). 19 of 20: `ramp-safety`'s T4 alley test timed out at 126 s under the soak's load; alone, 3 of 3.

- [x] 4 — Request a crossing for several aircraft at once — done 2026-12-18 — verified:
  - Built: `CrossingRequest.callsigns` and the terse `DAL4 UAL5 request-crossing` (`commands.ts`, `terse.ts`,
    `apply.ts`); tower answers a set (`answerSet`, `notOneSet`, `crossingBlocked` and `roomBeyond` over a set,
    `aheadOf`); `group` and `aheadM` on approvals, `group` on requests and on tower's three answer events
    (`world.ts`); cumulative rooms and group mates not stopping for each other's (`crossing-room.ts`, `traffic.ts`,
    `withoutAircraft`, `withRooms`); R sends the whole selection (`main.ts`, `session.ts`); one log line per set
    (`event-log.ts`); the bot asks for a line at a hold together (`bot.ts`, `comingUpTo`); headers, PRD §4.5, the help
    line, `docs/terse-syntax.md`.
  - New tests: 2 in `terse.test.ts`, 6 in `tower.test.ts` (approved together with room for both; held together with
    room for only the first, then one callback; opposite sides; different runways; one unable and the rest approved;
    a queue kept out of the follower's room), 1 each in `event-log.test.ts`, `session.test.ts`, `bot.test.ts`. Each
    seen red: the terse, event-log and session ones before their code; tower's and the bot's by turning off the piece
    each covers (Deviations). 10 assertions in `tower.test.ts` and the literal events in `voice.test.ts`,
    `event-log.test.ts` and `lines.test.ts` gained `group: ['DAL4']` (and `aheadM: 0` on one approval), as planned.
  - typecheck exit 0; `npm test` 1530 of 1530.
  - `npm run test:smoke` 9 of 9, no sim faults. Takeoffs (task 3's): 31s 69, 61, 61 (the same: the bot asked for no
    group in 120 min); 4s 55, 55, 56 (52, 53, 56); 4s-4L 37, 32, 31 (the same). Each 4s seed first differs from task 3
    at its first group request: seed 1 at 48.6 min, seed 2 at 27.0, seed 3 at 43.9. 4s seed 2's zaps: ANA1427 (HEAD's)
    and JBU8567 (new: every route north on F opposed by a stream of departures to the 4L crossing; no group in it;
    BACKLOG). `investigations/crossing-room.md`, task 4's section.
  - `npm run test:soak`: 20 of 20; 10 seeds 180 min, no sim faults; 1,002 takeoffs and 17 zaps, both task 3's seed for
    seed (seed 9: 91). Crossing waits per seed weren't compared number by number: task 3 didn't record them, and the
    runs agree by seed on takeoffs and zaps.
  - The 4s-31L sweep, seeds 1 and 2: 54 and 55 takeoffs (task 2's 55, 55), 0 zaps each; no K4-line front zapped.

- [x] 5 — Q plays the crossings; 3.6 unblocked — done 2026-12-18 — verified:
  - Q played on the dev server (typed, no voice), with `?config=4s&level=peak` and `?config=4s-31L&level=peak`
    offered and a checklist for each task: the room and its card line (2); 13L/31R not in use, its card line and R's
    "isn't in use" (3); shift-select and one R for a set, the head-on unable (4).
  - Q's verdict on 2, 3 and 4, given once for all three: "looks good". No fixes asked for; nothing logged.
  - `docs/plans/runway-configs/STATUS.md`: 3.6 out of Blocked and into Next Up, still partial, pointing here.
  - No code changed in this task.

## In Progress

## Blocked

## Deviations & Decisions

- **The repro is a `soak-sweep` run, not a smoke file run by name** (1). Vitest won't run a file the config's
  `include` leaves out, and task 1 took 4s-31L out of the smoke config. The sweep's defaults (no releases, no traffic
  manager) don't strand: seed 1 ran 120 min clean with 0 zaps. With `--releases 0.4 --traffic-manager peak` (the
  smoke's settings) both seeds strand. PLAN.md's Gotchas and the Acceptance of tasks 1 and 2 now name the sweep. The
  substance of the checks is the same.
- **The strand isn't a soak failure** (1): tower's FIN4199 and JBU2077 are zapped and listed, and both runs sort as
  "none". Task 2 reads the zap list, not a pass or fail.
- **Two commits** (1): A holds only 3.6's files (the acceptance's "`git show --stat HEAD`"); B holds this plan.
- **BACKLOG's new entry is uncommitted** (1): BACKLOG also holds another session's uncommitted edits (3C.4's card, the
  Zulu pad), which aren't this task's to commit or split.
- **The bot's shared-lane check changed in task 2** (2; PLAN said "bot only if it now meets something new"). The smoke
  found two bot gaps the change exposed, and Q chose to fix them in the task: (a) on a crossing's way an opposite use
  counts farther than the meeting distance, (b) a re-route checks its first edge. (a) was first built unbounded and
  then narrowed (Q, 2026-12-18) after it held EIN3547 for traffic 2.2 km off. CROSSING_HOLD_S = 110 s is mine (just
  over the 4s' held-crossing p90): a hold longer than that can still bring a far user to the same crossing.
- **A crossing held for room or crossing traffic doesn't take a turn from departures** (2; Q at plan approval). It's
  where seed 9 first differs from HEAD (t21216). Q (2026-12-18): "seed 9 stands", logged to watch in later soaks.

- **Six more existing tests changed than the plan named** (3; Q, 2026-12-18: "pick a crossing that still requires
  approval in one"). They asserted tower approving crossings of runways not in use: the bot's T4 departure (4L in the
  31s), the scripted manual test and its doc (WJA3571's 4L at G), and `session.test.ts`'s 22L-22R, 4s-4L and 22s. All
  now cross directly; 22L-22R also gained an arrival off 22L crossing 22R (in use) with R and tower's approval, the one
  kept on the approval path. `params.test.ts`'s config list gained `west-27`. `remove-aircraft.test.ts`'s "crossing
  asked for" phase is set up on its own (Q's pick): the 31s run had no tower requests in 40 min.
- **In the default 31s, tower is rarely asked** (3; Q, 2026-12-18: "carry on as decided"). A 40-min run at 0.75: no
  approvals, 19 crossings of 4L the bot gave itself. In the soak, 2–13 crossings a seed still go to tower (31L).
- **The "still unauthorized" test is at hCS, not hJ** (3). J dead-ends at TEST's runway intersection, so no taxi route
  crosses at hJ; the case is 27 itself (in use) in `west-27`. TEST has no 18/36-only hold whose way enters 9/27's area.
- **The bot's test is the KJFK T4 departure, not a new TEST one** (3): the bot has no flows for TEST. That test went
  red (no request any more) and is now asserted on the direct cross.
- **With no route, R looks only at the first runway hold ahead** (3, mine): if it's ground's, tower says so; it doesn't
  walk on past it.
- **A runway not in use is named by its first end** (3): `designators`, as before, so tower says "runway 13L isn't in
  use" of 13L/31R even where the pilot was told `cross 31R`.

- **Q's three decisions at task 4's gate (2026-12-18).** Two at one runway node from opposite sides: unable for all,
  "… meet head-on at 27; ask one at a time" (PLAN's acceptance said "held"; held, tower could never approve them and
  would never call back). Different runways: unable for all, naming each one's runway. One that tower can't give a
  crossing on its own: its own unable, and the rest are answered as a set.
- **"Same runways" is the hold lines' runways** (4, mine): what the player is told to cross. Their `areas` can differ.
- **Tower's answer events carry `group`** (4): one event per aircraft as before, so the bot, the harness, `run.ts` and
  `waiting.ts` are unchanged; the event log makes one line of a set from its first member's event.
- **`aheadM` is set at approval** (4): a follower's room keeps the leader's length and spacing until the follower is
  clear, after the leader's own approval is used and dropped.
- **A set's room check sets group mates aside (`withoutAircraft`), untested** (4). In a line at one hold it changes
  nothing: placed at the hold line, a follower overlaps the leader, and see-and-avoid ignores a body it already
  overlaps (seen by turning it off: test (a) still passed). It's for a mate at another hold line beside the way out,
  which would otherwise hold its own set forever. TEST has no such geometry, so no test covers it.
- **The tower tests were written after the tower code** (4). Each was seen red by turning off the piece it covers in
  a scratch copy (the group-rooms rule in `traffic.ts`, `aheadM` in the check and in the rooms, the head-on and
  same-runway checks, the one-unable rule), then restored and compared byte for byte.
- **The bot's grouping differs from the approved plan's** (4). The plan said followers "stopped" within 150 m. But the
  bot asks the moment the leader stops at the hold, while a follower is still rolling in, and a follower only stops
  behind when the leader is held, by which time the request has gone: the rule would almost never fire. Moving
  followers count too. It finds each one's next crossing with tower's own `crossingTarget` (now exported, a supporting
  edit), so it never asks for one tower would refuse. Adding a follower to a request already held: not done (BACKLOG).
- **`requestCrossing(session, ...callsigns)` is variadic** (4), so the existing one-aircraft callers are unchanged.
- **A group request in the 31s soak is rare**: the bot asked for none in the 31s smoke's 120 min (tower is asked 2–13
  times a seed there). Groups show in the 4s (3–6 a seed in 120 min).

## Next Up

- None: the plan is complete. The work goes on in runway-configs 3.6 (`docs/plans/runway-configs/STATUS.md`).
