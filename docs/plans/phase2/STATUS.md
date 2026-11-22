# STATUS

_Last updated: 2026-11-22 (2.6 done; 2.7 next)_

## Snapshot

6 of 11 tasks done.
- **The voice server runs** (2.1): `npm run voice-server` holds the four keys and relays Deepgram
  Nova-3, gpt-6-luna, Cartesia and ElevenLabs behind three interfaces, on 127.0.0.1:8742 only.
- **The radio has its words** (2.2): `src/voice/` turns every instruction into a readback, and
  every sim event that goes on the air into a pilot's or tower's line. Callsigns come from
  `data/airlines.json`, in group form with heavy or super.
- **The interpreter's half is built** (2.3): `src/voice/` builds the static prompt from airport
  and airline data, the live context from the sim, the strict schema and Nova-3's hints, and
  reads gpt-6-luna's answer into a `Transmission` or "not understood". Not wired into the app
  yet (2.5, 2.6). Paid check: 5 of 5 exact.
- **The radio keeps order** (2.4): `src/voice/radio.ts` plays one line at a time with readbacks
  first and back-to-back replies in order, and pause cuts it; `voice-assign.ts` gives each flight
  a lasting voice unlike its neighbours' (tower is Daniel); `src/web/game/radio-audio.ts` plays
  clips on Web Audio. Not wired to the sim or the server yet (2.5).
- **The sim speaks** (2.5): in the dev build with `npm run voice-server` running, pilots' calls,
  tower's crossing answers and readbacks of typed commands play through the radio in each
  flight's voice (`src/web/game/voice.ts`, `voice-client.ts`, `voice-setup.ts`). The Pages build
  has no voice code at all (`import.meta.env.DEV`). Checked live in Chrome at KJFK seed 5 ($0.04).
- **The player speaks** (2.6): hold Space to talk; the transcript and the live context give a
  command that's applied as the console's are (`src/web/game/transmit.ts`), with a heard-text line
  and a release-to-answer time in the log. A synthesized "taxi runway three one left via Golf"
  taxied WJA3571 at KJFK seed 5 in Chrome, answered in 2.2 s ($0.04). The real microphone is
  untested (Q, 2.11).

**Phase 2 is on main** (merge 992d31b, 2026-11-22; Phase 1 closed at c37cb33). Work continues in
the main checkout, with iterate-plan pointed at `docs/plans/phase2/`; Phase 1's PLAN and STATUS
stay at the root. Next: 2.7, session logs and the run report (2.8 and 2.9 can also start). Open for Q: 16 airline radio names not yet
confirmed (Deviations, "2.2: radio names"); 2.2's readbacks spell word-named lanes letter by
letter (Deviations, "2.3: found in 2.2").

## Completed

- [x] 2.6 — The player speaks — done 2026-11-22 (me, inline, in the main checkout). Verified by me:
  - `npm run typecheck` exit 0. `npm test` **707 of 707** (90 files, 71.7 s): 699 before and 8
    new (4 transmitter, 2 client, 1 sink, 1 worklet), plus 2 hotkey tests changed; no soak sweep
    running.
  - **The transmitter** (`transmit.test.ts`, 4, stub server, fake clock and sink, TEST session):
    two transmissions keyed 0.3 s apart (DAL4 at 0–1000 ms, JBU11 at 1300–2300), JBU11's answer
    back first: nothing applied until DAL4's came, then DAL4's heard line before JBU11's, JBU11
    holding, and the readbacks started at 3000 ms (last release + 700) and 5500 ms, DAL4 first.
    Not understood: a schema-failing answer naming DAL4 gets DAL4's "say again"; a non-JSON
    answer and a speech-to-text error get "Station calling Ground, say again.", the error logged
    and its heard line "(nothing heard)". A 200 ms tap and a blur mid-hold are cancelled with no
    reply slot, so a pilot's call plays 700 ms after. An answer is timed from the last release
    before it (2300 ms, not its own 1000 ms), once: "DAL4: 0.8 s, release to answer
    (speech-to-text 0.32 s, interpreter 1.50 s)".
  - **The client** (2 new): a turn sends `stt-start` with the hints, mic frames under its id,
    `stt-end`, and resolves with the transcript; `interpret` resolves with the answer; an error
    before or after release fails `end()`, an interpret error and a lost server reject it, and a
    cancel sends `stt-cancel`.
  - **The sink** (1 new): the first sample of each play reported through `getOutputTimestamp`
    (context 10.005 s with a stamp of 10 s at 5000 ms → 5005 ms). **The worklet** (1): 320-sample
    frames only while on, the last padded with silence at stop, then "stopped".
  - **Space** (`hotkeys.test.ts`): push-to-talk outside the console, nothing inside it (it types
    a space). main.ts's catch-all `else` had treated every unlisted hotkey as T; the branches are
    now explicit, ending in `satisfies never`.
  - **Chrome, KJFK seed 5** (dev build, `npm run voice-server -- --max-spend 1`): after WJA3571's
    check-in at 6:17, `atcTransmitSpeech('WestJet thirty five seventy one, taxi runway three one
    left via Golf', 'Rob')` logged `“westjet thirty five seventy one taxi runway three one left via
    golf” → WJA3571 taxi 31L via G` and "WJA3571: 2.2 s, release to answer (speech-to-text 0.14 s,
    interpreter 1.88 s)"; the readback "Golf to runway three one left, WestJet thirty-five
    seventy-one." played in WJA3571's voice (Russell) 2.03 s after release; WJA3571 then called
    holding short of 4L at G at 7:10. 8 airings, none overlapping. **Console: no errors, warnings
    or issues.** Spend **$0.0352** (warm-up $0.0019).
  - **Build:** `dist/` has the same six files, and none holds `capture-worklet`,
    `atcTransmitSpeech`, `getUserMedia`, `stt-start`, `8742`, `127.0.0.1`, `"speak"` or
    `atcRadioTrace`.
  - **Scans** of the 15 changed files: no key value (positive control 6 of 6), no personal info.
  - **Not verified:** the real microphone. In the automated Chrome no microphone line came either
    way: I believe `getUserMedia` waited on a permission prompt it can't answer, but I haven't
    checked. So the worklet in Chrome, mic permission and real speech are Q's, in 2.11. The
    synthesized transmission skips only `getUserMedia` and the worklet.

- [x] 2.5 — The sim speaks — done 2026-11-22 (me, inline, in the main checkout). Verified by me:
  - `npm run typecheck` exit 0. `npm test` **699 of 699** (88 files, 66.4 s): 689 before and 10
    new in 2 files; no soak sweep running.
  - **The speaker** (`voice.test.ts`, 7): a TEST session's own check-ins and clear-of-runway
    calls go on the air, each flight in one voice that's never tower's; a typed taxi is read back
    by its pilot, callsign last, and the next readback keeps the voice; the T key opens no reply
    and tower's answer comes later in Daniel's voice; say-again repeats the pilot's last aired
    line word for word, and "go ahead" with none; a transmission to BAW2 (ramp's) puts nothing on
    the air and doesn't hold the frequency; an unknown callsign gets "Station calling Ground, say
    again." in a pilot voice, and "? say-again" repeats the last caller's call (nothing before
    one); a partly unable transmission is one line, pinned: "Holding position, Delta four. Unable
    that route, say again the route, Delta four."
  - **The client** (`voice-client.test.ts`, 3, fake socket): waits for hello; two interleaved
    lines' audio routed by request id, each ended by its own `speak-end`; a server error ends
    only its line; a lost connection ends every open line and every later one, and is reported
    once; connecting fails if the socket closes before hello, or if the server lacks a voice.
  - **Chrome, KJFK seed 5** (dev build, `npm run voice-server -- --max-spend 1`): "Voice on." in
    the log; 13 airings in the trace, **no two overlapping**, smallest gap 500 ms: 5 check-ins,
    2 clear-of-runway calls (EVA5194, ANA7953), WJA3571's check-in at 6:17, then its readback of
    the typed `WJA3571 taxi 31L via G` ("Golf to runway three one left, WestJet thirty-five
    seventy-one."). **Pause:** a line on the air was cut at the pause (391062 ms), nothing
    started in 5 s paused with a reply queued, and on resume the cut line replayed from its start
    502 ms later, then the queued one. Seven flights, seven voice assignments, none Daniel.
    **Console: no errors, warnings or issues.** Spend **$0.0387** (warm-up $0.0019).
  - **Build:** `npm run build`; `dist/` has the same six files, and none holds `8742`,
    `127.0.0.1`, `"speak"`, `voice-server`, `atcRadioTrace`, `AudioContext`, `startVoice` or `/ws`.
    The built page (`vite preview` on 4174) played KJFK seed 5: SAS812 checked in at 4:12 and a
    typed `SAS812 hold` took; no voice line in the log; 4 requests, all to the page's own server,
    no WebSocket; console empty.
  - **Scans** of the 8 changed files: no key value (positive control: 6 of 6 found in
    `.env.local`), no personal info.
  - **Not verified:** real playback (an agent can't listen; Q, 2.11); the dev build with no voice
    server (Chrome may log the refused WebSocket in the console); a Chrome that keeps the
    AudioContext suspended until a click (the automated one started it running).

- [x] 2.4 — The radio: one speaker at a time — done 2026-11-22 (me, inline, in the main
  checkout; nothing paid). Verified by me:
  - `npm run typecheck` exit 0 (`radio.ts` and `voice-assign.ts` under `tsconfig.sim.json`, no
    DOM). `npm test` **689 of 689** (86 files, 65.2 s): 675 before and 14 new in 3 files; no
    soak sweep running.
  - **The rules, on a fake clock and sink** (`radio.test.ts`, 7): one line at a time, the next
    exactly 500 ms after the last ends; a readback ahead of a call queued before the
    transmission and one queued while it was pending, with nothing played while the answer was
    pending; back-to-back transmissions keyed 0.3 s apart, the second's answer arriving first,
    played in the order given and not before the last key-up plus 700 ms; a line plays through
    a key-down, and the next waits for key-up plus 700 ms; pause stops the clip at once, nothing
    starts in a 60 s pause, and the cut line replays from its start 500 ms after resume
    (pinned); a reply with no answer frees the frequency, and a second answer throws; every
    line loads when queued and is released after playing through. Killed: letting calls past a
    pending reply (2 tests failed); not stopping the sink on pause (the pause test failed).
  - **Voices** (`voice-assign.test.ts`, 3): **209 of 300 flights on Cartesia (69.7%)**, seed 1,
    each flight with up to 4 random neighbours. Over 20 seeds (scratch run, not a test) the
    share was 60.0-72.0%, median 66.0%: the plan's band is about ±2.5σ of the binomial, so
    another seed can sit at its edge. A flight's voice never changed when asked again under
    random neighbours; tower's voice (Daniel) went to no pilot; a new flight never shared a
    neighbour's voice while one was free, and with Sebastian, Derrick, Gary and Rob all nearby it
    got Russell on 20 of 20 seeds. Killed: ignoring neighbours' voices (the test failed).
  - **Web Audio sink** (`radio-audio.test.ts`, 4, fake context): chunks scheduled back to back,
    including ones arriving after play; `ended` once, after the last node finishes; stop
    silences every node with no `ended`, and the kept audio replays from its start; a failed
    source is reported and still ends the line; a released clip's late audio is ignored. A
    real `AudioContext` fits the sink's interface (typecheck).
  - **Scans** of the 6 new files: no key value, no personal info (positive controls detected).
  - **Not verified:** real playback; an agent can't listen (2.5's trace, Q's run in 2.11).

- [x] 2.3 — The interpreter: game context in, a command out — done 2026-11-22 (me, inline, in the
  main checkout). Verified by me:
  - `npm run typecheck` exit 0. `npm test` **675 of 675** (83 files, 70.1 s): 637 before and 38
    new in 6 new files plus one case in `names.test.ts`; no soak sweep running.
  - **Every valid command in `terse.test.ts`** (`src/server/interpreter-commands.test.ts`): 53
    transmissions taken from the file's 55 `parse('…')` and `instructions('…')` calls (the 2
    crossing requests left out), each as JSON passing `TRANSMISSION_SCHEMA` under a subset
    validator that throws on any keyword it doesn't check, and coming back from `readAnswer`
    deep-equal. Killed by removing `hangar` from the schema's destination kinds: both hangar
    commands failed. Every object in the schema has `additionalProperties: false` and all its
    keys required (OpenAI strict).
  - **Malformed answers** (`answer.test.ts`, 12): Phase 0's garbled terse answer
    (`DLH405 … K”】【`) and a JSON answer with the same junk after it, empty, non-JSON, wrong or
    extra keys, an unknown instruction, a runway destination with no name, a correction with both
    via and turns or with no parts, a null callsign with a taxi, names and values out of format:
    all "not understood". The callsign is kept only when the answer named a flight on frequency.
  - **Static prompt** (`prompt.test.ts`): byte-identical across calls and from a freshly loaded
    airport, for KJFK and TEST; names the airport from data; lists every runway end, terminal and
    airline radio name. The rules diff against the spike's RULES as exactly two changes: the
    airport line and the hardstand/hangar line. 9,698 characters at KJFK.
  - **Live context** (`context.test.ts`): a TEST sim's text pinned whole; only ground's aircraft,
    by callsign; a ramp aircraft left out; turns, hold-shorts and destinations in words.
  - **Hints** (`vocab.test.ts`): KJFK 95 terms, TEST 87, none over 100, no duplicates, no digits,
    no two-letter pairs, no hangar names (Q).
  - **Recorded responses, no network** (`src/server/interpreter.test.ts`): gpt-6-luna's own
    answers for Phase 0 lines 01, 09 and 31, through `openaiInterpreter` with an injected fetch,
    give the expected commands. The request carries the static prompt and the schema.
  - The airport-agnostic test covers the new files (it scans both directories).
  - **The paid check, `npm run interp-check`** (one run): **5 of 5 exact** on Phase 0's Nova-3
    transcripts for lines 01, 02, 08, 09 and 13, on a KJFK sim with 7 flights on frequency.
    1.5–2.7 s a call (no Warmer, so not a latency measure). **Spend: $0.0010** (first call
    $0.00055 with the cache write, then about $0.0001 each). The sim's answers to those commands
    were my setup's, not the interpreter's: it accepted 08 and 09 (Q and I had expected them
    refused), refused 01 and 02 ("taxiway KE/KD doesn't lead to runway 31L's departure line in
    the direction of travel", from the ramp entrances I picked), and refused 13 (no taxi
    clearance to hold short on).
  - **Scans** of the 16 changed and new files: no key value (6 loaded; positive control
    detected), no personal info (positive control detected).
  - **Not verified:** that the hint list helps or hurts Nova-3 (2.9 measures it); latency (2.6).

- [x] 2.2 — Spoken callsigns and every line the radio says — done 2026-11-22 (me, inline, in the
  `phase2` worktree; nothing paid). Verified by me:
  - `npm run typecheck` exit 0. `src/voice/` and `src/server/`: **58 of 58** (14 files), 24 of
    them new in 2.2. `npm test` **628 of 628** (77 files, 67.0 s) in the worktree, run once the
    1.14 agent's soak test had finished.
  - **Readbacks** (`lines.test.ts`):
    - Every `Instruction` type, in both styles, with the callsign last. The fixtures are a
      `Record<Instruction['type'], string>` of terse lines parsed by `parseTerse`, so a new type
      fails the typecheck.
    - Every destination kind, said by the airport's own name: "Terminal four ramp", "Kilo pad",
      "Penalty box", "South Hardstand", "company hangar", "Delta hangar". Killed by ignoring a
      named ramp's name, and by dropping display names.
    - A say-again repeats the last call after any other readback, or "go ahead" with none.
  - **Events:** the plan's table, 15 cases on KJFK ids, each gives its line and speaker over 8
    seeds (e.g. hold line h45352539 → "holding short three one left at Kilo"). Killed by giving
    tower's lines to the pilot, and by dropping the callback ("Ground, Tower, …").
    `not-on-frequency`, `say-again-callsign`, `took-off`, a pad arrival and `ramp-waiting` give
    null. An unknown callsign gets "Station calling Ground, say again." A tower reason that isn't
    plain words throws.
  - **No digit in any line:** 25 readbacks, 15 event lines and say-again, × 5 callsigns (an
    N-number and an A388 among them) × both styles × 20 seeds. Killed by saying runway designators
    raw ("Crossing 31R at Kilo Echo").
  - The same seed gives the same lines, and 20 seeds give more than 2 chatty taxi readbacks.
  - **Callsigns** (`callsigns.test.ts`, `spoken.test.ts`):
    - all 34 `FLEETS` airlines have a radio name, and all 11 `AIRCRAFT_TYPES` a weight class
    - 15 group-form flight numbers, as agreed with Q
    - "Speedbird one seventy-five heavy", "Emirates two oh two super", "November one two three
      Alpha Bravo"
  - **Names on KJFK** (`names.test.ts`):
    - hold lines as tower says them: "31L", the end in use; "4L" where no end is
    - entrances, terminals, and named destinations, matched by `holdingAreaNames` as the sim
      matches them
    - unknown ids throw
  - **No airport named** in `src/voice/` or `src/server/` code (`airport-agnostic.test.ts`; a
    "KJFK" planted in `rng.ts` was caught).
  - **Scans** of the 11 changed and new files: no personal info, no key value (positive controls
    caught).
  - **Not verified:** 16 of the 34 radio names (Deviations).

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

- 2026-11-22 — **2.2: flight numbers in group form, for every airline (Q).** "JetBlue eleven
  twenty-three", "Delta twelve oh four", "Speedbird one seventy-five heavy". The FAA page
  (7110.65 2-4-20) refused a fetch (HTTP 403), so Q chose by ear between that and Phase 0's mix.
- 2026-11-22 — **2.2: heavy and super from the FAA weight class**, as
  `docs/research/wake-turbulence.md` lists it (7360.1K Appendix A, Verified there): A388 super;
  B77W, A359, A333, B789 and B763 heavy. The plan's Context guessed wake categories B–D, which is
  wrong for the B763 (category C, and heavy). The suffix rule itself (7110.65 2-4-20) is as I
  understand it; the FAA page couldn't be read.
- 2026-11-22 — **2.2: radio names, 18 of 34 confirmed.** Checked against Wikipedia's "List of
  airline codes" (its telephony column; read 2026-11-22). They match for AAL, AFR (AIRFRANS,
  said "Air France"), AIC (AIRINDIA, said "Air India"), AMX, ANA, ASA, AUA, BAW, CAL, CCA, CPA,
  DAL, EIN, ETD, EVA, FIN and UAE. DLH has only a historic row there ("DEUTSCHE LUFT HANSA",
  "became Lufthansa"), so it's "Lufthansa". **Unconfirmed, for Q:** KAL Korean Air, THY Turkish,
  SWR Swiss, LOT Pollot, TAP Air Portugal, SAS Scandinavian, ITY Itarrow, KLM, VIR Virgin, SIA
  Singapore, WJA WestJet, JBU JetBlue, ICE Ice Air, IBE Iberia, JAL Japan Air, QTR Qatari. The
  page was cut off before them; its per-letter sub-pages could settle them.
- 2026-11-22 — **2.2: what the pilots and tower say, where the plan left it open.**
  - **Unable reasons aren't spoken.** The sim writes them for the event log, with names like
    "31R", so the pilot says a plain unable for the instruction ("Unable, verify the route") and
    the log says why.
  - **Tower's hold and cancel reasons are said as given**, since they're plain words today
    ("traffic on final", "landing traffic"); one that isn't throws rather than being read out
    wrong. Tower's "unable a crossing" doesn't give its reason.
  - **`say-again-callsign` gets no line.** It's the player asking whoever called to say again, so
    2.5 answers it with the last caller's repeat. The plan put it beside the unknown callsign;
    that was my misreading. An unknown callsign gets "Station calling Ground, say again." (PRD
    §6.1).
  - Lines say "Ground", never an airport's name.
- 2026-11-22 — **2.2: small departures from the plan's file list.**
  - `radioNames(airport)` reads the default configuration itself, where the plan had it take the
    ends in use. That's the same rule as `session.ts`'s private `runwayNamer`, written a second
    time (not abstracted).
  - The seeded generator is its own file, `src/voice/rng.ts`.
  - The no-airport-names test is `src/server/airport-agnostic.test.ts`, because it needs
    `node:fs` and `src/voice/` has no Node types. It covers both folders, so 2.3's planned check
    exists already.
  - A release time reads in either form, "1452" (terse) or "14:52" (`commands.ts`).

- 2026-11-22 — **Phase 2 merged into main (Q: Phase 1 complete).** A merge commit, 992d31b, so
  the `phase2` hashes cited above (18830c4, 0dc7808, 0567428) stay valid. Verified by me on
  main: typecheck exit 0, `npm test` **637 of 637** (77 files, 69.9 s: Phase 2's 628 plus 1.14's
  last 9). Q's decisions:
  - **Layout:** Phase 2 keeps `docs/plans/phase2/`, and iterate-plan runs against it; Phase 1's
    PLAN and STATUS stay at the root, where many docs cite them.
  - **The worktree is gone.** Its `.env.local` was moved to main's root (moved, not read; still
    gitignored), then the worktree was removed and the `phase2` branch deleted.
  - main's untracked copies of this folder (PLAN.md the same as the committed one, STATUS.md the
    bootstrap) were moved to the session scratchpad, not deleted, so the merge could write them.
  - **PLAN's "Running beside Phase 1's 1.14" no longer applies:** 2.8, which waited on 1.14, is
    now free of that wait (it still needs 2.5). The rule about not running the full suite during
    a soak sweep still holds.
- 2026-11-22 — **The merge's `npm install` broke main's test runner for a moment (fixed).** main's
  `node_modules` had a nested `node_modules/node_modules/` holding 42 packages, `chai`,
  `assertion-error` and `es-module-lexer` among them. vitest had been reaching them through Node's
  parent-directory lookup, because they were missing from the top level. `npm install` pruned
  the nested folder as extraneous and didn't restore the three, so vitest failed with
  `ERR_MODULE_NOT_FOUND: es-module-lexer` (npm's debug log, "reify mark retired"). The lockfile was
  never wrong. `npm ci` (Q's OK) rebuilt `node_modules` exactly from it: 42 packages, the same 34
  top-level folders as the worktree had. I don't know how the nested folder got there. My guess
  that npm's cached tree (`node_modules/.package-lock.json`) hid the missing three is unverified.

- 2026-11-22 — **2.3: hints in Phase 0's shape, without hangars (Q).** Nova-3's hints are the
  phonetic alphabet, runway ends spoken, every airline radio name, terminal and holding-area
  names, and generic phrases: no two-letter taxiway pairs (their words are already hinted), and
  no hangar names (each is an airline name plus "hangar"). With hangars KJFK had 104, over the
  100 cap, and `sttHints` threw; Q chose to drop them over raising the cap.
- 2026-11-22 — **2.3: hardstand and hangar added to the ported prompt, schema and reader.** The
  command format gained them in 1.5, after Phase 0. One line of rules wording was added for them;
  otherwise the rules are the spike's word for word, with the airport's name from data in place
  of Phase 0's.
- 2026-11-22 — **2.3: who "not understood" names.** The pilot asks to say again only when the
  answer was JSON naming a flight on frequency; otherwise it's "station calling Ground". A valid
  command's callsign is left to `applyCommand` (`not-on-frequency`). Choosing the line is 2.6's.
- 2026-11-22 — **2.3: small departures from the plan's file list.**
  - `src/sim/terse.ts` exports its `KEYWORDS` (no behaviour change). The ported `toTerse` escaped
    only names starting with a digit, so a taxiway named `VIA` round-tripped as the keyword and
    the command test failed on `DAL4 taxi 31L via #VIA`; it now escapes keyword names with `#`.
  - `RadioNames` gained `runway(id)` (2.2's `names.ts`), for crossings in the live context.
  - The paid check is `tools/interp-check.ts`, not `src/server/`: it names KJFK, which the
    airport-agnostic test forbids in `src/server/` code. It has `--dry-run` (no provider call).
  - The live context uses the airport's default configuration; nothing runs another one yet.
- 2026-11-22 — **2.3: the paid check's setup isn't script.md's.** KJFK has no runway exit on a K
  taxiway, so lines 08 and 09's arrivals ("clear of three one right at Kilo Echo / Foxtrot") are
  placed stopped on KE and KF (Q). The departures are at ramp entrances of their terminals.
  Phase 0's context also had the ATIS and each pilot's last line; this one has neither.
- 2026-11-22 — **2.3: found in 2.2, for Q (not changed).** 2.2's readbacks say every route name
  with `nameSpoken`, so KJFK's word-named ramp lanes (HEAVY, INNER, OUTER) would be read back
  letter by letter ("Hotel Echo Alpha Victor Yankee"). The interpreter's prompt says them as
  words. Also: `interp-check`'s first call reported no new connection, which can't be right for a
  fresh process; 2.1's connection count may need the server's setup. Unverified; 2.6 measures
  latency in play.

- 2026-11-22 — **2.4: tower's voice is Daniel (Q).** An ElevenLabs voice, so pilots keep all
  three Cartesia voices for the two thirds of flights on Cartesia; pilots get Sebastian,
  Derrick, Gary, Rob and Russell.
- 2026-11-22 — **2.4: the radio's choices the plan left open.**
  - Gaps ([Builder], PRD §4.7): 500 ms between lines, 700 ms after the player unkeys.
  - Pause replays the cut line from its start on resume (the plan's "replay or drop", pinned).
  - A reply slot has no timeout: whoever opens one (2.5, 2.6) must answer it or call `none()`.
    A forgotten slot holds the frequency, loudly, rather than letting readbacks go out of order.
  - The sink splits `load` (when queued, so audio streams in while the line waits) from `play`;
    the radio calls `release` after a line plays through, so a line cut by pause keeps its audio.
  - Voices: when a flight's drawn provider has no voice free nearby, it takes the other
    provider's free one (sounding different over the split); with all five in use nearby, the
    drawn provider's least-used. What counts as nearby is the caller's (2.5).
  - `onEvent` (start, end, cut, with clock times) is what 2.5's dev trace reads.
- 2026-11-22 — **2.4: process slips, for the record.** I wrote two radio tests, then four sink
  tests, before running them, against the one-at-a-time rule; and I ran vitest without the
  typecheck, which missed a parameter property `erasableSyntaxOnly` forbids (fixed, Q's OK). The
  sink test's exact float comparison failed once (50.105000000000004); it now compares to 9
  places (Q's OK).

- 2026-11-22 — **2.5: the build-time switch is Vite's `import.meta.env.DEV`.** `main.ts` imports
  `game/voice-setup.ts` dynamically under it, so `npm run build` drops the file and everything
  only it imports. It's the one conditional; nothing else in the app knows about voice. In dev,
  voice is on when the server says hello within 3 s, and off otherwise ("Voice off: …" in the log).
- 2026-11-22 — **2.5: how the session tells the radio.** An optional `radio` in
  `createSession`'s options, called like `counters.observe` with `(events, sim)`:
  `transmission` from `submit` (a typed command's answer), `events` from each frame. Without it
  the session is as before.
- 2026-11-22 — **2.5: choices the plan left open (Q approved the plan with them).**
  - "Station calling Ground, say again" (a typed unknown callsign) is said in a seeded random
    pilot voice, since no aircraft owns it.
  - A transmission that's partly unable gets one line: the readback of what applied, then the
    unable, in the pilot's voice.
  - "Nearby", for picking a new flight's voice: its 4 nearest aircraft on ground's frequency, by
    nose distance. So two flights can share a voice when they're apart (WJA3571 and EVA5194 both
    got Russell in the Chrome run; I didn't check how far apart they were).
  - Say-again repeats the last line that went on the air, not the last one queued.
  - The dev trace is `window.atcRadioTrace` plus a `console.debug` per radio event; voice
    problems (a failed line, the server lost) are log lines, not console errors.
  - The port (8742) is written a second time in `voice-setup.ts`, since `src/web/` never imports
    `src/server/`.
- 2026-11-22 — **2.5: process slips and surprises, for the record** (each one stopped and
  brought to Q before going on):
  - A test name in single quotes held an apostrophe, so vitest couldn't parse the file.
  - `SocketLike` first typed its handlers with `unknown` parameters, which a browser WebSocket
    doesn't fit under `strict`; it now uses the DOM's event types.
  - A scratch peek run with `vitest --root /` ran out of memory (it scanned the whole disk); the
    line was read from a pinned test's failure instead. My `ps | grep -c vitest` check counted
    its own shell; nothing was left running.
  - The first Chrome pause check pressed P after the line had ended (four tool calls outlast a
    3.6 s line); the second ran the sequence in one in-page script, with button clicks and form
    submits that call the same handlers as P and Enter.
  - Port 4173 was held by another `vite preview` (serving `~/atc-play`), not touched; the
    built-page check used 4174.
  - zsh doesn't split an unquoted `$FILES`, so the first scan read no file.

- 2026-11-22 — **2.6: choices the plan left open (Q approved the plan with them).**
  - A hold under 300 ms is a tap and is dropped (the spike's `MIN_HOLD_MS`); a blur mid-hold
    cancels. Neither opens a reply slot.
  - A failure anywhere on the way (speech-to-text, the interpreter, the spend cap) is "station
    calling Ground, say again", with the error in the log. Every reply slot is answered.
  - The interpreter's live context is taken at key-up, as the airport was when the player spoke.
    Transmissions are applied in the order made, so one answered early waits.
  - The reply slot opens at key-up, so a pilot's call that comes in while the answer is pending
    waits behind it (2.4's rule).
  - Release-to-answer is timed from the last release before the answer's first sample (§6.3),
    and is shown as a log line. A cut-and-replayed answer is timed once.
  - **The check's audio is synthesized:** the chrome-devtools MCP launches Chrome without the
    fake-microphone flags (its `mcp.json` passes no Chrome args), so I took the plan's other route,
    the dev-only `window.atcTransmitSpeech(text, voice)`. It synthesizes the words with a server
    voice, resamples 24 → 16 kHz and feeds 20 ms frames in real time through the transmitter,
    as Phase 0's 0.6 did.
  - Space with no microphone (refused, or not ready) logs that, instead of opening a turn with no
    audio.
  - The worklet stays JavaScript (its globals aren't in TypeScript's DOM lib). It's loaded with
    `new URL(..., import.meta.url)` from `voice-setup.ts`, so the build leaves it out.
- 2026-11-22 — **2.6: changes to 2.5's pieces.** `SessionRadio.transmission` takes an optional
  reply and gained `notUnderstood`; `drain` no longer tells the radio (each caller does);
  `applyHeard` is the voice path into the session; the speaker exposes `lastLines()`;
  `webAudioSink` takes an `onFirstSample` option; the client's requests share one id counter and
  route by id.
- 2026-11-22 — **2.6: process slips, for the record** (each stopped and brought to Q, or caught
  before running):
  - `voice-client.ts`: a narrowing the type checker didn't follow (`m.id` still `number | null`);
    fixed by reading the id once. A handler that would have read its own id before assignment,
    caught on reading the code back.
  - `transmit.test.ts` repeated 2.4's parameter-property slip (`erasableSyntaxOnly`); vitest passed
    it, the typecheck didn't.
  - Two drafts I'd written badly were discarded before they ran: a muddled assertion, and a
    pointless conditional import.

## Next Up

- 2.7 — Session logs and the run report (needs 2.6, done). Its check is a dev session in Chrome
  writing a log, so it spends a little. The transmitter keeps each transmission's timings
  (`Transmitter.timings`) and the speaker its trace, for the log. 2.8 (needs 2.5) and 2.9 (needs
  2.3) can also start.
