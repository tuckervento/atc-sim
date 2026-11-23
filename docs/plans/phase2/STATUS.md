# STATUS

_Last updated: 2026-11-23 (2.11 done: Q's voice run; Phase 2's PLAN is complete)_

## Snapshot

**15 of 15 tasks done: Phase 2's PLAN is complete** (2.13–2.15 added by Q). Q's voice run (2.11) understood 20 of 20, with a release-to-answer median of 1.77 s (p95 8.30 s). Q: "that was enjoyable ... requirements have been met".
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
- **Each session is logged** (2.7): the voice server writes one text-only JSONL file per
  connection to `voice-logs/` (gitignored): the browser's rows for each transmission and each
  airing, and the server's for each paid request with its cost. `npm run voice-report -- <file>`
  prints median and p95 per stage and end to end against §6.3, the counts, the spend and its $/hr.
- **"Still holding short"** (2.8): a departure left at its departure hold with no handoff to
  tower calls after 30 s, once per stop (`src/sim/still-holding.ts`), with a log line and a pilot
  line. Only an event: tower-capacity counts are unchanged.
- **The voice regression tool** (2.9): `npm run voice-regression -- --audio <dir>` replays
  Phase 0's 34 recordings through Nova-3 and gpt-6-luna. First run: **28 of 33 exact** (Phase 0:
  31), exactly at the bar of 3 lines, $0.0378; interpreter median 1303 ms, p95 2217 ms.
- **Say-again replays the audio already heard** (2.12): the browser keeps each speaker's last
  line that played through, and a say-again that repeats it plays it again with no speak request;
  the trace and the log mark it replayed. Checked in Chrome at KJFK seed 5.
- **The game's interpreter is terse** (2.10, Q's choice after playing both): gpt-6-luna answers
  in the console's syntax, read by `parseTerse`. On the regression set it scored 29–30 of 33
  against json's 28–29, with an interpreter median of 0.86–0.93 s against 1.30–1.35 s. In Q's
  terse session, release to answer had a median of **1.73 s**, under the 2.0 s v1 target.
  `?interp=json` in the dev build plays json.
- **A said turn looks past a junction's first node** (2.13, from Q's play): where OSM draws one
  junction as several nodes, "left on B" now finds the left a few metres on (within 60 m),
  instead of being refused at a fillet that only goes right. 24 such turns at KJFK.
- **Nova-3 punctuates** (2.14): a pause between taxiway names can come back as a comma. Route
  taxiways on the regression set went from 13/15 to 15/15.
- **A name before a turn stays in the route** (2.15): with no comma before "left on", the
  interpreter used to drop the taxiway before it. A terse prompt rule fixes that: 3 of 3 alone,
  and 29 of 33 with turns 8/8 on the regression set.

**Phase 2 is on main** (merge 992d31b, 2026-11-22; Phase 1 closed at c37cb33). Work continues in
the main checkout, with iterate-plan pointed at `docs/plans/phase2/`; Phase 1's PLAN and STATUS
stay at the root. Next: 2.11, Q's voice run (Q's two 2.10 sessions mostly cover it), and the
follow-ups from Q's play in `investigations/2.10-voice-play.md` (Next Up). Open for Q: 18 airline radio names not yet confirmed (Deviations, "2.2: radio names", and 2.9's RPA
and UAL); 2.2's readbacks spell word-named lanes letter by letter (Deviations, "2.3: found in
2.2"); 2.9's four extra fixture type changes and 2.12's end-to-end question (Deviations, "The
parallel wave").

## Completed

- [x] 2.11 — Q's voice run — done 2026-11-23 (Q, by voice in Chrome, KJFK seed 5; log
  `voice-logs/session-2026-11-23T16-09-55.621Z.jsonl`, with everything through 2.15 in).
  - **Q's verdict:** "done, that was enjoyable. still some improvements that can be made, but
    requirements have been met". The counters met the acceptance, per Q.
  - **`voice-report`:**
    - 20 transmissions, **20 understood**, all answered on the air, all terse
    - **release to answer: median 1.77 s** (target 2.0 s: ok), **p95 8.30 s** (target 3.0 s:
      over)
    - speech-to-text 0.11 / 0.19 s, interpreter 1.17 / 1.92 s, voice first byte 0.16 / 0.19 s
    - **spend $0.1887** over 8.8 min, $1.29/hr (soft cap $5)
  - The p95 is three slow answers, n 1, 2 and 17, at 5.5, 9.0 and 8.3 s; the rest took 1.3–3.5
    s. Not investigated: a wait behind other lines on the radio, or a pause. 2.11 reports latency,
    it doesn't gate on it.
  - **From the rows** (investigation, facts 15 and 16):
    - "left" now comes through as "left", no "lima"
    - bare names still merge where no comma comes back: "alpha Juliet" → `AJ`, and "papa papa
      alpha" → `PA` with the P lost
    - a pause or "then" fixed both
- [x] 2.15 — A taxiway named just before "left on" / "right on" is its own route item — done
  2026-11-23 (me, inline, in the main checkout; added by Q from 2.14's Chrome check). Verified by me:
  - **The change:** one sentence in the terse prompt's ROUTE bullet (`src/voice/prompt.ts`), with
    an invented example: Sierra, Mike and Quebec aren't in the regression script.
    `prompt.test.ts` pins it, red first at KJFK and TEST.
  - `npm run typecheck` exit 0; `npm test` **770 of 770**.
  - **The interpreter alone** (`turns/interp-u.ts`, KJFK seed 5's context at 6:25): the
    as-heard "Uniform one, uniform left on alpha" scores **3 of 3**, from 0 of 3. With a comma or
    "then" it stays at 3 of 3. Spend $0.0008.
  - **Regression, terse:** **29 of 33** exact (2.14: 28), turns **8/8** (line 10 fixed), 32
    valid. Spend $0.0361. The misses: 19 and 23 repeat; 22 didn't parse (`hs?`); 29 dropped
    `via A J`.
- [x] 2.14 — Nova-3 punctuation — done 2026-11-23 (me, inline, in the main checkout; added by Q
  from the play in `investigations/2.10-voice-play.md`). **Q kept it.** Verified by me:
  - **The change:** `src/server/deepgram.ts` asks Nova-3 for `punctuate=true`.
    `deepgram.test.ts` pins it, red first.
  - `npm run typecheck` exit 0; `npm test` **768 of 768**.
  - **One regression run, terse** (`docs/voice-latency.md`, "Punctuation"):
    - 28 of 33 exact (2.10's terse: 29 and 30), 33 valid
    - **route taxiways 15/15** (was 13/15), destination 15/15
    - speech-to-text median 113 ms (was 89 and 92); interpreter median 976 ms
    - spend $0.0364
  - The misses: 19 and 29 were missed by terse before too; 10's turns slid where no commas came
    back; 22 and 23 added an instruction from a pleasantry. Below the 29 I'd set, so I brought it
    to Q: Q kept it for the route taxiways.
  - **Chrome, KJFK seed 5** ($0.0320): the heard line had commas, and the C1/U1 merge was gone.
    But "Uniform one, uniform" was read as `U1` alone (U dropped), so the route was refused.
    That's fact 14 in the investigation, being tested next.
- [x] 2.13 — A said turn looks past the first node of a multi-node junction — done 2026-11-23
  (me, inline, in the main checkout; added by Q from the play in
  `investigations/2.10-voice-play.md`). Verified by me:
  - **The fix:** a said turn the first node can't give is looked for at the next node within
    LOOK_AHEAD_M (60 m) along the same taxiway (`src/sim/route.ts` `walkItem`, `Skipped`). With
    no turn said, or a side the first node offers, nothing changes.
  - **Tests** (`src/sim/route-kjfk.test.ts`, 5):
    - ANA7953's `L:B` from U and `R:VA` from A at seed 5 become paths. Red first: the refusals
      word for word, and red again with `route.ts` stashed.
    - The KJFK sweep: no said side within 60 m is unreachable. With the look-ahead switched
      off, it lists the 24 refusals; with it on, none.
    - Two guards, unchanged by the fix (both checked against the code before it):
      - a side no node gives within 60 m keeps the first junction's refusal (C/C1, B to G at
        76 m). With LOOK_AHEAD_M at 1000, it fails.
      - no turn said gives the same results as before.
  - `npm run typecheck` exit 0; `npm test` **768 of 768**.
  - `tower-capacity.test.ts`: counts identical, line for line.
  - **`npm run test:soak`: 10 of 10, exit 0** (626 s). Every seed ran 180 min with 0 lost,
    gridlocks, collisions, unauthorized crossings or jammed. **Zaps 18** (by seed 1–10: 0, 0, 2,
    2, 1, 3, 4, 1, 2, 2), against 15 at 1.14's close. The soak bot routes through the same
    router; the new zaps aren't classified.
  - **Q's own routes,** replayed at ANA7953's seed-5 position: n 8 is now applied, ending at T7's
    A1 entrance, and n 9 at T7's VA entrance. n 7 is still refused (it stops on U).
  - No spend.
- [x] 2.10 — One bounded try at the latency gap — done 2026-11-22 (me, inline, in the main
  checkout). **Q chose terse, and it's now the game's interpreter** (Deviations, "2.10: the
  game's interpreter is terse"). `docs/voice-latency.md` has the runs and the decision;
  `investigations/2.10-voice-play.md` has Q's two play sessions.
  - **Done, verified by me:**
    - `readTerse` (`src/voice/answer.ts`) and `terseStaticPrompt` (`src/voice/prompt.ts`), with
      the `terse` variant in `tools/voice-regression/variant.ts`.
    - Tests, each red first:
      - `interpreter-commands.test.ts`: every valid command in `terse.test.ts` comes back from
        `readTerse` as `readAnswer` gives it.
      - `answer.test.ts`, 5:
        - the garbled `K”】【` answer names its pilot
        - an off-frequency first word names none
        - empty text, two lines and a crossing request aren't commands
        - `? say-again` is the unknown station
        - break check: with the pilot never named, 2 tests fail; restored byte for byte
      - `prompt.test.ts`, 3 at KJFK and TEST: byte-identical; the checklist and the JSON
        prompt's names section; hardstand and hangar.
      - `voice-regression.test.ts`: the terse dry run makes no provider call.
    - `npm run typecheck` exit 0; `npm test` **757 of 757** (96 files, 77.5 s).
  - **Three paid runs** (cap $0.25 each), alternating json, terse, json, terse with 2.9's run:
    - **terse:** 29 and 30 of 33 exact; interpreter median 929 and 863 ms, p95 1499 and 1328 ms.
    - **json:** 29 of 33; interpreter median 1348 ms, p95 2521 ms (2.9's: 28, 1303 / 2217 ms).
    - Spend **$0.0363 + $0.0382 + $0.0363 = $0.1108**.
  - **The dev switch, so Q can play both before deciding (Q, 2026-11-22). Done, verified by me:**
    - `?interp=terse` plays the terse interpreter; no parameter (or `?interp=json`) plays the
      game as it is today; anything else is refused with a message (`parseInterpParam`,
      `src/web/game/params.ts`).
    - The parameter is read only in the dev build. The `Transmitter` takes a required `interp`,
      which picks its prompt, schema and reader. The status line says which interpreter is on.
    - Each transmission row carries `interp`, checked by `parseLogRow`. `voice-report` prints
      "Interpreter: …", counting a row from before 2.10 as json.
    - Tests, each red first:
      - `params.test.ts`, 2
      - `transmit.test.ts`, 2: terse sends `terseStaticPrompt` with no schema, applies
        `DAL4 taxi 27 via A`, gives "say again" for `JBU11 hold?`, and logs terse; json sends the
        schema and logs json
      - `session-log.test.ts`, 1
      - `voice-report.test.ts`, 1, plus its pinned full report gaining the line
    - `npm run typecheck` exit 0; `npm test` **763 of 763**. `npm run build` exit 0, and `dist/`
      has no voice-server reference and no `interp`.
    - **Chrome, dev build plus `npm run voice-server -- --max-spend 1`:**
      - `&interp=x` shows "Bad interp "x": use json or terse, e.g. ?interp=terse."
      - `&interp=terse` at KJFK seed 5 shows "Voice on (terse interpreter).".
      - After WJA3571's check-in (6:17), `atcTransmitSpeech("Westjet three five seven one, runway
        three one left, taxi via Golf")` was heard and read as `WJA3571 taxi 31L via G`, then
        read back ("Golf to runway three one left, WestJet thirty-five seventy-one.").
      - The release-to-answer time was 1.1 s (speech-to-text 0.05 s, interpreter 0.87 s).
      - The log row has `"interp":"terse"`, and `voice-report` prints "Interpreter: terse (1
        transmission)".
      - Console: no errors, warnings or issues.
      - Spend **$0.0318**.
  - **Q's two play sessions** (KJFK seed 5, Q's microphone; spend $0.0852 json, $0.2419 terse):
    - **json:** 6 of 7 understood; interpreter 1.74 / 2.20 s.
    - **terse:** 26 of 26 understood; interpreter 1.09 / 1.56 s; release to answer, median
      **1.73 s**, under the 2.0 s v1 target.
    - Q: "terse seems a little more consistent", "yeah, terse is good".
  - **The default flip, verified by me:**
    - `parseInterpParam` gives `terse` for no parameter, and `?interp=json` still plays json.
      `params.test.ts`'s default test was red first.
    - `npm run typecheck` exit 0; `npm test` **763 of 763** (70.6 s). `npm run build` exit 0,
      and `dist/` has 0 voice-server references and 0 `interp`.
    - **Chrome:** `?airport=KJFK&seed=5` shows "Voice on (terse interpreter).", and
      `&interp=json` shows "Voice on (json interpreter).". Console clean. Spend $0.0019 (the
      warm-up).
  - **2.10's spend, all of it:** $0.1108 (regression) + $0.0318 + $0.0019 (Chrome) = **$0.1445**,
    beside Q's sessions' $0.3271.
- [x] 2.12 — Say-again replays the audio already heard — done 2026-11-22 (a subagent in its own
  worktree, commit a183b33; merged de9519e). Verified:
  - By the agent: each test red first, or failing under a deliberate break, then restored. The
    five acceptance cases (`radio-audio.test.ts`, `voice.test.ts`), the cap of 16 speakers, the
    trace's mark, `parseLogRow`'s mark and the report's count. 49 of 49 in the 8 files touched;
    typecheck exit 0.
  - By me, on merged main: `npm test` **744 of 744** (96 files, 70.4 s), typecheck exit 0.
  - **Chrome, KJFK seed 5** (dev build, `npm run voice-server -- --max-spend 1`, at 4×): SAS812's
    check-in "Ground, Scandinavian eight twelve heavy, on November Alpha." aired as clip 1,
    `replayed: false`. A typed `SAS812 say-again` aired it again as clip 4, same voice (Sebastian)
    and text, `replayed: true`, with **one** entry for that text in `window.atcRadioSpeaks` for
    the two airings. `SAS812 hold, say-again` was fetched (clip 7, `replayed: false`, a new
    speak). The session log's line rows carry the same marks (clips 1, 4, 7: false, true, false);
    `voice-report` says "1 replayed from audio already heard". **Console: no errors, warnings or
    issues.** Spend **$0.0332** (the server's total, warm-up included).
- [x] 2.9 — The voice regression tool — done 2026-11-22 (a subagent in its own worktree, commit
  e87ab90; merged 6fff3d1). Verified:
  - By the agent: the scorer, tally and stats tests (`src/voice/regression-score.test.ts`), the
    fixture (34 lines, 33 scored, each expected command parses) and the dry run with no provider
    call (`src/server/voice-regression.test.ts`), each red first; 66 of 66 in the 12 files that
    read airlines, hints or the prompt; typecheck exit 0; `--dry-run` exit 0.
  - By me: `npm test` 744 of 744 on merged main (above).
  - **The paid run** (`npm run voice-regression -- --audio <main>/spikes/voice-loop/test-set/audio
    --max-spend 0.25`, exit 0): **28 of 33 exact (84.8%)**, 32 of 33 valid. Phase 0's Nova-3
    replay was 31 of 33, so this is exactly at the bar (within 3 lines). Per field: callsign 97.0%,
    types 93.9%, destination 93.3%, route 80.0%, turns 87.5%, hold-shorts 92.3%, crossings and
    other 100%. Latency (n 34, median / p95): speech-to-text 93 / 134 ms, interpreter 1303 / 2217
    ms, together 1406 / 2291 ms. Spend **$0.0378** (the agent estimated $0.04).
  - The five misses, recorded as measured and not tuned:
    - 02: the answer wasn't JSON ("Unexpected non-whitespace character after JSON at position
      254"), under strict JSON. A finding for the game's path: one in 34 here.
    - 10: the turns are shifted one taxiway early (`R:KD L:B H` for `KD R:B L:H`); Phase 0
      missed this line too.
    - 12: "actually" read as a correction (`neg hs 31R`); Phase 0's context for it is dropped.
    - 22: `A K K` for `A KK`. KK isn't a KJFK taxiway, a risk named before the run; Phase 0 missed
      it the same way. Its release time is right (`1452` and `14:52` parse the same).
    - 29: the correction's `via A J` dropped; Phase 0's "what was issued" is dropped.
- [x] 2.8 — "Still holding short" — done 2026-11-22 (a subagent in its own worktree, commit
  7d570e8; fast-forwarded into main). Verified:
  - By the agent: `src/sim/still-holding.test.ts` (3: at 30.0 s and not at 29.9 s; no call if
    handed off first; once per stop), the line in `lines.test.ts` (including the no-digit test
    over every style and seeds 1–20), the log line in `event-log-lines.test.ts`; each red first
    or under a deliberate break. The six `stateHash` files 57 of 57. Tower capacity identical to
    base a5e7d5c, all 9 count lines (base extracted with `git archive`, `diff` empty).
  - By me, on merged main: `npm test` 744 of 744; typecheck exit 0. `tower-capacity.test.ts`
    alone, 3 of 3, counts as the agent's base run: KJFK 31L seeds 1–3 35, 36, 35 takeoffs with 15
    landings; TEST 27 36, 35, 36; the 31s peak seed 1 31L 31 + 31R 22 with 39 landings, seed 2
    30 + 21 with 40, seed 3 29 + 19 with 40; no go-arounds.
- [x] 2.7 — Session logs and the run report — done 2026-11-22 (me, inline, in the main checkout).
  Verified by me:
  - `npm run typecheck` exit 0. `npm test` **720 of 720** (93 files, 70.5 s): 707 before and 13
    new in 3 new files and 4 existing ones; no soak sweep running. Existing tests changed only
    where a new required option needs it: `server.test.ts`'s three `startServer` calls and its
    `start` helper gain `openLog`; `transmit.test.ts`'s setup gains `writeRow`, and its tap test
    one line (`rows` stays empty).
  - **Each test red first, and killed after green** (each kill made its test fail; restored):
    - the row parser (`src/voice/session-log.test.ts`, 2): a transmission and a line row come
      back deep-equal; an unknown kind, an extra field (`pcm`), a missing one, a wrong type and a
      nested extra field are refused, naming the field. Killed by not refusing extra fields.
    - the server (`server.test.ts`, 2 new): a session row first, then a request row for each
      stt, interpret and speak with the meter's timings, a failed speak's error, and a browser
      row, each stamped with ISO `at`; a malformed row gets an id-null error naming the field;
      one carrying a key is written as `withheld`, and nothing logged holds the key. Killed by
      dropping the stt row, and by skipping the key guard.
    - **no audio** (`src/server/session-log.test.ts`, 2): a whole session through the real file
      log in a temp dir, with 1 s of mic audio up and 0.5 s of voice per line down: every line
      parses, with no control characters, no run of 32+ base64 characters and no array of
      numbers. The check itself finds base64, raw bytes and sample arrays. Killed by putting a
      line's PCM as base64 in the speak row (`row 4.KILL: a run of base64`).
    - the transmitter (`transmit.test.ts`, 3 new): two back-to-back transmissions give rows
      n 1 and 2, in order, at each answer's first sample (DAL4 710 ms and JBU11 3220 ms, both from
      the 2300 ms release), with heard, command, `command-applied`, readback and voice; BAW2 (ramp's)
      gives a row at once with its not-on-frequency line and no readback; an answer whose line
      ends with no first sample gives an untimed row, and a failed speech-to-text keeps its error.
      Killed by not writing at the line's end.
    - the speaker (`voice.test.ts`, 1): `onAired` once per airing, after it ends or is cut; a line
      cut by pause and replayed is two entries, equal to the trace. The client (1): `log` sends
      `{type:'log', row}`, and drops rows once the server is lost (said once).
    - **the report** (`voice-report.test.ts`, 2): a hand-built fixture
      (`src/server/fixtures/voice-session.jsonl`) prints exactly the numbers worked out by hand:
      medians 0.20, 1.50, 0.18 and 1.80 s, p95 end to end 3.20 s "over", 4 transmissions, 6
      airings with 1 cut, $0.0065 over 12 requests with 1 failed, $0.065/hr. Killed by shifting
      the rank by one. A line that isn't JSON, or has no kind, is refused naming its line.
  - **Chrome, KJFK seed 5** (dev build, `npm run voice-server -- --max-spend 1`): one connection,
    one file. After WJA3571's check-in at 6:17, `atcTransmitSpeech('WestJet thirty five seventy
    one, taxi runway three one left via Golf', 'Rob')` logged `→ WJA3571 taxi 31L via G` and
    "WJA3571: 2.4 s, release to answer (speech-to-text 0.09 s, interpreter 1.96 s)"; then a typed
    `SAS812 hold`; then the game ran on to 17:25 and was paused. The file:
    - 1 session, 1 transmission, 12 line and 15 request rows; nothing withheld, nothing failed
    - the 12 line rows equal `atcRadioTrace` field for field, in order
    - the transmission row: heard, command, `command-applied`, the readback that aired (clip 8,
      Russell), endToEndMs 2377 (the log's 2.4 s)
    - 13 speak requests: the 12 airings and the synthesized transmission
    - **Console: no errors, warnings or issues.**
  - **`npm run voice-report`** on that file: speech-to-text 0.09 s, interpreter 1.96 s (over 1.5),
    voice first byte median 0.16 s and p95 1.01 s (13 speaks), end to end 2.38 s (over 2.0; one
    sample, not a measure); $0.0463 over 15 requests, $0.241/hr over 11.5 min of wall time.
  - **Spend: $0.0482** (the server's total: warm-up $0.0019 plus the session's $0.0463, the same
    as the log's rows).
  - **Build:** `dist/` has the same six files, and none holds `8742`, `127.0.0.1`, `"speak"`,
    `voice-server`, `atcRadioTrace`, `AudioContext`, `startVoice`, `/ws`, `capture-worklet`,
    `atcTransmitSpeech`, `getUserMedia`, `stt-start`, `voice-logs`, `onAired` or `writeRow`.
  - `voice-logs/` is gitignored (`git check-ignore`). **Scans** of the 25 changed and new files
    (STATUS included): no key value (positive control 6 of 6), no personal info (positive
    control caught).
  - **Not verified:** which speak was the 1.01 s first byte (one of 13; not looked into); the
    real microphone's transmissions in the log (Q, 2.11).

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

- 2026-11-23 — **2.11: `docs/phase2-voice-test.md` was never written.** 2.11's scope asked for it
  as the steps handed to Q. Q ran the test from what had been set up along the way: the server
  and dev app, KJFK seed 5, the manual test's departure and arrival. Q judged the requirements
  met. Recorded rather than written after the fact.
- 2026-11-23 — **2.15 tunes the interpreter prompt, which Phase 2's Non-Goals exclude** ("beyond
  2.10's bounded try"). It's at Q's request. Only the terse prompt, the game's, changed; the json
  prompt behind `?interp=json` is as 2.10 measured it.
- 2026-11-23 — **2.14 tunes speech-to-text, which Phase 2's Non-Goals exclude** ("beyond 2.10's
  bounded try"). It's at Q's request. The run came in at 28 of 33, below the 29 I'd set as the
  bar, and Q kept it for the route taxiways (15/15).
- 2026-11-23 — **2.13 changes sim behaviour, which Phase 2's Non-Goals exclude** ("Changes to
  sim behaviour. The only sim change is 2.8's event"). It's at Q's request, from Q's play.
  - It also refines Q's route rule ("It never skips one", `route.ts` header; PRD §7 doesn't
    state it, so the PRD is unchanged).
  - LOOK_AHEAD_M = 60 m is my call: the sweep's 24 cases lay 5–59 m on.
  - Q chose not to change the C/C1 case: a turn under STRAIGHT_ON_DEG (10°) is still straight
    on, and a said direction there is refused.
- 2026-11-22 — **2.10: the game's interpreter is terse, not strict JSON (Q).** This departs
  from Phase 0's pick, which PLAN's Context records as "gpt-6-luna, prompt context, strict JSON".
  - Q chose it after playing a session with each: "terse seems a little more consistent",
    "yeah, terse is good". The numbers are in Completed, 2.10, and `docs/voice-latency.md`.
  - The json path stays in the code, behind the dev build's `?interp=json` and the regression
    tool's `--variant json`. Session logs record which one ran.
  - Q's play found problems in front of either interpreter, listed in
    `investigations/2.10-voice-play.md`: no commas in the transcripts, "left" heard as "lima",
    the sim refusing some turns, a call with no callsign given to an aircraft, and answers that
    never aired missing from the log. They're in Next Up, in Q's order, and none is fixed.
- 2026-11-22 — **2.10: no faster model is tried (Q).** PLAN asks for "one faster current model,
  if there is one", and there isn't one.
  - **The check:** both accounts' model lists were checked 2026-11-22. OpenAI has nothing newer in
    gpt-6-luna's tier; `gpt-6.1-terra`, `gpt-6.2-sol` and `gpt-6.2-astra` are larger, and
    aggregators give Astra 2.55 s to first token. Anthropic's Haiku 5.5 is the model Phase 0
    measured.
  - **Phase 0's Haiku numbers:** about 140 ms faster than gpt-6-luna with JSON, less accurate,
    and slower than gpt-6-luna with terse (1.21 s vs 0.76 s).
  - **So:** the plan's default candidate (Haiku, with the Anthropic SDK and a server interpreter)
    wasn't built. The 4-run budget went to terse twice and a fresh json baseline (3 runs).
  - The `terse` prompt is the spike's word for word, with 2.3's changes, plus the named-place
    line for the hardstand, hangar and named pads (`pad KILO`, `hangar DAL`). `readTerse` names
    the pilot of a line that doesn't parse when its first word is a flight on frequency; the
    spike named none.

- 2026-11-22 — **The parallel wave: 2.8, 2.9 and 2.12 at once** (Q: "whichever tasks can be
  parallelized by subagents in the next wave"). Each by its own subagent (Opus) in its own
  worktree, with no full suite, no paid calls and no Chrome there; I merged in the order 2.8,
  2.12, 2.9 (no conflicts), then ran the full suite, 2.9's paid run and 2.12's Chrome check in the
  main checkout. Wave spend: **$0.0710** ($0.0378 + $0.0332).
  - **The worktrees were cut from `origin/main`** (628bbf3, Phase 1), not local `main`, which is
    35 commits ahead (Phase 2 was never pushed). The 2.9 and 2.12 agents stopped and asked; Q chose
    to restart them with `git merge --ff-only main` and `npm ci` first, over pushing main. The 2.8
    agent fast-forwarded its own worktree without asking (harmless: no commits of its own), and
    was told to ask next time. Next wave: brief the step, or push main first with Q's OK.
  - **2.8 (Q):** the timer is a plain field, `Aircraft.awaitingHandoffSince: number | null`.
    Every hash value changes once; the same seed still gives the same hash and nothing moves
    differently, which is how Q read "same-seed hashes unchanged". The other options were an
    optional field (values unchanged unless a departure waits) and a timer outside `world`.
    **Once per stop** (Q). The hold is the departure's destination hold, tower's
    `acceptDepartures` test, not a crossing hold. Like that test, it doesn't check `role`. The
    once-per-stop test makes its second stop by moving DAL4's nose 5 m back: TEST's 27 hold is at
    the end of A9, so no command moves it off and back.
  - **2.9 (Q):** RPA "Brickyard" and UAL "United" added to `data/airlines.json` for lines 32 and
    33 (unconfirmed, like 2.2's 16); KJFK's hints 95 → 97, TEST's 87 → 89 (`vocab.test.ts`'s pin).
    Mine: `liveContext` takes a narrower type (`ContextAircraft`, type only); the airport-free
    scorer and stats are in `src/voice/` and the fixture's tests in `src/server/`, as 2.7 did,
    because `vitest.config.ts` includes only `src/**`.
    - The fixture swaps Phase 0's types the game lacks for its own, keeping heavy where Q said it
      (B772, B748 → B77W; A35K → A359; E190 → E175; B753 → B739), so DAL40 (B763) now says heavy.
      **Beyond what I approved, for Q:** four more, so heavy and super match what Q said: AAL100
      B77W → B738, EIN104 A333 → A321, VIR3 A35K → A321, UAE202 A388 → B77W. Each keeps
      `phase0Type`; kept unless Q objects.
    - Phase 0 context with no place in 2.3's format is dropped and listed per line (`dropped`):
      ATIS, notes, destinations. Line 34 is unscored, as in Phase 0. The interpreter is a
      `--variant` (`variant.ts`) for 2.10. Nearest rank now exists twice (2.7's `rank()` and
      `regression-score.ts`); not abstracted.
  - **2.12:** one kept line per speaker and callsign, for the 16 speakers heard most recently
    (`KEPT_LINES`, an estimate), as that's what a say-again repeats; a last-N list would lose a
    flight's line on a busy frequency. Float32, so ~290 KB a line (PLAN's 150 KB is the PCM16).
    A dev-only `window.atcRadioSpeaks` lists every radio-line speak, for the check. **For Q:**
    transmission rows carry no mark, so a spoken say-again that's replayed still counts in the
    report's end-to-end median (faster, with no voice first byte); kept as the latency the player
    had. "? say-again" misses the cache if that flight has spoken since (rare).
  - **Seen, not mine:** at the 31s peak `tower-capacity.test.ts` gives 48–53 takeoffs an hour
    (seed 3: 29 + 19), under the 52–54 root STATUS records for 1.14a. Its floor is ≥ 41, and the
    counts are the same before and after 2.8, so it's older than this wave. Not investigated.

- 2026-11-22 — **2.12 added (Q): say-again replays the audio already heard.** From BACKLOG.md
  "Voice". Q: "say again definitely makes sense"; its own task after 2.6, not folded into it.
  Numbered 2.12, not inserted, so 2.7–2.11 keep their numbers. Billing is per character at both
  voice providers, so batching lines saves nothing; reusing an exact repeat saves its characters
  and its first byte. Q deferred splicing tower's crossing approvals (cached tail plus a fresh
  callsign) until there's real user traffic; it stays in BACKLOG.md.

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

- 2026-11-22 — **2.7: the browser builds the rows, the server writes them (Q approved the plan).**
  The plan put the log in `src/server/`, but only the browser has what was heard, the command, the
  sim's answer, the readback, the first sample and the radio's lines. So the browser sends
  `transmission` and `line` rows as `log` messages on the voice socket, and the server checks each
  field by field (`parseLogRow`, `src/voice/session-log.ts`), stamps it and appends it. Nothing
  answers a row but an id-null error.
- 2026-11-22 — **2.7: three row kinds beyond the plan's two.** `session` (the connection opened,
  with its cap), `request` (each paid request's timings and what the meter charged, or its
  error) and `withheld` (a row that carried a key). The spend is the meter's own, and the voices'
  first byte is only known on the server. This covers 2.12's concern about spend: a replayed line
  sends no speak, so it's never charged. A replayed mark on line rows is still 2.12's to add.
- 2026-11-22 — **2.7: choices the plan left open.**
  - One file per connection, `voice-logs/session-<ISO time>.jsonl` at the repo root (gitignored),
    or `--log-dir`. Rows are appended as written. `openLog` is required, so no server runs
    unlogged; the smoke keeps its rows in memory and drops them.
  - A transmission's row is written once: at its answer's first sample; at once when there's no
    reply; or untimed, when the answer's line ends with no first sample (its audio failed). A tap
    or a cancel writes none, and typed commands aren't transmissions (their readbacks are line
    rows).
  - Line rows are one per airing, written when it ends or is cut; a line on the air when the page
    closes is lost.
  - The report's stages come from the server's request rows (every speak, so pilots' own calls
    count in the voices' first byte); end to end from the transmission rows. Medians and p95s
    are nearest rank, as Phase 0's. $/hr is over the log's wall time, pause included; the
    server's warm-up isn't in any session.
  - The report's logic is `src/server/voice-report.ts`, since vitest only runs `src/`;
    `tools/voice-report.ts` reads the file and prints.
- 2026-11-22 — **2.7: small departures from the plan's file list.**
  - `applyHeard` returns `{ lines, events }`, and `transmit.ts` keeps the answer's events with
    `ANSWER_TYPES` (now exported from `voice.ts`). The plan had `session.ts` filter them, but
    `session.ts` is in the Pages build, and that import would have pulled voice code into `dist/`.
  - `event-log.ts` exports `answerText`, the log's text for an answer event (the private
    `describe` with no held crossings, which answer events don't read).
- 2026-11-22 — **2.7: process slips, for the record** (each stopped and brought to Q):
  - `structuredClone` in a `src/voice/` test: it isn't in the ES2023 lib, so the typecheck
    failed; it's a JSON copy now (Q's OK).
  - A kill check's backup went to `$TMPDIR` (my `cp a || cp b` took the first branch), and the
    restore read the scratchpad, failed, and I had sent its error to `/dev/null`: the file kept
    the kill for one step. Restored from `$TMPDIR` (Q's OK). Later kills used Edit, with nothing
    to restore from.
  - My edit script's end-of-file check expected one newline, and `transmit.test.ts` ends with
    two; nothing was written, and the rerun stripped the trailing whitespace (Q's OK).
  - The chrome-devtools MCP can't write a file outside its workspace roots, so a script saving
    the trace to the scratchpad was refused before it ran (Q's OK to return it inline).

## Next Up

_Phase 2's PLAN is complete: every task, 2.1 through 2.15, is done. Nothing is queued here. A new
plan, `docs/plans/playtest/PLAN.md`, appeared on 2026-11-23; it's untracked and not this session's.
Picking it up, or anything else, is Q's call. The items below are what's open from Phase 2._

- **Follow-ups from Q's play** (`investigations/2.10-voice-play.md`; not in PLAN, so each is Q's
  to add). In Q's order ("more navigational issues than conversational"):
  1. ~~The refused turns~~: done as 2.13 (U/B and A/VA; C/C1 stays, Q). The soak's zaps went
     from 15 to 18 with it, unclassified.
  2. ~~Nova-3 punctuation~~: done as 2.14. "Uniform one, uniform" lost its U because Nova-3 left
     out one comma, before "left on alpha": the interpreter alone got 0 of 3 as heard, 3 of 3
     with that comma and 3 of 3 with "then" ($0.0005; investigation, fact 14). Q's own voice
     will show how often Nova-3 leaves it out. Q chose the prompt rule: done as 2.15.
  3. **Checking route names against the airport before applying them:** split a merged name
     (`CC1` to `C C1`), or answer "say again".
  4. **"Station calling Ground, say again"** for a transmission that names no flight, never a
     guessed one.
  5. **Log answers that never aired,** when the page closes.
  - Also seen, not concerns for now (Q): empty transcripts from microphone handling; "left"
    heard as "lima" (theories in the investigation).
