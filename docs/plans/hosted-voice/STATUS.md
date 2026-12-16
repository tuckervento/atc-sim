# STATUS

_Last updated: 2026-12-15 (Task 1)_

## Snapshot

2 of 10 tasks done (Tasks 0–9): 0 and 1, on branch `hosted-voice`, not pushed. Nothing in flight.

## Completed

- [x] Task 0 — Start from current main — done 2026-12-15 — verified:
  - `main`, `origin/main` and the live remote all at `64bffae`; branch `hosted-voice` made from it.
  - `npm run typecheck` exit 0; `npm test` 1296 of 1296 in 133 files (Node v26.15.0).
  - Every `SpendMeter` caller in `src/`, for Tasks 2 and 3: `server/connection.ts`, `server/cloud.ts`
    (`warmUp`), `server/main.ts`, `server/smoke.ts`, `server/pacing-probe.ts`; in tests,
    `spend.test.ts`, `server.test.ts`, `session-log.test.ts`.
- [x] Task 1 — Protocol version, auth message, close codes — done 2026-12-15 — verified:
  - `npm run typecheck` exit 0; `npm test` **1302 of 1302** (6 new).
  - Five of the new tests were each seen red before their change. The sixth, `ignores an auth message
    without a gate`, passed from the start (an unhandled type fell through silently); it was seen red
    with `case 'auth'` made to throw.
  - Not checked in a browser: the client ran against the fake socket only. Task 7 has the manual check.

## In Progress

## Blocked

## Deviations & Decisions

- **2026-12-15, Task 0:** PLAN.md and design.md were committed as the branch's first commit. Design's
  status line now says approved by Q (2026-12-15), on Q's approval of the cycle's plan, which named it.
- **2026-12-15, Task 1:** tests were written one at a time (Q's CLAUDE.md), not as PLAN's batch.
- **2026-12-15, Task 1:** beyond PLAN's text: `connection.ts` ignores an `auth` message explicitly
  (design: local mode "ignores one"), with a test.
- **2026-12-15, Task 1:** a `hello` with no version (a server from before this task) is refused as
  `unversioned`. A voice server already running needs a restart.
- **For Task 5:** `parseClientMessage`'s "message isn't JSON" error repeats the frame's first 80
  characters, so the gate must not log or send a first frame's parse error: it could hold the password.
- **For Task 7:** `startVoice` wraps every failure as "no voice server at … Start one with npm run
  voice-server", and gives up after 3 s. Production needs `closeReason`'s text alone.

## Next Up

- Task 2 — A spend budget that reserves, settles and persists.
