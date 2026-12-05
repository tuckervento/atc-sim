# STATUS

_Last updated: 2026-12-05 (R.1 done)_

## Snapshot

1 of 5 tasks done: R.1.
- R.1, the chain (`src/web/game/radio-fx.ts`), is built and tested on a fake context. Nothing
  uses it yet, and nobody has heard it: its sound is unverified until R.2's bench and R.3's
  tuning.
- `npm test` 915 of 915 (101 files); `npm run typecheck` exit 0.
- Next: R.2, the bench. It needs Q's go before generating the Rob and Russell clips. R.4 can run
  in parallel.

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
      - the high-passes reach 400 Hz, compressor ratio 20, output −6 dB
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
- **Provisional defaults:** `RADIO_FX_DEFAULT` holds provisional textbook values
  (300 Hz–3 kHz, +4 dB at 1.8 kHz, −30 dB at 12:1, makeup +12 dB, drive 3, noise −40 dBFS,
  click −20 dB, a 120 ms tail at −24 dB, output −3 dB). Nobody has heard them. R.3 replaces them.

## Next Up

- R.2 — Listening bench, with all six voices' clips (needs Q's go before generating the Rob and
  Russell clips). R.4 is also eligible, in parallel.
