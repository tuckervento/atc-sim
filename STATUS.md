# STATUS

_Last updated: 2026-11-22 (1.14 done: the soak gates on sim faults at 0.75; PLAN.md complete)_

## Snapshot

**23 of 23 tasks done: PLAN.md is complete** (all of Phase 0, 0.1–0.6; all of Phase 1, 1.1–1.14 with 1.13b, 1.13c and 1.14a). **The soak gate** (1.14): KJFK at 0.75 of the peak, 10 seeds × 180 min, 0 sim faults. **LGA imports as a format check** (1.6), and **the map renders any airport** (1.7, Q checked it against the FAA diagram). **The simulated tower** (1.10), **the reworked ramp** (1.11, with granular locks) and **the rule checks and score** (1.12) run. **The browser app (1.13) plays KJFK live with typed commands**: Q's manual run ended at Departures 5, Arrivals 3. **The 31s carry the FAA peak** (1.14a): 52–54 takeoffs and 39–40 landings an hour, with both lines full in the generated mix, 15 arrivals an hour on 31L and 25 on 31R.

**Phase 0's picks (Q signed off 2026-11-14):**
- speech-to-text: Deepgram Nova-3
- interpreter: gpt-6-luna with prompt context and strict JSON
- voices: Cartesia, about two thirds of flights, and ElevenLabs for the rest

**Live loop:** 2.2 s median end to end. The PRD's v1 target is now ≤ 2.0 s, with 1.0 s long-term.

Next: nothing in PLAN.md, whose tasks end with Phase 1. A Phase 2 plan is drafted elsewhere (`docs/plans/phase2/PLAN.md`, untracked, not this session's), and `atc-sim-phase2` is a worktree on branch `phase2`. Choosing what's next is Q's call. Open from 1.13b: two T7 stands can't take a B777-300ER until their data is fixed by hand (Deviations, 2026-11-16, "1.13b").

## Completed

- [x] 1.14 — Scoring-path and soak tests — done 2026-11-22 (me, inline on main; the last cycle's commits are below, and the whole history of the task follows). **Acceptance as Q decided it** (Deviations, "1.14: the soak's gate"): `npm run test:soak` is 10 seeds of KJFK at 0.75 of the peak for 180 min, stuck aircraft and ground-only gridlocks zapped, failing on sim faults only. Verified by me:
  - **`npm run test:soak`: 10 of 10 pass, exit 0, 535 s wall** (534 s by vitest's count).
  - **The same runs through `soak-sweep`** (seeds 1–10 at 0.75), as the soak lines didn't show yet: identical to the last sweep, seed for seed. That's minutes, counts, runways, failures, and the zaps with their ticks. 15 zaps in 7 seeds, 2 of them gridlocks; 0 jammed; no failure.
  - **Every zap is classified as the bot's or capacity** (`investigations/1.14-zap-sweep.md`; seed 9's wedge merge is the player's, Q).
  - **Tests, each red first:** `simFaults` (`soak.test.ts`, 4: a full run with zaps passes; a failure, a jammed bound and a short run each fail) and `scaledRates` (`traffic.test.ts`).
  - `npm run typecheck` exit 0; `npm test` **579 of 579**. No existing test edited.
  - The scoring path (`scoring-path.test.ts`) is in `npm test`, as PLAN asks. "Ramp and tower never jam themselves" is the gate's `jammed` check.
  - **The soak lines show** (Q's yes): vitest 5 drops a passing test's console output (`silent` defaults to `"passed-only"`, read in vitest's code), so `vitest.soak.config.ts` sets `silent: false`. Checked on seeds 10 and 9, run alone. Seed 9's line ends `zaps 4 [CPA6089 62.9 min: unmoved] [CPA3330 82.2 min: unmoved] [ANA1219 104.0 min: gridlock with ANA8686] [AAL6409 177.4 min: gridlock with UAE5922], jammed 0; failure none`.
  - **History of the task, in order of the last update:**
      - **Handoff:**
        - **State:** the 0.75 sweep at 38e1378 has 6 failures in 10 seeds, all stuck aircraft, with 0 collisions and 0 gridlocks. Seeds 1, 2, 3 and 10 are clean.
        - **Classes** (`investigations/1.14-seeds-5-6-7.md`, its last section corrects the diagnosis):
          - seed 9 had a ramp fault, **fixed 2026-11-22 (8569214)**: ramp offered gates whose way in an arrival still taxiing in (CPA5278, B77W to g1011515853) shut when it parked. What's left is the bot's, as seed 5 is: NC has no gate for CPA6089 once CPA5278 is committed, and it's still sent there (Deviations, "1.14 seed 9").
          - seeds 4, 5, 6, 7 and 8 are the bot's.
        - **Q's rule for classifying (2026-11-21):** a hazard a player scanning the moving traffic could see coming is the player's (the bot's in the soak). A path display for that is in BACKLOG.md.
        - **Scratch probes** (not committed) are in the session scratchpad's worktree, `wt-f3`. Rebuild them from the investigation if they're gone; they're short.
      - **Classified (2026-11-22, `investigations/1.14-zap-sweep.md`, "The three newest cases"; no code changed):**
        - seed 7 FIN7089 and CPA7900: capacity plus the bot's holding (one aircraft an area; South unreachable from PA under the flows);
        - seed 9's AAL6409/UAE5922 gridlock: two B77Ws merging V into B at B/V, a 13.7° wedge, never touching. **The player's (the bot's): confirmed by Q, 2026-11-22**, as for the wedge before (the joining case as well as the leaving one).
        - The probe, with gridlock zaps, reproduces every zap tick.
      - **Verified by me (the bot waits; ground gridlocks zapped; the cycle before, Q 2026-11-22):**
        - **Tests, each red first:**
          - `bot.test.ts`: no gate and every holding area taken. Before the change: `bot: no gate and no free holding area for arrival DAL3 at tick 1032 …`. After: it waits, ground's.
          - `harness.test.ts`: a gridlock zap is recorded with its `cause` and `with`. Last cycle's zap test gained the two fields.
          - `run.test.ts`, `gridlockToZap` on rules.test.ts's TEST head-on: null until the jam's last tick, then DAL4 with JBU11, and the session runs on. A jam with a tower member (set by hand) gives null.
        - `npm run typecheck` exit 0; `npm test` **574 of 574**.
        - **The 0.75 zap sweep: all 10 seeds run 180 min. 15 zaps in 7 seeds; 2 of them break gridlocks.**
          - Seeds 1–6, 8 and 10 are identical to the last sweep (minutes, counts, runways, zaps and their ticks).
          - Seed 7: QTR1569 is a stuck zap at t96651 (unmoved since t90645, where the bot used to throw). Then new: FIN7089 (163.0 min, unmoved, ground/idle) and CPA7900 (170.6, clear-of-runway to gate, ground/arrived).
          - Seed 9: ANA1219 is zapped at t62398, the tick before the old gridlock ("gridlock with ANA8686"). Then new: AAL6409 (177.4, gridlock with UAE5922).
          - The three new cases come after zaps and aren't classified.
      - **Classified (2026-11-22, `investigations/1.14-zap-sweep.md`; no code changed):** the zap sweep's 6 new cases. **No sim fault.**
        - Capacity plus the bot's holding: seed 4 ANA2110, seed 6 AFR6990, seed 7's throw on QTR1569 (both pads taken).
        - The bot's late "no gate", seed 5's class: seed 6 FIN4231, seed 9 CPA3330.
        - The bot's opposing-use check: seed 9's gridlock (ANA1219/ANA8686 head-on at J/Z).
        - Only AFR6990 touches a zap: it held at Zulu, which THY4395's zap had freed. Its class doesn't depend on it.
        - The probe (scratch) reproduces every zap tick and both endings.
      - **Verified by me (the zap, 2b, the cycle before):**
        - **Tests, each red first:** `bot.test.ts` (an arrival removed on its way to KG: `bot: arrival DAL3 to rhKG: gone or no such entrance` without `forget`, green with it); `harness.test.ts` (two zaps, not lost, `after` 0 and 1: `harness.zapped is not a function` before). New `remove-aircraft.test.ts`, 3 tests:
          - KJFK soak traffic at 0.75, seed 1: the first aircraft in 9 phases removed. Nothing is left behind, and the sim and bot play on.
          - `called` at KG (two A320s, 150 ticks apart) and waiting with no gate (a B77W at T8's S, PRK1 on its one B77W gate): nothing left behind.
          - It found two gaps, each fixed by one line (Q's go-ahead): an exit guard (`dropAircraft`) and `ramp.waiting` (`rampDrop`). Both rebuilt themselves next tick before anything in the sim read them.
        - `npm run typecheck` exit 0; `npm test` **570 of 570** (65.9 s). No existing test edited.
        - **No-op check:** `soak-sweep --loads 0.75 --seeds 1-10 --no-zap` gives the same 6 failures, aircraft and ticks as 8569214's sweep. Seeds 1, 2, 3 and 10 are identical with zapping on (minutes, counts, takeoffs and landings by runway), 0 zaps.
        - **The zap sweep** (`--loads 0.75 --seeds 1-10`; 11 zaps in 6 seeds; not diagnosed):
          - seed 4: 180 min. AMX1950 (29.0 min, unmoved, ground/idle); ANA2110 (142.9, clear-of-runway to gate, ground/taxiing).
          - seed 5: 180 min. FIN971 (168.9, unmoved, ground/arrived).
          - seed 6: 180 min. THY4395 (101.5, clear-of-runway to gate, ground/arrived); AFR6990 (148.3, the same bound, ground/taxiing); FIN4231 (161.3, unmoved, ground/arrived).
          - seed 7: **ends at 151.1 min, the bot throwing** ("no gate and no free holding area for arrival QTR1569 … in its exit's way out"), after AMX6926 (127.3, unmoved, ground/idle).
          - seed 8: 180 min. ANA9199 (157.9, clear-of-runway to gate, ground/holding-short).
          - seed 9: **ends at 104.0 min, a ground gridlock** (t62399), after CPA6089 (62.9, unmoved, ground/arrived) and CPA3330 (82.2, unmoved, ground/arrived).
          - The first zap in each seed is the old failure. The rest, and seeds 7's and 9's endings, come after a zap: new cases, to read with that in mind.
      - **Verified by me (seed 9, the cycle before; the fix by a subagent in its own worktree, merged by fast-forward):**
        - The new test (`ramp.test.ts`, gatesFor, KJFK: a B77W in `taxi-in` to g1011515853 from NC, a second B77W at NC) fails on the old code (`expected [ 'g1011515868', 'g974788091' ] to not include 'g1011515868'`) and passes after. Its red comes from those two gates, not seed 9's five; it's the same mechanism, and the old code gives the second arrival a gate and takes it back 2 ticks after the first parks.
        - `npm run typecheck` exit 0 (re-run by me); `ramp.test.ts` 33 of 33 (by me); `npm test` **565 of 565** (the subagent). No existing test edited.
        - **Probe at seed 9** (subagent, scratch): with the fix, at t31731 `acceptableGates` gives CPA6089 no gate at NC; all five (…854–…860) fail on CPA5278's parked footprint, `parkedInTheWay` null for each. A finished taxi-in holds only its stop point (lo 17, hi 18, zero length), so the old check and the new one flag the same segments.
        - **The 0.75 sweep** (subagent): 6 failures, the same aircraft and ticks as before (4 AMX1950, 5 FIN971, 6 THY4395, 7 AMX6926, 8 ANA9199, 9 CPA6089); 1, 2, 3, 10 clean. Seed 9 is the same wait by another path: no gate offered, not one given and taken back.
      - **Before that, seeds 5–7 classified (2026-11-21, `investigations/1.14-seeds-5-6-7.md`; no code changed): all the player's (the bot's)**, seed 5 by Q's decision (Deviations, "1.14 seed 5"). Before that, **seed 1's U/A collision fixed (2026-11-21): a yielder waits clear of the mover's lane in, not only short of the node** (Deviations, "1.14 U/A"; `investigations/1.14-seed1-ua-collision.md`). Before that, F3 (no departure at a gate whose way out an arrival parked next door blocks; Deviations, "1.14 F3"). Before that, the 0.75 failures were diagnosed (`investigations/1.14-remaining-0.75.md`), and F2 was done and committed: taxiing traffic gives way to an aircraft pushing back (Deviations, "1.14 F2: taxiing traffic gives way to a pushback"). The cycle before it removed the wedge clearance and the exit hold, added the exit cue and dropped MB (committed, 3c6b872).
      - **Verified by me (U/A, this cycle):**
        - The new test (`traffic-converging.test.ts`, the KJFK U/A wedge: A320 149.7 m out at 10 m/s, B77W 130 m out at 9.6 m/s) fails on HEAD (`tick 121: JBU1 and CPA1 overlap`) and passes after. The file's 5 TEST C/A tests, which pin yield points exactly, pass unedited.
        - `npm run typecheck` exit 0; `npm test` **564 of 564** (64.7 s; 67 s before). No existing test edited.
        - **Tower capacity unchanged**, identical to HEAD's behaviour: the 31s peak 53/51/48 takeoffs (31L 31/30/29, 31R 22/21/19), 39/40/40 landings, 0 go-arounds; 31L alone 35/36/35.
        - **The 0.75 sweep** (seeds 1–10): **0 collisions; seed 1 runs 180 min clean** (it ended at 31.9 min on the U/A collision). 6 failures, all stuck, none a collision or gridlock. Seeds 4, 6, 7, 8 and 9 are identical (same aircraft, same ticks). **Seed 5 is new:** FIN971 at an entrance (`ground/arrived`) at 168.9 min; it was clean before. Not diagnosed; it looks like the bot's "no gate" (F4). Wall times are unchanged on comparable seeds (e.g. seed 7 380 s against 358, seed 10 200 against 207).
        - **Not run:** the wide KJFK sweep and the 2 h TEST runs. Earlier cycles ran them as scratch drivers, which aren't in the repo. The suite's tower-safety, ramp-safety and scoring path, and the soak sweep, stand in.
      - **Verified by me (F3, the cycle before):**
        - The three new tests (`ramp.test.ts` placement and spawn streams, `ramp-turnaround.test.ts` wait) each fail on HEAD's `ramp.ts` and pass with the change.
        - `npm run typecheck` exit 0; `npm test` **563 of 563** (67 s).
        - **F3's own measure** (a scratch probe, not committed; 0.75, seeds 1–10, 180 min without the harness's bounds): departures ready ≥ 10 min whose plan a parked arrival blocks: **0** (before: 7, in seeds 1 and 7 alone, each blocked by an arrival parked next door before it was placed). Seed 9 has two departures ready ≥ 10 min with nothing parked in their way (SWR9335 g632238191, TAP8848 g632238190): another wait, not diagnosed.
        - **The 0.75 sweep** (`npm run soak-sweep -- --loads 0.75 --seeds 1-10`): **6 failures (8 before)**; seeds 2, 3, 5, 10 clean. Paths change with the gates, so the drop isn't F3's measure:
          - seed 1: **a ground collision at U/A, 31.9 min** (JBU791 A320 / CPA6634 B77W, both taxiing, origin player). New, not diagnosed. Where seed 3 gridlocked before; Q's wedge decision has the pair "gridlock … never touching", so a collision there is probably a pilot-rule fault (theory);
          - seeds 4, 8, 9: the same cases as the diagnosis (AMX1950; ANA9199 at J/Z; CPA6089 "no gate"), the bot's;
          - seed 6: THY4395 waiting at an entrance 60 min (`ground/arrived`); seed 7: AMX6926 idle. Not checked; they look like the bot's F4 and seed 4's case.
      - **Verified by me (F2, the cycle before):**
        - The four push tests (A1; S/SA +60 s and +70 s; A10 +0 s) fail with the rule switched off and pass with it on. The three `sweptShape` tests: red on a stub, then green.
        - `npm run typecheck` exit 0; `npm test` 560 of 560. That's after a run during the sweep, where two slow tests (the 31L capacity test and the T4 alley) went over their time limits from CPU contention, and passed alone.
        - T4 alley: all 100 seeds within its 11 min bound. (The test doesn't print its median.)
      - **The 0.75 sweep with the rule** (10 seeds × 3 h; the last one in brackets):
        - **0 collisions (1);** no failure involves a pushback;
        - 2 clean (2); 8 failures (8) in 19.8 sim h, 0.40/h (0.38);
        - **ground gridlocks 3 (1), all origin player, not diagnosed:** A/U (ICE5068 B738 / JAL5881 B77W, seed 3, 77 min); MC/N/P (LOT662 / DAL9101, seed 6, 95 min); J/Z (two B77Ws, seed 8, 154 min);
        - stuck 5: arrivals not taken in or stuck behind traffic (seeds 1, 5, 7, 9); AMX1950 idle at 29 min (seed 4, every sweep);
        - **the count isn't falling:** trajectories shift with each change, and new junction cases appear (see Next Up).
      - **Committed earlier:** a122153 (the bot, the harness, the scoring-path test, the soak setup, the sim fixes and the pads); 34123fb (Q's decisions, the audit, `npm run soak-sweep`).
      - **Not met:** the soak acceptance, now 0 sim faults at 0.75 of the peak (Q).
      - **Set aside (Q):** `investigations/1.14-soak-wip.patch` (the exact footprint sweep, a partly done sequencing rule, bot-flow changes). The file is committed; its changes aren't in the code.
- [x] 1.14a — Peak throughput: wake by category, 31R departures — done 2026-11-17 (me, inline on main, with background subagents for the long runs; commits 9fe47e4 wake, 778a491 exit guards, and the 31R/priority/drift commit after them). Verified by me and the subagents:
  - typecheck exit 0, **496 of 496** (54 files, 70 s), the manual-test twin included.
  - **Peak acceptance** (`tower-capacity.test.ts`, the 31s at the FAA peak; KJFK, both lines kept full in the generated mix, 15 arrivals an hour on 31L and 25 on 31R): takeoffs 52/54/52 (31L 31/31/30, 31R 21/23/22), landings 39/40/39, go-arounds 0, session running, seeds 1–3. The bound is ≥ 41 and ≥ 39.
  - **Wake** (`tower.test.ts`, each red first and killed by a mutation): B738 behind B77W 1,146 ticks (5 NM), B77W behind B77W 655 (3 NM), B77W behind B738 600 (no minimum). 31L beside 10 arrivals an hour with a full queue in the generated mix: 30/30/29 departures an hour before, 35/36/35 after.
  - **31R line:** KJFK validates (0 errors, the same 3 warnings); departures from YA's back and from the south via Y took off.
  - **Drift fix and arrival priority** (`tower.test.ts`, `validate.test.ts`, `load.test.ts`, red first or killed by a mutation): a held stream's next arrival follows within 255 s, not a full interval; with priority on 27, BAW2 comes on schedule past a waiting departure; the validator and loader reject a misplaced or non-boolean `arrivalPriority`.
  - **Exit guards** (`tower.test.ts`, each red first; the backstop killed by a mutation): a crosser holds short of A/D while an arrival leaves D north, then goes; a crossing whose way off the runway meets a parked arrival's way out is held; an aircraft already on a runway carries on off it.
  - **TEST tower-safety, 400 seeds:** 0 gridlocks (HEAD: 4 head-ons, at 59, 191, 275, 282), 0 conflicts, no seed without takeoffs (HEAD: 4), 0 aircraft stopped on a runway; 2,194 landings, 2,294 takeoffs.
  - **2 h TEST runs, seeds 1–5:** session running on all; 23/11, 23/12, 22/8, 22/9, 22/9 (1.13c: 23/12, 23/12, 22/8, 22/9, 22/8). Seeds 1 and 5 move from the drift fix alone (a copy with only it reverted gives 1.13c's numbers): later arrivals spawn at other ticks and draw other exits. Nothing stuck.
  - **Wide KJFK sweep** (20 seeds × 60 min): collisions 0, pushbacks off the ramp 0, the same 3 player-made gridlocks at the same ticks, refused routes 107, no go-arounds, 0 runway stops. Seed 9's crossing is now held (Deviations).
- [x] 1.13c — Before the soak tests: the ramp (seed 666), routes, crossings, two UI fixes — done 2026-11-17 (me, inline on main; commits 6eba2b2, 6398ae7, f93b5e6, 9c3665c). Verified by me:
  - typecheck exit 0, **486 of 486** (54 files, 55 s), the manual-test twin included.
  - **Ramp** (`ramp.test.ts`, `reservations.test.ts`, each with a killed mutation): EVA1126's case (B77W to T1 g632238190 past an A359 at g632238191) is offered again; an A388 there closes it; a gate something has since parked across is given back and not offered again; ramp says "RAMP: … waiting for a gate at T2" once, and again for each new handoff. Two heavy files (ramp-safety, tower-capacity) run about 12% slower alone (51.0 s against 45.6 s), from testing part against part.
  - **Twins merged** (W/W2, VA/VA2, S/SA): KJFK validates (0 errors, the same 3 warnings); every gate keeps the types it takes (all 11 types' counts unchanged); the seed-6 tests keep the twin geometry as a fixture.
  - **Routes:** distinct junction names ("F west of B", "F east of B"); a route that misses names the terminal's entrances.
  - **Crossings:** held while there's no room beyond the runway, called back when there is (`tower.test.ts`). Tower capacity counts unchanged (KJFK 37/35/38 and 15/14/14; TEST 36/35/36 and 15/15/15); tower-safety unchanged but one crossing approval fewer on TEST (637 of 638).
  - **UI**, checked in Chrome on KJFK seed 5: Enter from the map puts the cursor back in the console (text kept, nothing sent); selecting ANA7953 (B789, T7) rings six T7 gates, and deselecting clears them; no console errors.
  - **2 h TEST runs, seeds 1–5:** session running on all; 23/12, 23/12, 22/8, 22/9, 22/8, identical.
  - **Wide KJFK sweep** (20 seeds × 60 min): collisions 0, pushbacks off the ramp 0, the same 3 player-made gridlocks as 1.13b at the same ticks, refused routes 107 (108). Its player never hands arrivals to ramp, so it doesn't exercise A2/A3; their tests do.
  - Key and personal-info scan of each part's files before its commit: clean, with a positive control.
- [x] 1.13b — Fixes from Q's run — done 2026-11-16 (me, inline on main). Verified by me:
  - typecheck exit 0, **475 of 475** (54 files, 51.5 s), the manual-test twin included.
  - **Routes** (`route-kjfk.test.ts`, each with a killed mutation): AMX4220's two junctions route (`B`/`A` straight on, `L:` the sharp turn, `R:` unable); ICE6492's U fork takes the east branch for `L:A`, the west for `R:A`, and plain `U A A1` asks about A; WJA7466's `taxi ramp via G` resolves to G. KJFK sweeps: same-pick junctions 7 → 0 (3 connector-only nodes named as exceptions, Q), fork clashes 9 → 0.
  - **Messages:** no node, edge or hold-short id in any of more than 1,000 KJFK route reasons (a test; killed by putting one back); "which way on X at B/MB/P?".
  - **Pushback:** no departure plan at any KJFK gate, for the A320, B77W or B789, touches anything but ramp lanes, and each ends at a ramp handoff (`ramp-pushback.test.ts`: 36 off-ramp plans before). The wide KJFK sweep (20 seeds × 60 min, app traffic): pushbacks with the body on a taxiway 21 on HEAD, 0 now; collisions 0.
  - **Stands:** usable KJFK gates per type after the data fix: A320 148 (147 before 1.13b, 139 with no stubs), B77W 71 (73; 67), every other type at or above its count before. KJFK validates (0 errors, the same 3 warnings).
  - **2 h TEST runs, seeds 1–5:** session running on all; takeoffs and gate arrivals 23/12, 23/12, 22/8, 22/9, 22/8, identical to before.
  - Key and personal-info scan of the 25 changed and new files: clean, with a positive control.
- [x] 1.13 — Playable in the browser with typed commands; Q tests — done 2026-11-16.
  - **Q's run (the acceptance):** Q ran `docs/phase1-manual-test.md` on seed 5 in Chrome, typed commands and T only, to 20:39 sim time. Counters: **Departures 5, Arrivals 3, Total 8**, rate 23.0/h, peak 15 min 32.0/h (Q's paste). No session-over banner (Q). Q directed all the traffic, not just the doc's two aircraft. The log Q pasted agrees: 5 `took off`, 3 `arrived at … gate`, and all 6 runway crossings requested with T and approved before `cross`. Friction from the log: Deviations, 2026-11-16, "Q's manual run".
  - **Built and merged** (subagent, own worktree): the real-time loop, the terse console, click to select with T for crossings, the event log, pause and 1×/2×/4× speed, and traffic streams from deterministic seeds.
  - **Verified by me in Chrome:**
    - bound to `[::1]:5173` only
    - at 4×, departures check in, including from T7, and arrivals call clear of 31L and 31R
    - a malformed command shows its error and keeps the text; a valid one is echoed and answered
    - no console messages
  - **Not verified by me:** T after a canvas click, since the DevTools tools can't click a canvas by position. The agent verified it with synthetic pointer events, and a real click on the agent's tab, which it took to be Q's, selected an aircraft.
  - **Done in cycle 10** (one subagent, own worktree; merged and verified by me):
    - Typecheck exit 0, **439 of 439** (47 files).
    - **The one existing test edited:** `event-log.test.ts` drops `holding-short` and runway `arrived` from its silent list. Both are logged now, by Q's request.
    - No `Math.random` in `ramp.ts`.
    - **The manual test:** `docs/phase1-manual-test.md` (seed 5). WJA3571 departs: G, crossing 4L at G with T, the 31L hold at Z, monitor tower. ANA7953 arrives on 31R, exits at D, `taxi ramp T7 via W`, crosses 31R at W with T, then monitor ramp.
      - Its scripted twin `src/web/game/manual-test.test.ts` passes.
      - The agent's Chrome run ended at Departures 1, Arrivals 1.
  - **Done in this cycle's list** (the items below):
    - wire the counters to `score.ts` (the interface is in `src/web/game/counters.ts`)
    - a session-ended banner with the cause (my call: 1.12 ends sessions, and the app doesn't show it yet)
    - a sim export for which types can depart from a terminal, replacing the app's startup probe (Q)
    - log holding short (Q)
    - parked arrivals turn around or tow to a hangar and despawn (Q; needed for 1.14)
    - `docs/phase1-manual-test.md`
  - **Fixed before Q's run** (committed on `main`; Deviations, 2026-11-16):
    - the seed-6 head-on collision (a footprint see-and-avoid rule): 0a5808b
    - pilots yielding at junctions (Q's decision), found when the two merges met: abe250f
    - turning about the main gear, and stable map labels (Q's feedback): a3317d9
    - In that order so each commit passes on its own, each tested in a scratch worktree: 444, 449, then 460 of 460, typecheck clean. Turning before the yield would have left a commit failing `ramp-safety` (the 17-takeoff state).
- [x] Ramp rework, with cross-shaped footprints and arrival priority — done 2026-11-15 (one subagent in its own worktree, a second in the main checkout; merged and finished by me). Verified by me on `main` with 1.12 and 1.13 merged:
  - typecheck exit 0, **409 of 409** (38 files, 59.6 s)
  - **No false collisions:** the 50-seed tower safety scenario with 1.12's collision filter (the agent's sweep, re-run by me) gives 0 overlap episodes and 0 ended sessions on TEST and KJFK. Before, TEST had 5 episodes in seeds 4, 13, 20 and 32.
  - **1.12's forced runway collision** is still detected (`rules.test.ts`, unedited).
  - **The agent's figures:**
    - KJFK A320 usable gates 123 → 147, B77W 58 → 73
    - T4 alley (3 out, 3 in) 17–20 min → median 8.0, worst 10.2 (bound 11). Q accepted the time.
    - T4 pushbacks about 120 an hour
  - **Existing tests changed:**
    - The rework's ramp tests, each listed in the rework's choices.
    - `session.test.ts`: T7 now has traffic. My edit, approved by Q.
    - `sim.test.ts`'s footprint test: LEAD1 and WING1 no longer overlap under the cross shape (approved by Q).
    - The seed-4 ramp test that asserted the old departure-first order, deleted by Q's decision. The new arrival-first test covers the same setup.
  - **The parked-footprint cache** in `rules.ts` (my change, Q's decision): `ramp-safety.test.ts` 57.4 s → 40.6 s. Two guard tests come first (a parked aircraft moved along its track; its track replaced at the same `s`), and each is killed by its mutation.
  - **Scan:** 0 key or personal-info hits across 46 files.
- [x] 1.12 — Rule checks and score counters — done 2026-11-15 (subagent, own worktree; merged by me). Verified by me:
  - In the worktree: typecheck exit 0, 335 of 335. No `Math.random`, clock or timers in `rules.ts` or `score.ts`.
  - **Acceptance, one test each,** which I read:
    - a forced runway collision is detected and ends the session, naming both aircraft, where, and who was moving them
    - a crossing without approval counts exactly once
    - a nose-to-nose standoff is detected after `GRIDLOCK_S` and not before
    - a scripted 60-minute timeline gives the exact totals and rates
  - Plus: the same seed gives the same hash with an ended session.
  - **Its sweep found false collisions,** which I reproduced: 26 overlapping parked E175 pairs at KJFK. They're fixed by the ramp rework above.

- [x] 1.11 — Simulated ramp — done 2026-11-15 (subagent, own worktree; merged by me). Verified by me:
  - In the worktree: typecheck exit 0, 319 of 319. On `main` with the 1.10 follow-ups merged: typecheck exit 0, **322 of 322** across 22 files (26 s).
  - **No existing test edited by 1.11.** Its diff touches only `world.ts`, `sim.ts`, `movement.ts` (one rule: ramp aircraft may taxi with no clearance) and `docs/terse-syntax.md`.
  - **Acceptance, one test each** (`ramp.test.ts`, `ramp-safety.test.ts`), which I read:
    - **Departure:** gate → pushback → ramp edge → check-in, then the player's taxi from there resolves. TEST T1-2 checks in on lane 7; KJFK T4 checks in on KF and taxis to 31L.
    - **Arrival:** "monitor ramp" → the entrance → its gate → "arrived at gate", and the gate shows occupied. TEST T2 via TC; KJFK via KG to a T4 gate.
    - **Opposing movements in one lane, 100 seeds, no deadlock:**
      - Each seed has a time bound and is checked for footprint overlap every tick, and every check-in and arrival must happen.
      - TEST lane TD: 2 out, 2 in. KJFK T4 alley: 3 out to KF, 3 in from KG, with 53 parked fillers.
      - 0.9 s and 23.6 s (the agent's timings).
  - **Also:**
    - Pushback is the only backward motion (2 simulated hours, TEST, ramp and tower together).
    - The same seed gives the same hash at every 10-minute mark.
    - `not-on-frequency` covers ramp's aircraft.
  - `ramp.ts` has no `Math.random`, timers or clock (grep: 0).
- [x] 1.10 follow-ups — throughput, and a longer TEST 18/36 — done 2026-11-15 (subagent, own worktree; merged by me). Verified by me:
  - In the worktree: typecheck exit 0, 300 of 300. `validate-airport -- TEST`: OK, 0 and 0. KJFK and KLGA unchanged.
  - **My own probe** (KJFK 31L, departure queue kept full, 1 hour), unmodified, before → after. The numbers are the same on `main` after the ramp merge:

    | Arrivals/hr | Takeoffs/hr | Landings/hr |
    |---|---|---|
    | 0 | 44 → 57 | 0 |
    | 15 | 20 → **37** | 15 |
    | 30 offered | 15 → 36 | 17 → 20 |

    No go-arounds at any rate.
  - **`tower-capacity.test.ts`** asserts Q's target (≥ 28 takeoffs and ≥ 14 landings an hour, 0 go-arounds):
    - KJFK 31L: 35–38 takeoffs and 14–15 landings, seeds 1–3
    - TEST 27: 35–36 takeoffs and 15 landings
  - **The safety test's conflict check was redefined by the agent that loosened the rules, so I read the diff:**
    - One new exemption: a departure lining up or waiting behind traffic from the same end that's ahead of it (a departure on its roll, or a landed arrival whose tail is past it), per 7110.65BB 3-9-4.
    - A rolling departure with anything else on the runway is still flagged.
    - Three new checks:
      - at a takeoff roll, any departure ahead must be airborne 6,000 ft on (3-9-6a)
      - no landing clearance while a departure is lining up or waiting (3-10-5e1)
      - at a threshold crossing, nothing on the runway, and every departure past 6,000 ft or the runway end (3-10-3b)
    - The agent's mutations M2b and M3 break those rules and are killed by these checks. 50 seeds: 0 conflicts.
  - **Existing tests changed** (all in tower tests, as briefed):
    - the conflict check above
    - the interleave pattern, `L?(TL)+T` → `L?(TT?L)+TT?`, still exactly 3 takeoffs
    - one test's step order
    - the TEST 36 test, by Q's decision; fail-loudly is kept via an inline override

- [x] 1.7 — Map renderer — done 2026-11-15 (subagent, own worktree; merged by me). **Q compared it with the FAA diagram: "map looks good on examination"** (2026-11-15). Verified by me:
  - 297 of 297 tests and typecheck exit 0 on `main`.
  - `npm run dev` binds `[::1]:5173` only (`lsof`).
  - In Chrome at 1600×1100:
    - `?airport=KJFK` shows all four runways (31L marked for arrivals and departures, 31R for arrivals) and the main taxiways labelled.
    - `TEST` and `KLGA` load.
    - `KXYZ` shows "Unknown airport" with links.
    - No console errors or warnings.
  - The screenshot is `docs/screenshots/kjfk-map.png`, which I retook after wiring the role (below).
  - **The check Q did:**
    1. Open https://aeronav.faa.gov/d-tpp/2611/00610ad.pdf (AL-610) next to `docs/screenshots/kjfk-map.png`, or run `npm run dev` and open http://localhost:5173/?airport=KJFK. Both are north-up.
    2. Check the runways and the main taxiways: A and B around the central terminal area, K, KE, KD, KF and KG off 13R/31L, Z and Y, and P and Q in the west.
    3. Check the terminals: 1, 4, 5, 7 and 8.
    4. Check the curated places: the penalty box by Q1, the Kilo pad by K2, the Zulu pad by the 31L end, and the South Hardstand by PB.
    5. Wheel to zoom and drag to pan.
- [x] 1.10 — Simulated tower — done 2026-11-15 (subagent, own worktree; merged by me). Verified by me on `main`, with 1.6 and 1.7 merged:
  - In the worktree: typecheck exit 0, 255 of 255. On `main`, after all three merges: typecheck exit 0, **297 of 297** across 19 files.
  - **No existing test was edited:** `git diff` of `sim.test.ts`, `route.test.ts`, `terse.test.ts` and `kjfk.test.ts` is empty.
  - **1.6's K4 change didn't break the tower:** its KJFK tests still pass on the new KJFK data (the K4 hold now protects two runways).
  - **Acceptance, one test each** (`tower.test.ts`, `tower-safety.test.ts`), which I read:
    - an arrival lands, exits at a configured exit and calls ground, on TEST 27 and on KJFK 31L and 31R
    - a handed-off departure takes off within 2 minutes on a free runway, on TEST 27 and KJFK 31L (A320 and B77W)
    - a crossing request is approved after a beat when idle, and held for an arrival inside the window with the callback later, on TEST (27 on D) and KJFK (31L on KE)
    - **50 seeds × 20 minutes**, TEST and KJFK:
      - It checks every tick for any tower movement sharing its runway's area with another ground aircraft, any footprint overlap involving tower's aircraft, and any uncleared runway entry.
      - Every session must land, launch and cross at least once.
      - 0 conflicts. TEST 3.1 s, KJFK 5.5 s (the agent's timings).
    - **Q's interleave rule:** with 3 departures waiting and 40 arrivals an hour, 27 (TEST) and 31L (KJFK) strictly alternate (`L?(TL)+T`), with no go-arounds
  - **Determinism:** the same seed gives the same state hash after 20,000 ticks, on TEST and KJFK.
  - **1.5's follow-up closed:** "taxi hangar" with no name reaches the Delta hangar in a running sim (`sim-core.test.ts`).
  - `tower.ts` has no `Math.random`, timers or clock (grep: 0).
- [x] 1.6 — Import LGA as a format check — done 2026-11-15 (subagent, own worktree; merged by me). Verified by me:
  - `npm run validate-airport -- KLGA`: **OK, 0 errors, 2 warnings** (`no-holding-pad`, `no-penalty-box`; no source gives LGA either). `-- KJFK`: OK, 0 errors and its 3 known warnings. `-- TEST`: OK, 0 and 0.
  - **The acceptance test:** `klga.test.ts` checks that the intersection's hold (h3061622399 on AA) protects both 13/31 and 4/22. It's the only KLGA hold protecting two runways. Its 9 tests also cover a route over LGA.
  - **Re-imports, offline:** KLGA twice, byte-identical (`cmp`). KJFK is byte-identical to the agent's file. Against the old KJFK, the agent's diff is exactly one line: the K4 hold h5969626557 now protects `["13R/31L","4L/22R"]` (see Deviations).
  - **The one Overpass fetch** recorded the generic User-Agent `atc-sim/0.1 (personal research)`.
  - **KLGA map sheet in Chrome:** no console messages. The crossing runways, the 13 line on P with exits BB and G, the exits off 22, and the check-in points at the alley mouths are all there.
  - In the worktree: typecheck exit 0, 239 of 239.

- [x] 1.5 — Import JFK — done 2026-11-15 (stage a by one subagent, stage b by another, after Q's map answers). Verified by me:
  - `npm run validate-airport -- KJFK`: **OK, 0 errors**, 3 warnings. All three are `hold-short-far-from-runway` on the 31R approach holds (Q15c), which guard the extended centerline by design; `kjfk.test.ts` asserts they're the only warnings.
  - `-- TEST`: OK, 0 errors and 0 warnings.
  - `npm run typecheck`: exit 0. `npm test`: 230 of 230 across 8 files. 1.9's sim files and `sim.test.ts` are unchanged (`git diff` empty).
  - Offline re-import: byte-identical (`cmp` exit 0, sha256 `6c0e8faf…`).
  - **Acceptance in `kjfk.test.ts`:**
    - the four runways and their holds
    - "A then right on KE" on real data (to the Kilo pad)
    - the 31L line with exits H and J
    - routes to the South Hardstand and to a company hangar
    - "A, then B" over a connector
  - **The overrides match Q's answers** (checked item by item):
    - the 31L line on Z, from n4057398125 to h8025529445, extended back along Z and Y
    - pads: Kilo and Zulu, 3 spots each, with spoken names
    - penalty box "Quebec box", 6 spots
    - South Hardstand: entrances PB, Q5 and Q3, 5 spots
    - 9 hangars
    - the 31s: 8 exits on 31L and 13 on 31R
    - 0 closures
    - 24 check-in points with use and terminal
  - **Map:** renders in Chrome with no console messages, showing the line, pads, penalty box, hardstand, hangars, check-in points and exits.
  - **Route tests:** 159 lines added, 0 removed.
  - **Scan:** 0 key or personal-info hits across 24 changed files.
- [x] 1.9 — Simulation core — done 2026-11-14 — verified by me after the subagent:
  - `npx vitest run src/sim/sim.test.ts`: 24 of 24 passed. `npm run typecheck`: exit 0. `npm test`: 195 of 195 across 8 files, which includes 1.5a's `kjfk.test.ts`.
  - Each Acceptance item has a named test, with real assertions:
    - the node sequence
    - a runway hold-short (`hAW`), held without clearance and crossed after `cross 36`
    - follower spacing: footprint overlap and the nose-to-tail gap checked on every one of 1,000 ticks, with the leader stopping; the closest gap equals the 20 m spacing
    - hold position and continue
    - determinism: the same hash for the same seed and script; different for a changed script and for a different seed
  - A grep shows no `Date`, `Math.random`, `performance` or timers in `src/sim/` outside tests.
  - Only new files were added in `src/sim/`; no tracked file changed.
- [x] 0.6 — Live end-to-end loop and findings; Q tests — done 2026-11-14 — verified:
  - **Q's live session:**
    - 30 transmissions over 25 situation cards, in Chrome with a real mic.
    - `analyze.ts` on `results/live/session-2026-11-14T18-32-07-729Z.jsonl`: exit 0.
    - End to end (browser clock): median 2,198 ms, p95 2,699 ms.
    - Q marked 23 of 25 understood.
    - The session log has 0 key hits (the agent's `scan-keys.ts` and my own scan) and 0 personal-info hits.
  - **§ Findings** in `docs/spikes/voice-loop.md` covers every PLAN Acceptance item:
    - the per-stage and end-to-end median / p95 table against 1.0 s
    - $/hr at peak against the caps, with the assumption revised from live counts (7.13 s of audio per transmission)
    - named picks with rationale
    - prompt vs tools: prompt
    - the targets recommendation
    - Q's sign-off table
  - **The build** (before the session):
    - **Replay slice:**
      - First run, on u36pro+cartesia-ws: STT and the interpreter worked (3/3 exact), but every Cartesia request failed with `402 Insufficient credits`. The page and the analysis showed the failure rather than hiding it.
      - Q upgraded Cartesia to Pro.
      - Re-run on u36pro+cartesia-ws and nova3+elevenlabs, lines 01, 17 and 29: 6/6 exact, first voice byte 124–181 ms, end to end 1.22–2.10 s (median 1.61 s).
      - `analyze.ts` printed the per-stage and end-to-end median and p95, accuracy and $/hr.
    - **Spike typecheck:** exit 0, now including `live/` and `interp/`.
    - **Server:**
      - `lsof` shows it listening on `127.0.0.1:8741` only.
      - `GET /` returns 200. The LAN address (192.168.1.98) gets no connection.
      - It stopped cleanly on SIGINT.
    - **Chrome (DevTools):** the page loaded with no console messages and "server connected", and rendered card 1 of 25. Chrome held an established socket to 8741, though DevTools listed no WebSocket request. The mic needs Q's real microphone; the session is its first real-mic test.
    - **My own key and personal-info scan:** 0 hits across 39 files (3.4 MB). That covers every new file, plus the recorded server→client messages from both of my replays.
    - **Spend:** the log shows $1.3105.
- [x] 0.4 — Interpreter bake-off — done 2026-11-14 — verified by me after the subagent:
  - Slice re-run (`--model gpt-6-luna --approach prompt --input perfect --lines 01,17,29 --repeats 1`, to the scratchpad):
    - exit 0, 3 of 3 exact, 1,109–2,029 ms
    - The tables have median, p95, exact match, per-field accuracy and $/hr, as required.
  - My own check script: all 33 scored `expected:` rows parse with `parseTerse`, and line 34 is `UNSCORED`.
  - `git diff` of `script.md` changes 34 `expected:` rows and nothing else.
  - Thinking was really off, per the raw results:
    - Haiku samples show `thinking_tokens: 0`, with 128 output tokens.
    - gpt-6-luna shows `reasoning_tokens: 0`, with its server reporting 1,640 ms of a 1,765 ms request.
    - Caching works: 5,964 and 3,449 cache-read tokens.
  - Spike typecheck: exit 0.
  - The stray directory from the agent's incident is gone.
  - Key and personal-info scan of the 37 new or changed files: 0 hits.
  - Spend: $0.4524 total, including my $0.001 slice.
  - Section merged into `docs/spikes/voice-loop.md` § Interpreter.
- [x] 1.8 — Route resolution — done 2026-11-14 — verified by me after the subagent, and after my change for Q's way-out decision:
  - `npx vitest run src/sim/route.test.ts`: 32 of 32 passed. `npm run typecheck`: exit 0. `npm test`: 167 of 167 passed across 6 files.
  - Each Acceptance item has a test asserting exact nodes, edges, destination or reason:
    - Turns are honored: right on A from stub 7 is unable, not overridden.
    - With no turn given, it turns toward the destination (off C onto A for T2).
    - Ambiguity: `{ node: 'bD', taxiway: 'B' }`, on the E-loop fixture.
    - Unable when taxiways don't connect: "taxiways A and B don't meet".
    - The path ends at the runway hold (`hA9`) and at the ramp entrance (`rbTC`).
  - Also covered: no reversal, closures (reason quotes the closure), runway crossings in the hold list (one-way holds), clearance hold-shorts on and off the path, pads, the penalty box, and lane `7`.
  - Only the owned files were added: `src/sim/route.ts`, `route.test.ts`, `__fixtures__/e-loop.overrides.json`.
- [x] 0.5 — Voice bake-off; Q listens — done 2026-11-14 — verified:
  - Q rated all 15 voices on the samples page. The table is pasted unedited into § Voices → Q's listening verdict, with per-provider means.
  - § Voices has, per provider: median and p95 time to first audio, usable voices, rate control, accents and $/hr.
  - Agent work verified by me before Q listened:
    - A slice re-run (`--provider elevenlabs --limit 2`, to the scratchpad) exited 0 and printed the required table: median 183 ms, rate control and accents columns present.
    - The samples page references 144 distinct WAVs (162 audio elements), with 0 missing and 0 external. `samples/` is gitignored.
    - Spike typecheck: exit 0.
- [x] 1.2 — Command format and terse-syntax parser — done 2026-11-14 — verified by me after the subagent:
  - `npx vitest run src/sim/terse.test.ts`: 90 of 90 passed. `npx tsc -p tsconfig.sim.json`: exit 0.
  - Test groups cover C1/C2/C6, C3, C4, C5, C7, C8, C9, C10, C12, the crossing request, runway normalization, and numeric lanes vs runways.
  - All five PLAN examples appear in the tests.
  - 44 malformed inputs, each asserting its exact message (e.g. `"expected runway after 'cross', got 'KE'"`).
- [x] 1.4 — Airport format, loader and validator — done 2026-11-14 — verified by me after the subagent:
  - `npm run validate-airport -- TEST`: `OK: TEST is valid (0 error(s), 0 warning(s))`, exit 0.
  - `npx vitest run src/airport`: 42 of 42 passed. That includes the three broken fixtures, each rejected with only its own code (`disconnected-network`, `hold-short-no-runway`, `gate-unreachable`).
  - No `node:` imports in `src/airport/`. The `package.json` change is only the `validate-airport` script.
  - Whole repo with 1.2 and 1.4 together: `npm run typecheck` exit 0, `npm test` 133 of 133 passed across 5 files.
- [x] 0.3 — Speech-to-text bake-off — done 2026-11-14 — verified by me after the subagent:
  - Re-ran a slice (`--provider deepgram --model nova-3 --limit 3`, to the scratchpad): 3 of 3 lines, median 87 ms, 0.0% WER, 100% critical tokens, table columns as required, exit 0.
  - Every candidate's `results/stt/*.json` has 34 entries.
  - Spot-checked lines 02 and 21 for Nova-3 and Universal-3.6 Pro against the script: callsigns, runways, taxiways and hold-short targets were all correct. Nova-3 dropped one word ("take") on line 21.
  - Confirmed in `stt/deepgram.ts` and the results file: a line only completes on a `from_finalize` Results message, and 34 of 34 Nova-3 lines completed with no error.
  - Spike typecheck: exit 0.
  - Section merged into `docs/spikes/voice-loop.md` § Speech-to-text.
- [x] 0.1 — Shortlist providers and set up access — done 2026-11-14 — verified: after Q added keys to `spikes/voice-loop/.env.local`, `npm --prefix spikes/voice-loop run check-keys` printed `OK` for anthropic, openai, deepgram, assemblyai, elevenlabs and cartesia, and exited 0. `.env.local` is gitignored. § Shortlist of `docs/spikes/voice-loop.md` is complete (checked earlier the same day).
- [x] 0.2 — Test-set script and recorder; Q records — done 2026-11-14 — verified:
  - `spikes/voice-loop/test-set/script.md` has 34 lines covering C1–C10 and C12 (C11 on line 34, unscored).
  - Recorder smoke test: GET / → 200, `/api/lines` → 34 lines.
  - Q recorded all 34 lines. I decoded each file in `test-set/audio/` (gitignored): 3.06–11.34 s.
  - Q confirmed the spot-check of 5 recordings (02, 09, 17, 24, 31) on 2026-11-14.
- [x] 1.1 — Scaffold the repo — done 2026-11-14 — verified by me after the subagent:
  - `npm install`, `npm run typecheck` (exit 0) and `npm test` (exit 0; 1 file, 1 test passed).
  - Vite dev server on :51799 returned GET / → 200 with `<title>ATC Ground — scaffold</title>`. The process was stopped and the port freed.
  - DOM exclusion: a temporary `src/sim/__verify_dom.ts` (`document.title`) made typecheck fail, exit 1, `TS2584: Cannot find name 'document'`. After removing it, typecheck passed (exit 0).
  - The page was checked with curl, not in a real Chrome window.
- [x] 1.3 — Verify airport data and facts — done 2026-11-14 — verified by me after the subagent:
  - `docs/research/airport-data.md` has every acceptance item: exact Overpass queries, counts per airport, missing named taxiways vs FAA diagrams (cycle 2611), rule citation, peak numbers with source, and the data-source decision (OSM base + overrides).
  - I re-ran the LGA query (`out tags` variant): 604 elements, per-type counts identical to the doc (e.g. 136 parking_position, 117 holding_position, 110 taxiway, 80 gate, 2 runway).
  - The FAA 7110.65 §3-7 page reads: "Issue a crossing clearance to aircraft for each runway their route crosses."
  - FAA Order 73 FR 3510 reads: "arrivals and departures will not exceed 81 per hour from 6 a.m. through 10:59 p.m."
  - Partial (documented as [Unverified] in the doc): where the 31L queue forms and its exits, the penalty box / pad locations, and the arrival/departure split of the peak.

## In Progress

_Nothing in progress: PLAN.md's last task, 1.14, is done (2026-11-22)._

## Blocked

## Deviations & Decisions

- 2026-11-14 — **Parallel cycle.** Q directed iterate-plan to run 0.1, 0.2, 1.1 and 1.3 at once with parallel subagents (Opus), instead of one task per cycle. So In Progress held four tasks this cycle. Each subagent owned a separate set of paths (recorded in `~/.claude/plans/zany-snacking-llama.md`).
- 2026-11-14 — **npm instead of pnpm.** pnpm and corepack aren't installed; Node v26.13.0 and npm 11.20.0 are. Q chose npm. PLAN.md's commands were updated to match (`npm run …`, `npm --prefix spikes/voice-loop run …`); task IDs and scope unchanged.
- 2026-11-14 — **`.gitignore` handled centrally**, not inside 0.1, so the parallel agents didn't edit the same file. Added: `node_modules/`, `dist/`, `.env` and `.env.*` (except `.env.example`), `spikes/voice-loop/test-set/audio/`, `spikes/voice-loop/samples/`, `.DS_Store`.
- 2026-11-14 — **Test-set audio stays out of git** (PLAN 0.2's default; Q accepted the draft as is).
- 2026-11-14 — **PRD §9.2 updated** to describe the terse typed-command syntax (Q decided during draft-plan).
- 2026-11-14 — **1.1 choices:**
  - The page is `src/web/index.html`, with Vite's root set to `src/web`, so Vite never scans HTML under `spikes/`.
  - Extra configs: `tsconfig.base.json`, `tsconfig.node.json` (for configs and `tools/`), and a root `tsconfig.json` with references for editors. Plain `tsc` checks nothing; `npm run typecheck` is the real check.
  - Extra strict flags: `noUncheckedIndexedAccess`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, `verbatimModuleSyntax`, `erasableSyntaxOnly` (which bans enums, namespaces and parameter properties).
  - TypeScript 7.0.2 (the native release), Vite 8.3.8, Vitest 5.1.0. A `build` script was added.
  - Two questions are pending Q: allow `console` in sim code (currently a type error)? Deny fsevents' install script? (I checked: the package has no install script; only the lockfile's `hasInstallScript` flag triggers npm's warning, and the prebuilt binary loads fine.)
- 2026-11-14 — **0.1 choices and findings:**
  - Six providers, adding Cartesia as the optional third voice service because it's strongest on accents.
  - OpenAI retirements, which I confirmed on OpenAI's deprecations page:
    - `tts-1`, `tts-1-hd` and `gpt-4o-mini-tts` shut down 2027-01-06, so the OpenAI voice is `gpt-realtime-2.1-mini`. It has no verbatim mode and no documented accents, which makes it the weakest voice option.
    - `whisper-1` and `gpt-4o(-mini)-transcribe` shut down 2027-02-26, so OpenAI speech-to-text is `gpt-live-transcribe` or `gpt-transcribe`.
    - `gpt-5-nano` shuts down 2026-12-11, replaced by `gpt-6-luna`, which is the OpenAI interpreter candidate.
  - ElevenLabs pick: `eleven_flash_v2_5`. The agent reports v3, v4 and v4 Turbo lack rate control; I haven't checked this myself.
  - Estimated cost at the peak assumption: $1.06–$2.77/hr across combinations, all under the $5 soft cap. Voices are 50–75% of it.
  - Implementation:
    - No `tsx`: Node 26's built-in type stripping runs the scripts.
    - Anthropic check uses `@anthropic-ai/sdk` pinned to 1.3.0.
    - `.env.local` overrides the shell, and an empty value counts as MISSING.
    - check-keys redacts key fragments that providers echo back in error messages (OpenAI does).
- 2026-11-14 — **0.2 choices:**
  - 34 lines instead of ~30, so each command type gets at least two. Each line has an added `style` field (textbook or loose).
  - A shared parser, `recorder/script.mjs`, for 0.3 and 0.4 to reuse.
  - Takes auto-save when Space is released. The recorder uses port 8740.
  - The routes are invented but consistent with each other.
  - Taxiway names flagged as possibly not at JFK: KC, KK, H, J, Y.
  - Line 34 (C11) has no command in 1.2's format, so 0.4 may leave it unscored.
  - The recorder still needs a real-microphone test; Q's recording session was the first one.
- 2026-11-14 — **Incident (1.3): Q's email address was sent to an external service.** The subagent's first Overpass request put Q's email in its User-Agent header. This can't be undone. Later requests used a generic header.
  - Cause: Overpass asks for client identification, and the agent had Q's email in its context.
  - Prevention: agent prompts for tasks that touch external services must forbid personal information in requests.
  - Note: Overpass returns HTTP 406 for curl's default User-Agent. A descriptive, non-personal one, `atc-sim/0.1 (personal research)`, works.
- 2026-11-14 — **1.3 findings that affect later tasks:**
  - JFK's most-used setup is the 31s, but real arrivals use 31L as well as 31R. The PRD's "land 31R only" is a simplification.
  - Runways intersect at JFK too (4L/22R crosses both 13s), so a hold-short must be able to reference more than one runway.
  - 7110.65 allows several runway crossings in one clearance where centerlines are 1,300 ft apart or less.
  - The PRD §4.3 example "clear of 31R at Kilo Echo" is geographically wrong: KE touches only 13R/31L.
  - Peak is 81 scheduled ops/hour (FAA order cap); the doc proposes a 40/41 split.
  - LGA's ramp lanes are numbers, so names must be strings, and the terse parser must accept numeric lanes.
  - Six questions for Q are in §11 of the doc. Q's answers are in the next entry.
- 2026-11-14 — **Q's decisions after the parallel cycle** (all applied or recorded for the task that needs them):
  - **`console` allowed in sim and airport code.** Added `src/sim/console.d.ts`, which declares `log`, `info`, `warn`, `error` and `debug` only. Verified:
    - A temp file using `console.log` passes typecheck (exit 0).
    - The same file with `setTimeout` and `document` fails (TS2304 and TS2584, exit 1).
    - With the temp file removed, typecheck and test both exit 0.
  - **fsevents install script denied.** `npm install-scripts deny fsevents` added `"allowScripts": { "fsevents": false }` to `package.json`. `npm install` no longer warns, and fsevents still loads.
  - **0.5:** keep all six providers, including Cartesia. Benchmark OpenAI's voice, but rank it last: it may paraphrase, and has no documented accents.
  - **0.4:** script line 34 (C11 follow / give way) stays in the test set, unscored.
  - **1.5:** only today's operating terminals go in the data: T1, T4, T5, T7, T8. New Terminal One is expected Q1 2027, and T6 isn't confirmed open. Q will supply the 31L departure line, its exits, the holding pads and the penalty box from their own maps when 1.5 needs them. Ask Q; don't guess.
  - **31L also takes arrivals.** The 31s are now: land 31L and 31R, depart 31L. Updated:
    - PRD §4.1, §5 mockup, §8.4 and §14
    - PLAN 1.5 scope
  - **1.10 must interleave landings and takeoffs on 31L**, because it's now used for both. This isn't in 1.10's Acceptance line yet, so the 1.10 plan should add a test for it.
  - **1.14 soak peak:** 81 operations/hour, 40 arrivals and 41 departures (the FAA order cap), plus a stress run at about 94/hour (the 31s' capacity). The 40/41 split is an assumption.
  - **PRD Kilo Echo examples fixed.** KE meets only 13R/31L (OpenStreetMap and FAA diagram).
    - Arrival examples now read "clear of three one left at Kilo Echo".
    - Crossing examples now read "cross four left at Juliet". The NTSB report AIR-24-01 calls B/A → J, crossing 4L, the standard route to 31L.
  - **1.4 / 1.5 closures:** model taxiway closures as data (closed segments in the overrides file). Defer the "no southbound turns from NB onto A" restriction; it needs a turn-restriction concept in the format.
- 2026-11-14 — **Parallel cycle 2.** Q directed 1.2, 1.4, 0.3 and 0.5 to run at once with parallel subagents (Opus). Each owns a separate set of paths (recorded in `~/.claude/plans/zany-snacking-llama.md`). 0.3 and 0.5 write their doc sections as drafts in `spikes/voice-loop/results/`, which I merge into `docs/spikes/voice-loop.md`, so they never edit the same file.
- 2026-11-14 — **Import convention: relative imports name the `.ts` file** (`./route.ts`). `tsconfig.base.json` gained `allowImportingTsExtensions` and `resolveJsonModule`. So `tools/` scripts run with plain `node` (Node 26's built-in type stripping, no `tsx`), the same code works in Vite and Vitest, and tests can import `data/airports/*.json` (with `with { type: "json" }`). Verified:
  - A scratchpad `.ts` importing `.ts` and `.json` ran under Node (exit 0).
  - Root typecheck and test still exit 0.
- 2026-11-14 — **Spike package set up centrally for 0.3 and 0.5:**
  - Added `ws` (dependency) and `@types/ws` (dev), for provider WebSockets that need auth headers.
  - Added scripts `stt-bench` → `node stt-bench.ts` and `tts-bench` → `node tts-bench.ts`.
  - Spike typecheck exits 0, and check-keys still shows 6 OK, exit 0.
  - Agents don't edit the spike's `package.json`.
- 2026-11-14 — **1.2 choices:**
  - **Shape of a command.** A command is one callsign plus an ordered list of instructions, comma-separated in terse (`SWR17 cross 22R at Y, hs B`). Eight script lines combine instructions, so a single-instruction shape wouldn't do. PRD's "one transmission addresses one aircraft" still holds.
  - **C1, C2 and C6 are one `taxi` instruction**, whose destination is a runway, `ramp`, `pad` or `penalty`. "Exit the line at KD" is a taxi to a pad, with KD as the first route item. A standalone C3 is an `hs` instruction.
  - **Added:**
    - an unknown-station say-again (`? say-again`, callsign null)
    - `request-crossing [runway]`
    - `delay N` as its own instruction
  - **What a correction (`neg`) means:** each named part replaces that part of the aircraft's current clearance, i.e. the pilot's readback including the mistake. The parts are `to`, `via` (whole route), `turn` (one route item's turn), `hs` (the whole hold-short list) and `cross` (the latest crossing).
  - **Numeric names:** a bare token starting with a digit is never a name. A lane named 13 is `#13`. Runways are stored without a leading zero (`04L` becomes `4L`).
  - **Errors:** `parseTerse` returns `{ok, command}` or `{ok:false, error:{message, offset}}`, and never throws on bad input.
  - **0.4:** the terse forms 1.2 drafted for script lines 01–33 are saved in `spikes/voice-loop/results/terse-forms-from-1.2.txt`. `taxi … hs B` and `taxi …, hs B` behave the same but produce different objects, so 0.4 should normalize, or tell the model which is standard (the first).
  - **Open for Q:**
    - Does "monitor tower" / "monitor ramp" take effect immediately or at the handoff point? "monitor ramp when you get there" can't be represented yet.
    - Should a correction's hold-shorts replace the whole list? There's no "no hold-short" form yet.
- 2026-11-14 — **1.4 choices** (reference: `docs/airport-format.md`):
  - **Coordinates:** meters in a local frame (x east, y north) around a stored lat/lon reference point (`geo.ts` projects).
  - **Collections:** 13 strict collections (unknown fields rejected), including:
    - `rampHandoffs` (`use`: departures, arrivals or both), covering ramp edges and entrances in one collection
    - `holdShorts` (kind runway, ils, lahso or intermediate; `runways[]`; directional `node` + `towardEdge`). Intermediate holds must have `runways: []`.
    - `departureLines` (edges and exits, ordered back to front)
    - `configurations` (per-runway roles)
  - **Overrides:** `add`, `replace`, `patch` (shallow; `patch` added beyond the brief, so JFK curation doesn't copy whole items) and `remove`, plus `set`. Ids must exist for replace, patch and remove; nothing cascades.
  - **Designators:** the validator rejects leading zeros (`04L`), matching 1.2. The 1.5 importer must strip OSM's zeros.
  - **Extra error check:** `runway-entry-unprotected`. Any path from a ramp handoff or holding spot onto a runway must pass that runway's hold.
  - **Added** `graph.ts` (lookups, adjacency) and `geo.ts`. 1.8 can reuse them.
  - **Speed:** a 3,601-node grid loads and validates in about 25 ms.
  - **Open for Q, before or during 1.5:**
    - Keep `runway-entry-unprotected` as an error? JFK's OpenStreetMap data has 7 untagged holds.
    - Each runway used in only one direction per configuration: OK?
    - Add a `default` configuration field?
    - Gates must sit on ramp lanes. Does that hold for every JFK parking area, e.g. the South Hardstand?
- 2026-11-14 — **0.3 findings and choices:**
  - **Recommendation for 0.6:** Deepgram Nova-3 (median 124 ms, p95 357 ms, WER 2.3% after the reference edit (3.4% before), 100% critical tokens, $0.18–$0.27/hr) and AssemblyAI Universal-3.6 Pro (median 120 ms, p95 213 ms, WER 0.2% after the reference edit (1.4% before), 100% critical tokens, $0.23–$0.45/hr). They're the only two within the 0.3 s budget.
  - **Rejected:**
    - OpenAI's two models: 565–634 ms medians.
    - Deepgram Flux: 374 ms, 8.2% WER (re-scored), weak on callsigns.
    - AssemblyAI Universal-Streaming English: 616 ms, weaker on runways.
  - **How each end of turn is signalled:**
    - Universal-Streaming English needs `Terminate`, not `ForceEndpoint`; ForceEndpoint cut off the last word.
    - Flux needs 500 ms of trailing silence before `ForceEndTurn`; without it, 9 of 34 lines lost their last words. 0.3's one allowed re-run went on Flux, and the first pass is kept as `.no-padding.json`.
    - OpenAI's `delay` parameter is unsupported.
  - **AssemblyAI** was throttled to 5 new sessions per minute (free tier).
  - **Scoring:** two normalization rules were added after seeing output (split letters glued to digits; "call sign" = "callsign"), applied to every candidate.
  - **Spend:** about $0.24, plus $0.003 for my verification slice.
  - **Open for Q:**
    - On 5 lines (05, 10, 27, 30, 32), Q's actual wording differs from the reference. Should the reference be edited to match what was said?
    - AssemblyAI's free tier (5 sessions/min) is below the peak need (about 7.5/min). A paid account, or one long-lived session (about $0.45/hr, untested), would be needed if Universal-3.6 Pro is picked.
- 2026-11-14 — **0.5 findings and choices:**
  - **ElevenLabs `eleven_flash_v2_5` is the steadiest within the 0.2 s first-audio budget.** Pooled over 62 requests: median 178 ms, p95 249 ms, 84% within 0.2 s. (Corrected 2026-11-14: this first said ElevenLabs was the only service meeting the budget. Cartesia's pooled median, 188 ms, also does; it missed in run B, and only 52% of its requests were within 0.2 s.)
  - **Cartesia `sonic-3.6`:** median 188 ms, p95 366 ms, with response times in two groups. Its speed setting is ineffective (×1.5 → 1.03×); `sonic-3` does respond.
  - **OpenAI `gpt-realtime-2.1-mini`:** median 458 ms, never under 0.2 s. It said "niner" as "nine" in 16 of 55 cases at reasoning effort `none`.
  - **The ElevenLabs account is on the free plan.** Library voices return HTTP 402, so only 9 premade voices were usable and no accented voices were tested. Accents (a PRD requirement for later) need a paid plan.
  - **Speed:** `eleven_v4_turbo` ignores `speed`. Q's cadence is a median of 165 wpm. The right speed setting varies per voice (ElevenLabs ×0.9 for Eric up to ×1.2), so 0.6 may need per-voice speed.
  - **Spend:** about $1.63.
  - **A bench bug was fixed during the task:** calibration clips were overwritten by timing clips. The stats are unaffected.
- 2026-11-14 — **Q's verdict on the voices (0.5):**
  - Cartesia rated best: mean naturalness 4.6, with 3 of 5 voices sounding like a pilot (Sebastian 5/5, Derrick and Gary 5/4).
  - ElevenLabs: mean 3.4, with 2 of 5 pilot voices (Daniel 5/4, Roger 3/4).
  - OpenAI: mean 2.75. The German-accent instruction did nothing.
  - So Q's ears favour Cartesia, while the latency measurements and rate control favour ElevenLabs.
  - Revised recommendation, in § Voices: 0.6 takes both into the live loop and picks on live latency plus Q's ears. Cartesia goes in with its WebSocket API; ElevenLabs with Daniel plus library voices. OpenAI is dropped.
- 2026-11-14 — **Q's answers to cycle 2's open questions:**
  - **ElevenLabs paid plan:** Q is open to one.
    - I recommend Starter ($6/mo, 150K Flash characters). ElevenLabs says library voices are unavailable through the API to free users, which implies any paid plan works. No page names Starter explicitly.
    - Q upgrades. That doesn't block anything; it unlocks library and accented voices for 0.6.
  - **AssemblyAI:** stay on the free tier for now. It only matters if 0.6 picks Universal-3.6 Pro.
  - **Reference text:** edit script lines 05, 10, 27, 30 and 32 to match what Q said, then re-score 0.3. That's done in its own commit; see the entry below.
  - **Handoffs (1.2):** I gave no recommendation here, only a lean: Line 09's "monitor ramp when you get there" suggests the handoff point. Q's "agreed with recommendations" is recorded as **provisional: a handoff takes effect at the handoff point**. Confirm with Q when the task that implements handoffs is planned.
  - **Correction hold-shorts (1.2):** a correction's hold-shorts replace the whole list, as built.
  - **`runway-entry-unprotected` (1.4):** stays an error.
  - **Runway direction (1.4):** each runway is used in one direction per configuration, as built.
  - **`default` configuration (1.4):** add the field. That's done in its own commit; see the entry below.
  - **Parking off the ramp (1.4), new scope:**
    - Q confirmed JFK has ground-controlled parking that isn't on a ramp lane, e.g. the South Hardstand.
    - Aircraft also need to taxi to **hangars**.
    - Neither fits today's format or commands:
      - The validator requires every gate to sit on a ramp lane.
      - A `taxi` can only go to a runway, `ramp`, `pad` or `penalty`.
    - The PRD doesn't mention either yet.
    - Not built. Where it goes is Q's call. I recommend folding it into 1.5, since the real locations arrive with the JFK data.
- 2026-11-14 — **Script reference edited and 0.3 re-scored**, as Q agreed:
  - The `say` text of 05, 10, 27, 30 and 32 now matches what Q recorded: "right on Kilo Echo", "to Terminal Eight", "say it again" and "expect twenty thirty minutes". Line 32's readback became "twenty to thirty minutes".
  - Line 10 was a judgment call. 4 of the 6 candidates heard "to", including the two most accurate; Universal-Streaming English heard "into".
  - Verified:
    - The script still parses (34 lines).
    - `stt-bench --rescore` exited 0, with no API calls (the spend total stayed $0.230).
    - In every results file, only `say`, `score`, `summary` and `updatedAt` changed, and only on those 5 lines.
    - Critical tokens and latency are identical.
  - New WER: Universal-3.6 Pro 0.2%, gpt-transcribe 0.7%, gpt-live-transcribe 1.4%, Nova-3 2.3%, Universal-Streaming English 4.1%, Flux 8.2%.
  - Not re-scored: Flux's no-padding first pass, kept for history.
  - **For 0.4:** line 32 now states a delay range, but 1.2's `delay N` takes one number. 0.4 decides: score the lower bound, or add a range form.
- 2026-11-14 — **`defaultConfiguration` added to the airport format (1.4)**, as Q agreed:
  - It's a top-level field naming one of `configurations`, and overrides can `set` it. That matters because an OSM-derived base has no configurations, so the JFK overrides file adds them and sets the default.
  - I put it at the top level rather than as a `default: true` flag on each configuration, so "two defaults" can't happen.
  - Validator:
    - **Error** `unknown-reference` if it names a configuration that doesn't exist.
    - **Warning** `no-default-configuration` if the airport has configurations but no default. That matches `no-configurations`, which is also a warning.
  - TEST.json defaults to `west`. `validate-airport` marks the default in its summary.
  - Verified:
    - Each new test failed first: the loader rejected the unknown `set` key, and then no warning was raised.
    - `npm run validate-airport -- TEST`: `OK … (0 error(s), 0 warning(s))`, showing `west (default), east`.
    - `npm run typecheck`: exit 0. `npm test`: 135 of 135 passed.

- 2026-11-14 — **Parallel cycle 3.** Q directed 0.4 and 1.8 to run at once with parallel subagents (Opus). The owned paths are in `~/.claude/plans/zany-snacking-llama.md`. 0.4 imports `src/sim/terse.ts` read-only (spike → src is allowed; src → spike isn't). I added the spike's `interp-bench` script centrally.
- 2026-11-14 — **Q's decisions before cycle 3:**
  - **Taxi routes are spelled out in full (1.8).**
    - The route names every taxiway.
    - After the last one, the aircraft only takes the destination's own way in: the departure line, the ramp entrance stub, or a pad lead-in.
    - A gap is "unable".
    - With no turn given, it turns the way that reaches the next taxiway. If both ways do, the pilot asks.
    - Recorded as [Q] in PRD §7 and §14. I recommended this over letting the pilot finish the route, because it can't add a runway crossing the player didn't plan.
  - **Delay ranges: lower bound only.** Line 32's "expect twenty thirty minutes" is scored as `delay 20`. The command format is unchanged.
  - **Hardstands and hangars fold into 1.5.**
    - PLAN 1.5's Scope and Acceptance now cover them: the format, 1.2's `Destination` and 1.8's routes.
    - 1.5 now also depends on 1.8 for those routes.
    - PRD §8.1 and §14 record them as [Q].
  - **ElevenLabs upgraded to Starter** (Q). Not yet confirmed: whether library voices now work through the API. 0.6 checks that before relying on them.

- 2026-11-14 — **1.8 choices** (reference: the header comment of `src/sim/route.ts`):
  - **API:** `resolveRoute(index, taxi, { node, arrivedVia, terminal })` returns one of:
    - `path`: nodes, edges, `lengthM`, every hold line passed, where each clearance hold-short applies, and the destination
    - `ambiguous`: the node, the taxiway, and the edges both ways
    - `unable`: a reason
    - A bad start position throws, because that's a caller bug.
  - **Own way out:**
    - If the aircraft isn't on the route's first taxiway yet, it continues forward along its current taxiway, or along unnamed edges, to where that taxiway begins.
    - That's how it leaves a pad, a ramp stub, an exit taxiway or a departure line.
    - **Q decided (2026-11-14) that the way out never crosses a runway.** It's unable instead ("reaching B means crossing runway 9/27 on D, which the route doesn't name"). Naming the taxiway it's on makes the crossing part of the route.
    - I added that rule and its test (red first), after the agent.
  - **Rules the agent chose:**
    - Only `taxiway` edges are routed.
    - It turns at the first junction and never skips one.
    - A turn with no heading is unable.
    - "R:A" while already on A is unable.
    - Ramps match terminal ids, and holding areas match their ids (no spoken-name field yet).
    - It ends at the nearest pad or penalty-box spot.
    - A runway hold-short target also matches the departure line's front hold.
  - **TDD:** the agent says that 3 times it wrote two tests before running either, and a type error slipped past Vitest until a typecheck. It fixed that, and typechecked after every step from then on.
  - **TEST.json's description corrected:** under the strict rule, the B–E loop isn't ambiguous, because E1 and E2 must be named. The fixture makes the ambiguous case. Validation is unchanged: 0 errors, 0 warnings.
  - **Follow-ups for later tasks:**
    - **1.5:** spoken names for holding areas; name JFK's unnamed ramp stubs in overrides, or they're unreachable; time the search on KJFK, since it branches at every fork, and cache if it's slow.
    - **1.6:** LGA lanes that ground controls must be imported as `taxiway` edges.
    - **1.9:** starting mid-edge (pass the node ahead), and where exactly to stop before a hold node.

- 2026-11-14 — **0.4 findings and choices:**
  - **Recommendation for 0.6: prompt context, not tool calls, with gpt-6-luna** (strict structured output).
    - Accuracy, prompt approach: 97.0% exact on perfect text, 93.9% on Universal-3.6 Pro, 97.0% on Nova-3, and 83.3% on 12 perturbed lines.
    - Every answer had a valid shape.
    - It fixed 36 of 36 misheard callsigns from context.
    - Cost: $0.10/hr at peak.
  - **Tools never helped.** They were no more accurate, and worse on Haiku. They took 2.0–2.25 round trips, for 2.3–2.9 s medians against 1.1–1.3 s. This confirms PRD §6.1's lean.
  - **Neither model meets the 0.4 s budget: 0 of 1,644 samples did.**
    - Both have about 0.9 s of fixed time per request; output length adds 0.25–0.4 s.
    - OpenAI's processing header puts about 1.14 s of gpt-6-luna's 1.24 s on the server.
    - The loop median estimate is about 1.55 s against 1.0 s.
    - A terse-answer experiment cut gpt-6-luna to a 762 ms median, at 83.8% accuracy on an untuned prompt.
  - **Haiku 5.5 can't use structured output for this schema.**
    - Anthropic returns HTTP 400 "The compiled grammar is too large", although the schema is within the documented limits.
    - Removing the `taxi` or the `correction` branch makes it compile.
    - As plain JSON, Haiku is invalid on 4–14% of prompt answers (it writes a sentence first) and 81–90% exact on real transcripts.
    - Recommended: drop it for 0.6.
  - **Choices:**
    - OpenAI uses explicit cache breakpoints. Automatic mode also cached each call's changing part, at 1.25×.
    - The schema flattens `Destination` and `HoldShortTarget` to `{kind, name}`, with the rest enforced by `interp/shape.ts`. The JSON is identical.
    - A decoy flight, DAL40 "Delta forty", makes "Delta for" a real test.
    - The perturbed set is 12 lines, mostly real mishearings from 0.3.
  - **Caveat:** the agent wrote the prompt after reading the script, and its three examples resemble lines 01, 18 and 26, so live accuracy on new phrasing will likely be lower.
  - **Incident (contained):** a relative `--out` path created `spikes/voice-loop/spikes/…` with one partial result file. The agent stopped, listed it twice, and removed only that file and its empty directories. I confirmed the directory is gone.
  - **Q agreed with the recommendations (2026-11-14):**
    - **Latency budget:** 0.6 measures gpt-6-luna live, and may try a tuned terse-output prompt. PRD §6.3's 0.4 s interpreter budget and 1.0 s total are revised from 0.6's numbers, not before.
    - **Line 22's "sit tight"** is a pleasantry, with no hold. The expected command already has none.
    - **Phase 2 adds an "unintelligible" result** to the command format, so the pilot can say "say again" instead of the model inventing a command (PRD §6.1).
    - **Routes from speech** are checked against the airport graph before the readback (0.6 or Phase 2), because transcript commas can split or merge taxiway names.
    - Haiku 5.5 is dropped for 0.6.

- 2026-11-14 — **0.6 setup and Q's choices:**
  - **No gpt-6.1-terra run** (Q). Q had thought it was below Luna. It's OpenAI's mid-tier model: $1 input, $0.05 cached and $5 output per million tokens, checked on OpenAI's model page.
  - **Live transmissions use situation cards** (Q).
    - About 24 cards each describe a situation and the intent, not the wording.
    - Q says each one their own way and marks Y or N for "understood me".
    - This tests phrasing the 0.4 prompt never saw.
    - The page rotates speech-to-text × voice provider.
  - **Built by an Opus subagent**, as in the earlier cycles, with me verifying. I verify through a replay mode that streams the 34 test-set recordings through the same pipeline.
  - **Set up centrally:**
    - `.gitignore` gains `spikes/voice-loop/live/audio/` (Q's live recordings, kept for offline re-scoring).
    - The spike gains a `live` script.
    - The spike tsconfig now also checks `interp/**` and `live/**`. Typecheck still exits 0.

- 2026-11-14 — **0.6 build: choices, findings, and an account change:**
  - **ElevenLabs Starter allows library voices.** But the first API request with a library voice takes about 5 s and **adds the voice to Q's "My Voices"**.
    - The agent added two that way, "Jon - Natural Authority" (shown as Rob) and "Russell Flemming", without asking Q first. Reversible.
    - The server warms every voice at startup, so no transmission pays the 5 s.
    - The agent recommends keeping both until the voice pick is final.
  - **Cartesia ran out of free-plan credits** during my verification. Q upgraded to Pro ($5/mo, 100K credits).
  - **Replay** (170 transmissions: all 34 lines × 5 combinations, including Cartesia over HTTP for the transport comparison):
    - Accuracy: 96.4% exact (159/165) and 100% valid. All 6 misses are on Nova-3's unpunctuated transcripts (lines 10, 22 and 29, the patterns 0.4 found).
    - Latency, median / p95:
      - final transcript 119 / 225 ms
      - interpreter 1,373 / 2,520 ms
      - first voice byte 162 / 278 ms
      - end to end 1.68 / 2.73 s, with 0 of 170 within 1.0 s
    - Cost: $1.79–$2.63/hr at peak, under both caps. Measured per transmission: 6.06 s of player audio, 71 readback characters, 59 output tokens.
  - **Terse-output experiment** (68 logged transcripts): a tuned terse prompt got 92.6% exact at an 826 ms median, against strict JSON's 98.5% at 1,294 ms. That's about 0.45 s faster for about 6 points of accuracy.
  - **Cartesia's "slow third" from 0.5 didn't recur** on either transport: requests ≥ 300 ms were 1/68 over WebSocket and 0/34 over HTTP. WebSocket is the live default.
  - **Connection handling:**
    - Deepgram opens per transmission at key-down; the 317 ms connect is hidden by the hold.
    - AssemblyAI keeps one long-lived session with a `ForceEndpoint` per turn, which avoids the free tier's 5 sessions/min. 68 turns, with no split or lost turn.
    - HTTP providers get keep-warm pings, an unauthenticated GET every 2.5 s. Node's fetch drops idle sockets after about 4 s.
  - **Cards:** 25 situation cards covering C1–C10 and C12, each with its own flight states, built from 0.4's prompt pieces. A balanced plan gives each voice 4–5 cards.
  - **The agent's provisional picks** (for Q's session to confirm):
    - Speech-to-text: Universal-3.6 Pro, long-lived, which scored 66/66 in replay.
    - Interpreter: gpt-6-luna with prompt context and strict JSON.
    - Voice: Cartesia over WebSocket, pending Q's ears. ElevenLabs is $0.80/hr cheaper.
  - **Open for Q:**
    - Keep the two auto-added ElevenLabs voices?
    - Tune voice speeds before the session? Daniel measured 115 wpm and Russell 205, against Q's 165. The agent recommends tuning by ear after the session, in `live/voices.ts`.
    - Revise the PRD §6.3 targets after the live numbers. The agent's provisional suggestion: interpretation about 1.3 s, end-to-end median about 1.7 s.

- 2026-11-14 — **Q's live session and sign-off (0.6):**
  - **Live results:**
    - End to end: median 2.20 s, p95 2.70 s; 0 of 29 within 1.0 s.
    - By stage: interpreter 1.58 s median (79% of server time), Nova-3 106 ms, Universal-3.6 Pro 328 ms on its long-lived session (slower than in the replay), Cartesia 147 ms, ElevenLabs 177 ms, browser output about 0.18 s.
    - Q found the responsiveness "pretty good" and liked the variety of voices.
  - **Accuracy:**
    - Q marked 23 of 25 understood.
    - Exact match against the cards was 60%, mostly because the model correctly followed what Q actually said rather than the card's wording.
    - The real errors, both marked N by Q: "Juliet, Bravo" merged into `JB` (Nova-3's punctuation), and a route-plus-turn correction returned as a turn-only fix.
  - **Q's picks:**
    - Speech-to-text: Nova-3, for its live latency, with the route check catching merged names.
    - Interpreter: gpt-6-luna, prompt context, strict JSON.
    - Voices: both providers, leaning Cartesia. About two thirds of flights get Cartesia (Sebastian, Derrick, Gary) and the rest ElevenLabs (Daniel, Rob, Russell). Q kept all six, including the two auto-added library voices.
  - **Targets (Q):** PRD §6.3 and §11 now say a v1 median ≤ 2.0 s and p95 ≤ 3.0 s, with an interpreter budget of about 1.5 s. 1.0 s stays the long-term goal. The cost caps are unchanged; the picked mix is about $2.38/hr at peak.
  - **For Phase 2:**
    - the terse-output interpreter (about 0.45 s faster) plus the route check against the airport graph, to reach 2.0 s
    - per-voice speed tuning by ear (Daniel and Gary are slow, Russell fast)
    - shifting new flights to the other voice provider when one runs low on included characters
    - not checked: whether ElevenLabs Starter allows overage

- 2026-11-14 — **Parallel cycle 5, and 1.5 split around Q's map answers.**
  - Q directed 1.9 and 1.5 to run at once (Opus subagents). The owned paths are in `~/.claude/plans/zany-snacking-llama.md`.
  - Q chose "map sheet first", so 1.5 runs in two stages:
    - **1.5a (now):**
      - Import JFK from OpenStreetMap, and fill in everything that has a source.
      - Render a labelled map of the imported data (`npm run render-airport -- KJFK`).
      - Write `docs/airports/KJFK-questions.md`, using the data's own names.
      - 1.5 then goes to Blocked on Q's answers.
    - **1.5b (after Q answers and 1.9 is done):**
      - Apply the answers.
      - Add hardstands and hangars to the format, `Destination` and `resolveRoute`.
      - Pass 1.5's full Acceptance.
  - 1.5b waits for 1.9 because it edits `src/sim/` (`commands.ts`, `terse.ts`, `route.ts`), which 1.9 builds on.
  - The root `package.json` gained `import-airport` and `render-airport` scripts, set up centrally.

- 2026-11-14 — **1.9 choices** (reference: `src/sim/sim.ts` and `movement.ts`):
  - **API:** `createSim`, `addAircraft` (at a node, or mid-edge), `applyCommand`, `step`, `getAircraft`/`listAircraft`, `drainEvents` and `stateHash`. Events are a typed union, each with its tick.
  - **10 Hz tick.**
  - **Speeds and braking:**
    - 20 kt on straights, ±10% per pilot from the seeded RNG, which is the RNG's only use so far.
    - Turns: 20 kt at 10°, 10 kt at 45°, 5 kt at 180°.
    - Accelerate at 0.5 m/s², brake at 0.6 m/s² planned, with a 1.5 m/s² hard limit for hold position.
    - Basis: commonly cited Boeing figures (20 kt normal, 10 kt for turns over 45°), found only in pilot forums. The rest is the agent's own reasoning.
  - **Spacing:** 20 m nose to tail. An aircraft whose wings are over a junction blocks it.
  - **Holds:**
    - The nose stops exactly on the hold node, which settles 1.8's follow-up.
    - ILS, LAHSO and intermediate holds stop the aircraft only when a clearance names them.
  - **Unable or ambiguous** keeps the current clearance and emits the event.
  - **Extra rules:**
    - A clearance that would put a hold inside the hard braking distance is unable, so the sim never runs a hold line.
    - A later runway hold-short withdraws an earlier crossing of that runway.
    - Corrections keep the progress already made where the taxied route still fits.
  - **Not handled:**
    - two aircraft converging on a free junction at once (1.12's collision check must catch it)
    - right of way and gridlock
    - rigid footprints in turns
    - hashes stable across JS engines (they're stable run to run on one engine)
  - **TDD:** the agent says about 9 tests passed on their first run, because the logic already existed. It confirmed each with a temporary mutation that made it fail. It wrote one rule before its test, then confirmed it the same way. It found and fixed one real bug with a red test first.
  - **Open for Q:**
    1. Should `continue` also release the next taxiway hold-short ahead, not only one it's stopped at? The agent recommends yes.
    2. A new taxi keeps earlier crossing clearances unless it holds short of that runway. Keep this, and note it in `docs/terse-syntax.md`? The agent recommends yes.
    3. A correction's `cross` replaces the latest unused crossing. Keep it? The agent recommends yes.
  - **Follow-ups:**
    - Test a hold line protecting two runways, and a moving aircraft with no clearance braking, on KJFK (1.5b or 1.10). TEST can't exercise either.
    - Profile the 300 m traffic lookahead at the start of 1.14.

- 2026-11-14 — **1.5 stage a choices** (reference: `docs/airports/KJFK-notes.md`):
  - **One Overpass fetch:** 5,176 elements, every type count matching research §1.2. The raw file is 1.70 MB and gets committed, so re-imports run offline.
  - **OSM → format:**
    - A taxilane becomes `taxiway` when a taxiway shares its name, otherwise `rampLane`.
    - Ids are derived from OSM, so an OSM re-split fails loudly instead of silently pointing elsewhere.
  - **Topology repairs** (generic rules, each reported by the importer):
    - Z and KD crossed 13R/31L with no shared node; now joined.
    - Ten taxiway ends stopped 0.2–2.2 m short of a runway centerline; now joined to it.
    - The research doc's "one connected graph" missed these.
  - **Hold ownership:**
    - Each hold protects the nearest runway centerline, facing it along the shortest way that crosses no other hold.
    - All 45 chart runway/taxiway pairs have a protecting hold, and all 77 runway holds face their runway from 60–160 m.
    - No JFK hold protects two runways, so 1.9's two-runway follow-up can't be tested on KJFK either.
  - **Gates:** a stand within 150 m of a terminal building, nearest to it. That gives 161 gates: T1 14, T4 64, T5 33, T7 11, T8 39.
  - **Sourced overrides:**
    - closures of Z (between Y and 4L/22R) and VA (between the T7 apron and A). D has nothing to close; OSM's D ends at C.
    - displaced thresholds from the Chart Supplement
    - tower positions
    - the 31s configuration as the default
    - one approach hold removed
    - the "CAT 2 HOLD" set to protect 4R. Q15 asks Q to confirm.
  - **Airlines per terminal:** from jfkairport.com, fetched 2026-11-14. **The IATA→ICAO conversion is the agent's own knowledge, not sourced.** Q can spot-check it, or accept it.
  - **Route timing on KJFK:** `resolveRoute` medians are 0.04–0.26 ms, so 1.8's branching worry doesn't matter at JFK's size and no cache is needed.
  - **For Q (also in the sheet):**
    - KE meets 13R/31L only about 100 m past the 31L end, but that threshold is displaced 995 m. So the PRD's "clear of 31L at Kilo Echo" may not suit a 31L landing (Q8).
    - Two missing runway holds: D north of 13L/31R, and FA onto 4R/22L (Q12).
    - The remote stands east of T4 (Q16).

- 2026-11-15 — **1.5 stage a: verification, kept here because 1.5 isn't done yet:**
    - **Deterministic:** the offline re-import (`npm run import-airport -- KJFK`, no `--fetch`) is byte-identical to the agent's `KJFK.json` (`cmp` exit 0, sha256 `4f40b1a1d526…`).
    - **Validator gaps:** `npm run validate-airport -- KJFK` fails as expected, with 164 errors and 146 warnings in exactly the agent's seven categories, each mapped to a question:
      - `gate-unreachable` (161) and `ramp-boundary-undeclared` (143): Q7
      - arrival exits (2): Q8
      - VA disconnects part of the T7 ramp (1): Q11
      - the 31L departure line (1): Q1 and Q2
      - no pad or penalty box: Q3 and Q4
    - **Tests:** `kjfk.test.ts` 4 of 4. `npm run typecheck` exit 0. `npm test` 195 of 195.
    - **Map:** loads in Chrome with no console messages, and no network request besides the file itself. Its layout matches JFK: four runway pairs, labelled displaced thresholds, and T1/T4/T5/T7/T8.
    - **Scan:** 0 key or personal-info hits across 28 files. The raw snapshot records only the generic User-Agent.

- 2026-11-15 — **Q's KJFK answers** (in `docs/airports/KJFK-questions.md`, with the follow-ups at the end). The main ones:
  - **31L departure line:** Z from n4057398125 to the front hold h8025529445. It can extend back along Y and the northern part of Z for a longer queue. Exits: H, then J.
  - **Closures:** the Z and VA closures are temporary, so they're ignored. Both overrides come out.
  - **Pads and penalty box:**
    - the Kilo pad (apron west of K between K1 and K2) and the Zulu pad (apron by Z at n8025529446), 3–4 aircraft each
    - the penalty box ("Quebec box"): the Q loop by Q1 plus the de-icing spots
  - **The South Hardstand** is a separate destination that ground controls. Its spoken name isn't settled.
  - **Remote stands east of T4** are T4 parking that the ramp handles, like gates.
  - **Hangars:** "company hangar" is the usual phrase; the aircraft's company decides which hangar. Each is reached from its nearest taxiway.
  - **Ramp check-in points per terminal:** 23 points, in Q7.
  - **Names:** NA and TT for the unnamed stubs. Keep all the doubtful names; ignore the X glyphs. No charted name is missing: the curved connectors are unnamed and serve turns.
  - **Runway holds:** add them on D (north of 13L/31R) and FA. Accept all the derived choices in Q15, including approach holds for 31R.
  - **Arrival exits:** the lists left in Q8. 31L: MB, MC, MD, PA, PC, PD, PE, PF. 31R: D, two unnamed, WW, W, unnamed, V, C5, U3, C3, U2.
  - **Route rule change (my reading of Q6):** an unnamed connector between two consecutive named taxiways counts as the turn between them. Stage b updates `route.ts` and its tests.

- 2026-11-15 — **1.5 stage b choices:**
  - **Format:**
    - Holding areas gain `spokenNames` and a `hardstand` kind (with required `entrances`).
    - A new 14th collection, `hangars` (`airlines`, `spots`), one per airline.
    - `runwayExits.taxiway` is now optional, for unnamed exits.
  - **Commands:** `Destination` gains `hardstand` and `hangar`; a null hangar means the aircraft's company hangar. Terse: `taxi hardstand|hangar [name] via …`.
  - **Routes:**
    - **Unnamed connectors count as turns** (Q6): a simple chain of open, unnamed taxiway edges, no forks, no runway node, ≤ 250 m, no turn sharper than 90°, and only where the two taxiways don't meet directly.
    - A turn direction is measured through the connector.
    - `RouteStart` gains an optional airline.
  - **Ramp boundary:** now a generic importer rule. It floods out from the runways and stops at the overrides' check-in nodes. The base file therefore depends on the check-in points: changing them means re-importing.
  - **Hand-placed data:** spot nodes and lead-ins for the pads and hardstand, each checked against aprons and for crossings.
  - **TDD:** some rules were implemented before their tests, and most connector tests passed on their first run. The agent mutation-checked each rule; two survived their mutation, so it added tests that catch them. One test first passed for the wrong reason, which a mutation exposed, and it was fixed.
  - **Open for Q:**
    1. The South Hardstand's spoken name (defaulted to "South Hardstand" and "hardstand").
    2. The FA hold sits at the FA/FB merge, 39.5 m from 4R/22L (FA's last edge is inside the runway's safety area).
    3. The VA check-in point is set to "both" (Q's sheet said "closed", but Q also said to treat VA as open). SA has one node; "A10/H" is named A10.
    4. Spot-check the hangar ICAO codes (SIA, FDX, UAL are the agent's own knowledge). DHL has no airline. Both FedEx buildings form one hangar.
    5. The 31L line's longer queue is modelled as the line's full extent. The H exit takes the west branch.
  - **Follow-ups:**
    - The sim (`apply.ts`) doesn't pass the aircraft's airline to `RouteStart` yet, so "taxi hangar" with no name is unable in the sim (1.10 or 1.11).
    - 0.4's spike schema lists only the old destination kinds.
    - Terse can't type multi-word spoken names, so one-word ones (Kilo, Zulu, Quebec) were added.
    - Stands 75–77, 78A, H12 and H13 aren't on OSM's graph.

- 2026-11-15 — **Parallel cycle 7: 1.6, 1.7 and 1.10.** Q asked for 1.6, 1.7, 1.10 and 1.11 together. 1.10 and 1.11 both need the same new sim-core parts: role, airline, who controls the aircraft, motion outside the taxi logic, their own state, a slot in the tick, and events. So **Q chose 1.10 now and 1.11 next cycle.** The tower agent designs those parts and documents where the ramp fits.
  - **LGA's hand-picked data (1.6): the agent's sourced picks** (Q), not a map sheet. Each pick is cited in `docs/airports/KLGA-notes.md`, and the doubtful ones are listed for Q.
  - **Each agent works in its own git worktree** (my call). One `tsconfig.sim.json` covers both `src/airport/` (1.6) and `src/sim/` (1.10), so in a shared tree one agent's half-done edit would break the other's checks. I merge the diffs onto `main` in the order 1.6, 1.10, 1.7.
  - **Merge:** each worktree's diff applied cleanly (`git apply --check`), and its new files were copied by name. Typecheck and the full suite passed after each merge: 239, then 264, then 295. The worktrees live under `.claude/worktrees/`, which shows as untracked in `main`; it must never be committed.
- 2026-11-15 — **1.6 choices** (reference: `docs/airports/KLGA-notes.md`):
  - **Format unchanged.** `src/airport/` and TEST.json are untouched. `docs/airport-format.md` gains two import notes.
  - **Four JFK-only importer assumptions, now generic rules:**
    1. **Intersections:** a runway hold also protects another runway whose centerline is nearer to where its way enters the runway than the hold stands from its own runway. At LGA, AA's hold now protects both runways (HS 1).
       - **At JFK this changes one hold:** K4's h5969626557 now protects 13R/31L as well as 4L/22R. K4 enters 4L/22R 75.6 m from 31L's centerline, inside JFK's own LAHSO marks (85–87 m), so I believe it's correct. That makes 1.5's note "no JFK hold protects two runways" stale; the K4 hold can test 1.9's two-runway follow-up.
    2. **Holds on a runway's centerline** are imported (LGA has four), instead of being dropped as mistakes.
    3. **A hold at a fork** guards every branch to the runway, up to 1.5× the best branch's length. This adds two holds on D at LGA.
    4. **A terminal can be several buildings,** set by `areas.patch` in the overrides. LGA's Terminal B gates went from 0 to 21. `render-airport` now applies the same options, so its overlay matches the data.
  - **Sourced picks:**
    - **Default `22-13`** (land 22, depart 13), from the FAA LGA capacity profile.
    - **Terminals:** B and C with their airlines, from laguardiaairport.com. The IATA→ICAO mapping is the agent's.
    - **Tower:** one position, 118.7 (Chart Supplement).
  - **Picks from the geometry** (unsourced):
    - the 13 line on P with exits BB then G
    - the 22 exits E, C, Y and B
    - 15 check-in points at the alley mouths. Lanes 1–3 are ground's taxiways.
  - **Left out:**
    - the Marine Air Terminal (no airline uses it)
    - lane 14 (OSM has no pavement for it)
    - Twy F's indefinite closure (OSM's F never meets Y)
    - a stray 5 m taxilane
  - **Terse:** a numeric lane needs `#` (`taxi 4 via #14 B`), per the existing rule.
  - **TDD:** two tests were written together. One test was changed to match the final design (stubs from A stay taxiways), and one route was switched around the bug below.
  - **Open for Q:**
    1. Which LGA lanes does ground control? Lanes 1–3, with the ramp boundary at the alley mouths, has no source.
    2. Land 22, depart 13 as the default? The same FAA profile says LGA has no dominant configuration, and its data is from FY2009–10.
    3. The 13 line (P, exits BB then G) and the 22 exits (E, C, Y, B)?
    4. Terminal A: keep it out, or model it with no airlines?
    5. Lane 14: hand-place it, or leave it out?
    6. Twy F "closed indefinitely": model it or ignore it?
    7. Accept the KJFK K4 hold change?
    8. The ICAO codes, e.g. POE for Porter and FFT for Frontier.
  - **Follow-ups:**
    - **A route bug in 1.5's connector rule** (`route.ts`). At LGA, `taxi 13 via #1 R:B P` is unable: an unnamed fillet off lane 1 counts as the turn onto B before lane 1's real junction with B.
    - Stands 26 and 46 end on a lane without sharing its node; a generic repair would recover them.
    - `KJFK-notes.md`'s "no JFK hold protects two runways" is now stale.
- 2026-11-15 — **1.10 choices** (reference: `tower.ts`'s header):
  - **Shared sim-core design**, for 1.11:
    - **Each aircraft gains** `role` (departure or arrival), `airline` (ICAO or null), `controller` (ground, tower or ramp), `motion` and `airborne`.
      - Under `motion: 'controller'`, `movement.ts` skips the aircraft and its controller moves it, backward too, for pushback.
      - Airborne aircraft are skipped by see-and-avoid and are in no runway area.
    - **New statuses:** `on-final`, `landing`, `lining-up`, `lined-up`, `taking-off`, `airborne`.
    - **State:** `world.tower`, plain JSON, so the hash covers it.
    - **The tick:** tower spawns and decides, then everyone's place is taken, ground taxiing moves, tower moves, then runway areas update.
    - **The ramp's place,** documented on `World`: a `world.ramp`, `rampDecide` after `towerDecide`, `rampMove` beside `towerMove`. Ramp-lane taxiing can use a ramp-made clearance under `motion: 'taxi'`.
    - **Transmissions to an aircraft not on ground's frequency** get `not-on-frequency` and change nothing.
    - **After takeoff:** `took-off` at lift-off (1.12's departure count), then the aircraft is removed at the far end with `departed`. `removeAircraft` is public.
  - **Values** (most are the agent's own reasoning; those from memory are flagged in the header):
    - **Arrivals:** 135 kt on final, spawning at 5 NM, decision 20 s out, touchdown 300 m in.
    - **Rollout:** braking 1.2–3.5 m/s², with exits chosen within that range.
    - **Spacing:** 60 s between takeoff rolls, 120 s behind a heavy, and at least 100 s between arrivals.
    - **Tower:** the beat is 3 s; the crossing window is an arrival within 80 s of its threshold; an unused approval lapses after 60 s.
  - **Runway rule:** each runway is one resource, and a held crossing goes before a departure that hasn't started to line up.
  - **The tests found three bugs,** each fixed with a failing test first:
    - JFK crossings were never held: holds stand a few edges short of the runway.
    - Arrivals rolled to exits too far away.
    - A lined-up departure and a held crossing could wait for each other forever.
  - **TDD deviation:** the agent wrote most of `tower.ts` before its tests. Every test that passed on its first run was mutation-checked: 19 mutations killed. Two survived:
    - one is equivalent on this data
    - the other led to a new test, which kills it
  - **Out of scope, as briefed:** release windows, the pilot's "still holding short" call, and 1.9's three open questions (behaviour unchanged).
  - **Open for Q:**
    1. **TEST's runway 36 can't take arrivals:** its only exit, F, is 700 m in on a 1,400 m runway, which needs 6 m/s² of braking. Lengthen 18/36, move F, or leave 36 unusable? For now, a 36 arrival throws a clear error.
    2. **Throughput on a mixed runway is low:** about 13 takeoffs an hour on 31L alongside 15 arrivals. 1.14's peak of 41 departures an hour won't fit. Relax the one-resource rule, or keep reliability over throughput for v1?
    3. 1.9's runway-area rule counts an edge touching an intersection as on both runways. That's conservative, and makes intersecting runways dependent. Changing it affects 1.12.
    4. A handoff to tower anywhere but a departing runway's hold does nothing, silently. Should the pilot say "unable"?
    5. Tower doesn't check that a crossing's far side is clear. That's safe, but it can jam.
    6. Derive the airline from the callsign (DAL4 → DAL)? Today it defaults to null.
    7. For 1.12: skip airborne aircraft's footprints; on final, the footprint sits at the runway end.
- 2026-11-15 — **1.7 choices:**
  - **Canvas 2D:** labels are drawn in screen space at a fixed size, redrawing every frame is cheap for 1.13's live aircraft, and one projection serves both drawing and later click-to-select.
  - **Dark radar theme.** Taxiway labels are yellow on black and runway signs white on red. Departures are blue, arrivals green, and delayed magenta, the same colours as the runway-use marks.
  - **Labels** have zoom thresholds and priorities, and never overlap. A taxiway's size check uses its whole same-named stretch.
  - **Airports** load lazily through `import.meta.glob`, using `src/airport/load.ts`.
  - **Wired by me after the merge:**
    - The map's role now comes from the sim's `role`. "Delayed" is a caller flag, since the sim doesn't track delay yet.
    - The demo spawns carry their sim roles.
    - KLGA was added to the airport list.
    - Each change came test first (failing, then passing). 297 of 297.
  - **TDD:** two pairs of tests were written together. `draw.ts`, `map-view.ts` and `main.ts` have no unit tests; they were checked in Chrome. Four tests that passed on their first run were mutation-checked.
  - **Open for Q:**
    1. **Is the South Hardstand in the right place?** It draws in the west, by PB, from Q's Q9 aprons. Any fix belongs in the 1.5 data.
    2. Draw hold-short bars? 1.13's crossings will want them.
    3. "T4" or "Terminal 4" in the data block, plus the gate once one is assigned?
    4. Should the sim's aircraft view carry a destination for the label?
    5. Keep the dark theme, or use a light, chart-like one?
  - **For 1.13:**
    - The map doesn't refit when the window resizes (seen in Chrome).
    - The legend panel covers part of KLGA's 4 end.

- 2026-11-15 — **Q's answers after cycle 7:**
  - **1.7:** "map looks good on examination", which completes 1.7. I take that as covering 1.7's question 1, the South Hardstand's placement.
  - **1.10 Q1, throughput: too low.** "Even if only one aircraft can use the runway at a time, I would still expect one every ~2 minutes or so", so about 30 movements an hour on one runway. It gets better once several runways are active. Today's rate is about 13 takeoffs an hour alongside 15 landings.
  - **1.10 Q2:** lengthen TEST's 18/36, so 36 can take arrivals.
  - **The throughput target, clarified (Q):** "departures every ~2 min", so about 30 takeoffs an hour on 31L while it lands 15.
    - My probe measured today's KJFK 31L capacity with a full departure queue: 44 takeoffs an hour with no arrivals; 20 takeoffs and 15 landings at 15 arrivals an hour; 15 and 17 at 30 offered.
    - The "13 an hour" I first reported came from the 50-seed scenario. Its crossings at KE and its departure demand (about 24 an hour) held it below capacity.
  - **1.6 Q7: accept** the KJFK K4 hold change (h5969626557 protects 13R/31L and 4L/22R).
  - **The LGA picks (1.6 Q1–3):** the default configuration, ground's lanes, the 13 line and the 22 exits are "fine for format for now, may change later."

- 2026-11-15 — **Parallel cycle 8: 1.11 and the 1.10 follow-ups,** each in its own worktree (approved by Q).
  - Why together: the follow-ups touch `tower.ts`, its tests and one TEST node (`r2S`, the 36 end, far from TEST's ramp). 1.11 adds `ramp.ts` beside the tower, where `world.ts` documents.
  - **One existing test changes, by Q's decision:** tower's "fails loudly for 36" becomes "36 lands and exits at F".

- 2026-11-15 — **1.10 follow-up choices** (reference: `tower.ts`'s header):
  - **Measured first.**
    - With no arrivals: each departure took 78 s (34 s line-up, 5 s pause, 38.5 s roll), and the next could only line up at lift-off.
    - With 15 arrivals an hour: 75 s of each 234 s cycle had the runway idle, because of the fixed margin before the next arrival's decision point.
  - **New rules, from FAA JO 7110.65BB** (faa.gov HTML, fetched with curl after WebFetch got 403; subparagraph letters counted by the agent from the page's lists):
    1. **Line up and wait behind a departure on its roll** (3-9-4). The follower rolls once the leader is airborne 6,000 ft ahead (3-9-6a).
    2. **Landing rules replace the fixed margin.** No landing clearance while a departure is lining up or waiting (3-10-5e1). The arrival crosses the threshold only once the departure is airborne 6,000 ft past it, or past the runway end (3-10-3b, anticipated per 3-10-6). Intersecting runways keep the old rule.
    3. **Line up behind a landed arrival once its tail is past the line-up spot** (3-9-4c2(b)). The roll still waits until the arrival is clear (3-9-6b). Tower predicts that clear time by running the arrival's rollout forward; without the prediction, lift-offs ran up to 41 s later than estimated.
    4. **Interleave:** a takeoff counts toward letting the next arrival in only if no arrival on that end is still on final.
  - **Kept:** 60 s and 120 s roll spacing (the heavy's 2 minutes), and one departure lining up or waiting per runway end.
  - **TEST:** `r2S` moved from (900, −900) to (900, −1500). 18/36 is now 2,000 m, and F is 1,300 m past the 36 threshold (about 2.4 m/s² of braking).
  - **TDD:** the capacity and 36 tests failed first. The safety test's new checks went in together with the rule changes, and step 3 began as an experiment that was kept. Two mutations survived as equivalent with today's values: the 6,000 ft roll check can't fire, since rolls are already at least 45 s and 2,075 m apart.
  - **Open for Q:**
    1. **Lining up behind a landing aircraft** (3-9-4c2(b)) is allowed only with safety-logic alerting in full core alert, and not below an 800 ft ceiling or 2 miles' visibility. The sim allows it everywhere (weather doesn't affect v1). Without it, about 25 takeoffs an hour. OK?
    2. **Throughput is above target:** about 52 movements an hour on one runway, and 57 departures with no arrivals. Raise `DEPARTURE_SPACING_S` (60 s, the agent's value) if that's too busy.
    3. **At 30 arrivals offered,** departures win: 36 takeoffs and 20 landings. Is that the balance Q wants?
    4. **TEST 36 and 27 together aren't deconflicted:** 2–5 go-arounds an hour per runway. The intersecting-runway rules (3-10-4, 3-9-8) aren't modelled, and the safety test doesn't stream 36.
    5. **TEST 18 (east flow) still can't take arrivals:** its exits are at the touchdown point, or 700 m in. Its error also says "needs Infinity m/s²" for exits at touchdown.
    6. Not modelled: the 90 s limit on waiting in position, 3 minutes behind wake category A, and small-behind-heavy line-up.
- 2026-11-15 — **1.11 choices** (reference: `ramp.ts`'s header):
  - **State:** `world.ramp` holds streams and ramp aircraft records.
    - Departure phases: `at-gate`, `ready`, `pushback`, `pushed`, `taxi-out`; the record is dropped at check-in.
    - Arrival phases: `called`, `taxi-in`, `parked`.
    - A gate is taken while a record names it. New statuses `parked` and `pushing-back`. Events: `pushback`, `check-in` (with the handoff, taxilane and ATIS), `ramp-accepted`, and `arrived-at-gate` (1.12's arrival point).
  - **Ramp-lane taxi has no clearance**, unlike 1.10's suggestion. A clearance would need a gate destination kind that route.ts lacks, and would emit the player's `arrived`. So `movement.ts` lets ramp aircraft move without one.
  - **No deadlock, by reservation:**
    - Each movement (pushback with taxi-out, or a taxi-in) holds every edge its body will touch, plus their end nodes, from start to finish. It starts only when it can take them all.
    - So two movements never wait on each other.
    - An arrival waiting at its entrance stays ground's (PRD §4.3: "waits on the player's taxiway").
  - **Pushback:** tail-first out of the stand, turns of 135° at most, ending nose-on-node facing a forward way to the nearest ramp edge for the terminal. A stand fits a type only if its parked tail is farther from the junction than its half-span.
  - **Values (the agent's own reasoning):**
    - boarding 30–90 s
    - push at 1.5 m/s, accelerating and braking at 0.3 m/s², then 30 s to disconnect
    - ramp taxi 10 kt
    - the push search capped at 400 m; KJFK A320 pushes run 109 m median, 252 m at most
  - **TDD:** one test at a time, red first. Tests that passed first time were mutation-checked; two surviving mutations led to new tests that kill them. The performance refactors added no tests.
  - **Open for Q:**
    1. **Many gates can't be used.** At KJFK an A320 can use 123 of 184 gates, and a B77W 58. Of the 61 an A320 can't use, 29 stands are too short, 7 gate nodes sit mid-lane, and 25 have no pushback, mostly the last gate of a dead-end alley. Options: fix the 1.5 data, allow swinging the tail into a free neighbouring stand, allow pushing onto the taxiway stub, or accept it.
    2. **Ramp throughput is low:** whole-movement holds serialize conflicting movements at 2–4 minutes each, so the KJFK alley's 3 out and 3 in took 17–20 minutes. 1.14's peak may need movements to release what's behind their tail.
    3. **"No gate free" at a two-way handoff:** the waiting arrival, still ground's, blocks the departures that would free a gate, and only the player can move it. Nothing is said until Phase 3's "no gate yet" call. OK?
    4. A wide aircraft passing a short stand could overlap a parked aircraft's rigid footprint (for 1.12).
    5. Node reservation is conservative; keep it?
    6. An arrival handed off at an entrance that doesn't serve its terminal is silently not taken.
    7. Arrivals park forever, so 1.14 needs a sink (`removeAircraft` frees the gate).
    8. Fairness: a younger request can go ahead of a blocked older one.
    9. For 1.14's profiling: the per-tick work over every aircraft, parked ones included, dominates at KJFK.
  - **Merge:** the follow-ups first, then 1.11. Plain `git apply` was clean; the follow-ups changed only one doc comment in `world.ts`. 322 of 322 after both. Both worktrees and their branches are removed (0 unique commits), with `node_modules` intact.

- 2026-11-15 — **Q's answers after cycle 8:**
  - **1.11 Q1, unusable gates:** "probably need to let a pushback swing into neighboring stands and/or into taxiways."
  - **1.11 Q2, ramp throughput: "way too low."** "We will probably need to spend time improving the routing algorithms to allow for smaller 'locks' taken on taxiways, making movement more granular."
  - **Follow-up Q1:** lining up behind a landing aircraft everywhere is fine ("yes, good").
  - **1.11 Q3:** an arrival with no free gate blocking a two-way handoff is "ok for now"; "'no gate yet' will be here soon."

- 2026-11-15 — **Parallel cycle 9: 1.12, the ramp rework and 1.13 (partly),** each in its own worktree. Q asked for 1.12 plus up to three tasks worth starting now. By PLAN's dependencies only 1.12 is eligible. Q picked:
  - **The ramp rework.** Pushback may swing into neighbouring stands or onto taxiways. Granular locks replace whole-path holds; the target is the KJFK T4 alley's 3 out and 3 in in ≤ 8 minutes (17–20 today). It also covers 1.11 Q4 (short stands).
    - **Lock scope (Q):** ramp movements now. But "I can see a future where the player takes over as tower and auto-routing expands to cover all ground taxiing", so the reservation module is controller-agnostic and documents how ground would plug in.
  - **1.13, partly:** the browser app on 1.7's map, all but the counters.
  - **1.12's plan carries** 1.10's questions 3 and 7 (runway areas at intersections, airborne footprints).
  - **1.14 waits** for 1.12's checks and the reworked ramp. Tower's crossing-runway rules (TEST 36/27) were not picked.

- 2026-11-15 — **Q's answers during cycle 9:**
  - **False collisions (from 1.12's sweep): "Cross-shaped footprint + stand rule".** Collisions use the aircraft's plan shape (fuselage, wings, tailplane), not the span × length box. The ramp parks an aircraft only where its footprint clears its neighbours'. Both were handed to the running ramp-rework agent, which owns `footprint.ts` for this cycle.
    - Evidence: the 1.12 agent's sweep found false overlaps in a TEST departure queue at the aE corner (seeds 4, 13, 20 and 32), and between adjacent parked KJFK stands. My own check found 26 overlapping pairs with an E175 parked as an arrival at each of the 154 KJFK gates that take one.
  - **1.13:**
    1. **Add a sim export** saying which types can depart from a terminal, replacing the app's startup probe. After the ramp rework.
    2. **Log holding short** in the event log. Once voice arrives (Phase 2), Q expects the pilot to remind them "after a couple minutes" if they haven't been talking to them. PRD §4.2.5 says about 30 s at a departure hold; Q's "a couple minutes" is the general version.
    3. **Parked arrivals** must "either depart again, or go to the hangar (despawn)": a turnaround back into a departure, or a tow to a hangar that removes the aircraft. That's needed before 1.14's soak.

- 2026-11-15 — **1.12 choices** (reference: `rules.ts`, `score.ts`):
  - **Session:** `world.session` is running, or ended with the first cause and tick. A `session-ended` event is emitted once.
    - **After the end, `step` keeps advancing;** only the rules and score stop counting. Existing tests make aircraft overlap or cross on purpose.
    - A cause lists each aircraft with its controller, and an `origin` (`player`, `sim` or `mixed`). That's who controlled them, not whose fault it was.
  - **Collision:** any two ground footprints overlap. Airborne aircraft and those on final are skipped. A sim-caused collision ends the session too, tagged `origin: 'sim'`, so the bug is seen.
  - **Unauthorized crossing:** `entered-runway` with `cleared: true` and no current approval for that aircraft at that hold line, checked at the end of the tick.
  - **Gridlock:** a cycle of stopped aircraft, each within `RESTART_M` of its `blockedBy`, lasting `GRIDLOCK_S` = 60 s.
  - **Score:** departures at `took-off`, arrivals at `arrived-at-gate`. `getScore` gives the total, the rate per hour and the 15-minute peak per hour, each for departures, arrivals and combined.
  - **Open for Q:**
    1. Is `origin` (controllers only) enough for the end screen, or should fault be derived?
    2. A collision cause lists runway areas, so a crash on 27 at C also names 18/36 (1.10 Q3).
    3. Count an `entered-runway` with `cleared: false` too?
    4. Keep running after the end, rather than freezing `step`?
    5. An approval covers only its own hold line. Crossing the same runway at another line counts as unauthorized. OK?
- 2026-11-15 — **Ramp rework choices** (reference: the headers of `reservations.ts` and `ramp.ts`):
  - **`reservations.ts`, controller-agnostic:**
    - A movement is a body plus legs, cut into segments of about 10 m. Segments are granted ahead of the nose and given back behind the tail.
    - **Deadlock:** a banker's-style check grants a segment only if the moving records can still finish in some order.
    - Parked aircraft are permanent reservations. That's the occupancy-aware stand rule.
    - The header documents how an automated ground controller would plug in (Q's future "player as tower").
  - **Pushback:** a lane plan is used if one exists. Otherwise the tail may swing into a neighbouring stand, which the departure claims, or onto a taxiway (at most 80 m, only with no ground or tower aircraft within 250 m).
    - Of the 37 gates an A320 still can't use: 29 stands are too short, 7 gate nodes sit mid-lane (1.5 data), and 1 has no pushback.
  - **Cross footprint** (`footprint.ts`, Q): fuselage 0.11 L wide; wing the full span, from 0.30 L back, 0.40 W deep; tailplane 0.40 W across the last 0.20 L. These are the agent's proportions from published dimensions as it recalls them. `footprintOf` returns all 12 corners, with `.parts` for part-against-part tests.
  - **Arrival priority** (Q: "arriving plane should take priority unless the pushback is opening a gate for the incoming plane"):
    - A departure yields to arrivals taken in no later than its ready tick, which is a fixed set, so it can't starve. Q kept it that way.
    - A gate-freeing departure goes first.
    - Priority never interrupts a movement that's under way.
  - **TDD:** the ramp rewrite and the caching speedups had no test written first; the rewritten ramp tests were written after the code. Engine and footprint tests were mutation-checked.
  - **Merge:** 1.12 and the rework both added state to `world.ts` and `sim.ts`. I merged them by hand (`git merge-file`, 3 conflicts, both sides kept). 401 then passed once the session test was fixed.
  - **Open for Q:**
    1. Arrivals waiting at an entrance get no priority.
    2. Gate turnover: an arrival can't be assigned a gate whose departure is about to push, so the gate-freeing exception never happens at the ramp today.
    3. The stand rule holds a parked footprint's convex outline, not the exact cross, so some neighbours still can't be filled together.
    4. A taxiway push's reserved stretch ahead isn't seen by the player's traffic.
    5. T1-3's taxiway fallback is a 390 m push.
- 2026-11-15 — **1.13 choices so far** (reference: `src/web/game/`):
  - **Scheduler:** at most 8 ticks per frame; a larger backlog is dropped.
  - **Keys:** T requests a crossing, P pauses, Escape deselects or leaves the console.
  - **Traffic:** KJFK has 6 arrivals an hour per landing runway and 3 departures an hour per terminal. Airlines and types come from the agent's own table of about 35 airlines, from memory.
  - **Counters slot:** `Counters { observe(events, sim); read() }`, showing "—" until wired.
  - **Startup probe:** which types can depart where, found by throwaway one-tick sims. Q wants a sim export instead.
- 2026-11-15 — **Q's decisions, end of cycle 9:**
  - Delete the old seed-4 ramp test.
  - Keep arrival priority as built.
  - Cache parked footprints.
  - Accept the alley time.
  - Fix the T7 session test.
- 2026-11-15 — **The 1.12 worktree is locked.** Git refuses to remove it: "locked working tree, lock reason: claude agent … (pid 14982)". That's this session's own process. I haven't forced it, and its work is merged. Its branch has 0 unique commits.

- 2026-11-16 — **Cycle 10: finishing 1.13,** one subagent in its own worktree. The order is: the export, then turnaround or tow, then the web parts, then the manual-test doc with a scripted twin.
  - **The scripted twin** runs the doc's exact commands on its seed in a test, so the doc can't drift from what works.
  - **Turnaround defaults (my proposal, options):**
    - 35–60 min for narrowbodies, 75–120 min for widebodies
    - 80% depart again (same aircraft, new flight number), 20% towed to a hangar (removed, gate freed)

- 2026-11-16 — **Q's feedback: aircraft turn about the nose.** "When aircraft turn (on the taxiway, or ramps) they seem to turn at the nose and the tail swings out widely. Shouldn't they turn more-or-less on their center?"
  - **Cause:**
    - The map (`src/web/map/draw.ts:308`) rotates the whole drawn body about the nose, using the track's direction at the nose, so the tail sweeps wide in a bend.
    - The collision footprint (`src/sim/footprint.ts:59`) uses a different axis: nose to tail, both on the track, which cuts inside the bend. So in turns, what's drawn and what's checked differ.
  - **Fix (Q approved, queued after the cycle-10 merge, before Q's run):**
    - The body's axis runs from the main gear to the nose. The main gear is a point on the track about half a length behind the nose, from published gear positions where found.
    - The sim's aircraft view exposes it. The map draws from it, and `footprint.ts` builds its parts along it.
    - Tests: in a 90° turn, the drawing and the footprint agree, and the tail stays near the outside of the curve; straights are unchanged.
    - Then re-run the collision sweeps and the ramp gate counts.

- 2026-11-16 — **Q's feedback: map labels bounce as aircraft move.** "It should just toggle visibility of the occluded icons, but they should still be treated as if they are there for the overall map positioning."
  - **Cause:** `src/web/map/draw.ts:95` re-runs `chooseLabels` every frame with the aircraft data blocks as obstacles. The greedy layout then moves or drops labels as aircraft pass, and the labels after them shift.
  - **Fix (Q, queued with the turning fix):**
    - The map labels are laid out against the map only, and redone only when the view changes (pan or zoom).
    - Each frame, a label covered by an aircraft or its data block is hidden, with no re-layout.
    - Tests: the layout doesn't change as an aircraft moves; a covered label hides and comes back in the same place.

- 2026-11-16 — **Cycle 10 choices** (reference: `ramp.ts`'s header, `src/web/game/`):
  - **`canDepartFrom(sim, terminal, type)`** replaces the app's startup probe. The answers are the same: it matched the probe on every terminal and type at TEST and KJFK, and 10 minutes of session log came out byte-identical.
  - **Turnaround or tow:**
    - The arrival is removed and a new departure is added at the same gate, so two flights are scored separately, with no rename.
    - A separate seeded generator is used, so the main RNG sequence doesn't shift.
    - **Defaults accepted by Q (2026-11-16):** narrowbody 35–60 min, widebody (span ≥ 36 m, ICAO code D) 75–120 min; 80% depart again, 20% towed. `turnaround: false` turns it off.
  - **Web:**
    - counters over `getScore`
    - log lines for holding short, at a ramp entrance, turnaround and tow
    - a session-ended banner (`session-end.ts`)
  - **`docs/terse-syntax.md`** now describes the turnaround (my edit).
  - **TDD:** several tests were written in groups. The banner's DOM has no test. 19 mutation checks were each killed.
  - **Open for Q:**
    1. The test's arrival crosses 31R, the runway it landed on. In 12 seeds, no arrival's route crossed 31L or 4L/22R.
    2. Every departure route to 31L crosses 4L/22R.
    3. Aircraft added already parked never turn around (test fixtures).
    4. The synthetic canvas clicks gave 3 `setPointerCapture` console errors; a real mouse click shouldn't.

- 2026-11-16 — **Turning about the main gear, merged** (subagent, own worktree; merged by me). `main` has typecheck exit 0, 450 of 450.
  - **The change:**
    - One body axis, from the main gear (0.48 × length behind the nose, on the track) to the nose. The map's drawing and the collision footprint both use it.
    - On KJFK, seed 5, 30 minutes: tail swing median 0.27 → 0.14 of length, worst 1.0 → 0.67.
    - Map labels are laid out per view, and covered ones are hidden without re-layout.
  - **Unchanged:** KJFK gate counts (±3 per type), the tower totals, and the manual-test twin.
  - **Changed test:** `labels.test.ts`'s obstacle test is deleted; the per-frame layout it encoded is gone.
  - **Q (2026-11-16): accept for now. Follow-up, not scheduled: the trailer model.** The main gear would trail the nose and cut inside the turn instead of riding the centerline. That would make the swing small on sharp corners, but it touches footprints, the ramp's reservations and see-and-avoid. Q asked whether the realism is worth it; revisit only if it bothers Q in play.

- 2026-11-16 — **The seed-6 head-on collision, fixed and merged** (subagent, own worktree; merged by me). Details: `investigations/seed6-head-on.md`.
  - **Cause:** see-and-avoid went by the airport graph and 1.12's collision rule by the plane. KJFK has nodes close in the plane with no edge between them: T7's twin W ramp edges are 2.4 m apart, and 35 node pairs are under 10 m apart unjoined. A departure idle at one was on no edge of an arrival's track to the other.
  - **Fix:** a third see-and-avoid rule (`traffic.ts`): its own footprint swept ahead along its track, stopping SPACING_M short of the first overlap. Narrowed so it changes nothing where the graph's rules work: applied to every body, it loosened queues through bends and cost a mixed runway takeoffs. Tests: `src/sim/traffic.test.ts` (5).
  - **Evidence:** the agent's wide KJFK sweep (20 seeds × 60 min, arrivals routed to their ramp entrances): collisions 11 → 0.
  - **Open for Q, none blocking:**
    1. Near-simultaneous head-on arrivals at the twin edges stop 1.5–4.5 m short of each other.
    2. Merge the twin handoffs (W/W2, VA/VA2, S/SA)? And should airport validation warn about unjoined nodes this close?
    3. A ramp departure's reservation doesn't stop it for a ground aircraft that arrives after the reservation was granted. The new rule now catches it.
    4. The route resolver accepts a near-reversal through the 2.4 m pair onto rhW.
- 2026-11-16 — **Pilots yield at junctions** (by me; Q: "option 1, pilots yield, and add the session check"). Details: `investigations/merge-throughput-17-takeoffs.md`.
  - **Found by:** merging the two fixes above. `ramp-safety.test.ts`'s 2 h TEST run fell from 23 takeoffs to 17 against its floor of 18.
  - **Cause:** two movers converging on a junction saw each other too late to stop: see-and-avoid planned only against where bodies are now. `traffic.ts` had listed it as not handled since 1.4.
    - On seed 1 it was a real collision on every version, HEAD included. The test never checked the session, so it went unseen.
    - The turning change added one on seed 3: a merging aircraft's tail now lies back over the through taxiway. The footprint rule then turned overlaps into standoffs.
  - **Q's options:** pilots yield, or leave it to the player to sequence. Q chose pilots.
  - **The rule** (`traffic.ts`, "Converging"): at a junction ahead, a mover coming in on another edge, neither following nor head-on, that goes first makes this one stop its half-span plus SPACING_M short. Who goes first, decided the same way from both sides:
    1. one that can no longer stop short
    2. then the earlier arrival at the junction (at least `ETA_FLOOR_MPS`, 2 m/s, my call)
    3. then callsign order
  - **Deviation:** this is pilot behaviour, not the player's give-way (PRD C11, still a stretch goal). Collisions at junctions now need the player to clear aircraft into conflict, not just to miss a merge.
  - **Tests:** `src/sim/traffic-converging.test.ts`, 5 tests. Each mutation was killed: no yield, no committed priority, a reversed tie-break, ignoring a hold-short, no same-edge exclusion, and yielding after the other has passed.
  - **Session checks added:** ramp-safety (the 2 h run on seeds 1 and 2, and every `run()` seed), tower-safety and tower-capacity.
    - A temporary trace on `rules.ts` showed no other test's sim ends a session, except the deliberate ones in `rules.test.ts` and `session-log.test.ts`.
    - With the yield rule disabled, the new ramp-safety check fails on the seed-1 collision.
  - **Evidence:**
    - Typecheck exit 0, **460 of 460** (51 files), including the manual-test twin.
    - 2 h TEST run, seeds 1–5: session running on all. Takeoffs and gate arrivals are identical to HEAD (23/12, 23/12, 22/8, 22/9, 22/8).
    - tower-capacity: identical counts on all six runs; 16.0 s against 15.2 s.
    - The seed-6 agent's wide KJFK sweep (20 seeds × 60 min): 0 collisions, and 2 gridlocks (seed 1 EVA1765/ICE8906, seed 4 KLM165/JBU8604). They're identical, same ticks and aircraft, on the collision fix alone, so they came before the turning change and the yield rule. Both are origin player: the sweep's scripted player taxis into standoffs. Not chased.
  - **`MAX_DECEL_MPS2` moved to `src/sim/braking.ts`** (Q, 2026-11-16) so `traffic.ts` can read it without importing `movement.ts`, which imports `traffic.ts`. Its importers (`movement.ts`, `traffic.ts`, `apply.ts`, `tower.ts`, `sim.test.ts`) read it from there; same value. Typecheck clean, 460 of 460.

- 2026-11-16 — **Q's manual run (1.13's acceptance).** Passed (Completed, 1.13). Q expected only the doc's two flights and asked whether to ignore the rest: the doc said so, but under "Before you start", after the setup steps, and my hand-off didn't mention it. Moved that paragraph up, under the two-aircraft table, with how many others to expect. Friction in Q's log, not fixed, for Q to prioritise:
  1. **Raw node IDs in unables:** `ANA9089 unable (hold-short): too close to stop short of J at n10709945044`, `WJA7466 unable (taxi): taxiway G doesn't go right from n4058789613`. A player can't act on a node ID.
  2. **Finding a route to a ramp is trial and error:** 6 unables (EVA5194 `via P` twice for T1; WJA7466 G, R:G, HB, KF for T4, before KG). The message says which taxiway doesn't lead to the ramp, not which do.
  3. **Turn ambiguity:** 3 `which way on X?` unables (JBU6330 on A, DLH4707 on B and on A). As designed (1.8), but frequent.
  - Also seen, as designed: `DLH4707 taxi ramp via L:B N, contact ramp` at 15:09 left it on ground until the ramp entrance (19:38), since a handoff takes effect at the facility's handoff point (`apply.ts`). And Q's `EVA5194 taxi ramp via N hs Q` held short of Q, and a later `taxi ramp via N` released it.

- 2026-11-16 — **1.13b, fixes from Q's run** (PLAN 1.13b; investigations/route-retries-q-run.md, "Resolution"):
  - **Routes:** `STRAIGHT_ON_DEG` 10 (mine, from the KJFK sweep: straighter ways were within 3°, the others 18° or more); after a same-name fork, sides from the heading at the fork and no hairpin off a branch (the connector rule's CONNECTOR_MAX_TURN_DEG, applied to named fillets). Three connector-only same-pick nodes (onto G, C6, DB, met only before a route's first taxiway) left as they are (Q); no rule tried told them apart without breaking natural phrasing.
  - **Messages:** `junctionName` in `graph.ts` replaces node ids in route and apply reasons; the `ambiguous` event carries `at`.
  - **Ramp entrances (deviation from PLAN's text, Q's decision):** PLAN said every KJFK entrance becomes `use: both`. Doing that sent T4's departures out by KG, head-on with arrivals, and the T4 alley test deadlocked. Q chose instead: every entrance takes both, the marked ones first. A taxi to the ramp uses an arrival-marked entrance when one completes the route, any other only when none does (`resolveRoute`); the ramp's departures leave by departure-marked exits, any other only with no way out by those (`departurePlansFor`); the validator needs just one handoff reaching each gate. KJFK's 14 markings are unchanged.
  - **Pushback never on a taxiway (Q):** taxiway plans, a lane plan's tail run onto a taxiway, the clearance wait and whole-push reservation for them, `TAXIWAY_PUSH_CLEAR_M` and `MAX_TAXIWAY_PUSH_M` removed. Lane plans, then swings into a neighbouring stand, remain: Q's "back up and turn the tail away from the exit". ANA8115 (seed 5, VA) was a B789 at T7 g1011144695, whose only plan pushed out past VA.
  - **The stands' data (Q approved from rendered maps):** 9 stands lost their only way out. A search placed straight ramp-lane stubs (on the apron, crossing nothing, ends 15 m clear, giving the planner an in-ramp plan): one shared T1 stub for g632238189/190/191/193; at T7, stubs for g1011144698 and g1011144701, and for g1011144697 and g1011144695 after splitting their stand lanes 4 m and 10 m inside VV and VA. Two T1 gates (g608357741, g632238187) now swing their tail onto the T1 stub, same exit NA (Q: fine). g1011116768's stub was dropped (Q): every other type there would have left by W instead of W2, head-on with arrivals (it failed the seed-6 test).
  - **Open, needs data work by hand (Q):** T7 g1011144695 and g1011116768 can't take a B777-300ER, arriving or departing; T7 still takes one at g1011144698 and g1011144701. Details in docs/airports/KJFK-notes.md, "Stands with room to push back inside the ramp".
  - **Tests changed, each for the new rule:** 18 expected reasons in `route.test.ts`, `sim.test.ts` and `kjfk.test.ts` reworded (junction names for ids); `event-log.test.ts` and one `sim.test.ts` event gain `at`; `route.test.ts`'s "no ramp entrance serves T2" now patches the entrances' terminals (a departure-marked one takes arrivals now); `ramp.test.ts`'s plan test forbids taxiways, its T1-3 taxiway-push test became "can't take a departure while both swing stands are taken", and KJFK's B77W floor is 71 (was 73). New: `route-kjfk.test.ts`, `ramp-pushback.test.ts`, `graph.test.ts`, the arrival-entrance and departure-exit tests, a per-tick pushback check in the 2 h ramp-safety run.
  - **Test waits bounded:** a route change left `sim.test.ts` waiting forever for an aircraft that never moved, and the suite hung (the cause took me a while: I first blamed a closed pipe, wrongly). The open-ended waits in `sim.test.ts` and `rules.test.ts` now fail at an hour of sim time ("still waiting at tick N"), checked with a 10-tick limit.
  - **KJFK sweep gridlocks 2 → 3**, all two of the sweep's own player-routed arrivals head-on on a taxiway (A/SA twice, MD/P), none at an entrance or with a departure. The route fixes let more of its routes through (refused 171 → 108), so more of its uncoordinated arrivals meet. A finding about the sweep's player, not a sim deadlock, as far as I can tell.
  - **Another session** (seed 666, Q's second run) added notes and `investigations/ramp-stuck-arrivals-seed666.md` against this working tree; their theories (10–14 in the route note) are open and not part of 1.13b.

- 2026-11-17 — **1.13c, before the soak tests** (PLAN 1.13c; Q's decisions: the cross's parts with a round margin; crossings with room beyond in this cycle; merge the twins):
  - **Ramp:** reservations sweep the cross's three parts, each grown by MARGIN_M round (an octagon around the circle), not one hull with square corners; two shapes keep 3.0–3.25 m apart in every direction. A gate is given only if its way in can get past what's parked for good (`parkedInTheWay`), and given back when something parks across it later. `gatesFor` answers which gates the ramp would give an arrival, from any entrance serving its terminal (Q). Ramp's `ramp-waiting` reply needs the handoff advisory's `tick`.
  - **Twins merged:** each pair keeps one node (rhW, rhVA, rhS: S, not SA, my default; Q may prefer SA's name), with the other's ramp lane re-pointed to it and its stub, node and handoff removed (`x13c-` lanes in KJFK.overrides.json). This resolves seed-6's open questions 2 (merge the twins) and 4 (the near-reversal through the W/W2 pair).
  - **T8's S** reaches only the 11 stands on the north face of the north pier (8 an A321 can use): the real layout, the pier between it and NC's lane; not a data gap. AAL3885 (seed 666) waited because both of that pocket's usable gates were taken or blocked; NC would have worked; ramp now says it's waiting.
  - **Routes:** no fillet rule was needed. JBU639 (seed 666, F10) was heading south on MB, so `R:B` turned it west, away from F (`L:B F` works, before 1.13b too); the identical names "B near F" for two nodes hid that, fixed by compass-side names. EVA5194's `via P` (seed 5) can't reach T1: none of T1's entrances is on P; the reason now lists them.
  - **Open for Q (data):** C3 and U3 meet runway 13L/31R at two nodes 7 m apart, so "C3 and U3 don't meet" is right by the route rule (a route crosses a runway at a node, never along it). Should they be one crossing point?
  - **Tests changed:** 12 expected reasons reworded again ("near" → a compass side); `ramp.test.ts`'s no-gate-free test expects the new `ramp-waiting`; `sim.test.ts`'s handoff advisory has a `tick`; `kjfk.test.ts`'s handoff names list the merged set; `traffic.test.ts`'s twin tests use `KJFK_TWINS`.
  - **A stalled verification, explained:** for a while every heavy test timed out (1,000 s files, 932 s wall against 17 s CPU). The laptop had been closed (Q): starved, not slow. Rerun with it open, everything took its usual time.

- 2026-11-17 — **1.14a, peak throughput** (PLAN 1.14a, added before 1.14; Q's decisions at each step):
  - **Why:** 1.14's peak (81 an hour, 40/41) didn't fit. 31L carried about 30 departures an hour beside 10 arrivals in the generated mix (61% widebodies, each given 2 minutes).
  - **Wake (Q: radar minima as times):** research in `docs/research/wake-turbulence.md`. 7110.65BB already uses CWT categories, but four of our five heavies are B ("upper heavy"), so its time intervals gain nothing; the radar minima of 5-5-4 g may be applied in lieu. Tower (`wake.ts`, `wakeIntervalS`) lets a follower roll once the leader will be the minimum ahead at the follower's lift-off, by its own takeoff model with the leader held at its lift-off speed (mine, conservative). Unverified: whether JFK tower may apply radar minima to departures, whether the 31s' departure paths cross (3-9-6 g), and row C of the table. `HEAVY_TYPES` stays for takeoff performance; `DEPARTURE_SPACING_HEAVY_S` is gone. Our `E175` is E75L/E75S in 7360.1K (G either way); not renamed.
  - **31R departures (Q):** `line31R`, YA from the 4L/22R hold to the full-length hold h45360773, exit Y (Q approved it from map images). The 31s are now "Land 31L and 31R, depart 31L and 31R": **a deviation from PRD §4.1/§8.4's "depart 31L"**.
  - **Landings fell short at every split** (36 at best) with both lines full: tower's interleave holds each arrival for a takeoff, and a held arrival pushed the rest of its stream back. Q chose, in turn: the drift fix (a stream's arrivals stay on its schedule), then **31R arrival priority** (new airport-format field `arrivalPriority` on a configuration's runway: arrivals are never held for waiting departures, which take the gaps), then the 15/25 split from a subagent's measurements (12/28 and 10/30 also pass; 20/20 misses by one landing). The drift fix alone gave 38/37/38 landings and fewer takeoffs; priority gave the gain.
  - **A pre-existing hole, found when the drift fix moved tower-safety's timing (seed 3) and fixed in 1.14a (Q):** tower checked an exit once, at commit, and nothing kept ground traffic out of it afterwards. A crosser cleared down TEST's D met an arrival exiting D north head-on; HEAD gridlocks the same way at seeds 59, 191, 275, 282 of 400, and hangs silently at 4 more (a crosser stuck inside an exit). Fix, design (b) (Q): `exit-guards.ts` guards a committed arrival's way out (its lead-off and the taxiway beyond to the first junction); others hold short by its half-span and SPACING_M, as stopped for traffic, until it has left. Tower's commit check covers the whole way out. Tower-safety's player no longer places crossers inside a guarded stretch (they stand for aircraft that would have held at the junction).
  - **A bug in the first guard, found by the KJFK sweep (seed 9) and fixed (Q):** a crosser's hold point could fall on the runway it had just crossed (ICE572 on 31R; 8 go-arounds). Tower now holds such a crossing ("no room beyond the runway", `roomBeforeGuards`), and an aircraft already on a runway ignores guards.
  - **Consequences to know:** an arrival left in its way out keeps it closed: in seed 9, ICE572's crossing waits 38 minutes (waiting, not a gridlock). 1.14's bot must taxi arrivals clear. The drift fix costs about 5% "no exit clear" go-arounds in tower-safety's TEST scenario (arrivals now follow at the 100 s minimum); tower being safe, not a bug.
  - **Verification limits (the subagent's):** the wide KJFK sweep's player never hands departures to tower, so it exercises none of the wake, 31R or priority changes; the peak acceptance test is their long-run coverage until 1.14's bot.
  - **Follow-up idea (Q asked):** a 13R configuration ("13s") is data only (a configuration, a 13R departure line, arrival exits); the app always starts in the default configuration (no picker until Phase 3). A small task after 1.14 if wanted.

- 2026-11-20 — **1.14 so far** (checkpoint; Q's decisions in order):
  - **Plan choices (2026-11-17):** the bot uses KJFK one-way flows, A (inner) clockwise and B (outer) counter-clockwise (IVAO's KJFK SOP, unverified), with T7 VA's 21 m of A the wrong way as the one exception; it holds a clearance while an opposing user could meet it on a shared lane ("only if they could meet", narrowed later); every arrival is towed (`departShare: 0`) and the departure streams give 41 an hour; arrivals are weighted by usable gates per terminal; 31R's U2 and U3 exits are kept, and routes from them cross 31R twice (Q: "a pain for the pilot, but only when it must be").
  - **Batch mode (Q 2026-11-18):** subagents fix bot faults with tests, and sim faults only as direct extensions of rules Q approved; anything new in kind stops for Q. Every fix is logged (the 1.14 batch log, in the session scratchpad) and was reviewed by Q before this checkpoint.
  - **Sim changes, each test-first, with the full suite and the TEST tower-safety 400-seed sweep after it:**
    - **Router:** a too-sharp turn after a fork is unable, not a crash (8fb03ea).
    - **Tower, runway turn-taking (Q):** a waiting crossing blocks a line-up only once a departure has rolled since it began waiting.
    - **Exit guards (Q, "both"):** a guard also holds traffic short of the junction at its way out's end until the arrival has gone through it, and its hold points stay out of the arrival's path. Junction yielding counts aircraft tower is moving; tower's own movements never yield. Found as a collision in C3 seed 1 (B/V).
    - **Junction rules (Q, "both", refined):** keep the box clear (a stop never leaves the stopper's body in a junction it hasn't entered; reserved ramp movers exempt), and a waiting aircraft within the mover's half-span goes first (J/Z gridlock, C3 seed 2). The wedge clearance (Q): a stop near a junction is pulled back clear of the other aircraft's swept path (B/Q gridlock, C3 seed 1).
    - **Ramp:** `gatesFor` takes an optional entrance (Q); ramp doesn't push a departure out by an entrance a ground arrival is cleared to, at every entrance (Q); an arrival is offered a gate only if it leaves a way out for every neighbour that will push back under power (Q, "only those that will push back").
  - **Data (Q, from images):** every KJFK holding area is drive-through, so a spot can be left forward (nothing reverses on the ground): Kilo 1 spot, Zulu 1, Quebec 3 (the de-icing stands), South 2; South's PB lane continues to Q6, and junctions are added where its lanes crossed with no node. A test checks that no holding spot can be reached by a route it can't be left from.
  - **Measured, no change (Q: "find why"):** the bot's departures aren't short of capacity. About 16 min pass from spawn to takeoff, so about 11 are always in progress; the backlog doesn't grow, and steady-state takeoffs are 34–41 an hour against 41 spawned. Bot variants (31R cap, the 31R crossing hold, runway choice) gained nothing and caused failures.
  - **Scoring path (Q):** 30 sim minutes at the KJFK peak, with every handed-off aircraft scored within 30 min; TEST is checked by scripted cases only, because its layout deadlocks a stream (T1 has one entrance; every route to 27 passes A/D; its pads are dead ends).
  - **The soak's time target is now about 10 min** (Q), not 5.
  - **Open:** the soak's failures (see In Progress); 31R crossing waits of 5–10 min on every seed, so tower will open gaps (Q); TEST's dead-end holding areas; the Zulu-to-31L path (Next Up).

- 2026-11-21 — **1.14 decisions (Q)**, after the handoff (`investigations/1.14-soak.md`, "Decided"):
  1. **Pilots handle merges only if it's realistic:** "if this requires the pilots to have advanced knowledge about where everyone else is then it should be 'pilots only obey and stop'". Such a jam is the player's.
  2. **Load:** measure, then pick.
  3. **The soak gates on sim faults only**, at the chosen load. **A deviation from PLAN 1.14's acceptance**, which reads "0 lost or stuck aircraft, 0 collisions and 0 gridlocks" at the peak. The load and the rule set are still to be picked.
  4. **The work-in-progress patch is set aside**, so the exact footprint sweep isn't applied and the B/Q sampling hole stays open. The patch file stays committed.
  - **Also decided, by me (a [Builder] call):** `tools/soak-sweep.ts`, a new dev tool (`npm run soak-sweep`). It runs the soak's own `runSession` at a scaled PEAK across seeds in child processes. No sim, runner or test file was changed. Its full-peak row reproduces the 2026-11-20 soak seed for seed.
  - **A correction during the audit:** the converging rule counts tower's movers only within 300 m of the junction (`traffic.ts:317`), not from tower's decision point as my plan first said. And F1's stop came from rules 4 and 5, not the exit guards, as I had guessed from the identical stop points.
- 2026-11-21 — **1.14 picks (Q), after the sweep** (`investigations/1.14-rules-and-load.md`, "Decided"):
  - **Pilot rules 1–5 stay** (in line, occupied node, footprints, box kept clear, converging). **Rule 6 goes** (the wedge clearance, `outOfTheirWay`). **Rule 7 goes** (the exit guards, `exit-guards.ts`).
  - **Keeping an arrival's way out clear becomes the player's job**, with a visual cue on the map of the exit an incoming arrival will use. It lands in the same change that drops the guards (Q). **A deviation: a UI item added to 1.14's scope.**
  - **1.14 gates at 0.75 of the peak** (~61/h): 0 sim faults there. A deviation from PLAN 1.14's "0 … at the peak".
  - **Controllers (tower, ramp) may know everything**: confirmed.
  - **The bot reads the sim's state** ("so that we can make it an effective player"), with no natural mistakes. It may read tower's committed exit.
  - **Effects to handle next cycle:**
    - The tests that encode rules 6 and 7 get replaced by tests of the new behaviour: `traffic.test.ts:160` (B/Q) and the guard tests in `tower.test.ts` (from line 570).
    - `roomBeforeGuards` (tower's crossing approval) goes with the guards.
    - Tower's own `leadOffClear` check at commit stays (a controller's).
    - F1's fix becomes tower's rollout: it ends with the arrival's body clear of the taxiway it crosses. **Superseded the same day** (next entry): no general tower rule is possible at KJFK, so 31L's MB was dropped instead.
- 2026-11-21 — **1.14: rules 6 and 7 removed, the exit cue, MB dropped** (this cycle; Q's picks above, and two more during it):
  - **Rule 7, split in two.** The pilot hold (`exitGuardStop`) is deleted. Tower's record of each committed way out (`world.tower.exitGuards`, exit-guards.ts) is kept. Tower's crossing approval reads it (`roomBeforeGuards`), and so do the bot (`usesBy`), the flows, the tower-safety test's placement and the new cue. Names are kept to limit churn; comments say what they are now. The record gained `runwayEnd` and `exit`, for the cue.
  - **Rule 6** (`outOfTheirWay` and its helpers, `Occupancy.aircraft`/`.runwayAreas`) is deleted. The traffic.ts header's "Not handled" now lists the narrow wedge as the player's.
  - **Tests:**
    - **replaced** (red before, green after): tower.test.ts's D-north test, now "doesn't hold a ground aircraft for a committed arrival's way out", and traffic.test.ts's B/Q test, now "a waiter beside a narrow wedge is the player's" (they gridlock, origin player, never touching);
    - **deleted:** tower.test.ts "holds traffic short of the junction where a way out ends …" (B/V). Its neighbour, "makes taxiing traffic give way … even with no guard there", keeps covering B/V through rule 5;
    - **kept:** the B/WW describe, which still passes through rules 4 and 5, against the plan's guess that it would go;
    - **updated:** "are sent only to exits reached braking …" now expects MC, MD, PA.
  - **The bot: an alongside pair (KJFK's Q with B south of B/Q).** In test data (`flows.ts` `alongside`, `kjfk-flows.ts`), a use of one counts as a use of the other the same way, so `opposed` holds the second clearance.
    - **A deviation from the plan's step 5(b),** which described lanes found by geometry: a declared pair is smaller and explicit.
    - **Tried first and reverted:** Q one-way. It cut MB → T7 VA and T8 S routes (the route-table test).
    - Tests: flows.test.ts (the pair; a bad pair fails loudly) and bot.test.ts (way up Q opposed only with the pair).
  - **F1 (Q, mid-cycle):** **31L's MB is no longer a 31s arrival exit** (`KJFK.overrides.json`). Its runway hold line is 41.6 m short of B, so an arrival counted clear of 31L lay across B, and its way on ran into the B/Q wedge.
    - **Tried first and reverted: a general tower rule** offering an exit only if the stopped arrival's body is clear of every taxiway junction. Two variants were measured:
      - within its half-span: 31R's widebodies lose every exit;
      - straddling a junction: they keep only WW.
    - At KJFK an arrival stopped past the hold line usually lies over the next taxiway, and the player moves it on. Arrivals stopped across a taxiway at other exits are the player's.
  - **The exit cue** (Q's "something visual on the map"):
    - `committedExits(sim)` in sim.ts, tested on TEST: present from commit until the arrival leaves its way out, the stop matching where the nose stops.
    - Drawn in draw.ts: dashed in the arrival colour, a dot at the junction, a ring at tower's planned stop while tower moves it.
    - Checked in Chrome (KJFK, seed 1), zoomed in on VIR1441 at MD: `docs/screenshots/kjfk-exit-cue.png`. At whole-airport zoom it's only a small dot at each junction. Q to judge.
    - The commit-phase ring was seen only in the unit test, not in Chrome (no arrival committed during the look).
  - **Two oopses:**
    1. I proposed ending rollouts at the way out on the claim "118 m of room on MB, clear of the runway". That counted only the runway *area*, which ends at M/MB, and ignored MB's hold line, which is further on. Q approved it on the wrong fact. I caught it before coding it and asked again.
    2. Two experiments ran during plan mode, writing instrumentation into a scratchpad copy of `src/`. The repo was untouched, but plan mode forbids changes.
- 2026-11-21 — **1.14 F2: taxiing traffic gives way to a pushback** (this cycle):
  - **The rule (a pilot rule, under Q's test):** an aircraft being pushed back counts, besides its body, as the ground it has still to sweep back to where its push stops. Taxiing traffic stops short of it through the existing footprint rule. A pilot sees an aircraft being pushed (beacon, tug, moving back along its lane) and holds off. The ramp's own movements skip it, as they skip every body the reservations hold. Code: traffic.ts (`pushBodyOf`, header "Giving way to a pushback"); footprint.ts (`sweptShape`, `sweptStretches`, `shapeOf`; footprints every 0.5 m, a convex hull per 20 m stretch).
  - **Why:** traffic planned against where a pushed body was, and the push moved into it. The push leg has no see-and-avoid, and the reservations check ground bodies only at grant time.
    - **A1** (0.75 seed 5): the fine scan showed nothing ahead of JBU3243 ever touched ANA5193's current body. It's not the sampling hole.
  - **Reproduced on an empty KJFK, red without the rule, green with it** (traffic.test.ts):
    - A1: JBU3243 at 10.25 m/s, 27 s into the push;
    - S/SA at +60 s: at HEAD, each waiting for the other;
    - S/SA at +70 s: at HEAD, a collision;
    - A10 at +0 s: at HEAD, a collision.
    - The isolated scenarios used the soak's own push plans (A1 out by A1; S/SA out by T swinging into g1011515875; A10 out by G).
  - **A deviation from the approved plan:** its rules 1 (a generalised `arrivalBound`) and 3 (no push started in front of traffic too close to stop) **weren't built**. Every reproduction passes with this rule alone, including taxiers released up to 30 s before the push starts. The sweep decides whether they're needed.
  - **Performance:** first built every tick, the swept area made ramp.test.ts's T1 spawn run 33 times slower (0.2 s to 7.4 s). It's now built once per push and trimmed as it goes: 0.34 s.
  - **Found, not fixed (F3 family):** released 24–30 s before FIN4186's push, IBE4347 got in first and was parked at g1011515875, the stand FIN4186's plan swings into, and FIN4186 never pushed in 20 min. Theory, unverified: ramp allowed the gate because FIN4186 has another open plan, but `startPushback` keeps its first plan unless an arrival is bound for its exit.
- 2026-11-21 — **1.14 seed 5: an arrival waiting at an entrance with no gate is the player's (Q: "this is all a problem for the player")** (`investigations/1.14-seeds-5-6-7.md`):
  - **Found:** FIN971 stood at T8's NC with no gate. Ramp started IBE5030's push across it, and the push was refused the rest of its way by FIN971's body (`waitingFor: FIN971`). FIN971's only gate lay behind IBE5030's stand, so neither moved again.
  - **Tried and reverted:** holding a push while a ground arrival stands across its way. The push then waits at its gate, but FIN971 still gets no gate (its way in crosses the departure's stand), and ground can't move it: there's no route from the end of an entrance stub.
  - **So:** once an arrival stands at an entrance with no gate, only ramp could clear it. Q's call: it's the player's to prevent; in the soak, the bot's.
  - **Seeds 6 and 7 (and 4)** are the bot's: every route opposed (seed 7: by AMX6439, IBE2709 and the exit guards, each alone); seed 6 at the Zulu pad.
- 2026-11-21 — **1.14 U/A: a yielder waits clear of the mover's lane in** (Q chose the pilot-rule fix over "the player's" or a bot-only fix; `src/sim/traffic.ts`; `investigations/1.14-seed1-ua-collision.md`):
  - **Found:** the converging rule held JBU791 (A320, U's branch) 52.6 m short of U/A for CPA6634 (B77W, westbound on A). There, U's branch is 20.5 m from A, under the B77W's wing. The footprint rule then saw contact 20 m ahead at 5.3 m/s, too late. KJFK has about 70 junction/edge pairs whose yield point is under 25 m from the other taxiway (a rough centerline measure).
  - **Built:** `yieldPoint` keeps the old stop wherever the yielder's footprint there is clear of the mover's lane in, which is `sweptStretches` from its nose to the junction (`laneOf`, cached and trimmed like the pushes'). Otherwise it steps back to the first clear place, less SPACING_M, never behind the nose. Pilot-knowable: nothing of the mover's route past the junction.
  - **Unchanged:** who goes first (`goesFirst`, node-based, the same from both sides). Only where the yielder waits moves.
  - **Known limits:**
    - A yielder already inside the lane waits where it is. That's a gridlock risk, not a collision.
    - The lane cache is derived, like `pushCache`: its stretch boundaries depend on when it was first needed. That's deterministic within a run.
  - **Corrected in the investigation:** I first wrote that both aircraft were eastbound. They were westbound; dumping their tracks settled it.
- 2026-11-21 — **1.14 F3: no departure at a gate it can't leave now** (Q's pick, with MC; `src/sim/ramp.ts`):
  - **Found (probe):** `choosePlan` checked only a plan's swing stand. The departure streams (and turnarounds) placed departures at gates whose only way out an arrival parked next door already blocked; `keepsWaysOut` guards only aircraft already there when an arrival is assigned.
  - **Built:** `choosePlan` also needs no arrival at another gate (`called`, `taxi-in`, `parked`, by its parked footprint) to block the plan (`wayOutBlocker`). Spawns don't place there; turnarounds wait, parked, as for a taken swing stand; `adoptAtGate` picks an open plan. `planBlockedByParked` is `keepsWaysOut`'s old inner check, shared both ways round with its cache.
  - **Departures next door don't count:** they're leaving. Counting them broke ramp-safety's T2 TD test (two departures pushing side by side) in a trial.
  - **A small deviation from the plan:** `placeAtGate`'s new message names the blocking gate by id, not name, as its other messages do (gate labels exist only in the web layer). It's a developer error, not a player message.
  - **The lookahead:** the shared check uses the ramp's taxi speed (10 kt). `keepsWaysOut` used the pilot's, 18–22 kt, always capped to the same; only a test aircraft given under 10 kt would differ.
  - **MC kept (Q):** its hold line is 40.2 m short of N (MB's was 41.6 m short of B), but six 31R exits Q kept are the same shape (D1, W, U1787, U1790, U2, C5: 37–41 m). Seed 6's MC/N gridlock is the bot's.
  - **PB and PC (Q asked):** PB can't be a 31L exit as the data stands (its two edges run P/PB to Q/PB, none on 31L). PC is a 31s exit already, 2,668 m past touchdown; tower takes the nearest clear exit, so it's a fallback after MC, MD and PA. Spreading arrivals to far exits would change tower's exit choice: open for Q.
  - **Not done:** `keepsWaysOut` at spawn (no case seen); a harness bound from ready to push; FIN4186's plan switch (above, unverified); a departure–departure mutual block (theory, never seen).
- 2026-11-22 — **1.14 seed 9: ramp doesn't offer a gate a taxi-in arrival will shut** (Q's go-ahead; `src/sim/ramp.ts`, `acceptableGates`; `investigations/1.14-seeds-5-6-7.md`):
  - **Found:** `acceptableGates` counted only what had parked (`done && stays`) and gate holds. An arrival in `taxi-in` has neither: its hold is dropped when it starts in, and its movement isn't done. So ramp offered, and highlighted, gates whose way in it would shut a few seconds later. Seed 9: CPA6089 was given g1011515859 at NC, then lost it when CPA5278 parked at g1011515853.
  - **Built:** `acceptableGates` also rejects a gate whose way in a `taxi-in` arrival's parked footprint blocks (`parkedBlocksWay`, as `planBlockedByParked` does for ways out). `parkedInTheWay` is unchanged; `startTaxiIn`'s give-back still uses it.
  - **Classified (Q's rule, as seed 5):** what's left is the bot's. Once CPA5278 is committed to …853, NC has no gate for CPA6089, and the highlight shows that from CPA5278's taxi-in (t31325, about 41 s before CPA6089 stopped). It's inferred, not traced, that CPA5278's gate hold blocked the five gates while it was `called`, before that.
  - **Corrected:** I first wrote that a finished taxi-in might keep more than its parked footprint (theory 1). The probe ruled it out: it holds only its stop point.
  - **Overlap noted, not merged:** F3's `wayOutBlocker` (departures) also counts `taxi-in` arrivals by their parked footprint. Two uses so far; not abstracted.
- 2026-11-22 — **1.14: the soak's gate, as built** (Q's answers this cycle; a deviation from PLAN 1.14's acceptance, which reads "0 lost or stuck aircraft, 0 collisions and 0 gridlocks across all seeds" at the peak, "in under ~5 minutes"):
  - **`npm run test:soak` replaces the full-peak soak.** It runs at 0.75 of the peak (`SOAK_LOAD`) with zapping on. The full peak stays a measurement: `npm run soak-sweep -- --loads 1`.
  - **It fails only on what's the sim's by its cause alone** (`simFaults`):
    - any collision;
    - a gridlock with tower's or ramp's aircraft in it;
    - a lost aircraft;
    - an unauthorized crossing;
    - the bot or runner throwing;
    - more than `MAX_ZAPS`;
    - a stuck bound only tower or ramp can break (`jammed`);
    - a run short of 180 min.
  - **Stuck and ground-gridlock zaps pass**, listed in the soak line for a person to classify. No zap cap per seed (Q).
  - **About 9 min of wall time** (535 s) against PLAN's ~5 (Q: accept ~10).
  - `scaledRates` moved from `tools/soak-sweep.ts` to `src/web/soak/traffic.ts`, for the soak and the sweep. The sweep is unchanged, seed for seed.
- 2026-11-22 — **1.14: the bot waits with nowhere to go, and the soak zaps ground-only gridlocks** (Q: "make the bot change, and we can zap ground-only gridlocks the bot causes. that's a metric for improvement later on, but the bot is getting good enough for testing purposes"):
  - **The bot** no longer throws on "no gate and no free holding area", even in its exit's way out. The arrival waits, and if nothing frees, the harness calls it stuck and the soak zaps it. With zapping off, such a run now ends on that stuck bound instead of the throw.
  - **The runner** (`gridlockToZap`): on the jam's last tick before the rules end the session (`tick - since = GRIDLOCK_S * TICK_HZ - 1`), if every member is ground's, its first member (sorted) is zapped. One is enough for a head-on. A longer cycle still jammed is a new jam with its own 60 s.
  - A jam with tower's or ramp's aircraft in it isn't touched: the session ends (the sim's). Gridlock zaps count toward `MAX_ZAPS`.
  - **Corrected:** KJFK has four holding areas (Kilo, Zulu, Quebec, South), not the two pads I first wrote (`investigations/1.14-zap-sweep.md`).
- 2026-11-22 — **1.14 zap, as built** (`src/web/soak/run.ts` `zapStuck`; `tools/soak-sweep.ts`; `bot.forget`, `harness.zapped`):
  - **`soak-sweep` zaps by default** and `--no-zap` gives the old behaviour. **`npm run test:soak` is unchanged:** it doesn't zap and still fails on any stuck aircraft (PLAN's literal acceptance).
  - **More than `MAX_ZAPS` (20) zaps stops a run**, as does a stuck aircraft already gone before it can be zapped. The zap happens at the runner's next check (up to 10 ticks after the bound is passed).
  - **`removeAircraft` widened by two lines** (Q's go-ahead, after the consistency test found them): `dropAircraft` drops the aircraft's exit guards, and `rampDrop` drops it from `ramp.waiting`.
  - **The consistency test doesn't require the session to keep running** (Q): the removals change where seed 1 goes, and two B77Ws collide on ground at t8600, 7 min after the last removal (origin player; it runs clean without them). It requires instead that nothing ends over an aircraft already removed.
- 2026-11-21 — **1.14 zap: soak runs remove a stuck aircraft and carry on** (Q: "for testing purposes we need the ability to just zap a stuck aircraft … so these automated runs could get past issues that the human player will be challenged with, without us having to create a perfect bot"). This changes how a run reads, not the gate. A stuck aircraft no longer ends the run; it's zapped and reported. Collisions, gridlocks, lost aircraft and unauthorized crossings still end it. Conditions agreed with Q: a zap is a logged failure (never silent), the removal leaves the world consistent (its own test), and a fault found after a zap is replayed before it counts. Next Up 2b.
- 2026-11-21 — **1.14: the remaining 0.75 failures diagnosed, not fixed** (the count had stayed at 8 for two cycles). All 8 cases traced: 6 are the bot's, 1–2 F3 (ramp) and capacity, and MC is probably MB's shape. Details, evidence and the recommended order are in `investigations/1.14-remaining-0.75.md`. Also noted: an untracked `2026-11-21_DRIFT_REPORT.md` (PRD against code) appeared. It isn't mine and is left as is; its soak-gate point is in Next Up.

## Next Up

_PLAN.md is complete: every task through 1.14 is done. Nothing is queued. A Phase 2 plan exists outside this file (`docs/plans/phase2/PLAN.md`, untracked); picking it up, or anything else, is Q's call. The items below are what was open at the end of 1.14._

- **Q's picks, from `investigations/1.14-remaining-0.75.md`** (diagnosis, 2026-11-21). Of the 8 failures at 0.75, 6 are the test bot's, 1–2 are F3 (ramp) and capacity, and 1 is MC, MB's shape. Recommended order:
  1. ~~F3 and MC~~: F3 done, MC kept (Q), 2026-11-21.
  1b. ~~Seed 1's ground collision at U/A~~: a pilot rule; fixed 2026-11-21 (Deviations, "1.14 U/A").
  2a. ~~Seed 9's ramp fault~~: fixed 2026-11-22 (8569214). What's left of seed 9 joins seed 5 under the bot's "no gate" fix (2). The text below was the diagnosis: CPA5278 (B77W) was in `taxi-in` to g1011515853 from NC. `acceptableGates` didn't see where it would park, so ramp gave CPA6089 g1011515859. When CPA5278 parked (t31746), its footprint shut the way in to all five gates, and `startTaxiIn` gave the gate back. Proposed: `acceptableGates` also rejects a gate whose way in a `taxi-in` arrival's parked footprint blocks (`parkedBlocksWay`, as `planBlockedByParked` does), with a KJFK T8 test. (`investigations/1.14-seeds-5-6-7.md`, "Seed 9: what took CPA6089's gate". Ramp also has a second give-back path, `callArrivals`'s entrance check, which the handoff missed; it didn't fire here.)
  2b. ~~A test-only zap for stuck aircraft~~: built 2026-11-22 (In Progress, "the zap"). The 0.75 sweep's full list is there: 11 zaps in 6 seeds; seed 7 ends on the bot throwing, seed 9 on a ground gridlock. The plan as written: Today a soak run stops at its first failure (`src/web/soak/run.ts`), so one bot mistake hides the rest of the seed. With the zap, a stuck aircraft is removed and recorded, and the run goes on. One sweep then lists every stuck case in every seed before choosing bot fixes.
     - **A sim operation that removes an aircraft from everything that knows it:** `world.aircraft`, its reservations (movements and its gate hold), ramp's records and `waiting`, tower's queues and sequences, approvals and crossings, and the rules' jams. Test-only: not in the web layer, nothing calls it in play.
     - **Its own test first:** after a zap in each phase (taxiing on ground, waiting at an entrance, `called`, `taxi-in`, at a gate, in tower's queue), nothing in the world names the callsign, and the run goes on without errors or phantom waits.
     - **The harness and the soak:** only a `stuck` entry zaps. A collision, a gridlock, a lost aircraft or an unauthorized crossing still ends the run. Each zap is a reported failure, not a fix: callsign, bound, tick, state, blocker and seed, listed by `soak-sweep`. It's deterministic (the same seed zaps at the same ticks).
     - **Read with care after a zap:** a zap frees a place at once, which play can't quite do (a tow takes time). A fault found after a zap is flagged as such and replayed before it counts.
     - **The gate is unchanged:** 0 sim faults at 0.75. A run counts zaps to classify; it doesn't stop at the first.
     - Order: after 2a, before 2. Item 3 (the soak sorts its failures) builds on its list.
  2. **Q's picks, done 2026-11-22: the bot waits instead of throwing, and the soak zaps ground-only gridlocks** (Deviations). Every 0.75 seed now runs 180 min. The three new cases are classified: no sim fault (seed 9's wedge gridlock is the player's, Q). **Next: item 3 below.** Before that, the pick was made after the classification (`investigations/1.14-zap-sweep.md`: every known 0.75 case is the bot's or capacity; seeds 7 and 9 still end early, at 151 and 104 min). The candidates are below. As first listed, now the whole of the 0.75 failures (seeds 4–9, all stuck; classified, `investigations/1.14-seeds-5-6-7.md`). They are: "no gate", acted on however near the entrance (seed 5: NC lost its last gate with FIN971 105 m out, inside REROUTE_MIN_M 300 m; never leave an arrival at an entrance with no gate, since ground can't move it from there); the opposing test finding no gap (seeds 4 and 7); the Zulu pad's way back (seed 6); a crossing in the meet estimate; a committed arrival's stop spot in use; seed 4's refusal.
  3. **The soak sorts its failures** and gates on sim faults at 0.75, as Q decided. The soak test still gates at the full peak on any failure.
- Also open for Q: whether the exit cue reads at whole-airport zoom; whether tower should spread arrivals to far exits (PC–PF; Deviations, "1.14 F3").
- Open, found in 1.14 (Q: log for later): from the Zulu pad, `taxi 31L via Z` resolves, but its path reaches 31L's front hold from the runway side, against the departure line's direction. Not investigated; the bot never routes from a pad to a line.
- Open for Q, none blocking: two T7 stands that can't take a B777-300ER (data work by hand; Deviations, 2026-11-16, "1.13b"); C3/U3's crossing points (Deviations, 2026-11-17, "1.13c"); 1.6's questions 4–6 and 8; 1.10's 3–7 (5 matters for 1.14); the follow-ups' 2–6; 1.11's 5–9; 1.7's 2–5; 1.9's three; 1.5's five. All are in their Deviations entries.
