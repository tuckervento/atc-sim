# PLAN: ATC Ground Control v1 — Phase 2, voice in the game

_Drafted: 2026-11-22_

## Goal

Q taxis a departure and an arrival at KJFK entirely by voice in Chrome (the crossing request stays
on the T key), with pilots and tower answering in their own voices on one shared frequency. The
game's own session log reports that run's latency and cost against PRD §6.3 and §11, reported
rather than gated (Q, 2026-11-22). The typed console and the GitHub Pages build keep working as
they do today.

## Context

- **Source of truth:** `docs/prd/ground-control-v1.md`: §4.7 radio discipline, §6 voice, §9.2
  architecture, §9.3 voice regression set. Tags as in Phase 1's PLAN.md ([Q] = don't change without
  asking). Phase 0's results: `docs/spikes/voice-loop.md` § Findings.
- **Phase 0's picks (Q signed off 2026-11-14):**
  - speech-to-text: Deepgram Nova-3, a new session per transmission opened at key-down
  - interpreter: gpt-6-luna, prompt context, strict JSON, explicit cache breakpoint
  - voices: Cartesia sonic-3.6 over WebSocket (Sebastian, Derrick, Gary) for about two thirds of
    flights, ElevenLabs Flash v2.5 (Daniel, Rob, Russell) for the rest; one voice per flight
  - measured live: 2.20 s median, 2.70 s p95 end to end, of which the interpreter is 1.58 s
- **Spike code is the reference, not a library.** Phase 1's non-goal "turning spike code into
  product code" ends here: port the working pieces into `src/` with tests. Nothing in `src/` or
  `tools/` imports from `spikes/`, and `spikes/` isn't edited. The pieces:
  - `spikes/voice-loop/live/`: `stt.ts`, `tts.ts`, `interp.ts`, `readback.ts`, `voices.ts`,
    `warm.ts`; the browser ↔ server protocol in `pipeline.ts`; the bind and key guard in `server.ts`
  - `spikes/voice-loop/interp/`: `prompt.ts`, `schema.ts`, `context.ts`
  - Gotchas from its "What didn't work as documented" notes: Node's fetch drops an idle keep-alive
    socket after about 4 s (ping each host every 2.5 s); the first use of an ElevenLabs library
    voice takes about 5 s and adds it to the account (warm every voice at start); a missing final
    transcript is an error, never empty text.
- **Architecture** (PRD §9.2; the [Builder] calls are made here):
  - The sim stays in the browser, as in Phase 1. A small local Node server in `src/server/` holds
    the keys and relays the three services.
  - The browser builds the interpreter's context from the sim and the airport data, sends it with
    each transmission, and applies the answer with `applyCommand`, exactly as the console does.
    `listAircraft`'s `AircraftView` (`src/sim/sim.ts`) has what it needs: `controller === 'ground'`
    is on frequency; `status`, `clearance`, `crossings`, `holdPosition`.
  - Radio logic that needs neither Node nor the DOM (templates, the scheduler, the context
    builder, the protocol types) lives in `src/voice/`, added to `tsconfig.sim.json` so it stays
    DOM-free. `src/web/` never imports `src/server/`, so the web build never pulls in Node code.
  - Phase 0 measured the localhost hop at under 1 ms.
- **Keys:** in a root `.env.local` (gitignored by `.env.*`). Human step: Q copies the four keys
  from `spikes/voice-loop/.env.local`. The browser never sees a key. The server refuses to send
  any frame containing one, as the spike's `send()` does. Each commit gets a key and personal-info
  scan of its files, as Phase 1's did.
- **Pages (Q, 2026-11-22): voice is local only.**
  - The Pages build stays typed-console only, switched by one build-time setting, not a runtime
    probe: a public page reaching for localhost makes Chrome ask the visitor for local-network
    access.
  - If keeping voice out of the Pages build needs conditionals spread through the app, stop and
    bring Q the alternative Q named: Pages users paste their own keys. That moves every provider
    call into the browser and drops the server, so it's a plan change, not a toggle.
- **Cost:** $5/hr soft cap, $10/hr hard (PRD §11). Paid calls happen only where an Acceptance line
  names them, and every paid run's spend goes in STATUS. `npm test` never calls a provider: only
  recorded responses and stubs.
- **The voice regression tool (Q, 2026-11-22):** good to have, not something agents run
  regularly. Agents run `npm run voice-regression` only where a task's Acceptance names it or Q
  asks.
- **Latency is measured as Phase 0 did:** push-to-talk release to the first readback sample out
  (`AudioContext.getOutputTimestamp`, so device latency counts), server stages on the server's
  clock. For back-to-back transmissions the clock starts at the last release (§6.3). Reported
  against median ≤ 2.0 s and p95 ≤ 3.0 s; not a gate.
- **Airports are data (Phase 1's rule):** no airport ids or names in `src/voice/` or
  `src/server/`. The interpreter's static context and the speech-to-text vocabulary come from
  airport data. Airline radio names are airline data (`data/airlines.json`), shared by all airports.
- **Keys on the keyboard:** Space is push-to-talk (`src/web/game/hotkeys.ts` keeps it free); P
  pauses, T requests a crossing, Enter goes to the console, Esc deselects.
- **Running beside Phase 1's 1.14 (Q, 2026-11-22):**
  - Until PLAN.md's 1.14 closes, a task may start only if it changes nothing in `src/sim/`
    (including `src/sim/test/`), `src/web/soak/` or `tools/soak-sweep.ts`, and only in its own
    worktree.
  - While a soak sweep runs (`ps` shows `soak-sweep`), run the typecheck and the task's own tests,
    not the full suite: the sweep loads every core, and two timing-bound tests (the 31L capacity
    test, the T4 alley) have failed from contention before. Run the full suite before merging.
- **Tracking:** this plan's progress is `docs/plans/phase2/STATUS.md` (iterate-plan pointed at
  this directory). Root STATUS.md stays Phase 1's until 1.14 closes.
- **Anthropic API code:** a task that tries a Claude model loads the `claude-api` skill first.

## Non-Goals

- Phase 3 work:
  - pilot mistakes and wrong readbacks (§4.6)
  - ATIS letters and the readout
  - flight strips, the status bar, and the radio log with its toggle (the heard-text line in the
    event log stands in)
  - release times, delay accounting, tugs, setup and end screens
  - the "gate occupied" call (§4.3 step 5)
- Later: local implementations of the services (Ollama and the like; the interfaces must allow
  one, nothing more), accents. Radio effects (never in v1).
- Voice on the Pages build.
- Changes to sim behaviour. The only sim change is 2.8's event, which moves nothing.
- Tuning speech-to-text or the interpreter prompt beyond 2.10's bounded try.
- Doubled-up transmissions (§4.7: not simulated in v1).

## Tasks

### Phase 2: Voice in the game

- [ ] **2.1 — The voice server and the three service interfaces**
  - Scope: `src/server/`: a Node server bound to 127.0.0.1 only, started by `npm run voice-server`,
    reading keys from root `.env.local`. Three interfaces, each with its cloud implementation,
    ported from the spike:
    - speech-to-text: open a session at key-down, take PCM frames, finalize at release, return
      the final transcript. Deepgram Nova-3, with vocabulary hints passed in by the caller (the
      spike's `stt/vocab.ts` shows which terms helped).
    - interpreter: transcript and context text in, answer text out. gpt-6-luna.
    - voice: text and a voice id in, streamed PCM out. Cartesia sonic-3.6 over WebSocket and
      ElevenLabs Flash v2.5, at `voices.ts`'s speeds.
    - Also: keep-warm pings and warm-ups at start; a spend meter with a per-run cap
      (`--max-spend`, as the spike); the browser ↔ server protocol (WebSocket, JSON frames plus
      binary PCM16 mono in 20 ms frames, modelled on the spike's `pipeline.ts`).
    - Add `src/server/` to `tsconfig.node.json`. It may add `ws` and `@types/ws` to the root
      package.json, as the spike did.
  - Depends on: none
  - Acceptance:
    - `npm run typecheck` exit 0.
    - Unit tests with stubbed sockets and fetch:
      - Nova-3 audio sent before its socket opens arrives once it does.
      - A session that ends with no final transcript is an error.
      - Voice audio arrives in whole samples.
      - A frame containing a key is refused and reported.
      - The cap refuses a request that would take spend past it.
    - Each interface has a fake implementation in the tests that uses no provider type.
    - `lsof` shows the server listening on 127.0.0.1 only.
    - `npm run voice-smoke` (one Phase 0 recording through Nova-3, one line through each of the
      six voices) prints the transcript and first-byte times. Run once; spend recorded.
  - Context: the interpreter interface takes its context as text, so 2.3 owns the format. Shape
    the interfaces so an Ollama-style local backend is one more implementation (PRD §9.2).

- [ ] **2.2 — Spoken callsigns and every line the radio says**
  - Scope: `src/voice/`: pure templates, ported from the spike's `live/readback.ts`:
    - readbacks for every `Instruction` in `src/sim/commands.ts`, callsign last
    - the sim's answers: `unable` with its reason; "left or right on X?" for `ambiguous`; "say
      again" for `say-again-callsign` and an unknown callsign. `not-on-frequency` says nothing.
    - pilot calls from sim events: check-in (taxilane, and ATIS when known), clear of the runway
      at its exit, holding short at a hold line, at a ramp entrance
    - tower's lines: crossing approved, held with a callback, the callback, unable, cancelled
    - spoken callsigns: `data/airlines.json` (ICAO code → radio name, e.g. BAW → Speedbird),
      flight numbers as said on the radio, and heavy or super
    - numbers digit by digit, with "niner"; seeded variants; a terse or chatty style per flight
  - Depends on: none
  - Acceptance:
    - Tests: every `Instruction` type and every event listed above gives a line.
    - No line contains a digit (every template, over a set of callsigns).
    - Every airline in `FLEETS` (`src/web/game/traffic.ts`) has a radio name.
    - The same seed gives the same lines.
    - Readbacks end with the callsign; pilot calls start "Ground, <callsign>".
    - A B77W says heavy, an A388 super, an A320 neither.
  - Context:
    - Heavy and super, per FAA 7110.65 2-4-20 [Unverified]: heavy at 300,000 lb maximum takeoff
      weight or more, super for the A380. I believe that's wake categories B–D for heavy and A for
      super (`WAKE_CATEGORY` in `src/sim/wake.ts`); check before relying on it.
    - The event shapes are `SimEvent` in `src/sim/sim.ts`. `src/web/game/event-log.ts` turns the
      same events into text and is the model for which ones speak.

- [ ] **2.3 — The interpreter: game context in, a command out**
  - Scope: `src/voice/` and `src/server/`:
    - the prompt's static part from airport data (runways, taxiways, ramps, pads, hardstands,
      hangars) and `data/airlines.json`, byte-identical within a session so it caches
    - the speech-to-text vocabulary hints from the same data
    - the live part from the sim: on-frequency aircraft with radio name, type, status, clearance,
      crossings and hold
    - the strict JSON schema for a `Transmission`, from the spike's `interp/schema.ts`, checked
      against `commands.ts`
    - a validator that turns the model's answer into a `Command`, or into "not understood": with
      the callsign when it can tell, without one when it can't, giving 2.2's say-again lines
  - Depends on: 2.1, 2.2
  - Acceptance:
    - Every valid command in `src/sim/terse.test.ts`, as JSON, passes the schema, and the
      validator returns it deep-equal.
    - Malformed answers (fixtures, including Phase 0's garbled one) give "not understood".
    - The static context is identical across calls in a session, for KJFK and TEST.
    - A test finds no airport id or name in `src/voice/` or `src/server/`.
    - `npm test` uses recorded-response fixtures and no network.
    - One paid check: 5 Phase 0 transcripts against a KJFK sim set up to match; exact matches
      reported, spend recorded.
  - Context:
    - Phase 0's accuracy came from its prompt, so port `prompt.ts`'s wording rather than rewriting
      it.
    - The answer goes through `applyCommand`, so the sim's own checks (the route connects, the
      callsign is on frequency) are the route check Phase 0 counted on to catch merged names
      ("Juliet, Bravo" → JB).

- [ ] **2.4 — The radio: one speaker at a time**
  - Scope: `src/voice/radio.ts`: a scheduler on an injected clock, playing through an audio sink
    interface:
    - one speaker at a time, with a natural gap (§4.7)
    - the addressed pilot's readback goes ahead of new calls
    - back-to-back transmissions: capture is never blocked, each is processed on its own, replies
      wait until the player has been off the mic for a gap, then play in the order the
      instructions were given
    - a pilot mid-line plays through when the player keys up
    - pause stops audio at once, and nothing starts until resume (§4.1)
    - voice assignment: a flight keeps one voice; a new flight gets a voice no nearby
      on-frequency aircraft has, if one is free; about two thirds Cartesia; tower has its own
      voice, which no pilot gets
    - a thin Web Audio sink in `src/web/`
  - Depends on: none
  - Acceptance:
    - Fake-clock tests, one per rule above.
    - Over 300 flights, 60–73% get Cartesia.
    - A flight's voice never changes, and tower's voice never goes to a pilot.
    - What pause does to the line it cuts (replay it or drop it) is the implementer's pick,
      pinned by a test.

- [ ] **2.5 — The sim speaks**
  - Scope: `src/web/game/`:
    - With voice on, pilot calls and tower answers from the sim's events go through 2.2, the
      server's voices and 2.4. Typed console commands get spoken readbacks too.
    - A say-again command (typed here, spoken from 2.6) makes the pilot repeat their last line.
    - Voice is on only in the dev build with the server running (the build-time switch in
      Context). With it off, the app is exactly as today.
    - A dev trace of the lines played: speaker, voice, text, start and end.
  - Depends on: 2.1, 2.2, 2.4
  - Acceptance:
    - Tests: which events speak, and in which voice; say-again repeats the last line;
      `not-on-frequency` stays silent.
    - In Chrome, KJFK seed 5, dev build with the server:
      - check-ins and clear-of-runway calls appear in the trace, with no overlap
      - a typed taxi for WJA3571 gets a readback after it
      - pause cuts the audio, and nothing plays until resume
      - no console errors
    - `npm run build`: `dist/` has no reference to the voice server, and the built page plays with
      typed commands as today.
  - Context:
    - An agent can't listen, so the trace is the check; Q listens in 2.11.
    - Speed buttons: voice plays in real time at any speed, so at 2× and 4× calls queue up. That's
      an open question for Q; don't change the buttons.

- [ ] **2.6 — The player speaks**
  - Scope: `src/web/game/`:
    - Hold Space to talk (not while typing in the console). Capture the mic as 16 kHz PCM16 mono
      in 20 ms frames, as the spike's page does, and stream it to the server.
    - The transcript and 2.3's context give a command, which goes to `applyCommand`, then down
      2.5's path.
    - Each transmission puts a heard-text line in the event log: what was heard, and the command
      or "not understood".
    - What isn't understood gets 2.2's say-again or station-calling line; the sim's `unable` and
      `ambiguous` are spoken.
    - Back-to-back transmissions go through 2.4.
    - Each transmission's timings: release to the first sample out, and the server's stages.
  - Depends on: 2.3, 2.5
  - Acceptance:
    - Tests with a stub server:
      - two transmissions keyed 0.3 s apart to two aircraft apply in order, and their readbacks
        play in order after the gap
      - a "not understood" answer gives "say again" for the callsign, or "station calling Ground,
        say again" without one
      - Space in the console types a space
    - In Chrome: a synthesized controller transmission taxis WJA3571 at KJFK seed 5. The heard
      line and the readback appear in the log and the trace, and its latency is shown.
  - Context: Phase 0's 0.6 tested this way without Q (`docs/spikes/voice-loop.md`, "What didn't
    work as documented, or surprised", item 8). Feed the audio with Chrome's fake microphone
    (`--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<wav>`), or a dev-only
    "send this file as a transmission".

- [ ] **2.7 — Session logs and the run report**
  - Scope:
    - `src/server/` writes each session as text-only JSONL to a gitignored folder (§6.1). Per
      transmission: what was heard, the command, the sim's answer, the readback, stage times and
      end to end. Per radio line: speaker, voice, text and start.
    - `tools/voice-report.ts` (`npm run voice-report -- <file>`): median and p95 per stage and
      end to end, against the targets; transmission counts; estimated spend and $/hr.
  - Depends on: 2.6
  - Acceptance:
    - A dev session in Chrome writes a log with one row per transmission and per radio line.
    - A test: no row holds audio (no binary, no base64).
    - A test: `voice-report` on a fixture log prints the expected numbers.

- [ ] **2.8 — "Still holding short"**
  - Scope: `src/sim/`: a departure at its runway hold line with no "monitor tower" emits an event
    after about 30 s (§4.2 step 5). Once per stop, or again at a longer interval: the
    implementer's call, recorded. Plus the event log's line, and 2.2's impatient variant
    ("Ground, <callsign>, still holding short …").
  - Depends on: PLAN.md 1.14 (this changes `src/sim/`), 2.5
  - Acceptance:
    - Sim tests: the event comes at 30 s and not before, and doesn't come if the aircraft is
      handed off first.
    - A template test for the line.
    - The full suite passes; same-seed hashes and tower-capacity counts are unchanged (it's only an
      event).

- [ ] **2.9 — The voice regression tool**
  - Scope: `tools/voice-regression/`:
    - Replays Phase 0's 34 recordings at real-time pace through the server's speech-to-text and
      the interpreter. The recordings are in `spikes/voice-loop/test-set/audio/`, gitignored, so
      only on Q's Mac; the path is an option.
    - Each line's expected command (`script.md`) and situation (`interp/context.ts`) are ported as
      a fixture in 2.3's context format.
    - Prints exact match, per-field accuracy, median and p95 per stage, and spend.
    - The tool's header says when to run it (Context).
  - Depends on: 2.1, 2.3
  - Acceptance:
    - One run by the agent on all 34: the table printed, spend recorded.
    - Exact match within 3 lines of Phase 0's Nova-3 replay (31 of 33 scored lines per
      combination). A bigger drop goes to Q before anything else, and isn't tuned away.
  - Context: reading the audio and the script from `spikes/` is reading data, not importing code.
    The fixture is copied in, so the tool doesn't depend on spike code.

- [ ] **2.10 — One bounded try at the latency gap**
  - Scope: Phase 0's lever (Findings § 6): terse output with the syntax checklist (the spike's
    `live/interp.ts` `TERSE_CHECKLIST`), parsed by `parseTerse` in `src/sim/terse.ts`; plus one
    faster current model, if there is one. Measured with 2.9, in at most 4 regression runs.
  - Depends on: 2.9
  - Acceptance:
    - `docs/voice-latency.md`: per variant, exact %, valid %, median, p95 and $/hr, from the runs;
      spend recorded.
    - The interpreter's default changes only with Q's OK, recorded in STATUS. If it changes, the
      new path has tests: a terse answer gives the same `Command`, and a garbled one gives "not
      understood".

- [ ] **2.11 — Q's voice run**
  - Scope: `docs/phase2-voice-test.md`: start the server and the dev app, allow the mic, then run
    Phase 1's manual test (`docs/phase1-manual-test.md`, KJFK seed 5) by voice: WJA3571 departs,
    and ANA7953 arrives with its crossing requested by T. Hand to Q.
  - Depends on: 2.6, 2.7
  - Acceptance:
    - Q completes it by voice, with T for crossings and no typed commands, and the counters show
      at least 1 departure and 1 arrival.
    - From the session log: `voice-report`'s end-to-end median and p95 against 2.0 s and 3.0 s,
      and the spend, recorded in STATUS.
    - Q's verdict on how it sounds, recorded.
  - Context: run it after 2.8 and 2.10 if they're done, so the numbers reflect the final loop. A
    preference, not a dependency.

- [ ] **2.12 — Say-again replays the audio already heard**
  - Scope: `src/web/game/` (added by Q 2026-11-22, from BACKLOG.md "Voice"):
    - Today a say-again's reply is a new clip, so the sink's `load` (`radio-audio.ts`) asks the
      voice server for the same text in the same voice again: paid twice, and a fresh first byte
      (125–211 ms warm, 2.1's smoke).
    - Keep the finished audio of lines that aired, keyed by voice and text, and serve `load` from
      it when a new clip matches exactly. The sink already keeps a clip's chunks until `release`,
      and replays a cut clip from them; this keeps them past `release` for a match.
    - Only audio that streamed to the end without an error is kept. A partial or failed line is
      fetched again, as today.
    - How much is kept (each callsign's last line, or the last N lines) is the implementer's call,
      recorded. A line is about 150 KB (24 kHz PCM16, ~3 s).
  - Depends on: 2.5 (and after 2.6, which edited `voice-client.ts` beside it: Q, 2026-11-22)
  - Acceptance:
    - Tests with a fake source and a fake AudioContext:
      - a say-again whose reply is the repeat alone plays the aired audio, sample for sample, and
        makes no source request
      - a readback that only ends with the repeat (say-again plus another instruction) fetches as
        today: its text differs
      - the same text in another voice fetches
      - a line that failed or was released before its audio finished isn't reused
      - a replayed clip still reports its first sample (`onFirstSample`, 2.6's latency), and pause
        and resume behave as for a fetched clip
    - The full suite and typecheck pass.
    - The dev trace (`TraceEntry`, `voice.ts`) says whether each airing was replayed or fetched.
    - In Chrome, KJFK seed 5, dev build with the server: a typed say-again to a flight that has
      spoken replays its line, marked replayed in `window.atcRadioTrace`, with no `speak` sent for
      it (the server logs none, so count it in the browser), and no console errors.
  - Context:
    - The radio's rules (`radio.ts`) don't change: a replayed clip is queued and gapped like any
      other. Only where its audio comes from changes.
    - If 2.7 is done first, its per-line row should carry the trace's replayed mark, so the
      report's spend and voice latency don't count it as fetched.
    - The tower splice (BACKLOG.md, "Voice") is deferred by Q and not part of this task.

- [ ] **2.13 — A said turn looks past the first node of a multi-node junction** (added by Q
  2026-11-22, from Q's voice play: `investigations/2.10-voice-play.md`, "The refused turns,
  investigated")
  - Scope: `src/sim/route.ts`.
    - **The problem:** a turn direction said for the next taxiway is judged only at the first
      node where that taxiway can be reached ("It never skips one"). OSM often draws one
      junction as several nodes (a fillet before the intersection, an offset crossing), so the
      said side can be refused there although it exists a few metres on.
    - **The fix:** when the first node offers no way on the said side, the aircraft goes on
      along the current taxiway, to the next node within LOOK_AHEAD_M that offers it.
      Otherwise it gets today's refusal, naming the first node.
    - **Unchanged:** no direction said, a side the first node does offer, and the turns under
      `STRAIGHT_ON_DEG` (Q: the C/C1 case stays).
    - **This is a sim change, a deviation from the Non-Goals** ("Changes to sim behaviour"), at
      Q's request.
  - Depends on: none
  - Acceptance:
    - Tests, each failing before and passing after:
      - ANA7953's two refusals at KJFK seed 5 (`L:B` from U, `R:VA` from A) become paths
      - across KJFK, no said side within LOOK_AHEAD_M along a taxiway is unreachable (24
        before)
      - a said side with no way within the distance still gets the first node's refusal
      - no direction said behaves as before
    - The full suite and typecheck pass, `tower-capacity.test.ts`'s counts are unchanged, and
      `npm run test:soak` passes.

- [ ] **2.14 — Nova-3 punctuation** (added by Q 2026-11-23, from Q's voice play:
  `investigations/2.10-voice-play.md`, facts 2, 3 and 10)
  - Scope: `src/server/deepgram.ts`.
    - **The problem:** Nova-3 sends no commas, so a pause between taxiway names never reaches
      the interpreter. "Bravo juliet" becomes `BJ`, and "charlie charlie one" becomes `CC1`.
    - **The fix:** ask for `punctuate=true` (it also capitalizes). `smart_format` stays off: it
      also writes numbers as digits.
    - **This tunes speech-to-text, a deviation from the Non-Goals** ("beyond 2.10's bounded
      try"), at Q's request.
  - Depends on: none
  - Acceptance:
    - `deepgram.test.ts` pins the parameter, failing before and passing after.
    - One regression run with the game's interpreter (terse), compared with 2.10's terse runs.
    - One Chrome check: a list of taxiway names with no "then" between them.
    - Q decides from the numbers.

- [ ] **2.15 — A taxiway named just before "left on" / "right on" is its own route item**
  (added by Q 2026-11-23, from 2.14's Chrome check: `investigations/2.10-voice-play.md`, fact 14)
  - Scope: `src/voice/prompt.ts`, the terse rules only.
    - **The problem:** Nova-3 can leave out the comma before a turn ("uniform left on alpha"),
      and the interpreter then drops the taxiway before it.
    - **The fix:** one sentence in the ROUTE bullet, with an invented example ("via Sierra left
      on Mike, Quebec" is via S L:M Q).
    - **Prompt tuning, a deviation from the Non-Goals,** at Q's request. The json prompt
      (`?interp=json`) is unchanged.
  - Depends on: 2.14
  - Acceptance:
    - `prompt.test.ts` pins the rule, failing before and passing after.
    - The interpreter-only probe on the as-heard transcript goes from 0 of 3 to 3 of 3.
    - One regression run scores at least 28 of 33 (2.14's run).

## Parallelizable Tracks

- 2.1, 2.2 and 2.4 have no dependencies and touch separate folders, so they can run at once,
  starting now, beside 1.14.
- 2.3 (after 2.1 and 2.2) and 2.5 (after 2.1, 2.2 and 2.4) also stay off `src/sim/`, so they can
  run before 1.14 closes.
- 2.9 (after 2.3) can run alongside 2.5–2.7.
- 2.8 is the only task that waits for 1.14.
- 2.12 (after 2.5 and 2.6) touches only the browser's radio sink, so it can run beside 2.7–2.10.
