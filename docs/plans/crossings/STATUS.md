# STATUS

_Last updated: 2026-12-18 (1)_

## Snapshot

1 of 5 tasks done. 3.6's partial work is in, with the 4s-31L repro confirmed (seeds 1 and 2 strand at K, as the
investigation found). Next is 2, pilots stop short of an approved crosser's room; 3 is also eligible.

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

## Next Up

- 2 — Pilots stop short of an approved crosser's room (3 — unused runways — is independent and also eligible)
