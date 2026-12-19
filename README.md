# ATC Ground

A voice-driven air traffic control game: you work ground control (v1: JFK Ground), speaking
instructions to simulated pilots while a simulated ramp and tower handle their sides.

- Product requirements: [`docs/prd/ground-control-v1.md`](docs/prd/ground-control-v1.md)
- Current plan and task breakdown: [`PLAN.md`](PLAN.md) (progress in [`STATUS.md`](STATUS.md))

## Commands

Requires Node 26 (the voice server runs `.ts` files natively) and npm.

| Command | What it does |
|---|---|
| `npm install` | Install dependencies |
| `npm run dev` | Start the Vite dev server for the web app (prints the local URL) |
| `npm test` | Run the Vitest suite once |
| `npm run typecheck` | Type-check every TypeScript project (sim, web, node) |
| `npm run build` | Build the web app into `dist/` |

## Layout

| Path | Contents |
|---|---|
| `src/sim/` | Headless simulation. No DOM APIs: `tsconfig.sim.json` has no DOM lib. |
| `src/airport/` | Airport format, loader and validator. Same no-DOM config as the sim. |
| `src/web/` | Browser app (Vite root; entry `src/web/index.html`). |
| `tools/` | Importers and scripts that run in Node. |
| `data/airports/` | Airport data files. |
| `spikes/` | Throwaway experiments, each its own standalone package. Not part of the root build, type-check or tests. |

## Hosted voice

The GitHub Pages build can offer voice to friends, through one voice server on Fly.io behind a
shared password. Design: [`docs/plans/hosted-voice/design.md`](docs/plans/hosted-voice/design.md).
Without the password the game plays typed, as before. Local play is unchanged: `npm run
voice-server` and `npm run dev`, no password.

**How it works.** `fly.toml` and the `Dockerfile` run `node src/server/main.ts --public` on Node 26
in one always-on shared-cpu-1x (256 MB) machine in `iad`. In public mode the server:

- checks the `Host` and `Origin` headers, then asks the browser for the password as its first
  message (5 s allowed). Five wrong passwords in 10 minutes lock that IP out for 10 minutes.
- allows 3 concurrent sessions, and refuses requests whose prompts, hints or text it doesn't expect.
- sends the page a hash of the prompt and hints it takes at each airport. A page built from others turns
  voice off and tells the player to reload, before it asks for anything.
- keeps a daily budget of $10 (UTC) in `spend.json` on the volume. It reserves before each
  provider call and settles after, so the total survives restarts. When it is spent, voice stops
  and the game plays typed.
- keeps session logs under `voice-logs/` on the volume, with no expiry. The setup screen says
  voice transcripts are kept. One session's log stops at 5 MB. Once they reach 800 MB together, new
  sessions play without a log until you clear some. Nothing is deleted for you.
- takes no paid request while it can't save the day's spend, and says so in `fly logs`.
- pings each player every 20 s, so one whose laptop slept gives up their slot.

**Environment** (set in `fly.toml`'s `[env]` or as Fly secrets; the server refuses to start if a
required one is missing, naming it):

| Variable | |
|---|---|
| `DEEPGRAM_API_KEY`, `OPENAI_API_KEY`, `CARTESIA_API_KEY`, `ELEVENLABS_API_KEY` | Required. Secrets. |
| `VOICE_PASSWORD` | Required, at least 12 characters. Secret. |
| `VOICE_HOSTNAMES` | Required. Comma list of allowed `Host` values, for example `<app>.fly.dev`. |
| `VOICE_ORIGINS` | Required. Comma list of allowed `Origin` values, for example `https://tuckervento.github.io`. |
| `VOICE_DATA_DIR` | Required. Where `spend.json` and `voice-logs/` live (`/data`). |
| `VOICE_DAILY_BUDGET_USD` | Optional, default 10. |
| `VOICE_MAX_SESSIONS` | Optional, default 3. |
| `PORT` | Optional, default 8080. |

**Try it locally.** Public mode reads its settings and keys from the environment. `--env-file` takes the
four keys from your `.env.local`:

```
VOICE_PASSWORD=<12+ characters> VOICE_HOSTNAMES=127.0.0.1:8080 \
VOICE_ORIGINS=http://localhost:4173 VOICE_DATA_DIR=/tmp/voice-data \
node --env-file=.env.local src/server/main.ts --public
```

It spends real money: about $0.002 to start, then as you play. `--port`, `--max-spend` and `--log-dir`
are refused with `--public`; use `PORT`, `VOICE_DAILY_BUDGET_USD` and `VOICE_DATA_DIR`. To point a
production build at it:
`VITE_VOICE_SERVER_URL=ws://127.0.0.1:8080/ws npm run build && npx vite preview`.

**Going live (one-time, Q's).**

The app is `atc-ground-voice`. Another name goes in `fly.toml` too, in both `app` and
`VOICE_HOSTNAMES`. In zsh, from the repo root, after `brew install flyctl` and `fly auth login`:

1. `fly apps create atc-ground-voice` (not `fly launch`, which may rewrite `fly.toml`)
2. `fly volumes create voice_data --region iad --size 1 -a atc-ground-voice`
3. The secrets. Neither command prints a value or leaves it in your shell history:

   ```
   grep -E '^(DEEPGRAM|OPENAI|CARTESIA|ELEVENLABS)_API_KEY=' .env.local | fly secrets import -a atc-ground-voice
   read -rs "P?Voice password: " && printf 'VOICE_PASSWORD=%s\n' "$P" | fly secrets import -a atc-ground-voice; unset P
   ```
4. The token CI deploys with. It lasts a year, then deploys fail until you run this again:

   ```
   fly tokens create deploy -a atc-ground-voice --expiry 8760h | gh secret set FLY_API_TOKEN
   ```
5. `fly deploy --remote-only --ha=false` from a clean checkout, and check that `fly logs` says it's listening.
6. `gh variable set VOICE_SERVER_URL --body wss://atc-ground-voice.fly.dev/ws`, then push to `main`.

After that, each push to `main` runs typecheck and tests, deploys the voice server
(`voice-server` job), then deploys Pages. Until `VOICE_SERVER_URL` is set the `voice-server` job
is skipped and Pages deploys typed only. If the server deploy fails, Pages is not deployed, so a
new client never meets an old server.

**Operating it.**

- Disk use: `fly ssh console -C "du -sh /data"`
- Fetch a log: `fly ssh sftp get /data/voice-logs/<file>`, then `npm run voice-report -- <file>`
- Rotate the password: the second command in step 3, which restarts the server. A browser holding the
  old one is told `wrong voice password` and asks again next visit.
- Turn voice off but keep the game: `gh variable delete VOICE_SERVER_URL`, then re-run the workflow.
- Stop the server at once: `fly scale count 0 -a atc-ground-voice`. Players go on typed.
