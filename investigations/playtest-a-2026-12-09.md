# Playtest A (3A.9) — 2026-12-09

Build: HEAD 3deadb1 (3A.1–3A.8, 3A.10, 3B.1, 3D.1). KJFK, busy, mouse + typing + voice.

## Carry-ins to watch
- Soak zaps 12 → 15 with 3A.10.
- Releases on some check-ins, `REL` on strips (3B.1; not enforced until 3B.2).
- Warm start: `WARM_MAX_FILL` 0.5, `WARM_FULL_MISSES` 50 — does the opening feel right?
- Crossers obey (3D.1): a stale crossing clearance can now end in a collision.

## Notes (Q's words, in order)

| # | Time | Note | Bears on | Route (PLAN / BACKLOG / none) |
|---|------|------|----------|-------------------------------|
| 0 | early | "releases look good. the warm start makes it a lot more fun at the beginning. crossings are good." | 3B.1, 3A.10, 3D.1 | none (verdicts) |
| 1 | early | "the help text under the text entry is too hard, need to create a popup help menu" | 3A.6 / UI | BACKLOG (`?` help popup) |
| 2 | early | "the radio log is too hard to read. maybe we want to only show what's relevant to the selected aircraft if one is selected?" | 3A.7 | BACKLOG (log follows selection) |
| 3 | early | "we need to start getting 4L and 4R in the mix" | 3A.3 / data | PLAN 3A.14 |
| 4 | early | "odd spacing in voices" | voice | BACKLOG (pauses mid-line) |
| 5 | early | "clicking routes can still be super temperamental and frustrating, often end up deselecting the route, especially for returning to ramps" | 3A.2 | PLAN 3A.12 |
| 6 | early | "still seeing a predominance of arrivals exiting on the north side of 31R, i know we added support for telling tower which to prefer but i feel like we should just hard code the correct preferences" | tower / data | PLAN 3A.13 |

| 7 | ~31:17 elapsed (14:31), seed 123 | "my playtest is kind of dead because of the gates in T8" — screenshot `Screenshot 2026-12-09 at 8.25.15 AM.png` (repo root) | ramp / 3A.10? | PLAN 3A.11 |
| 8 | end | "issues with routing on the north side of 31R" — with log: `› "KLM ninety nine ninety three taxi ramp via Whiskey Charlie six right on Charlie Victor, Bravo. Kilo Golf." → KLM9993 taxi ramp via W C6 R:C V B KG` / `KLM9993 unable (taxi): taxiways W and C6 don't meet: C joins them (via W C C6)` | routing / data, #6 | BACKLOG (north side of 31R) |
| 9 | end | "more frustration trying to click-route to ramps" | 3A.2, same as #5 | PLAN 3A.12 |

**#7 outcome:** root cause found (`investigations/t8-entrance-jam.md`). Q: fix **A** (gate choice
protects arrivals cleared to or waiting at an entrance) **+ C** (ramp says so when an arrival's
entrance stops offering a gate), as a **new task**.

### Clarifications from Q
- **#1:** cramped, and it's a paragraph: hard to read at a glance. `?` opens the popup.
- **#4:** pauses mid-line, e.g. inside the callsign's numbers, or between taxiways in a readback.
- **#5:** Q thought they were clicking near a ramp area when the route got deselected.
- **#6:** I propose default exits; Q may suggest changes.

### #7 screenshot read (seed 123, 31:17, paused)
- T8 holds 7 visible arrivals: AAL1067, BAW9506, AAL7234, FIN256, IBE7397, FIN1879, BAW4638.
- BAW9506 (B789) is **"waiting for a gate at T8"**, sitting on the lane at ramp entrance NC.
  AAL7234 (B738) is behind it, "gate open", headed in via N A NC.
- No T8 departures in the strips (DEPARTURES (1) is ETD5125 at 31L).
- Not replayable: the voice log (`voice-logs/session-2026-12-09T12-55-28.940Z.jsonl`) has voice and
  typed lines only, not mouse routes or ramp/sim state.

### Read-only findings
- **#3:** KJFK has one configuration, `31s` (land and depart 31L + 31R), in `KJFK.overrides.json`.
  No 4L/4R configuration exists. Adding one means new data: exits, departure lines, hold shorts,
  tower positions and peak traffic for the 4s.
- **#6:** `decideLanding` (`src/sim/tower.ts` ~457) picks **uniformly at random** among the exits
  the arrival can make braking within the limits, unless the player's exit-priority list (P.19)
  names one. 31R's `arrivalExits` lists 13 exits on both sides, so no side is favored. A default
  preference would most likely live in the configuration data (per runway end, the same shape as the
  player's list), with the player's list overriding it.

## Verdicts

| Task | Verdict |
|------|---------|
| 3A.1 Drawn routes → terse commands | |
| 3A.2 Mouse drawing | |
| 3A.3 Traffic levels | |
| 3A.4 Setup screen | |
| 3A.5 End of session + report | |
| 3A.6 Strips + status bar | |
| 3A.7 Radio log toggle | |
| 3A.8 Tugs | |
| 3A.10 Warm start | |

## Session facts
- Duration:
- Traffic level:
- Input modes used:
- End report:
