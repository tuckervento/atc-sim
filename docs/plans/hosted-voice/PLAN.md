# Hosted Voice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Friends open the GitHub Pages game, enter one shared password, and play by voice through
the existing voice server, hosted on Fly.io, with spending hard-capped at $10/day.

**Architecture:**
- The Node voice server gains a public mode: a password checked when the WebSocket connects, a
  per-IP lockout, a limit on concurrent sessions, a daily budget on disk that reserves before a
  request and settles after, and checks on what requests may contain.
- The production web build gains a password field that loads the existing voice code.
- One Fly machine in `iad` runs the server. CI deploys it before Pages.

**Tech Stack:** Node 26 (runs `.ts` natively), `ws`, Vitest, Vite, Fly.io, GitHub Actions.

**Spec:** `docs/plans/hosted-voice/design.md`, read it first. Every "why" lives there.

## Global Constraints

- Local mode (no `--public`) behaves exactly as today, except the protocol version in `hello` and
  the turn limits (Task 3), which apply in both modes.
- No API key reaches the browser. The password never appears in the client bundle, a URL, or a
  log line.
- Values:
  - daily budget **$10/day UTC**
  - **3** concurrent sessions
  - lockout after **5** bad passwords in **10 min**, for **10 min**
  - auth wait **5 s**
  - `speak.text` ≤ **300** characters
  - STT turn audio ≤ **30 s** (960,000 bytes at 16 kHz PCM16)
- Close codes:
  - 4401 wrong password
  - 4402 budget spent
  - 4408 no password in time
  - 4429 locked out
  - 4503 voice is full
- Hosted session logs are kept, with no expiry (Q). The setup screen says so.
- Fail loudly. Missing config stops the server at start, naming the variable and never its value.
- `git add` names files one by one; never `git add .`.

## Review Focus

1. **Fly restarts or redeploys the machine mid-session.** The socket closes with 1006 and no app
   code. The player should see "the voice server closed the connection", and typed play continues.
   Tests: Task 1 (`closeReason(1006)` is null, so the old message stands) and Task 7's manual check.
2. **The budget file is missing on a fresh, empty volume.** The budget starts at $0 and creates
   the file and its directory. Test: Task 2 `starts at zero with no file`.
3. **Play crosses 00:00 UTC.** The budget resets, and a reservation made before midnight settles
   into the new day without going negative. Test: Task 2 `a reservation from before midnight
   settles into the new day`.
4. **A password pasted with surrounding spaces, or a stale one after Q rotates it.** The client
   trims what's typed. A 4401 clears the stored password so the next visit asks again. Tests:
   Task 7 `trims the password it saves` and `clears the stored password on 4401`.
5. **One friend opens two tabs.** That's two sessions, and closing one frees its slot. Test:
   Task 5 `frees a slot when a session closes`.

---

### Task 0: Start from current main

The in-flight work this plan waited on has landed and been pushed (2026-12-15):
- `c4f45f9` Phase 3's 3D.2: `pipelineMs`, gap logging, `?pausecap=`, and
  `src/server/pacing-probe.ts`, which uses `SpendMeter`.
- `9075a75` 3A.24, and `64bffae` its docs.

It touched `voice-setup.ts` (`startVoice` gained `pauseCapMs`; see Task 7), `main.ts`,
`server.test.ts`, `session-log.ts` (transmission rows require `pipelineMs`, line rows `gaps` and
`gapMs`) and `transmit.ts`.

- [ ] **Step 1:** `git switch main && git pull --ff-only && git switch -c hosted-voice`. Check that
  `git log` includes `64bffae`. A worktree made from an older origin won't have it.
- [ ] **Step 2:** Run `npm run typecheck && npm test`. Expected: all pass. If not, stop and report
  to Q; don't build on a red base.
- [ ] **Step 3:** Run `grep -rn "SpendMeter\|meter\." src --include='*.ts'`. Note every caller:
  Tasks 2 and 3 must update all of them, including any that landed after this plan was written.
  Expect `src/server/pacing-probe.ts` among them, alongside `main.ts` and `smoke.ts`.

### Task 1: Protocol version, auth message, close codes

**Files:**
- Modify: `src/voice/protocol.ts`, `src/server/connection.ts` (the `hello` send), `src/web/game/voice-client.ts`
- Test: `src/voice/protocol.test.ts`, `src/web/game/voice-client.test.ts`

**Interfaces — Produces:**
- `export const PROTOCOL_VERSION = 1`
- `ClientMessage` gains `{ type: 'auth'; password: string }`. `parseClientMessage` refuses a
  non-string password, or one over 200 characters.
- The `hello` member of `ServerMessage` becomes `{ type: 'hello'; voices: string[]; protocol: number }`.
- `export const CLOSE = { badPassword: 4401, budgetSpent: 4402, authTimeout: 4408, lockedOut: 4429, full: 4503 } as const`
- `export function closeReason(code: number): string | null`. It returns null for any code not in
  `CLOSE`. The exact copy:
  - 4401: `wrong voice password`
  - 4402: `voice is done for today (the daily budget is spent); playing typed`
  - 4408: `the voice server didn't get a password in time`
  - 4429: `too many wrong passwords; try again in 10 minutes`
  - 4503: `voice is full right now; playing typed`

- [ ] **Step 1: Write the failing tests.**
  - `protocol.test.ts`:
    - `parses an auth message`
    - `refuses an auth message whose password isn't a string`
    - `closeReason names each CLOSE code and returns null for 1006`
  - `voice-client.test.ts`:
    - `rejects a hello with another protocol version`. The rejection message contains both
      version numbers and `Reload the page`.
    - `rejects with closeReason's text when the socket closes 4401 before hello`
- [ ] **Step 2:** Run `npx vitest run src/voice/protocol.test.ts src/web/game/voice-client.test.ts`.
  Expected: the new tests FAIL.
- [ ] **Step 3: Implement.**
  - `connection.ts` sends `protocol: PROTOCOL_VERSION` in `hello`.
  - `voice-client.ts` checks it on `hello`.
  - `voice-client.ts`'s `onclose` uses `closeReason(ev.code) ?? 'the voice server closed the connection'`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS, including the existing server and client tests.
  Update any fixtures that build `hello`.
- [ ] **Step 5:** Commit `hosted-voice 1: protocol version, auth, close codes`.

### Task 2: A spend budget that reserves, settles and persists

**Files:**
- Create: `src/server/budget.ts`, `src/server/budget.test.ts`
- Modify: `src/server/spend.ts` (`SpendMeter` implements `Budget`), `src/server/spend.test.ts`,
  `src/server/cloud.ts` (`warmUp` takes a `Budget`), and every `SpendMeter` caller from Task 0
  step 3, `src/server/pacing-probe.ts` among them (it runs its own `SpendMeter` and `warmUp`)

**Interfaces — Produces** (`budget.ts`):

```ts
export class SpendCapError extends Error {}
export interface Reservation { readonly ceilingUsd: number }
export interface Budget {
  readonly capUsd: number;
  /** Settled spend (today's, for DailyBudget). */
  readonly spent: number;
  /** Throws SpendCapError if spent + in-flight ceilings + ceilingUsd > capUsd. */
  reserve(ceilingUsd: number, what: string): Reservation;
  /** Replaces the reservation's ceiling with the actual cost. Throws if already settled. */
  settle(r: Reservation, actualUsd: number): void;
  /** A charge with no reservation (the warm-up). May pass the cap. */
  add(usd: number): void;
}
export class DailyBudget implements Budget {
  constructor(options: { file: string; capUsd: number; now?: () => Date });
}
```

- `DailyBudget` stores `{"day":"YYYY-MM-DD","spentUsd":n}`, where the day is the UTC date.
  - It writes after every `settle` and `add`: to `<file>.tmp`, then `renameSync`.
  - It creates the directory if missing.
  - A different day resets `spent` to 0. A file that doesn't parse throws at construction,
    naming the path.
  - Its `SpendCapError` message: `daily voice budget: $<spent> spent + $<in flight> in flight +
    up to $<ceiling> for this <what> would pass $<cap> (UTC <day>)`.
- `SpendMeter` keeps its constructor, its `--max-spend` wording, `spent` and `add`, and loses
  `check`. Its refusals become `SpendCapError`.

- [ ] **Step 1: Write the failing tests** in `budget.test.ts`, using a temp dir and an injected `now`:
  - `refuses a reservation that would pass the cap, counting in-flight ones`: cap 1, `reserve(0.6)`
    succeeds, a second `reserve(0.6)` throws `SpendCapError`
  - `settle replaces the ceiling with the actual cost`: reserve 0.6, settle 0.1, `spent` is 0.1, then
    `reserve(0.8)` succeeds
  - `settling a reservation twice throws`
  - `persists the settled total across instances`: a new `DailyBudget` on the same file has the
    same `spent`
  - `starts at zero with no file`, in a directory that doesn't exist yet
  - `starts a new day at 00:00 UTC`
  - `a reservation from before midnight settles into the new day`: `spent` equals the actual cost,
    never negative
  - `throws naming the file when it is malformed`

  In `spend.test.ts`, replace the `check` tests with `reserve` and `settle` equivalents.
- [ ] **Step 2:** Run `npx vitest run src/server/budget.test.ts src/server/spend.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Retype `warmUp` and every caller from Task 0 to `Budget`.
  `connection.ts` keeps compiling here by calling `reserve` then `settle` in place of `check` and
  `add`. Task 3 does it properly.
- [ ] **Step 4:** Run `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `hosted-voice 2: budget that reserves, settles and persists`.

### Task 3: Connection — reserve/settle, turn limits, request limits

**Files:**
- Modify: `src/server/connection.ts`
- Test: `src/server/server.test.ts`, using its existing `fakes()` and real sockets

**Interfaces:**
- Consumes: `Budget`, `SpendCapError` (Task 2), and `CLOSE` (Task 1)
- Produces: `ConnectionDeps` changes `meter: SpendMeter` to `budget: Budget`, and adds the following:

```ts
export interface RequestLimits {
  /** Exact interpret.prompt values allowed. */
  prompts: ReadonlySet<string>;
  /** JSON.stringify of each hint list allowed in stt-start. */
  hintLists: ReadonlySet<string>;
  maxContextChars: number;
  maxTranscriptChars: number;
  maxSpeakChars: number;
}
// ConnectionDeps gains:
limits?: RequestLimits;        // public mode only; absent = no checks (local)
closeOnBudgetSpent?: boolean;  // public mode: on SpendCapError, send the error, then close CLOSE.budgetSpent
```

- Both modes:
  - **One open STT turn per connection.** A second `stt-start` while one is open gets an `error`
    frame with `where: 'stt'`.
  - **Audio cap.** Audio beyond `MAX_TURN_AUDIO_BYTES = 960_000` isn't forwarded. One `error`
    frame per turn says so.
  - **What each request reserves and settles:**
    - `stt-start` reserves `CEILING_USD.stt`. `stt-end` settles at `r.usd`.
    - A turn that's cancelled, fails, or is open when the socket closes settles at
      `novaUsd(bytesForwarded / 32)`. The connection counts the bytes it forwards.
    - `interpret` reserves `CEILING_USD.interpret` and `speak` reserves `voiceUsd(...)`. Each
      settles at `r.usd`, or at its ceiling if it fails.
- With `limits`:
  - `interpret` with a prompt not in `prompts`, any non-null `schema`, or `context` or
    `transcript` over its cap gets an `error` frame.
  - The same goes for `stt-start` with hints not in `hintLists`, and `speak.text` over
    `maxSpeakChars`.
  - Nothing refused is reserved or sent to a provider.

- [ ] **Step 1: Write the failing tests:**
  - `refuses a second open turn`
  - `forwards no more than 30 s of audio in a turn`. The fake STT's byte count is 960,000 after
    pushing more.
  - `charges a turn cancelled mid-stream for the audio forwarded`
  - `refuses a second interpret while the first holds the last of the budget`. Use a slow fake
    interpreter, with the cap fitting one ceiling.
  - `with limits, refuses an unknown prompt, a schema, unknown hints and long speak text, and calls no service`
  - `with closeOnBudgetSpent, closes 4402 when a request is refused for budget`
  - `without limits, accepts any prompt (local mode unchanged)`
- [ ] **Step 2:** Run `npx vitest run src/server/server.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement in `connection.ts`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `hosted-voice 3: connection reserves and settles, with limits`.

### Task 4: Lockout

**Files:** Create `src/server/lockout.ts` and `src/server/lockout.test.ts`.

**Interfaces — Produces:**

```ts
export class Lockout {
  constructor(options?: { maxFailures?: number; windowMs?: number; lockMs?: number }); // 5, 600_000, 600_000
  isLocked(ip: string, nowMs: number): boolean;
  fail(ip: string, nowMs: number): void;
}
```

Memory stays bounded: drop entries older than the window or lock when they're touched.

- [ ] **Step 1:** Write the tests:
  - `four failures don't lock`
  - `the fifth locks for 10 minutes, then unlocks`
  - `failures older than the window don't count`
  - `one IP's failures don't lock another`
- [ ] **Step 2:** Run `npx vitest run src/server/lockout.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit `hosted-voice 4: lockout`.

### Task 5: Server public mode — the gate

**Files:**
- Modify: `src/server/server.ts`
- Test: `src/server/server.test.ts`, as a new `describe('public mode')`

**Interfaces:**
- Consumes: `Lockout` (Task 4), `CLOSE` and the `auth` message (Task 1), `ConnectionDeps` (Task 3)
- Produces:

```ts
export interface Gate {
  password: string;
  /** Allowed Host header values, exact. */
  hostnames: readonly string[];
  maxSessions: number;
  lockout: Lockout;
  /** Fly: the fly-client-ip header, else the socket's remote address. */
  clientIp(req: IncomingMessage): string;
  now?: () => number;
  authTimeoutMs?: number; // default 5000
}
// ServerOptions gains:
host?: string; // default HOST (127.0.0.1); main.ts passes '0.0.0.0' in public mode
gate?: Gate;
export function passwordMatches(given: string, expected: string): boolean; // sha256 both, timingSafeEqual
export function flyClientIp(req: IncomingMessage): string;
```

**Flow with a gate:**
1. **Before upgrading:**
   - The Host header must be in `hostnames`.
   - The Origin must be present and in `origins`. A missing Origin is refused in public mode.
   - Either failure answers 403, as today.
2. **After upgrading:**
   - A locked IP is closed with 4429.
   - If `maxSessions` are already authenticated, the socket is closed with 4503.
3. **Password:**
   - The first text frame must be an `auth` message, within `authTimeoutMs`. If none comes in
     time, close 4408.
   - Anything else, or a wrong password: `lockout.fail(ip)`, then close 4401. Nothing else is sent.
4. **On the right password:**
   - count the session
   - call `serveConnection` (which sends `hello`)
   - stop counting the session when the socket closes

Without a gate, behaviour is unchanged.

- [ ] **Step 1: Write the failing tests:**
  - `refuses a connection with no Origin`
  - `refuses a Host not in hostnames`
  - `closes 4401 on a wrong password and sends no hello`
  - `closes 4408 when no auth comes in time` (`authTimeoutMs: 50`)
  - `says hello after the right password`
  - `closes 4429 after 5 wrong passwords from one fly-client-ip`
  - `closes 4503 when maxSessions are connected`
  - `frees a slot when a session closes`
  - `passwordMatches is false for a prefix of the password`
- [ ] **Step 2:** Run `npx vitest run src/server/server.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement in `server.ts`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS, with every existing local-mode test unchanged.
- [ ] **Step 5:** Commit `hosted-voice 5: public mode gate`.

### Task 6: Public config, server-side airports, and `--public` in main

**Files:**
- Create: `src/server/public-config.ts`, `src/server/public-config.test.ts`,
  `src/server/airports.ts`, `src/server/airports.test.ts`
- Modify: `src/server/cloud.ts`, `src/server/env.ts`, `src/server/main.ts`

**Interfaces — Produces:**

```ts
// public-config.ts
export interface PublicConfig {
  password: string; hostnames: string[]; origins: string[]; dataDir: string;
  dailyBudgetUsd: number; maxSessions: number; port: number;
}
/** Throws naming the first missing or bad variable, never its value. */
export function parsePublicConfig(env: Readonly<Record<string, string | undefined>>): PublicConfig;
// airports.ts
export function loadAirportsFrom(dir: string): Airport[];   // <id>.json + <id>.overrides.json via loadAirport; skips TEST.json
export function requestLimitsFor(airports: readonly Airport[]): RequestLimits;
// cloud.ts
export function cloudServicesFrom(env: Readonly<Record<string, string | undefined>>): Cloud;
// cloudServices(envPath) becomes cloudServicesFrom(readEnvFile(envPath))
```

**Environment variables:**
- Required: `VOICE_PASSWORD` (at least 12 characters), `VOICE_HOSTNAMES` (comma list),
  `VOICE_ORIGINS` (comma list), `VOICE_DATA_DIR`.
- Optional, with defaults: `VOICE_DAILY_BUDGET_USD` (10), `VOICE_MAX_SESSIONS` (3), `PORT` (8080).
- `requireKey`'s message changes from "in .env.local" to "in .env.local or the environment".

**What `requestLimitsFor` allows:**
- `prompts`: `terseStaticPrompt(a)` for each airport.
- `hintLists`: `JSON.stringify(sttHints(a))` for each airport.
- `maxSpeakChars`: 300.
- `maxTranscriptChars`: 1000.
- `maxContextChars`: `24_000 − (longest allowed prompt's length)`. This keeps prompt plus context
  within `CEILING_USD.interpret`'s 6k-token assumption, at about 4 characters a token.

**`main.ts --public`:**
- `cloudServicesFrom(process.env)`
- `new DailyBudget({ file: join(dataDir, 'spend.json'), capUsd: dailyBudgetUsd })`
- logs to `join(dataDir, 'voice-logs')`
- `host: '0.0.0.0'`, with `origins`, `gate` (including `flyClientIp`) and `limits`
- `closeOnBudgetSpent: true`
- prints its listening line without the password

`--max-spend` and `--log-dir` are refused alongside `--public`, with a message saying which
variable to use instead.

- [ ] **Step 1: Write the failing tests:**
  - `public-config.test.ts`:
    - `throws naming each missing required variable`
    - `refuses a password under 12 characters`
    - `applies the defaults`
    - `refuses a non-numeric budget`
    - `no error message contains the password value`
  - `airports.test.ts`:
    - `loads KJFK and KLGA but not TEST`
    - `allows KJFK's terse prompt but not its JSON prompt`
    - `allows KJFK's hint list`
    - `leaves at least 4000 characters of context`. **If this fails, stop and report to Q:** the
      interpret ceiling would need raising, which changes the budget's math.
- [ ] **Step 2:** Run `npx vitest run src/server/public-config.test.ts src/server/airports.test.ts`.
  Expected: FAIL.
- [ ] **Step 3:** Implement the two modules and the `cloud.ts`/`env.ts` changes, then wire up `main.ts`.
- [ ] **Step 4:** Run `npm run typecheck && npm test`. Expected: PASS.
- [ ] **Step 5: Manual check (paid, about $0.003 for the warm-up).**
  1. Export the four keys from `.env.local`.
  2. Run `VOICE_PASSWORD=correct-horse-battery VOICE_HOSTNAMES=127.0.0.1:8080 VOICE_ORIGINS=http://localhost:4173 VOICE_DATA_DIR=$SCRATCH/voice-data node src/server/main.ts --public`.
  3. With a short `ws` script, connect with `Origin: http://localhost:4173`. Expected:
     - the wrong password closes 4401
     - the right one gets `hello` with `protocol: 1`
     - `$SCRATCH/voice-data/spend.json` exists, showing the warm-up's spend
- [ ] **Step 6:** Commit `hosted-voice 6: public mode config and main`.

### Task 7: Voice in the production build

**Files:**
- Create: `src/web/game/voice-password.ts`, `src/web/game/voice-password.test.ts`, `src/web/env.d.ts`
- Modify: `src/web/game/setup.ts`, `src/web/game/setup.test.ts`, `src/web/game/voice-client.ts`,
  `src/web/game/voice-setup.ts`, `src/web/main.ts`

**Interfaces — Produces:**

```ts
// voice-password.ts: every localStorage access in try/catch; key 'atc.voicePassword'
export function loadPassword(): string | null;
export function savePassword(password: string): void; // saves password.trim(); '' clears
export function clearPassword(): void;
// voice-client.ts
export function connectVoice(socket: SocketLike, options?: { password?: string }): Promise<VoiceClient>; // sends auth on open, before anything else
// voice-setup.ts
export interface VoiceServer { url: string; password: string | null }
// pauseCapMs (3D.2, ?pausecap=) is already there, after radioFx: server is added after it.
export function startVoice(airport, seed, interp, radioFx, pauseCapMs: number | null, server: VoiceServer): Promise<VoiceStart>; // on a 4401 close, clearPassword()
// setup.ts
export interface SetupResult { setup: Setup; voicePassword: string } // '' when absent or empty
export function showSetup(container, airport, initial, voiceField: { initial: string } | null): Promise<SetupResult>;
// env.d.ts
interface ImportMetaEnv { readonly VITE_VOICE_SERVER_URL?: string }
```

**The setup screen's voice field** (shown only when `voiceField` isn't null):
- Label: `Voice password`, an `<input type="password" autocomplete="off">`.
- Note under it: `Leave empty to play typed. Voice transcripts are kept to tune recognition.`

**`main.ts`:**
- **Dev:** unchanged. No field, `{ url: VOICE_SERVER_URL, password: null }`, and the dev switches
  work as today.
- **Production:**
  - Voice is offered only when `import.meta.env.VITE_VOICE_SERVER_URL` is a non-empty string.
  - The password comes from the field (then `savePassword`), or from `loadPassword()` when the
    setup screen is skipped on reload.
  - If the password is non-empty, `voice-setup.ts` is imported and started with `interp: 'terse'`,
    `radioFx: 'on'`, and the pause cap's default. Otherwise the silent radio runs, as today.
  - **The pause cap's default is Q's call** (Phase 3 STATUS, 3D.2: off until Q has played
    `?pausecap=150`). Read it from where the dev switch's default lives, `parsePauseCapParam('')`,
    so production follows whatever Q picks rather than a second copy of it. Ask Q before Task 9 if
    it's still off.
  - When voice fails to start, `VoiceStart.reason` (from `closeReason` where there is one) goes to
    the event log, and play continues typed.

- [ ] **Step 1: Write the failing tests:**
  - `voice-password.test.ts`:
    - `trims the password it saves`
    - `survives a localStorage that throws`
  - `voice-client.test.ts`:
    - `sends auth first when given a password`
    - `clears the stored password on 4401` (or put that one in a `voice-setup` test if it's simpler there)
  - `setup.test.ts`, following its existing DOM pattern:
    - `shows the voice field only when offered`
    - `returns the typed password`
- [ ] **Step 2:** Run the four test files with `npx vitest run`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm run typecheck && npm test && npm run build`. Expected: PASS. Then:
  - `grep -c "atc.voicePassword" dist/assets/*.js` is ≥ 1
  - `grep -rl "correct-horse" dist` finds nothing
- [ ] **Step 5: Manual check.**
  1. Start Task 6's public-mode server.
  2. Run `VITE_VOICE_SERVER_URL=ws://127.0.0.1:8080/ws npm run build && npx vite preview`.
  3. In Chrome: the wrong password logs `wrong voice password` and play continues typed; the
     right one gives voice.
  4. Then stop the server mid-session. Expected: `the voice server closed the connection` appears
     in the log, and typed commands still work. **If typed play doesn't continue, stop and report
     to Q** rather than building a mid-session fallback. That's a scope question.
- [ ] **Step 6:** Commit `hosted-voice 7: voice password in the production build`.

### Task 8: Fly deploy, CI, docs

**Files:**
- Create: `Dockerfile`, `.dockerignore`, `fly.toml`
- Modify: `.github/workflows/pages.yml`, `package.json`, `README.md`, `docs/prd/ground-control-v1.md`

**Decisions:**
- **`Dockerfile`:**
  - Base image `node:26-slim`.
  - `npm ci --omit=dev` (`ws` is the only runtime dependency).
  - Copy `src/` and `data/airports/*.json` (not `raw/`).
  - `CMD ["node", "src/server/main.ts", "--public"]`
- **`.dockerignore`:** `node_modules`, `dist`, `spikes`, `voice-logs`, `.env*`, `docs`,
  `investigations`, `data/airports/raw`.
- **`fly.toml`:**
  - `primary_region = "iad"`
  - `[http_service]`: `internal_port = 8080`, `force_https = true`, `auto_stop_machines = "off"`,
    `min_machines_running = 1`
  - `[[mounts]]`: `source = "voice_data"`, `destination = "/data"`
  - `[env]`: `PORT = "8080"`, `VOICE_DATA_DIR = "/data"`,
    `VOICE_ORIGINS = "https://tuckervento.github.io"`, `VOICE_HOSTNAMES = "<app>.fly.dev"`
  - The app name is left as a placeholder `app = "CHANGE-ME"` for Q.
- **`pages.yml`:**
  - `node-version: 26`.
  - The build step's `env` gets `VITE_VOICE_SERVER_URL: ${{ vars.VOICE_SERVER_URL }}`.
  - **New job `voice-server`:**
    - `needs: build`, `if: vars.VOICE_SERVER_URL != ''`
    - installs flyctl through `superfly/flyctl-actions/setup-flyctl`, pinned to a release tag
    - `flyctl deploy --remote-only` with `FLY_API_TOKEN: ${{ secrets.FLY_API_TOKEN }}`
  - The Pages `deploy` job gets `needs: [build, voice-server]` and
    `if: always() && needs.build.result == 'success' && (needs.voice-server.result == 'success' || needs.voice-server.result == 'skipped')`.
  - This way Pages keeps deploying, typed only, until Q sets the variable, and never ships a
    client ahead of a failed server deploy.
- **`package.json`:** `"engines": { "node": ">=26" }`.
- **README:** a "Hosted voice" section covering:
  - the env vars
  - `npm run voice-server -- --public` locally
  - Q's one-time steps (below)
  - how to check disk use (`fly ssh console -C "du -sh /data"`)
  - how to fetch logs (`fly ssh sftp get`)
- **PRD:**
  - Revise §2 goal 1's 2026-12-05 bullet to say hosted voice exists behind a shared password
    (2026-12-13, see `docs/plans/hosted-voice/design.md`).
  - Add a row to the decisions table.

- [ ] **Step 1:** Write the files above.
- [ ] **Step 2:** Run `npm run typecheck && npm test && npm run build`. Expected: PASS. Then run
  `npx --yes action-validator .github/workflows/pages.yml`, or, if that's unavailable, read the
  YAML back and check that job `needs` and `if` match the above. No Docker or flyctl is installed
  locally, so the image's first real build is Task 9. Say so in the commit body.
- [ ] **Step 3:** Commit `hosted-voice 8: Fly deploy, CI, docs`.

### Task 9: Go live (Q, with the agent watching)

**Q's one-time steps** (accounts, billing and secrets are Q's):
1. `fly launch --no-deploy` (or `fly apps create`), then put the app name into `fly.toml` and
   `VOICE_HOSTNAMES`.
2. `fly volumes create voice_data --region iad --size 1`
3. `fly secrets set DEEPGRAM_API_KEY=… OPENAI_API_KEY=… CARTESIA_API_KEY=… ELEVENLABS_API_KEY=… VOICE_PASSWORD=…`
4. GitHub repo settings:
   - secret `FLY_API_TOKEN` (from `fly tokens create deploy`)
   - variable `VOICE_SERVER_URL = wss://<app>.fly.dev/ws`

- [ ] **Step 1:** After Q's steps, push `main`. Watch the run: `voice-server` then `deploy` both
  succeed, and `fly logs` shows the listening line.
- [ ] **Step 2:** From the Pages URL, check that:
  - a wrong password gives `wrong voice password`
  - the right one gives voice
  - a third-party origin can't connect: `curl -i` with `Origin: https://example.com` returns 403
- [ ] **Step 3:** Q plays 10+ minutes. Fetch that session's log with `fly ssh sftp get` and run
  `npm run voice-report -- <file>`. Compare its **pipeline** row (3D.2's measure, which carries
  the targets) against PRD §6.3 (2.0 s median, 3.0 s p95) and Q's local numbers. Locally, Q's
  2026-12-15 session had a median of 1.02 s and a p95 of 1.92 s (Phase 3 STATUS, 3D.2). Check the
  $/hr against §11's caps too. Record the comparison in `docs/plans/hosted-voice/STATUS.md`.
