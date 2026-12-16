# STATUS

_Last updated: 2026-12-15 (Task 9)_

## Snapshot

All 10 tasks done (Tasks 0–9). Voice is live at https://tuckervento.github.io/atc-sim/, through the Fly app
`atc-ground-voice`. `main` has everything but this file's last update.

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

- [x] Task 2 — A spend budget that reserves, settles and persists — done 2026-12-15 — verified:
  - `npm run typecheck` exit 0; `npm test` **1313 of 1313** (11 new), each new test seen red first.
  - The malformed-file test first went red for a wrong reason (a missing import); it was rechecked
    against a plain `JSON.parse` and failed for the right one.
- [x] Task 4 — Lockout — done 2026-12-15 — verified: `npm test` **1318 of 1318** (5 new). Four were seen red
  first; `one IP's failures don't lock another` passed on arrival, since entries are keyed by address.
- [x] Task 8 — Fly deploy, CI, docs — done 2026-12-15 — verified:
  - typecheck exit 0; `npm test` 1330 of 1330; `vite build` exit 0.
  - The workflow's `needs` and `if` read back as PLAN has them. `action-validator` wouldn't run.
  - The image's files, copied to an empty folder with `npm ci --omit=dev`, import `server.ts`, `cloud.ts`
    and `prompt.ts`.
  - **Not verified:** the image has never been built and `fly.toml` has never met flyctl. Fly's docs don't
    list the size name `shared-cpu-1x`, so that's unconfirmed. All three are Task 9's.
- [x] Task 3 — Connection: reserve/settle, turn limits, request limits — done 2026-12-15 — verified:
  - `npm run typecheck` exit 0; `npm test` **1343 of 1343** (11 new); `server.test.ts` run five more times, all green.
  - Seen red first, but for four that passed on arrival. Three of those were made to fail by breaking the code
    they cover (open at close, two interprets at once, no limits in local mode). The fourth, `with limits,
    answers the game's own requests`, wasn't.
  - Fakes and real sockets only: no provider was called, and nothing was played.
- [x] Task 5 — Server public mode: the gate — done 2026-12-15 — verified:
  - `npm run typecheck` exit 0; `npm test` **1359 of 1359** (16 new); `server.test.ts` run five more times, all green.
  - Seen red first, but for three that passed on arrival (Host, right password, no leak). Each was made to
    fail by breaking what it covers.
  - The real browser client (`connectVoice`), run in Node against a real gate with fake services: right
    password connects and speaks, wrong gives 4401, full gives 4503.
  - The two inputs that crashed the server before this task (below) no longer do.
  - Not checked: Fly's proxy (its client address header, its idle timeout), and a real laptop going to sleep.

- [x] Task 6 — Public config, server-side airports, and `--public` in main — done 2026-12-15 — verified:
  - `npm run typecheck` exit 0; `npm test` **1376 of 1376** (17 new). Seen red first, but for three that
    passed on arrival; each was made to fail by breaking what it covers.
  - **The real server ran in public mode** from a folder with only the files the Dockerfile copies, real keys,
    and a $0.25 budget: wrong password 4401, none 4408, another site 403, right one `hello`. A restart kept the
    day's total. The password was in neither run's console output. 107 MB of memory at most, of Fly's 256.
  - Failed log writes, oversized messages and unreadable addresses no longer end the process.
- [x] Task 7 — Voice in the production build — done 2026-12-15 — verified:
  - `npm test` 1330 of 1330 at its commit (12 new). The password field's code is only in a build with
    `VITE_VOICE_SERVER_URL`.
  - In Chrome against a stub server: the field and its note; empty plays typed and loads no voice code; a
    wrong password says so and a reload asks again; the right one is trimmed, sent first, stored and reused.
  - **In Chrome against the real public server, with real services:** four pilot lines played with no gaps, and
    two spoken instructions were heard, understood and read back (pipeline 0.82 s and 1.21 s; $1.78/hr).
    They were spoken by a synthesized voice (`atcTransmitSpeech`), not a person at a microphone.
  - Stopping that server mid-session: said once, typed commands applied, pilots answered in the radio log.
  - Paid: $0.0265 in all. **Nobody has listened to it yet:** how it sounds is Q's to judge.

- [x] Task 9 — Go live — done 2026-12-15 — verified:
  - **Published** by run 49711383661: build, voice-server and deploy all passed. `npm test` 1377 of 1377.
  - **Fly:** one machine and a 1 GB disk in `iad`. From outside: another site 403, no password 4408, wrong 4401,
    after five 4429. A restart kept the day's spend and cleared the lockout.
  - **The live page, in Chrome:** a wrong password says so, typed play goes on, and a reload asks again.
  - **Q's session, with the real password and a microphone:** 61 minutes, 42 transmissions, 381 pilot lines,
    535 requests with 0 failed. 40 were understood; the other 2 were empty recordings. Q: "looks great".

    | | Hosted | Local, Q's 2026-12-15 session | Target |
    |---|---|---|---|
    | Pipeline, median | 1.07 s | 1.02 s | 2.0 s |
    | Pipeline, p95 | 1.52 s | 1.92 s | 3.0 s |
    | Cost | $1.76/hr | | $5/hr soft cap |

  - **Not tested:** a pause of minutes (the longest quiet stretch was 39 s; the 20 s pings should hold the
    connection), any browser but Chrome, and two or more players at once.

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

- **2026-12-15, which plan:** `cloudflare-later/` holds a Cloudflare rewrite of this plan. Q approved this
  cycle on the stated reading that Fly is current and Cloudflare is parked.
- **2026-12-15, four tasks in one cycle,** at Q's request. 7 and 8 were built by helpers in worktrees, and
  reviewed and merged here.
- **2026-12-15, correction to Task 0:** its caller list was wrong. It searched `src/` only, and
  `tools/interp-check.ts` and `tools/voice-regression/run.ts` use `SpendMeter` too. Both are updated.
- **2026-12-15, Task 2:**
  - A failed, cancelled or dropped request settles at $0, as it was charged before. **Task 3 must replace
    those zeros with real costs** (`charged` and `drop` in `connection.ts`).
  - A cap, ceiling or cost that isn't a real amount throws. NaN would otherwise pass any cap.
  - `SpendMeter`'s refusal adds `+ $X in flight` when something is.
  - `ConnectionDeps.meter` is typed `Budget` but keeps its name; Task 3 renames it.
- **2026-12-15, Task 3, two changes to PLAN that Q approved:**
  - **The server closes a turn that fails while the key is held.** The client sends no `stt-end` after an error,
    so with one open turn allowed, one failed connection would have blocked every later transmission.
    The 30 s notice has no turn id for the same reason: with it, the client drops the whole turn.
  - **An interpret reserves `interpretCeilingUsd`, not `CEILING_USD.interpret`.** The fixed figure missed the
    cache-write price and assumed 4 characters a token. Bytes bound tokens for any text. About $0.002
    is held for a usual request, and charged if it fails. The tools still use the fixed figure.
- **2026-12-15, Task 3:**
  - This replaces Task 2's $0 for failed and cancelled requests.
  - A refused `stt-start` now gets its log row when it's refused. A cancelled turn is charged but still gets
    no row, so `voice-report` can read slightly under the budget's total.
  - `MAX_OUTPUT_TOKENS` moved to `spend.ts`, and `openai.ts` imports it, so the limit and the bound can't differ.
- **2026-12-15, Task 5, four additions to PLAN that Q approved:**
  - **Bad input can't crash the server, in either mode.** A message over 1 MB, or an upgrade request for `//`,
    used to end the process, with no password needed.
  - **The lockout and the player limit are checked again when the password arrives.** Checked only on
    opening, 20 sockets opened together got 20 guesses, and 5 players joined where 3 fit.
  - **Players are pinged every 20 s,** and one who doesn't answer is let go, so a sleeping laptop doesn't keep a
    slot. It loses voice after 20–40 s and has to reload. Local mode doesn't ping.
  - **The lockout counts an IPv6 /64 as one address** (`lockKey`).
- **2026-12-15, Task 5:** refusals are logged with the reason only, never the address or what was sent.
- **2026-12-15, Task 6, additions to PLAN that Q approved:**
  - **A log that can't be written** costs that session its log, said once on the console. It used to end the
    server. Both modes.
  - **While `spend.json` can't be saved, no paid request is taken,** so a restart can't spend the same money twice.
  - **Hosted log limits:** 5 MB a session, 800 MB in all. Past that, sessions play without a log. Nothing is deleted.
  - **Settings that would turn everyone away stop the server:** a password with spaces at an end or over 200
    characters, and origins or hostnames a browser would never send. `fly.toml`'s `CHANGE-ME` is one.
  - `--port` is refused with `--public` too. README runs it with `node --env-file=.env.local`.
- **2026-12-15, Task 6:** PLAN's limits were checked against the real game. Longest spoken line 153 of 300, longest
  transcript 175 of 1000, context at simulated peak 3,673 of 13,956 characters.
- **2026-12-15, Task 4:** `fail()` prunes every expired entry, so addresses that never return are forgotten.
- **2026-12-15, Task 7:**
  - On a 4401 the seed also leaves the URL. With it there, a reload skips setup and never asks again.
  - PLAN's two DOM tests of the setup screen became browser checks: the repo has no DOM test library.
- **2026-12-15, Task 8:**
  - The image also copies `data/airlines.json`, which `callsigns.ts` imports. PLAN missed it.
  - `--ha=false` on the deploy. Fly adds spare machines by default, and each would have its own budget.
  - `fly.toml` names the machine size (design), and uses `[mounts]`, as Fly's docs do for one mount.
- **2026-12-15, Task 9:**
  - **The server was deployed by hand before `main` was pushed,** not first by CI as PLAN has it, so a bad image
    couldn't reach the website.
  - **The pause cap defaults to 150 ms** (Q's pick), in dev too. `?pausecap=off` leaves the voices as they come.
  - **The hosted page waits 10 s to connect, not 3.** Fly holds a refused connection open for 5 s, so Chrome gives
    the code only after about 2 s (2.9 s on the live page). Past the limit, a wrong password read as an
    unreachable server and was kept, so a reload never asked again. Seen failing, then fixed, in Chrome.
  - The password and keys were set by Q with `fly secrets import`, not `secrets set`, to stay out of shell history.

## Next Up

Nothing: the plan is complete. `cloudflare-later/` is parked, not scheduled.
