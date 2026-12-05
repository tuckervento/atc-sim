# PLAN: Radio FX — one frequency for every voice

_Drafted: 2026-12-05_

## Goal

Every line on the radio, Cartesia and ElevenLabs voices alike, plays through one lightweight
browser-side radio chain: band-limit, compression, light drive, noise while keyed, a key click
and a squelch tail. The voices should sound like one frequency instead of different rooms. Q
tunes the sound by ear on a listening bench, switches it in-game with `?radiofx=on|off`, and
picks the default after playing both. The work lives on branch `radio-fx` and merges into main
without touching the sim, the server, the voice roster or the Radio's timing.

## Context

- **Why:** Q, 2026-12-05: "the multiple providers sound like they're occupying different
  spaces". The PRD says "No radio effects. [Q]" (`docs/prd/ground-control-v1.md` §6.2 and the
  decisions table), and the Phase 2 plan has "Radio effects (never in v1)". Q is revisiting that
  decision here. The PRD is edited only in R.5, once Q has decided.
- **Where this runs:** worktree `../atc-sim-radio-fx` (sibling of the main checkout), branch
  `radio-fx`, cut from local `main` at 9312407. Local main is not the same commit as
  `origin/main`, so don't rebase onto origin. Playtest work (`docs/plans/playtest/`) carries on in
  the main checkout meanwhile. Before R.4, which edits files main also has, merge local main into
  `radio-fx` so any conflict shows up early. This is a preference, not a dependency.
- **Non-interference rule:** these are the only existing files this effort edits:
  `src/web/game/radio-audio.ts` (one optional option), `src/web/game/params.ts` (one new
  parser), `src/web/game/voice-setup.ts` (wiring), their tests, and the PRD in R.5. All other
  work goes in new files. Nothing in `src/voice/`, `src/server/` or `src/sim/` changes. That
  includes `src/voice/voices.ts`, which Phase 3's accents will edit.
- **The audio path today:**
  - `webAudioSink` (`src/web/game/radio-audio.ts`) turns each clip's PCM16 chunks (24 kHz mono)
    into buffers and connects each buffer source straight to `ctx.destination` (line ~154).
  - The `Radio` (`src/voice/radio.ts`) drives the sink only through `AudioSink`
    (`load`/`play`/`stop`/`release`) and plays one clip at a time.
  - `voice-setup.ts` builds the `AudioContext`, the sink and the Radio. Voice exists in the dev
    build only (`import.meta.env.DEV`), so the Pages build is unaffected.
- **The seams this plan uses:**
  - (1) A per-clip output on the sink, `SinkOptions.outputFor?(clip)`, defaulting to
    `ctx.destination`. It's per clip so each voice can get its own trim.
  - (2) A wrapper around `AudioSink` that keys the radio on `play` and unkeys it when the inner
    `ended` fires or on `stop`.
  - The wrapper calls the Radio's `ended` immediately. **Q decided (2026-12-05): the squelch tail
    plays over the gap and never holds the frequency**, so Radio timing, P.21's quiet windows and
    the release-to-readback latency numbers don't change.
- **Things that stay as they are:**
  - **Say-again replays:** the sink keeps dry chunks and processes them at playback, so a
    replayed line sounds the same as a fetched one. No change needed.
  - **The `atcTransmitSpeech` dev aid** sends synthesized controller audio straight to the
    transmitter, never through the sink (`voice-setup.ts` ~232–242), so it stays unprocessed.
- **Per-voice trims:** Q decided (2026-12-05) to allow an optional gain/EQ trim per voice, kept
  in the FX module and keyed by voice name, not in `voices.ts`. It's empty unless the bench shows
  a voice needs one.
- **Recorded clips:**
  - The main checkout has 24 kHz mono PCM16 WAVs at
    `/Users/tucker/code/atc-sim/spikes/voice-loop/samples/<provider>/<voice>/<line>-x<speed>.wav`
    for Sebastian, Derrick and Gary (Cartesia ×1.25) and Daniel (ElevenLabs ×0.9). Lines are 05,
    06, 24 and 31.
  - That folder is gitignored, so the worktree doesn't have it.
  - Rob and Russell (ElevenLabs ×1.0) have none. Q approved generating them (R.2).
- **API keys:**
  - Running the voice server or generating clips spends Q's API keys. Ask Q before any run.
  - Q decides player-facing defaults by playing both options behind a dev switch, so the switch
    stays off by default until R.5.
- **Latency:** Chrome's `DynamicsCompressorNode` adds a fixed ~6 ms lookahead. `onFirstSample`
  timestamps scheduling, not the compressor's output, so the measured readback latency is
  understated by about that much. That's acceptable; say so in STATUS instead of compensating.

## Non-Goals

- Processing the player's microphone, sidetone, or the `atcTransmitSpeech` path.
- Server-side or provider-side processing. No changes to `src/server/`, `src/voice/` or
  `src/sim/`.
- Changing Radio timing: no line's `ended` is delayed for a tail or click.
- Separate chains for tower and pilots, distance or signal-strength simulation, stepped-on or
  heterodyne effects, per-flight variation.
- Changing voices, speeds or providers.
- Voice (and so FX) on the Pages build.

## Tasks

- [ ] **R.1 — The radio FX chain**
  - Scope: new `src/web/game/radio-fx.ts` and `radio-fx.test.ts`.
    - A plain-data `RadioFxSettings` covering: band edges (high-pass and low-pass), a presence
      peak, compressor (threshold, ratio, attack, release, makeup), drive amount, noise-bed level,
      key-click level, squelch-tail length and level, output gain, and an optional per-voice trim
      map (gain dB plus a simple tilt or peak, keyed by voice name).
    - `RADIO_FX_DEFAULT`, with starting values from common radio-voice recipes (about
      300 Hz–3 kHz band, fast heavy compression, mild soft-clip drive), marked as provisional
      until R.3.
    - `createRadioFx(ctx, settings)` builds the graph and returns at least:
      - `inputFor(voiceName)`: the node a clip connects to, with that voice's trim when it has
        one
      - `keyUp(at)` / `keyDown(at, {tail})`: open and close the noise gate; click at key-up,
        squelch tail at key-down when `tail` is set
      - `update(settings)`: applies new values live, for the bench
    - Declare a narrow context interface of its own (the `create*` methods it uses), in the
      style of `AudioContextLike`, and add a type-fit line against a real `AudioContext` as
      `radio-audio.test.ts:7` does.
  - Depends on: none
  - Acceptance: `radio-fx.test.ts` passes on a fake context, checking:
    - (a) the graph runs from `inputFor(v)` to the destination, in the intended order
    - (b) a voice with a trim gets its own trim stage; a voice without one gets none
    - (c) `keyUp`/`keyDown` schedule the noise gate's gain changes at the times given, and start
      the click and tail sources at those times; no tail when `tail` is false
    - (d) the soft-clip curve is odd-symmetric, monotonic, bounded to [-1, 1], and identity
      (within 1e-3) at drive 0
    - (e) `update` changes the node parameters it should
    - Plus `npm run typecheck` and `npm test` green, and no existing file modified.
  - Context:
    - Avoid `WaveShaperNode.oversample = '4x'` unless the bench shows aliasing; it adds latency.
    - Noise can come from `Math.random` in the browser, but make the generator injectable so
      tests are deterministic.

- [ ] **R.2 — Listening bench, with all six voices' clips**
  - Scope:
    - (1) **Clips:**
      - Copy the main checkout's `spikes/voice-loop/samples/` into the worktree (gitignored
        there too).
      - Generate lines 05/06/24/31 for Rob and Russell at their `voices.ts` speeds into the same
        layout. `spikes/voice-loop/tts-bench.ts` is the likely tool: check its flags first.
      - If it can't do two voices without a full run, ask Q before writing anything new.
      - Get Q's go before the run (it spends the ElevenLabs key, a few cents).
    - (2) **A dev-only page,** `src/web/radio-bench.html` plus `src/web/radio-bench/` (Vite
      serves any HTML under `src/web` in dev; the build's only input is `index.html`).
      - It loads clips through a folder picker (`<input webkitdirectory>`), so `vite.config.ts`
        doesn't need `fs.allow` for `spikes/`.
      - A voice × line grid plays any clip dry or through `createRadioFx`.
      - "Same line, every voice" plays one line by all six back to back, dry or wet. This is the
        main comparison.
      - Each wet play keys up at its start and down at its end, as the game will, so the noise,
        click and tail are heard in context.
      - Sliders cover every `RadioFxSettings` field, including per-voice trims, applied live
        through `update`.
      - A "copy settings" button puts the current values on the clipboard as JSON.
  - Depends on: R.1
  - Acceptance:
    - (a) After `npm run build`, nothing in `dist/` mentions `radio-bench`
      (`grep -r radio-bench dist` is empty).
    - (b) `npm run typecheck` and `npm test` are green.
    - (c) The bench is checked in Chrome on the dev server, with no console errors:
      - all 24 clips load from the folder picker
      - a dry and a wet play each produce sound (an `AudioContext` analyser or the
        `currentTime` progressing past the clip's length is enough evidence)
      - a slider change reaches its node's value (read back in the console)

- [ ] **R.3 — Q tunes on the bench: go or no-go**
  - Scope:
    - Q opens `/radio-bench.html` on `npm run dev` in the worktree and tunes until the six voices
      sound like one radio, or decides the chain can't get there.
    - **Go:** commit Q's exported settings as `RADIO_FX_DEFAULT` in `radio-fx.ts`, and update the
      R.1 tests that pin default values.
    - **No-go:** record why, and stop. R.4 and R.5 don't start without a plan revision.
  - Depends on: R.2
  - Acceptance:
    - Q's verdict is quoted in STATUS with the date.
    - On go, `RADIO_FX_DEFAULT` equals the exported JSON (a test or a diff shown in STATUS), and
      `npm test` is green.
  - Context: Q tunes with the sliders instead of an agent editing values between listens. If a
    session doesn't converge, stop and ask Q what's still wrong rather than proposing round
    after round.

- [ ] **R.4 — In the game, behind `?radiofx=on|off` (default off)**
  - Scope:
    - `radio-audio.ts`: add `SinkOptions.outputFor?(clip): AudioNode`, defaulting to
      `ctx.destination`, used where each buffer source connects. That's the only change in this
      file.
    - New `src/web/game/radio-fx-sink.ts`: `withRadioFx(sink, fx)` returns an `AudioSink`:
      - `play` keys up, then plays; when the inner `ended` fires it keys down with the tail and
        calls `ended` in the same call stack, never deferred
      - `stop` keys down without a tail (a pause cut)
      - `load` and `release` pass through
      - it throws if `play` arrives while already keyed (the Radio plays one clip at a time)
    - `params.ts`: `parseRadioFxParam` for `?radiofx=on|off`. Absent or empty means off; bad
      values get a message like `parseInterpParam`'s.
    - `voice-setup.ts`: when on, build `createRadioFx(audio, RADIO_FX_DEFAULT)`, pass
      `outputFor: (clip) => fx.inputFor(clip.voice.name)`, and wrap the sink. The status line
      says whether radio FX is on.
  - Depends on: R.1
  - Acceptance:
    - Every existing `radio-audio.test.ts` case passes unedited.
    - A new case: `outputFor` receives each clip and its nodes connect there; without it they
      connect to `destination`.
    - `radio-fx-sink.test.ts` passes:
      - key-up before the inner play
      - key-down with tail, then `ended`, synchronously when the inner `ended` fires
      - `stop` keys down without a tail and never calls `ended`
      - a second `play` while keyed throws
    - `params.test.ts` covers on, off, absent and bad.
    - `npm run typecheck` and `npm test` are green. The soak is not needed because it never
      builds a Radio (playtest STATUS, P.21); say so in STATUS.
    - In the browser, with Q's go to start the voice server:
      - one session each with `?radiofx=on` and `?radiofx=off`
      - each gets a non-empty `window.atcRadioTrace` and no "failed" problem lines in the log
      - the status line names the FX state
  - Context:
    - Merge local main into `radio-fx` before starting (see Context).
    - With `?radiofx=off` the game must build no FX nodes at all. That keeps it identical to
      main, and it's what the absent-param case tests.

- [ ] **R.5 — Q plays both and picks the default**
  - Scope:
    - Q plays sessions with `?radiofx=on` and `?radiofx=off`.
    - Per Q's call, set the parser's absent-param default and update its `params.test.ts` case.
    - Update the PRD §6.2 "No radio effects" line and its decisions-table row to Q's new
      decision, with the date.
    - Don't edit the Phase 2 plan's historical non-goal.
  - Depends on: R.3, R.4
  - Acceptance:
    - Q's decision is quoted in STATUS.
    - The absent-param default matches it, and `params.test.ts` is green.
    - The PRD's two lines say what Q decided.
    - The branch merges into local main with no conflict outside the files listed in Context
      (shown with `git merge --no-commit --no-ff` in a scratch checkout, then aborted).

## Parallelizable Tracks

After R.1, the bench work (R.2 → R.3) and the game wiring (R.4) are independent. R.4 can run
while Q is still tuning, and picks up whatever `RADIO_FX_DEFAULT` holds. Only R.5 needs both.
