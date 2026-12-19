# What an animation frame costs at KJFK peak (review-fixes 1.6, 2026-12-19)

**Answer:** the map isn't the problem, and neither are the queries 1.6 set out to cache. The flight strips were: about
30 ms twice a second, at any speed and while paused, in a frame that has 16.7 ms. They now take 1 to 6 ms. `drawMap` is
1.1 ms at the median, so 1.7 (draw the airport once per view, only if it's over 6 ms) isn't needed.

## How it was measured

`frame-times.vite.mjs` serves the real app with a timer round each function below and round every whole animation frame.
Its header says how to run it. KJFK, 31s, peak, seed 1; no commands for the first 15 game minutes, so it starts at tick
11019 with 43 aircraft, 18 of them on ground's frequency; one departure selected; a 1200 × 667 px map at 2× density;
60 s each at 1× and 8×, then 5 s paused. An Apple laptop, in Chrome.

**The times depend on the laptop's power state.** At 20% battery the page dropped to 30 frames a second, for old code and
new (most likely Chrome's Energy Saver; not confirmed). So old and new are compared only within that state, below. The
old code was also measured before the drop, at 60 frames a second.

**The processor's speed moves the medians too.** The old code's bursts keep it clocked up, so everything else reads
faster: adding a 40 ms burst twice a second to the new page took `drawMap` from 2.9–3.0 ms to 1.6, both times it was
tried. So don't read the new code's higher `drawMap` as a cost of the change; the strips and the worst frames are what
to compare.

## Before and after, both at 30 frames a second

Milliseconds a frame, median / 95th percentile / worst.

| | 1×, before | 1×, after | 8×, before | 8×, after |
|---|---|---|---|---|
| Whole frame | 2.4 / 38.2 / 69.1 | 3.2 / 7.6 / 11.4 | 4.0 / 43.2 / 488.7 | 4.4 / 8.7 / 84.9 |
| Strips (1 frame in 16) | 0 / 36.0 / 65.8 | 0 / 2.4 / 5.7 | 0 / 37.5 / 482.2 | 0 / 2.2 / 4.2 |
| `drawMap` | 1.8 / 3.2 / 3.5 | 2.9 / 3.4 / 4.6 | 1.5 / 2.2 / 3.2 | 1.8 / 2.2 / 17.6 |
| Sim (`advance`) | 0.02 / 1.5 / 6.3 | 0.03 / 1.6 / 6.6 | 2.0 / 5.7 / 131.3 | 2.2 / 6.2 / 83.4 |
| Longest gap between frames | 66.7 | 34.3 | 466.7 | 66.7 |

Paused for 5 s: `drawMap` ran 149 times before and 0 after; the status bar 149 and 0; the worst frame 50.6 ms and 7.1.

## Before, at 60 frames a second

| | 1× | 8× |
|---|---|---|
| Whole frame | 1.4 / 3.0 / 32.3 | 1.8 / 4.4 / 378.0 |
| `drawMap` | 1.1 / 1.5 / 3.3 | 1.0 / 1.4 / 4.0 |
| The three queries together, median | 0.05 | 0.04 |
| Status bar, with its DOM writes | 0.06 / 0.13 / 0.5 | 0.05 / 0.10 / 1.6 |

In a second recording of the old code with the strips timed apart, they were 29.4 ms at worst at 1× and 372.6 at 8×,
the whole of those worst frames. The new code wasn't recorded at 60 frames a second. Its worst frame at 1× was 11.4 ms
in the slower state, inside a 16.7 ms frame.

## What the strips were doing

To say "gate open" or "no gate free", each arrival's strip listed every gate at every entrance to its terminal
(`entrancesFor`): 27 of the 29 ms. The sim already had a check that stops at the first gate it finds, for the same
question (`cantGo`'s). It's now `gateOpenFor`, and the strips ask it.

- **Same answer:** 1,429 of 1,429 arrivals asked over 8 game minutes of seed 1, and a test at every KJFK terminal.
- **Its cost alone,** for all arrivals, 23 game minutes from a cold start, seeds 1–3: 0.2–0.3 ms at the median, 0.6 at
  the 95th percentile; 1 of 8,400 over 16 ms (44.9, seed 3).

## Left

- **The worst frame at 8× is now the sim's** (83 ms): BACKLOG, "Freezes when ramp chooses gates", most likely; that tick
  wasn't looked into.
- **A selected arrival wasn't measured.** Its gate highlights and card still list every gate, once a second, as they show
  them. By the figures above that's roughly 3 ms a list and two or three lists: an estimate.
- **The GPU's work isn't in these times.** It would show in the gap between frames, which held steady.
- **Redrawing after the browser loses the canvas** (`contextrestored`, `map-view.ts`) hasn't been seen to work: there was
  no way to cause it here.
