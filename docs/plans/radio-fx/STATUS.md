# STATUS

_Last updated: 2026-12-05 (R.5 done; plan complete)_

## Snapshot

**5 of 5 tasks done. The plan is complete.** Order: R.1, R.2, R.4, R.3, R.5 (Q's choice).
- **The radio sound is on by default** (Q, 2026-12-05: "good to go, let's make radio the
  default"). `?radiofx=off` turns it off. The PRD records the change.
- The branch merges into local main cleanly: main is 0 ahead, so it's a fast-forward, and
  `merge-tree` is clean. Merging is Q's call; this plan stops here.

Earlier snapshot, kept for the record:
4 of 5 tasks done: R.1, R.2, R.4, R.3 (in that order, Q's choice).
- **R.3 is a go.** Q, 2026-12-05: "yeah it's a go, this is a great start and the engine will
  support what we need". Q's tuned settings are now `RADIO_FX_DEFAULT`:
  - 500 Hz–2 kHz band
  - compressor −29 dB, knee 8, 12:1, release 0.15 s
  - hiss −35 dBFS
  - a cut trim on every voice
- Left: **R.5**. Q plays the game with `?radiofx=on` and `off` and picks the default. The PRD's
  "No radio effects" lines are updated then.
- The game plays the radio's lines through the chain with `?radiofx=on`. The default and
  `?radiofx=off` build none of it.
  - It runs with whatever `RADIO_FX_DEFAULT` holds, so R.3's tuned values drop in with no
    other change.
  - To hear it: `npm run voice-server` in the main checkout, `npm run dev` here (port 5173 only:
    the server allows that origin alone), then `/?airport=KJFK&radiofx=on`.
- The bench (R.2): `npm run dev` here, then `/radio-bench.html`.
- `npm test` 939 of 939 (105 files); `npm run typecheck` exit 0.

## Completed

- [x] R.1 — The radio FX chain — done 2026-12-05 — verified:
  - **`src/web/game/radio-fx.test.ts`: 11 of 11 pass**, on a fake context with seeded noise:
    - topology: `inputFor('Gary')` → trim gain → trim EQ → high-pass → low-pass → presence →
      compressor → makeup → drive → post high-pass → post low-pass → output → destination
      - noise gate, click and tail gains join at the post high-pass
      - the looping noise source is started
    - trims:
      - Gary's −3 dB / 2500 Hz / +2 dB land on his stage
      - Daniel gets unity
      - the same name returns the same node
      - both stages feed one bus
    - keying:
      - `keyUp(5)`: gate cancel/set 0 at 5, then a ramp to −40 dBFS at 5.005; a 192-sample
        click starts at 5
      - `keyDown(7, {tail})`: gate ramps to 0; a 5760-sample (120 ms) tail starts at 7, and its
        last 500 samples' RMS is under a tenth of its first 500
      - no tail when `tail` is false
    - refuses `keyDown` while not keyed and a second `keyUp`
    - `softClipCurve`:
      - identity at drive 0
      - at drives 0.5, 3 and 10: odd-symmetric, monotonic (strictly so in the middle half),
        within [−1, 1], ±1 at the ends, bent
      - refuses a negative drive
    - `update`:
      - the high-passes reach 400 Hz, compressor ratio 20, output −6 dB (−9 dB since R.2: see
        Deviations)
      - Gary's trim is removed (unity) and Daniel's is added on his existing stage
      - while keyed, the gate moves to −30 dBFS at `currentTime`
      - the next tail is 2880 samples (60 ms)
      - not keyed: gate untouched
      - refuses a high-pass above the low-pass
  - **Red first:**
    - topology: the module was missing
    - trims: gain was 1, not 0.708
    - keying and update: "not built yet"
    - the curve was the exception: see Deviations.
  - **Curve break-check:** dropping the `/tanh(k)` normalization turned the drive 0.5 and 3
    cases red (endpoints ≈0.46 and ≈0.995). Drive 10 stayed green, as predicted. Restored to
    11 of 11.
  - **`npm run typecheck` exit 0.** This includes the type-fit line in the test: a real
    `AudioContext` is a `RadioFxContext<GainNode>`, and `inputFor` returns an `AudioNode`, so
    R.4 can pass it to the sink without a cast.
  - **`npm test` 915 of 915 (101 files)**, against a baseline of 904 of 904 (100 files) at
    9312407 before any edit. The +11 are the new file's.
  - **`git status`:** only `radio-fx.ts`, `radio-fx.test.ts` and this plan's directory. No
    existing file modified.
- [x] R.2 — Listening bench, with all six voices' clips — done 2026-12-05 — verified:
  - **Clips:**
    - Main checkout's `spikes/voice-loop/samples/` copied into the worktree (gitignored there
      too; `git check-ignore` confirms).
    - Rob and Russell generated with
      `tts-bench.ts --provider elevenlabs --voice <id> --speed 1 --out <scratchpad>/tts-r2`, run
      from the main checkout.
      - The dry-run first: 16 requests and 1214 characters each, est. $0.049 each. Then Q's go.
      - The runs: **0 failures each; spend est. $0.049 each, $0.098 total.**
    - Lines 05/06/24/31 copied to `samples/elevenlabs/{rob,russell}/NN-x1.wav`. `file` on all 8:
      PCM, 16-bit, mono, 24000 Hz.
    - The spike and the game call ElevenLabs identically (`eleven_flash_v2_5`, `pcm_24000`,
      `voice_settings.speed`), so the clips are what the game plays.
  - **Unit tests: 14 of 14 pass, each file red first** (module missing):
    - `src/web/radio-bench/wav.test.ts`, 6:
      - mono 16-bit samples and rate
      - a `LIST` chunk before `data`
      - refuses non-RIFF, stereo, 8-bit, non-PCM
      - Also checked on three real clips: samples × 2 + 44 equals each file's size.
    - `clips.test.ts`, 4:
      - 24 real names map to voices in order
      - ignored: Sebastian's `-no-accent-field`, Derrick's `-model-sonic-3`, `x1` and `speed/`
        files, Daniel at the wrong speed, OpenAI, line 02, `.wav.bak`
      - missing clips named by path
      - refuses two files for one voice and line
    - `controls.test.ts`, 4:
      - a slider for every numeric setting, each default in range
      - trim slider ranges
      - `withTrim` adds, replaces, drops at 0/0, never mutates
  - **Build:** `npm run build` ok; `grep -rl radio-bench dist` empty; no `.wav` in `dist/`.
  - **Browser** (chrome-devtools, `npm run dev -- --port 5199 --strictPort`, server stopped
    after):
    - `atcBench.clips.length` 24, `missing` []. The clips are fetched from
      `/@fs/…/spikes/voice-loop/samples/…` with HTTP 200, so Vite serves `spikes/` with no
      config.
    - Table and sliders: 7 table rows, 35 sliders (17 chain + 3 × 6 trims).
    - Console: no errors; one expected autoplay warning before the first click.
    - Dry Gary 06: played 10.0 s, peak 0.93; output 0 one second after the end.
    - Wet: played 10.0 s, "Last play" filled in, output 0 one second after the end (key-down and
      gate close).
    - **Found: the provisional chain clipped, peak 1.779 (+5.0 dBFS).** See Deviations for the
      measurement and Q's fix.
    - With Q's defaults: Gary 06 peaks 0.795. "All 06" through the chain:
      - Sebastian −2.6 peak / −16.1 RMS
      - Derrick −3.6 / −17.0
      - Gary −2.0 / −16.5
      - Daniel −3.4 / −17.0
      - Rob −2.7 / −17.5
      - Russell −4.1 / −19.0 (dBFS)
      - none red
    - The warning: with makeup at +12 dB, peak 1.258, and Gary's cell turns red with
      "— CLIPPING".
    - `setSetting('highPassHz', 450)`: both high-pass nodes read 450, and so do the slider and
      the JSON. "Copy settings" said "Copied."; Reset put both nodes back to 300.
    - A full-page screenshot was checked by eye (layout as designed).
  - **Final:** `npm run typecheck` exit 0; **`npm test` 929 of 929 (104 files)** = 915 + 14;
    `git status`: the bench files, `radio-fx.ts`, `radio-fx.test.ts`, this STATUS.
- [x] R.4 — In the game, behind `?radiofx=on|off` (default off) — done 2026-12-05 — verified:
  - **Unit tests, each red first:**
    - `params.test.ts`, 2 new ("is not a function" first):
      - `''` and `?radiofx=` → off; on, off, combined with `seed`
      - `ON`, `1`, `x` refused with `Bad radiofx "X": use on or off, e.g. ?radiofx=on.`
    - `radio-audio.test.ts`, 2 new; the 9 existing cases unedited and passing:
      - each chunk's node connects to `outputFor(clip)`'s node (identity), asked with the clip
      - without the option, to `ctx.destination`
      - The first version compared deeply and passed vacuously (`{}` equals `{}`). It was
        caught by the red run failing on the wrong assertion, and switched to `toBe`. Then it
        was red at the connection itself.
    - `radio-fx-sink.test.ts`, 6 (module missing first):
      - key-up before the inner `play`
      - on the inner `ended`: `keyDown(t, tail)`, then `ended`, in one call stack
      - keys up again for the next line
      - `stop` of the line on the air keys down with no tail and never ends it; it can play
        again after
      - `stop`/`release` of another clip doesn't key
      - releasing the line on the air keys down with no tail first
      - a second `play` while keyed throws
  - **`npm run typecheck` exit 0; `npm test` 939 of 939 (105 files)** = 929 + 10.
  - **Build:** `npm run build` ok. Neither `radiofx` nor the chain's `radio fx:` text appears
    in `dist/` (voice stays dev-only).
  - **Browser:**
    - Setup: the voice server from the main checkout (warm-up $0.0019). The worktree's Vite on
      **5173**.
    - `?airport=KJFK&radiofx=on`:
      - status "Voice on (terse interpreter, radio FX on)."
      - `atcRadioTrace` had 2 lines in 20 s: Daniel (ElevenLabs) "Ground, JetBlue
        twenty-five seventy-seven, on Foxtrot." and Derrick (Cartesia) "Ground, All Nippon
        fifty-three thirty-six heavy, taxiing on Alpha one."
      - both `cut: null`, so each keyed up and down and the next line keyed up again
      - no "failed" lines, no console errors or warnings
    - `?airport=KJFK&radiofx=off`: status "… radio FX off."; the same 2 lines; no failures, no
      console errors.
    - `?airport=KJFK&radiofx=bad`: the error page reads `Bad radiofx "bad": use on or off,
      e.g. ?radiofx=on.`, and no voice session log was written.
    - Spend per the session logs: $0.0104 a session, about **$0.023** in total with the
      warm-up.
    - Both servers stopped after (no listeners on 5173 or 8742). The main checkout's
      `git status` is unchanged.
- [x] R.3 — Q tunes on the bench: go or no-go — done 2026-12-05 — verified:
  - **Verdict, quoted:** "yeah it's a go, this is a great start and the engine will support
    what we need" (Q, 2026-12-05).
  - **The settings:** Q's "Copy settings" JSON, release 0.15 kept (Q: "commit it as is,
    release 0.15"), is now `RADIO_FX_DEFAULT` in `src/web/game/radio-fx.ts`.
    `JSON.stringify(RADIO_FX_DEFAULT, null, 2)` from the module **diffs byte-identical** with
    the pasted JSON.
  - The bench reloaded with them: the page's settings match the module, with trims on all six
    voices.
  - **No clipping:** all 24 clips played through the chain at these settings. Every peak was
    under 0 dBFS (dBFS, peak range, then RMS spread across voices):

    | Line | Peaks | RMS spread |
    |---|---|---|
    | 05 | −2.8 to −3.8 | 2.2 dB |
    | 06 | −2.6 to −3.3 | 2.2 dB |
    | 24 | −2.8 to −3.3 | 2.2 dB |
    | 31 | −2.8 to −3.5 | 2.1 dB |

    No console errors.
  - **Tests:** `npm run typecheck` exit 0; `npm test` 939 of 939. No test pinned the old
    values, and every new value is within its slider's range (`controls.test.ts`).
- [x] R.5 — Q plays both and picks the default — done 2026-12-05 — verified:
  - **Decision, quoted:** "good to go, let's make radio the default" (Q, 2026-12-05).
  - **Default:** `parseRadioFxParam` returns `on` for an absent or empty `?radiofx`; `off` is
    explicit.
    - The `params.test.ts` default case was changed first and was red (`radioFx: 'off'`
      received, `'on'` expected), then green: 6 of 6.
    - The `main.ts` comment was updated to match. No other "off by default" wording remains
      (grep).
  - **PRD:**
    - §6.2's "No radio effects. **[Q]**" now describes the light radio sound, "**[Q]**
      (revised 2026-12-05 from "no radio effects" …)", in the PRD's existing "revised" style.
    - The decisions row reads "Professional voices, real cadence, a light radio sound (revised
      2026-12-05 from no radio effects)".
    - The Phase 2 plan's historical non-goal is left as it was.
  - **`npm run typecheck` exit 0; `npm test` 939 of 939 (105 files); build ok,** with no
    `radiofx` in `dist/`.
  - **Merge check** (`git merge-tree --write-tree main radio-fx`; no checkout touched):
    - exit 0, no conflicts
    - main 0 ahead, radio-fx 5 ahead
    - the merge changes 21 files, all listed in Context or the approved deviations (`main.ts`)
    - nothing in `src/voice/`, `src/server/`, `src/sim/`
  - Committed as 9ab4e1d.

## In Progress

## Blocked

## Deviations & Decisions

- **Worktree setup (R.1):** the worktree had no `node_modules` (gitignored). `npm ci` from the
  lockfile installed it. Any fresh worktree of this branch needs the same.
- **Every voice gets a trim stage (R.1; PLAN R.1 acceptance (b) said an untrimmed voice gets
  none).**
  - An untrimmed voice gets a unity stage (0 dB, flat EQ).
  - Why: the bench (R.2) changes trims live. A voice whose input had been handed out as the bare
    bus couldn't be trimmed later without rerouting nodes the sink already connected.
  - Cost: two idle nodes per voice.
  - Approved in R.1's plan.
- **The post stage has a high-pass too (R.1; R.1's plan drew a post low-pass only).** Noise,
  click and tail join after the drive. Without a post high-pass, the white noise would carry
  rumble below the band. The voice also gets steeper band edges from the double filtering.
- **`tailMs: 0` means no tail** (a zero-length buffer would throw in the browser). `keyDown`
  with `tail: true` then starts nothing.
- **The curve tests weren't red first.** The graph uses `softClipCurve`, so it existed before its
  tests. The break-check above stands in for red.
- **The curve test asks for monotonic, not strictly increasing, at the ends.** At drive 10 the
  outer samples round to exactly ±1 in Float32 (252 of 1024 steps are flat, measured). Strict
  increase is asked only of the middle half. Q approved this after the first version failed on
  drive 10.
- **Provisional defaults:** `RADIO_FX_DEFAULT` holds textbook values (300 Hz–3 kHz, +4 dB at
  1.8 kHz, −30 dB at 12:1, drive 3, noise −40 dBFS, click −20 dB, a 120 ms tail at −24 dB).
  Makeup and output were rebalanced in R.2 (below). R.3 replaces them all.
- **Clips are served by Vite through `import.meta.glob`, not a folder picker (R.2; PLAN R.2 said
  picker).**
  - Vite 8.3.8's default `server.fs.allow` is the package root (the repo root), when there are
    no workspace markers (`searchForWorkspaceRoot` in `node_modules/vite/dist/node/chunks/node.js`).
    So `spikes/` is servable with no config, as the 200s showed.
  - Why: no picking a folder on every reload, and the bench can be checked from an automated
    browser.
  - When clips are missing, the page lists them in red and says where to get them.
  - Approved in R.2's plan.
- **Rob's and Russell's clip folders (R.2):** `tts-bench.ts` names a `--voice` run's folder by the
  lower-cased voice ID. Their four lines were copied in under `rob/` and `russell/` (the
  lower-cased name, as `clips.ts` expects). The full 15-line runs stay in the scratchpad only.
- **The bench keys down when a clip ends (`onended`), not ahead at `at + duration` (R.2; R.2's
  plan said ahead).** This is how R.4's wrapper will do it in the game. It also lets Stop key
  down at once without a tail.
- **The provisional chain clipped; defaults rebalanced (R.2, Q's call, "B + C").**
  - Bench measurement, Gary 06 through the chain with analysers tapped alongside each stage:

    | Case | Makeup out | Drive out | Post high-pass | Post low-pass | Final |
    |---|---|---|---|---|---|
    | Old defaults (makeup +12 dB, output −3 dB) | 2.668 | 1.000 | 2.333 | 2.513 | 1.779 |
    | Drive 0 | 2.668 | 1.000 | 1.925 | 2.114 | 1.497 |
    | Makeup 0 | 0.67 | 0.97 | 1.369 | 1.580 | 1.119 |

  - Causes:
    - (1) The post band overshoots the drive's output by ×1.4–2.5, even unclipped.
    - (2) A `WaveShaperNode` clamps input beyond ±1, so "drive 0" still hard-clips whatever is
      pushed past 1.
    - (3) The compressor's own automatic makeup (the Web Audio spec's) already brings its
      output to 0.67 despite 26 dB of reduction, before our makeup.
  - **B (in `radio-fx.ts`):** makeup +12 → 0 dB and output −3 → −6 dB. Comments now say the
    drive clamps beyond ±1 and the compressor has its own makeup. The `update` test's output
    value moved −6 → −9 dB, so it still proves a change now that −6 is the default.
  - **C (bench):** the meter, and a voice's "Last play" line, turn red with "clipping" at or
    above 0 dBFS. The drive slider reads "Drive (past ±1 hard-clips)".
  - Not done: a final limiter. Q weighed it. A compressor-limiter has the same built-in
    makeup, and a hard clamp only reproduces the clipping the speakers already do.
  - For R.3: with these defaults, line 06's RMS spread is ~3 dB across voices, and Russell is
    the quietest (−19.0 dBFS RMS against −16.1 for Sebastian). That's a candidate for a trim,
    which is Q's call.

- **R.4 before R.3 (Q, 2026-12-05: "R.4 while R.3 waits").** R.3 needs Q's ears. R.4 didn't
  depend on it.
- **`main.ts` edited (R.4; PLAN Context's list of files didn't include it).** `main.ts`'s dev
  block is where URL params are parsed and refused, as `?interp` is. About 6 lines parse
  `?radiofx`, show the error, and pass it to `startVoice`. Parsing in `voice-setup.ts` instead
  would have had no error path. Approved in R.4's plan.
- **No merge of main before R.4:** local main hadn't moved (`git rev-list --count
  radio-fx..main` = 0).
- **`withRadioFx` also keys down when the line on the air is released (R.4; PLAN listed only
  `stop`).** `release` stops a playing clip without `ended`, so without this the chain would
  stay keyed and the next line would throw.
- **The game must run on port 5173 to have voice.** The voice server allows browser origins on
  5173 only (`DEV_ORIGINS`, `src/server/server.ts:17`). A first try on 5199 was refused at the
  socket ("Voice off: … the voice server connection failed"). The URL also needs `?airport=`.
- **Lines ran 0.6–0.9 s longer with FX on than off. Theory, not verified: the TTS output
  differs from fetch to fetch.**
  - Same seed, voice and text: Daniel 5.40 s on vs 4.53 s off; Derrick 5.43 s vs 4.81 s.
  - Each session fetched the lines fresh (`replayed: false`). Phase 0 measured ~10% run-to-run
    variation for one line.
  - Against the chain stretching lines:
    - on the bench (R.2) the same audio ended at 9991 ms dry and 9986 ms wet, using the same
      `onended` the sink uses
    - the wrapper passes `ended` on in the same call stack (its unit test)
  - The server's logs don't record audio length, so this wasn't settled directly. Worth a
    look in R.5 if Q hears any lag.

- **No reverb in the chain; release kept at 0.15 s (R.3).**
  - Q asked whether reverb had been added, and would have halved the release if so. There is
    none: the chain has no delay or convolver node (grep).
  - Two things can sound reverb-like:
    - the 120 ms squelch tail at line ends
    - the compressor's 0.15 s release lifting the TTS audio's own decay between words
  - Halving the release would lift those tails sooner, likely more room, not less. That's
    reasoning, not measured.
  - Q kept 0.15.
- **Q's settings narrowed the band to 500 Hz–2 kHz and cut every voice** (−3 to −8 dB, between
  1.1 and 3.3 kHz). Five of those cuts are centred above the 2 kHz low-pass. Flagged to Q, who
  confirmed by ear ("it's a go").
- **Rob reads quietest** at these settings, 1–2 dB under the others' RMS on lines 05, 06 and
  31. Within Q's tuning; noted for R.5's listen.

- **Merge check by `git merge-tree`, not a scratch checkout (R.5; PLAN said `git merge
  --no-commit --no-ff` in a scratch checkout, then abort).** The result is the same (conflicts
  or not, and which files change), with no checkout to create, abort or clean up.
- **The default flipped without an in-game check of the absent-param case.** The parser test
  covers it, and `main.ts` passes the result straight to `startVoice`, which R.4 verified in
  the browser with an explicit `?radiofx=on`. Running it again would have spent keys to
  re-prove the same path.

## Next Up

- None: **PLAN.md is complete.** Merging `radio-fx` into main (a fast-forward today) is Q's
  call and outside this plan.
