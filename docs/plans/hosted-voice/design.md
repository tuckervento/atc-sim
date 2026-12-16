# Hosted voice, behind a shared password — design

Status: approved by Q (2026-12-15). A builder check has been run and folded in.

## Intent

The game on GitHub Pages is fun to play, but only typed: voice needs the local voice server
(`npm run voice-server`), which holds the four API keys. Q wants to show voice to a few friends
on the hosted build while generation efficiency and any monetization are still being worked out.
Every voice session spends real money, so voice is gated behind **one shared password** (Q,
2026-12-12: "just to show a few friends while we figure out a real scale").

Q also noted that hosting at all means starting on a "real-ish scale". So the server-side pieces
(spend that survives restarts and covers every player, a cap on concurrent players, keys from
the host's environment) are built to carry forward. The shared password is the only part
expected to be thrown away.

This revises the PRD's 2026-12-05 decision, "The hosted build has no voice and is played typed"
(PRD §2 goal 1).

## Goals

- A friend opens the Pages URL, enters the password on the setup screen, and plays by voice with
  the same pipeline and latency as Q's local play.
- With no password, or a wrong one, the game plays typed, as it does today.
- Spending is bounded across all players and across server restarts.
- No API key ever reaches the browser, and the password is never in the client bundle or a URL.
- Local development is unchanged. `npm run voice-server` plus `npm run dev` works as it does
  today, with no password.

## Non-goals

- Per-person codes or accounts, payments, or usage attribution per player.
- Scaling past one server machine.
- The Cloudflare Workers port (option C below), and pre-rendered pilot clips (BACKLOG).
- Moving prompt construction to the server (see Known risks).

## Anti-goals (a failure even if it works)

- A hosted server that can spend without a bound, for example after a password leak or a stuck client.
- Local dev or the test suite getting harder to run.
- Hosted voice measurably slower than local voice. The PRD §11 budget is a 2.0 s median and
  3.0 s p95.

## Approaches considered

| | Trade-off | Outcome |
|---|---|---|
| **A. Existing Node server in a small always-on container (Fly.io)** | Small change: the same code runs locally and hosted, and `warm.ts` keeps provider connections warm. One machine. Its spend total needs a shared store if it ever runs on two. Portable to any container host. | **Picked (Q, 2026-12-12)** |
| B. Q's Mac exposed through a tunnel | Free and needs the same server changes, but voice only works while Q's Mac is running it. Doesn't answer what hosting looks like. | Rejected |
| C. Port to Cloudflare Workers and Durable Objects | Scales without capacity planning, and one Durable Object gives a correct global spend total. But it's about 3× the work, and it needs adapters so the code runs on both Node and workerd. Two unknowns could each sink it: outbound WebSocket auth headers (Deepgram `Authorization`, Cartesia `X-API-Key`), and connection warmth, since a cold OpenAI connection cost +0.44 s in Phase 0. Cloudflare-only. | Deferred. A later spike can measure the two unknowns. |

Facts gathered for the choice (2026-12-12):
- Provider edges: OpenAI is behind Cloudflare. Deepgram resolves to `va1.deepgram.com` (Virginia).
  Cartesia is on AWS CloudFront. ElevenLabs is behind a Google load balancer.
- Fly lists a shared-cpu-1x 256 MB machine at $2.19/mo (its Oct 2026 pricing). API spend
  (~$1.29/hr of play in Q's 2.11 session) dwarfs hosting either way.

Hosts considered for A (2026-12-12/13). Q picked **Fly.io** (2026-12-13).

| Host | Why it didn't win |
|---|---|
| Railway, Render | Equivalent fit (container, disk, HTTPS); no reason to switch. |
| GCP e2-micro + Caddy | Viable. About $3.65/mo for the IPv4 address; costs an extra afternoon of systemd, deploy and OS-update setup. |
| AWS Lightsail | Viable, at $5/mo; same do-it-yourself setup as the e2-micro. |
| GCP Cloud Run, Koyeb, DO App Platform, Heroku | No persistent disk; Cloud Run also caps a WebSocket at 60 minutes. |
| AWS App Runner | No WebSocket support. |
| RunPod | Its GPUs only make sense for self-hosted models, which is out of scope. |

**C revisited (2026-12-15), deferred again.** Q: "it doesn't really make sense to enable more
scaling through cloudflare until i figure out the economics of how this can run".

- Hosting is 0.5–10% of the bill either way. At 20 play-hours a month it's ~$2.40 on Fly against
  $5 on Cloudflare, with ~$26 of API. At 2,000 play-hours it's ~$8–12 against ~$12, with
  ~$2,580 of API.
- C is about 2–2.5× the build work.
- Cloudflare Containers (GA April 2026) was also considered and dropped. Its disk is ephemeral, so
  the spend total and logs would move to Durable Objects and R2 anyway.
- If C is picked up later, plan tasks 1–4 and 7 carry over as logic. Tasks 5, 6 and 8 are
  Fly-specific. The first step is still the spike on outbound auth headers and latency.

## How it works today (what changes)

- Server (`src/server/`):
  - binds 127.0.0.1 only
  - accepts a Host header of `127.0.0.1:<port>` or `localhost:<port>`
  - accepts only the Vite dev origins (`server.ts`)
  - reads the keys from `.env.local` (`cloud.ts`, `env.ts`)
  - keeps an in-memory, per-run `SpendMeter` with `--max-spend` (`spend.ts`)
  - writes one JSONL session log per connection to `voice-logs/` (`session-log.ts`)
  - on start, `warmUp` pays about $0.003 to open every connection, and `Warmer` pings OpenAI and
    ElevenLabs every 2.5 s
- Client: voice exists only in the dev build. `main.ts` imports `game/voice-setup.ts` under
  `import.meta.env.DEV`, which dials the hard-coded `ws://127.0.0.1:8742/ws` and waits up to 3 s
  for `hello`. The production build leaves voice out entirely.
- Protocol (`src/voice/protocol.ts`): after the server's `hello`, the client sends `stt-*`,
  `interpret` (with the full prompt, context and transcript), `speak` (voice and text) and `log`.

## Design

### Server: a public mode

- A new `--public` flag (or env equivalent) puts the server in public mode. Without it, behaviour
  is exactly today's.
- **Fails loudly.** Public mode refuses to start unless all of these are set:
  - `VOICE_PASSWORD`
  - the allowed browser origin(s): `https://tuckervento.github.io`
  - the public hostname for the Host check
  - the four API keys, read from environment variables (Fly secrets), not `.env.local`
- Binds `0.0.0.0` on the port Fly routes to. Fly terminates TLS, so the browser dials `wss://`.
- Host check: the configured public hostname. Origin check: the configured origins only. A
  connection with no Origin is refused in public mode, since that path only exists for the local
  Node smoke client.
- **Password:** after upgrading, the server waits up to 5 s for the client's first message,
  `{type: 'auth', password}`.
  - The password is compared in constant time (`crypto.timingSafeEqual` on hashes).
  - Wrong or missing: the server closes with WebSocket code 4401 and reason `bad password`, and
    sends nothing else.
  - Right: it proceeds to `hello` as today.
  - The password goes in a message, never the URL, so it can't land in proxy logs. Local mode
    needs no auth message and ignores one.
- **Failed-attempt limit:** 5 bad passwords from one IP (from Fly's `Fly-Client-IP`) within
  10 minutes locks that IP out for 10 minutes, closing with code 4429. In memory; a restart
  clears it.
- **Concurrent sessions:** at most **3** authenticated connections (Q, 2026-12-12), configurable. The next one is
  closed with code 4503, `voice is full`.
- **Spend budget that survives restarts:** public mode replaces the per-run cap with a daily
  budget of **$10/day**, UTC (Q, 2026-12-12), configurable. The budget is a hard bound even against a hostile client
  holding the password, per the anti-goal. *(Builder-check call.)*
  - **Reserve, then settle.** Today's meter checks before a request and charges after
    (`connection.ts` checks at `stt-start` and charges at `stt-end`; `interpret` and `speak` do the
    same). So concurrent requests all pass against one total, and a turn never ended is never
    charged.
  - The meter changes shape. `reserve(ceiling)` adds the request's ceiling to an in-flight sum and
    refuses if spent + in flight + ceiling would pass the budget. `settle(reservation, actual)`
    replaces the ceiling with the real cost. A request that fails settles at its real cost where
    known, else at its ceiling.
  - The settled total is written to a small JSON file on the Fly volume after each settle, and
    read back at start. Reservations live in memory only; a restart drops in-flight requests
    anyway. The warm-up's charge counts against the budget.
- **Limits so ceilings hold:**
  - one open STT turn per connection
  - a turn is ended by the server at 30 s of audio, the ceiling `CEILING_USD.stt` already assumes
  - `stt-start.hints` capped in count and length
  - `interpret.schema` must be null or one of the schemas the game sends
- **When the budget runs out:** a new `budget-spent` error makes the client show "voice is done
  for today", stop voice, and continue typed. Repeated "say again" isn't enough to tell a player
  what happened. *(Builder-check call.)*
- **Request size limits (cheap hardening; see Known risks):**
  - `interpret.prompt` must equal one of the static prompts the server can build itself from
    `src/voice/prompt.ts` for the airports in `data/airports/`. In public mode only the terse
    prompt is allowed, since the hosted build has no `?interp=json`. Test fixtures are excluded.
    The server needs a Node-side airport loader (the browser loads airports through Vite globs in
    `web/map/airports.ts`), and the image ships `data/airports/`. The static prompt doesn't depend
    on the runway configuration, so one prompt per airport. *(Builder-check call.)*
  - `interpret.context` and `transcript` are capped in length
  - `speak.text` is capped (proposal: 300 characters)
  - Requests over a cap get an `error` frame.
- **Protocol version:** `hello` gains a `protocol: number`. The client refuses a mismatch with a
  clear message and falls back to typed play. This catches a Pages deploy and a server deploy
  that ran out of step.
- `Warmer` keeps running. It's unauthenticated GETs, free, and the reason latency stays the same.
- **Session logs are kept** in public mode, on the Fly volume, with no expiry (Q, 2026-12-12),
  including the browser's `log` rows, the same as local. Q clears them by hand. The setup screen's
  password field carries a one-line note that voice transcripts are kept to tune recognition.
  The 1 GB volume is believed ample for text logs; this is unmeasured, so the README says how to
  check usage (`fly ssh console`, `du`).

### Client: voice in the production build

- The setup screen (`showSetup`) gains a **Voice password** field in the production build. Left
  empty, play is typed and voice code is never loaded.
- Filled: `main.ts` dynamically imports `voice-setup.ts` as dev does now. It dials
  `import.meta.env.VITE_VOICE_SERVER_URL`, baked in at build time by the Pages workflow, and sends
  `auth` first.
- The password is remembered in `localStorage` (every read and write wrapped in try/catch).
  It's cleared after a 4401.
- Failure messages appear on the setup screen or in the event log, then play continues typed:
  - wrong password
  - locked out
  - voice is full
  - server unreachable
  - protocol mismatch
- The dev build is unchanged: local URL, no password field, dev switches (`?interp`, `?radiofx`)
  as today. The hosted build uses the defaults (terse interpreter, radio sound on).

```
 ┌ Setup ──────────────────────────────┐
 │  Airport   KJFK         Config 31s  │
 │  Traffic   [ medium ▾ ]             │
 │  Voice password  [ ••••••••    ]    │
 │  (leave empty to play typed)        │
 │                         [ Start ]   │
 └─────────────────────────────────────┘
```

### Hosting and deploy

- Fly app in region `iad` (Ashburn, next to Deepgram's `va1`), one always-on shared-cpu-1x
  256 MB machine. Auto-stop is off: a cold start would repeat the warm-up and ElevenLabs' ~5 s
  first-use delay.
- A Dockerfile that runs `node src/server/main.ts --public` on Node 26, pinned. The repo pins no
  version today: CI uses `lts/*` and local is v26.14.0. The server runs `.ts` natively, so the
  Dockerfile and `pages.yml` both pin `26` and `package.json` gains an `engines` field.
  *(Builder-check call.)*
- `fly.toml` with a 1 GB volume mounted for the spend total and (if kept) logs.
- CI: a server-deploy job on push to `main`, after typecheck and tests, alongside the Pages
  deploy. The server deploys before the Pages deploy, so a new client never meets an old server.
  The protocol version catches the rest.
- **Steps only Q can do (accounts, billing, secrets):**
  1. Create the Fly account and app.
  2. `fly secrets set` the four keys and `VOICE_PASSWORD`.
  3. Create the volume.
  4. Add `FLY_API_TOKEN` as a GitHub Actions secret.
  5. Add `VITE_VOICE_SERVER_URL` as a workflow variable.

### Docs

- PRD §2 goal 1: revise the 2026-12-05 bullet, dated, to say hosted voice exists behind a shared
  password, on the hosted server.
- README: the public-mode flags and how to deploy.

## Known risks

- **The server is a general proxy for whoever has the password.** `interpret` carries
  client-built prompt text and `speak` carries arbitrary text. The static-prompt check and length
  caps narrow this. The daily budget bounds it. The real fix, building prompts on the server, is
  a non-goal here and belongs to any wider release.
- **One machine.** If Fly restarts it mid-session, players drop to "server went away" and must
  reload. Acceptable for friends.
- **Latency from Fly is believed similar to or better than Q's Mac, not measured.** The first
  hosted session should be checked against PRD §11 with `npm run voice-report`.

## Decided by Q (2026-12-12)

- Approach A: the existing Node server on Fly.io.
- One shared password.
- Daily budget of $10 across all players.
- At most 3 concurrent voice sessions.
- Hosted session logs kept, with no expiry.

## Left to the builder

- Exact flag and env var names, and where the public-mode config is parsed.
- Length caps other than `speak.text`.
- Test structure. `server.test.ts` gains cases for auth, lockout, the session limit, Origin and
  Host in public mode, and budget persistence across a restart.
- Wording of the client's failure messages.
