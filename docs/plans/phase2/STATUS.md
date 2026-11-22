# STATUS

_Last updated: 2026-11-22 (2.1 done; 2.2 next)_

## Snapshot

1 of 11 tasks done. **The voice server runs** (2.1): `npm run voice-server` holds the four keys
and relays Deepgram Nova-3, gpt-6-luna, Cartesia and ElevenLabs behind three interfaces, on
127.0.0.1:8742 only. Phase 2 lives on the `phase2` branch in its own worktree (`atc-sim-phase2`,
beside the main checkout) until Phase 1's 1.14 closes. Next: 2.2, the radio's lines.

## Completed

- [x] 2.1 — The voice server and the three service interfaces — done 2026-11-22 (me, inline, in
  the `phase2` worktree). Verified by me:
  - `npm run typecheck` exit 0. `npm test` **604 of 604** (72 files, 72.9 s) in the worktree:
    main's 570 at bdef2a0 and 34 new in 9 files (`src/server/`, `src/voice/`).
  - **Acceptance, one test each** (local fake providers: a real `ws` server on 127.0.0.1 for
    Deepgram and Cartesia, an injected `fetch` for OpenAI and ElevenLabs). Each check marked
    "killed" made its test fail when I broke it, and passed again when restored:
    - Nova-3 audio sent while the fake holds the upgrade 200 ms arrives in order once it opens
      (`deepgram.test.ts`; killed by dropping the flush: only `[7, 8]` arrived).
    - A turn whose socket closes before the final rejects (`socket closed (code 1011, internal)`);
      so does Deepgram's own `Error`.
    - Voice audio arrives in whole samples from odd-sized chunks, with every byte kept
      (`cartesia.test.ts`, `elevenlabs.test.ts`).
    - A frame containing a key is withheld, and an error frame goes instead; no raw frame carries
      the key (`server.test.ts`; killed by disabling the guard).
    - The cap refuses the request that would pass it (`spend.test.ts`; `server.test.ts`, killed by
      skipping the interpret check).
    - The server tests' fake services implement the three interfaces and use no provider type.
    - Also: a foreign Origin, another Host or another path gets 403 (killed by removing the Origin
      check); a voice routes to its provider (killed by routing all to Cartesia); a half sample is
      rejected (killed); OpenAI's request body equals the spike's field for field, in order.
  - **`lsof`** with `npm run voice-server` running: one listener, `TCP 127.0.0.1:8742 (LISTEN)`.
    SIGINT stops it ("This run spent $0.0019", the warm-up), and nothing listens after.
  - **`npm run voice-smoke`** (one run with `--audio` set to the main checkout's test-set `01.webm`;
    the first attempt found no recording, Deviations):
    - heard "delta four runway three one left taxi via alpha right on kilo echo hold short of
      bravo": Q's line 01 word for word, unpunctuated (Nova-3, as Phase 0 found).
    - connect 468 ms, hidden behind the 6.3 s of audio; release to final 137 ms.
    - interpreter: valid strict JSON (`{"ok":true,"heard":…}`), 2,093 ms (provider 1,667) on a
      **new connection**. The smoke doesn't start the Warmer, and 6.3 s of streaming idled the
      OpenAI socket past Node's ~4 s: Phase 0's keep-alive finding again.
    - voices, warm first byte: Sebastian 129 ms, Derrick 125, Gary 149, Daniel 211, Rob 155,
      Russell 175; 3.2–4.5 s of audio each. Cold, in the warm-ups: 121–1,023 ms (Sebastian's
      1,023 includes opening the Cartesia socket).
  - **Spend for 2.1: about $0.022** at list prices (server run $0.0019, the failed smoke's warm-up
    $0.0019, the smoke $0.0183).
  - **Scans** of the 33 changed and new files: no key value (6 loaded from `.env.local`, which is
    gitignored; an in-memory positive control detected), no personal info (positive control
    detected).
  - **Not verified:** that the Warmer keeps OpenAI warm in the running server. Nothing has sent a
    transmission through `voice-server` yet; 2.6 measures it in play.

## In Progress

## Blocked

## Deviations & Decisions

- 2026-11-22 — **Phase 2 on its own branch (Q).** A long-lived `phase2` branch in its own
  worktree (`atc-sim-phase2`, beside the main checkout) holds this plan, this STATUS (first
  commit 18830c4) and every Phase 2 commit. It merges into main once 1.14 closes, or when Q says;
  main's untracked copies of `docs/plans/phase2/` are removed at that merge, with Q's OK. Main is
  pulled in before 2.8, which needs 1.14. The worktree has its own `node_modules` and its own
  gitignored `.env.local` (Q copied the spike's).
- 2026-11-22 — **2.1: the protocol is three primitives.** `stt-*`, `interpret` and `speak` are
  separate requests, and the browser chains them. The plan said "modelled on the spike's
  `pipeline.ts`", which chained them in the server. Why: the sim, and so the interpreter's context
  and the readback, live in the browser. Phase 0 measured the localhost hop at under 1 ms.
  Protocol in `src/voice/protocol.ts`, binary frames `[kind u8][id u32 LE][PCM16LE]`.
- 2026-11-22 — **2.1: the voice table is `src/voice/voices.ts`**, not in `src/server/`, so 2.4's
  radio can assign voices without importing Node code. `src/voice/` is in `tsconfig.sim.json`
  (no DOM, no Node), so 2.2 and 2.4 needn't add it.
- 2026-11-22 — **2.1: choices the plan left open.**
  - Port 8742, leaving the spike's 8741 free.
  - The spend meter is per server run and in memory (default cap $5 a run); 2.7 adds the logs.
  - Cartesia over WebSocket only (Q's pick), so the spike's HTTP transport and its keep-warm
    ping aren't ported: the Warmer pings OpenAI and ElevenLabs.
  - Failures throw with redacted messages, where the spike returned error fields; `redact` takes
    the keys explicitly, where the spike held them module-wide.
  - Allowed browser origins: the Vite dev page as `localhost`, `[::1]` or `127.0.0.1` on 5173; a
    Node client sends no Origin and is allowed. 2.5 decides how the page connects.
  - The smoke also makes one strict-JSON interpreter call (the key and the request shape), beyond
    the plan's "speech-to-text and six voices".
- 2026-11-22 — **2.1: Phase 0's recordings aren't in a worktree.** They're gitignored, so the
  smoke's default path (the worktree's own `spikes/voice-loop/test-set/audio/01.webm`) was
  missing, and the first smoke failed after its warm-up. Fixed (Q): the smoke checks for the
  file before anything paid and says to pass `--audio` with the main checkout's copy; it prints
  Q's words for any `01.webm`. 2.9's regression tool will need the same `--audio`.
- 2026-11-22 — **2.1: my spend estimate was low.** I predicted under $0.01 for the smoke, without
  working out the per-character voice price: six 49-character lines cost $0.0154. The meter's
  $0.0183 matches the arithmetic.

## Next Up

- 2.2 — Spoken callsigns and every line the radio says (no dependencies; off `src/sim/`, so it
  can run before 1.14 closes). 2.4 can also start.
