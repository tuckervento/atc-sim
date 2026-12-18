# Phase 1 manual test: one departure and one arrival at KJFK

PLAN 1.13's acceptance: Q completes this in Chrome, **using only typed commands and the crossing key** (T then; R since 3A.8),
and the counters show **1 departure and 1 arrival**. Q's result goes in STATUS.

- **Takes:** the session opens at 3:38 on the sim clock (see "Before you start") and the test ends at about 12:30, so about 9 minutes of sim time; about 2–3 real minutes at 4×, plus pauses.
- **Its scripted twin:** `src/web/game/manual-test.test.ts` does exactly the steps below, on the
  same seed, through the same session calls the app makes (Enter in the console, R on a selected
  aircraft), reacting only to the log lines below. `npm test` runs it. If you change this doc,
  change the twin to match, and the other way round.

## What you'll do

| Aircraft | | Route |
|---|---|---|
| **WJA3571**, WestJet 737-800, departure | T4 gate → pushback → checks in on **G** | `taxi 31L via G`, crossing **4L** at G, to the **31L** hold at Z, then tower |
| **JBU7953**, JetBlue A321, arrival | lands **31R**, exits onto **W** (you list W for tower in step 1), heading away from the terminals | `taxi ramp T5 via C6 L:C R:W L:B R:DA L:A R:F`: back round by C6 and C, crossing **31R** at W to the T5 side, in at entrance **F**, then ramp to its gate |

**The other traffic: leave it alone.** The airport is busy, and since Phase 3's 3A.10 it starts
busy: about 26 aircraft are already parked at gates at 0:00, partway through their turnarounds, so
departures come from the start, and `… turned around …` and `… towed … to a hangar` lines appear.
In the scripted run (moderate traffic, the game's default), six others called in by the time
JBU7953 parked (JBU6330, SAS812, ANA9089, JBU5194, JAL1948, EIN7466). Other departures check in and
other arrivals call clear of the runway; they wait where they called, out of these two aircraft's
way, and their lines in the log can be ignored. Directing them too is fine, but it's not part of
the test. (JBU6330, a T5 departure, checks in on D and waits there. JBU7953 goes in at F, as in the
scripted run; 3A.3 found that by entrance A4 ramp's way to its gate was behind JBU6330. Not
re-checked in 3A.10.)

The 31R crossing needs tower's approval first (the R key), then your `cross` instruction; 31R is
landing traffic, so tower may hold you (see "If tower holds the crossing"). 4L/22R isn't in use on
the 31s, so that crossing is yours alone: WJA3571 still stops at the hold line, but your `cross` is
all it needs (since crossings 3, 2026-12-18).

## Before you start

1. In the repo: `npm run dev`. It prints a local URL, `http://localhost:5173/`.
2. Open this in Chrome: **`http://localhost:5173/?airport=KJFK&seed=5&errors=off`**. The seed must be 5: it
   picks the traffic. `errors=off`: no pilot mistakes, which would change the steps, and so no ATIS.
3. The session opens at the first call to ground, not at 0:00 (since P.8). At seed 5 that is
   `JBU6330 taxiing on D`, a departure checking in, at **3:38** on the clock, and it's the last
   line in the log. The status bar shows the clock at `3:38` and the counts at 0.
4. Click **4×**. Use 4× while waiting; the steps below say when something needs you. (The 0:00
   to 3:38 before the opening call is skipped: the sim has already run it.)

**Keys and the console:**
- The console is the text box at the bottom right. Type a command, press **Enter**. A typing
  mistake shows an error under the box and keeps your text; fix it and press Enter again.
- **Click an aircraft** on the map to select it: it's highlighted, and its callsign is put in the
  console for you. Its label (callsign and type) is clickable too, which is easier at the full-airport
  view; the mouse wheel zooms in.
- **R** asks tower for the selected aircraft's next runway crossing (it was T until 3A.8; T now
  calls a tug). **P** pauses and resumes.
  These keys only work when the cursor is **not** in the console: click the map first, or press
  **Esc**. After you press Enter on a command the cursor is still in the console, so it's **Esc,
  then P** to resume.
- **Pause (P) whenever you need time.** Commands you type while paused apply at once. Tower
  answers a crossing request after a few seconds of sim time, so resume after pressing R.

## The steps

Times are the sim clock (m:ss) at the top of the side panel, from the scripted run; yours will be
within a few seconds, and later if you pause. Each step starts with a line in the log. Each
aircraft's steps come in order, but the two aircraft's interleave: steps 5 and 6 come within a few
seconds, either way round (together in the scripted run). Do each as its line comes.

| # | ~Time | You see in the log | You do | Then you see |
|---|---|---|---|---|
| 1 | 4:19 | `JBU6330 taxiing on DA` (the session's opening call; ignore it). On the map: WJA3571 appeared at T4 gate A12 at 0:34, pushed back from 1:56 and is taxiing out along the ramp lanes. JBU7953 appeared on final for 31R at 2:36 and lands at 4:53. | Type `tower exits 31R W`, then click **4×**, and wait. Tower would otherwise send JBU7953 off on the terminal side (its default since 3A.13), and this test wants its crossing. | `Tower exits 31R: W` |
| 2 | 4:25 | `WJA3571 taxiing on G` | Type `WJA3571 taxi 31L via G` | Your line echoed (`› WJA3571 taxi …`). WJA3571 taxis out along G. |
| 3 | 5:02 | `WJA3571 holding short of 4L at G` | Type `WJA3571 cross 4L`. No R: 4L/22R isn't in use, so it's not tower's. | WJA3571 crosses 4L and taxis on toward 31L. |
| 4 | 5:53 | `JBU7953 clear of 31R at W` | Type `JBU7953 taxi ramp T5 via C6 L:C R:W L:B R:DA L:A R:F` | JBU7953 turns back by C6. |
| 5 | 7:51 | `WJA3571 holding short of 31L at Z` | Type `WJA3571 monitor tower` | Tower lines it up on 31L and clears it. |
| 6 | 7:51 | `JBU7953 holding short of 31R at W` | Click JBU7953 on the map (Esc first if the cursor is in the console), press **R** | `TWR: JBU7953 cross 31R at W approved` |
| 7 | 7:55 | `TWR: JBU7953 cross 31R at W approved` | **Press P to pause**, type `JBU7953 cross 31R`, Enter, then **Esc, P** to resume. Do it within a minute of sim time (15 s of real time at 4×), or tower withdraws the approval. | JBU7953 crosses 31R at W. |
| 8 | 9:13 | `WJA3571 took off 31L` | Nothing. | **Departures: 1.** |
| 9 | 11:07 | `JBU7953 at the T5 ramp entrance F` | Type `JBU7953 monitor ramp` | Ramp takes it a moment later and taxis it in. |
| 10 | 11:48 | `JBU7953 arrived at T5 gate 512` (the gate may differ) | Nothing. | **Arrivals: 1.** |

**Done:** the counters show Departures 1, Arrivals 1, Total 2. Note the clock, and anything that
surprised you.

## If something goes differently

- **If tower holds the crossing:** instead of "approved" you see `TWR: JBU7953 hold short of 31R,
  traffic on final; will call back` (or another reason). Don't cross. Wait at 4×: when it's clear,
  tower calls back, `TWR callback: JBU7953 cross 31R at W approved`. Then pause and type
  `JBU7953 cross 31R` as in step 7.
- **If tower cancels the approval** (`TWR: … crossing 31R cancelled: …`): it wasn't used in time,
  or landing traffic came. Don't cross; select the aircraft and press R again.
- **If the pilot says unable:** the line is `JBU7953 unable (taxi): <why>`. Nothing changed: check
  the command against the table (a typo that's still a valid name, like `V` for `W`, gives this)
  and type it again. `… which way on X at Y/Z? Give the turn, L:X or R:X` means add the turn to that
  taxiway in the route.
- **If a typed command shows a red error** under the console: it didn't parse; nothing was sent.
  Fix the highlighted word and press Enter.
- **If R seems to do nothing:** the cursor is probably in the console (the R went into the text).
  Press Esc, click the aircraft, press R.
- **If `… is on tower's frequency` or `… ramp's frequency, not yours`:** the aircraft isn't yours
  yet (or any more). Wait for its call in the log.
- **If a red "Session over" banner appears** over the map: a collision or gridlock ended the
  session. It names the aircraft, where, and whose they were. The map keeps running but the
  counters stop. Note it, and screenshot it; that's a bug report, not a fail of yours, if you
  followed the steps.

## For the record

- Seed 5, scripted run (re-derived 2026-12-18 for crossings 3: a runway the configuration doesn't use is
  ground's to cross): WJA3571's 4L crossing at G no longer asks tower, so the old steps 3 and 4 (R, then
  `cross 4L` on the approval) are one step, and the rest are numbered one lower (the notes below keep
  their own numbers). WJA3571 is about 3 s earlier from there: at 31L's hold at Z at 7:51, the same
  second JBU7953 holds short of 31R at W; off at 9:13. JBU7953's times are unchanged. No unauthorized
  crossings; the session still running.
- Seed 5, scripted run (re-derived 2026-12-12 for Phase 3's 3A.18 on 3A.19: arrivals to terminals by
  size, shorter turnarounds, the warm start by size): WJA3571 pushes back at 1:56 (was 1:15), so its
  steps are about 42 s later (departure at 9:16); it now reaches 31L at Z 4 s after JBU7953 holds
  short of 31R at W, so steps 6 and 7 can come either way round (Q: each aircraft's steps in order,
  the two interleaved; the scripted twin matches them so). The opening call is `JBU6330 taxiing on
  DA` at 4:19. JBU7953 is at the T5 entrance at 11:07 and at gate 512 at 11:48. No unauthorized
  crossings; the session still running. With 3C.1 (ATIS), check-ins carry the current letter
  (information E at the start); the times are unchanged. Since 3C.2 (2026-12-16) the test runs with
  pilots' mistakes off, so with no ATIS: no letter in the check-ins, the times unchanged.
- Seed 5, scripted run (re-derived 2026-12-09 for Phase 3's 3A.13: tower's default exit order
  sends 31R arrivals off on the terminal side): step 1 now lists W for tower (`tower exits 31R W`).
  JBU7953 used to leave 31R at the unnamed exit onto W (U1787), so its line had no exit; it now
  leaves at W itself, 140 m on, and says `clear of 31R at W`. Its steps are 15 s later (arrival
  scored at 12:29); WJA3571's are unchanged (departure at 8:34). No unauthorized crossings; the
  session still running.
- Seed 5, scripted run (re-derived 2026-12-07 for Phase 3's 3A.10: warm start, best-fit gates, the
  merge fix): departure scored at 8:34, arrival at 12:14; no unauthorized crossings; the session
  still running. The same two flights; WJA3571 now checks in first (3:43, was 6:17), and JBU7953
  leaves 31R onto W rather than D, so its route starts back round by C6 and C.
- Seed 5, scripted run (re-derived 2026-12-06 for Phase 3's 3A.3, moderate traffic): departure
  scored at 10:58, arrival at 11:11; no unauthorized crossings; the session still running.
- The arrival changed in 3A.3: arrivals now go to terminals by their gates, so seed 5's arrival on
  31R at D is JBU7953 for T5, where it was ANA7953 for T7 (same number, same landing at 4:53). The
  departure, WJA3571, is unchanged.
- Before 3A.3, in Chrome (2026-11-16, the agent, at 4× with slower reactions): the same steps with
  ANA7953 to T7 via W, each later by the agent's delays (ANA7953 at its gate 11:44, WJA3571 off
  15:02); the counters at 1, 1 and 2. End state: `docs/screenshots/kjfk-manual-test.png`.
- The arrival's route crosses the runway it landed on: tower sent it off 31R on the far side
  from the terminals (onto D before 3A.10, onto W since), so it crosses back at W. Since 3A.13
  tower's default is the terminal side, so step 1 lists W to keep the crossing. (1.13, before 3A.3: in 12 seeds tried, no
  arrival's direct route to its terminal crossed 31L or 4L/22R; every departure's route to 31L
  crosses 4L/22R.)
