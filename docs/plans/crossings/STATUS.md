# STATUS

_Last updated: 2026-12-18 (2)_

## Snapshot

2 of 5 tasks done. Pilots stop short of an approved crosser's room: the 4s-31L strand at K is fixed, and the soak has
no sim faults (993 takeoffs, HEAD 998; seed 9's 91 accepted and watched). Next is 3, unused runways are ground's to
cross; 4 is also eligible.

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

## Next Up

- 3 — Unused runways are ground's to cross (4, requesting a crossing for several aircraft, is eligible too: it waited
  on 2)
