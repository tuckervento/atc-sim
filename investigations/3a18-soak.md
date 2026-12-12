# 3A.18's soak: fewer takeoffs on seeds 2, 4 and 8

Status: seeds 4 and 8 answered (3A.19, done). Seed 2 answered 2026-12-12 (below): release windows, not the ramp.

## FACTS (verified)

- **3A.18 is built, not committed.**
  - Branch `3A.18-on-main` (commit d973a19), on main `ba18fbb`.
  - The worktree is at `/private/tmp/claude-501/-Users-tucker-code-atc-sim/929a31b5-61bf-4381-bedc-1ced22260926/scratchpad/integ`.
    The scratchpad may be cleared; the branch is in the repo either way.
  - The same change on old main is branch `task-3A.18` (8e0a688, on b2824a3).
- **What 3A.18 changes:**
  - Arrivals go to terminals by size (`traffic.ts` `levelTraffic`, `atOnceOf`, `flightOfSize`).
  - Turnarounds: narrowbodies 30–60 min, widebodies 50–90, widebodies towed 1 in 3 (`ramp.ts`).
  - The draw: even at light and moderate, `'short'` at busy and peak. `drawGateTimeS`: a normal
    centred 1/4 into the span, sd 1/5 of the span, redrawn outside it.
  - The soak uses `shape: 'short'` and `departShare: 0` (everything is towed).
- **Checks with all four tasks:**
  - typecheck; `npm test` 1234 of 1234.
  - Smoke 3 of 3, identical to 3A.18 alone.
  - **Soak 10 of 10** (the gate passes): jammed 0, collisions 0, lost 0.
- **Seed 12345 at busy** (the soak's bot, 120 min; `investigations/3a18-t8-scan.mjs`, run as `node investigations/3a18-t8-scan.mjs <repo root>`, which sums arrivals'
  `systemTicks` by terminal):
  - T8 arrivals waiting for a gate: 125 min before, 1 min after. Longest: 55 min before, 1 after.
  - Every other terminal: 0 both times.
- **Soak against 3B.10's** (same seeds and gate):

| seed | takeoffs 3B.10 → 3A.18 | zaps | missed windows | ATC delay (min) |
|---|---|---|---|---|
| 1 | 88 → 96 | 3 → 0 | 14 → 11 | 555 → 357 |
| 2 | 93 → **78** | 1 → 3 | 12 → 22 | 444 → 1337 |
| 3 | 91 → 91 | 8 → 3 | 11 → 11 | 675 → 355 |
| 4 | 89 → **68** | 6 → 1 | 12 → 21 | 977 → 1062 |
| 5 | 95 → 109 | 8 → 0 | 11 → 6 | 561 → 214 |
| 6 | 101 → 97 | 7 → 1 | 6 → 8 | 197 → 298 |
| 7 | 91 → 98 | 5 → 1 | 15 → 10 | 302 → 390 |
| 8 | 101 → **70** | 1 → 4 | 8 → 12 | 252 → 438 |
| 9 | 92 → 91 | 6 → 2 | 10 → 13 | 647 → 556 |
| 10 | 85 → 96 | 6 → 3 | 16 → 12 | 1004 → 378 |
| total | 926 → 894 | 51 → 18 | 115 → 126 | 5614 → 5385 |

- **Other totals:** go-arounds 0 → 3, all on seed 8. Landed 1169 → 1172.
- **Smoke seed 3:** the longest opposing hold went 674 s → 2348 s.

## FACTS from the targeted look (2026-12-11, seeds 4 and 8)

Method: `investigations/3a18-seeds-scan.mjs` (usage in its header) on detached worktrees of `ba18fbb` (main) and
`d973a19` (3A.18), each with a 3-line scratch `onEvents` hook in run.ts (not committed anywhere). Every run reproduced
the soak lines' takeoffs exactly (s4 44/45 → 37/31, s8 55/46 → 40/30; 3 go-arounds on 3A.18 s8), with each layer of
sampling added. Departure-minutes, sampled each second:

| | s4 main → 3A.18 | s8 main → 3A.18 |
|---|---|---|
| departures stopped under ramp | 1793 → 3447 | 309 → 2946 |
| gate holds, cause traffic (metering) | 844 → 1991 | 67 → 1986 |
| metering demand in `ready`, stopped (released, not yet pushing) | 73 → **421** | 10 → **458** |
| demand under ground (taxiing or stopped) | 1060 → 866 | 922 → 723 |
| demand under tower | 337 → 229 | 342 → 264 |
| mean metering demand (capacity 10) | 9.53 → 9.50 | 8.81 → 9.33 |
| ground-stopped departures blocked by an arrival or ramp aircraft | ~16 → ~9 | ~3 → ~5 |

- **The takeoffs went to metering.** Demand stays near capacity on both; on 3A.18 about 7 of its 10 places are spent
  on departures metering released that then can't start their push (`startPushback` returns), so the rest wait at
  their gates and fewer are taxiing. Taxiway blocking didn't rise. Theory 2 (tows blocking the taxiways) is refuted as stated.
- **Seed 8's go-arounds are one departure.** JAL112 (3A.18 s8): tower accepted it at 173.2 min, lined it up on 31R at
  174.5, and it sat lined up until its roll at 179.6. BAW8545 (twice) and THY8058 went around on 31R, "JAL112 on the
  runway". Tower held it lined up as `runway-occupied` by DAL9032 from 174.2 to 179.6: DAL9032 landed 31R at 173.1,
  and stopped on its way off at 174, `blockedBy` VIR9519, status still `landing` (clear-of-runway only at 179.6). Tower
  had lined JAL112 up behind it (line up and wait behind a landed arrival past the spot). What VIR9519 was doing there:
  not looked at. If it's the bot's (it parked something on the exit), the go-arounds are the bot's ([[player-owns-visible-hazards]]).
- **Why the `ready` departures can't push** (startPushback's checks replayed read-only each second; `admit`'s blocker):
  on 3A.18, a departure at a neighbouring gate, `ready` (s4 308 min, s8 189) or `at-gate` (s4 101, s8 216). Arrival-bound
  entrances 7 / 38, taxi-in arrivals and tows about 5–12. Main s8: 9 min in all.
- **Mutual blocks: two departures at neighbouring gates, each the other's blocker, both `ready`.**
  - s4, T4: AMX7468 B738 g1010401581 ↔ DAL6494 B739 g1010401583, **110 min** each; AMX5033 B738 g1010401590 behind
    AMX7468 another 88.
  - s8, T1: SWR2385 B77W g632238191 ↔ KAL1411 B77W g632238190, 62 min each. Also T4's UAE6118 A388 blocked 96 min by
    AIC3683 B77W and ETD4657 B789, and T8's CPA2060 B77W 39 min by ASA599 B738 at its gate (then zapped, unmoved).
  - Each `ready` one holds a metering place (capacity 10) the whole time, so metering holds everyone else at their gates.
    The harness doesn't catch it: jammed 0, and these two weren't zapped.
  - Not yet known: whether main has the same pairs on other seeds. Main s8 has none; main s4's `ready` total is 73 min.
    3A.18 changes which gates hold what (arrivals by size), so it may expose a latent ramp problem, not add one.

- **Main has it too (2026-12-11, Q asked: main seeds 1–10, same scan).** Takeoffs match the 3B.10 column exactly (926).
  - Mutual blocks on 2 of 10: s1 CCA141 ↔ CCA9554 (65/55 min) and s5 AFR3894 ↔ SWR3407 (56/40), both B77W at **T1
    g632238190 ↔ g632238191**, the same pair as 3A.18 s8's SWR2385 ↔ KAL1411.
  - `ready` blocked by a departure, min: s1 200, s2 33, s3 63, s4 39, s5 111, s6–s8 0, s9 43, s10 91. The lowest
    takeoffs after s4 (s1 88, s10 85) have the most.
  - So it's a latent ramp bug; 3A.18 adds the T4 pair g1010401581 ↔ g1010401583 (B738/B739, 110 min on s4) and hits
    seeds main didn't (s8: 0 → 189 min).

## 3A.19's fix, measured (2026-12-12)

- KJFK stand pairs that can be occupied together and block each other's only push (same type each,
  `departurePlansFor` + `parkedBlocksWay`, both parked at once by `reserveParked`/`parkedConflict`):
  B77W 5 (T1 g632238190↔191, T4 g744203529↔530, T8 g974788089↔091, T8 g974788089↔g1011515868,
  T5 g1011115462↔464); A320 1 and B738 1 (T4 g1010401581↔583). One way only: B77W 32, A320 62, B738 22.
- Gates with 2+ push plans: 5–8 a type, all swing plans. A blocked push re-picking a plan is rare at KJFK
  (a handful of T8 gates with a widebody next door); the deadlocks were single-plan gates.
- The soak on 3A.19 (10 of 10, jammed 0): takeoffs 926 → 964. By seed: 88→95, 93→106, 91→94, 89→85,
  95→96, 101→100, 91→91, 101→101, 92→90, 85→106. Seed 4 has 12 zaps (main 6), all the bot's kinds.
  - The first run had two failures: soak-04 (2105 s against the 1800 s testTimeout) and ramp-safety's T4
    alley (145 s against 120 s). Both were timeouts from a probe I ran at the same time; alone they pass
    (744 s, its line identical; 71 s).

## Seed 2 on 3A.18 + 3A.19 (2026-12-12): release windows at 31L's front, not the ramp

Method: scratch worktrees of main 20534bc (A) and 20534bc + cherry-pick of d973a19 (B), each with the 2-line
`onEvents` hook in run.ts. `3a18-seeds-scan.mjs`, plus a scratch scan that samples `waitingOf` for every ground
departure each second, follows `traffic` waits to the head of the chain, and logs release events. Every run
reproduced the soak exactly: A 106 (31R 45 / 31L 61), B 81 (44 / 37).

FACTS:
- **No deadlock.** `ready` departures that can't push: 21 min on A, 7 on B; no mutual pairs.
- **The whole loss is on 31L** (61 → 37). 31R 45 → 44. Departures at gates grow (10-min snapshots: A 3–8, B 15–29),
  ground and tower counts don't: metering is full on both, each departure just takes longer.
- **What heads the 31L chains** (departure-minutes stuck behind, A → B): departures in tower's queue holding for
  their release, at Z, 30 → 152; departures at Z the bot hasn't handed off (window far off), 0 → 67. Ground
  departures stopped behind traffic, 31L-bound: 122 → 403 min.
- **31L's front, held for a release** (tower queue `release` hold): 24 → 54 min; plus the bot's no-handoff waits at
  Z (AFR1589 13 min, DLH615 9). About 50 min more at 116 s headway is about 25 takeoffs; the loss is 24.
- **Missed windows 4 → 23** (the bot's 11, not the bot's 12). The two runs part at 26.2 min: the traffic manager
  re-times AAL6621 on A (30 → 44), ANA3862 on B. On B, AAL6621 then misses at 35, CAL7757 at 37 (and the traffic
  manager moves it again, 48 → 59, while it's in 31L's line: 12.4 min held at the front), then JBU616, EIN4836,
  KAL4998 (twice), JBU129, … Most re-timed ones wait about 5 min at the front (the window opens 5 min before the
  new time, which is 10+ min on), the line behind them goes late, and more miss: a loop.
- **The control: release times and the traffic manager off** (same seed, nothing else changed): A 111 (50 / 61),
  B 116 (54 / 62). 3A.18 is +5 on seed 2 without release windows.

So: 3A.18 adds no mechanism to seed 2. Its traffic shifts timing, and seed 2 tips into a missed-window loop at
31L's single line, which main has too in a smaller dose (24 min of front holds). That's 3B.11's "brutal" miss
(a miss at the front waits out RELEASE_RETIME_S with the line behind it), plus the bot reaching the front with a
far release (re-timed after it set off) and not parking it.

Not looked at: why the bot's 3B.3 parking didn't take AFR1589 / DLH615 (re-timed 26 and 20 min out, both just
taxiing). Candidates in `recheckParking`/`park`: a crossing on the route, no free holding area, the "in time"
check, an opposed route.

## Root cause, as far as it goes

- Immediate: two departures' pushes each sweep the other's parked body; neither can go, for an hour or more.
- Systemic: the push plan is chosen once, at the gate (adoptAtGate `choosePlan`); startPushback re-picks only for an
  arrival-bound entrance, not for a blocked push. Metering counts a `ready` departure that can't push as out, so one
  deadlock costs the airport's departures, not just its own. The soak's checks see neither.
- Root: the ramp lets two stands be occupied together whose pushes need each other gone (`atOnce`-style checks are
  for parking, not for leaving).

## THEORIES (unverified; keep several)

1. The bot handles a different arrival mix worse at some terminals: fewer widebodies at T8 and more
   narrowbodies, so more T8 traffic through its entrances.
2. Shorter turnarounds bring more tows through the same taxiways, blocking departures. Towed went from
   about 30 to 42 per 120 min in smoke.
3. Seed 8's go-arounds: something left on 31L or 31R (a tow? an arrival not cleared?). That would be
   tower's or the bot's.
4. Random variance: three seeds of ten moved one way, five the other. Seed-level swings of ±15 were
   seen before in sweeps.
5. More missed windows (seeds 2 and 4: 22 and 21) hold departure lines (3B.11's "brutal" miss), and
   that cuts takeoffs.

Theories above, after the look: 1 (bot's handling) not supported; 2 (tows) refuted; 3 (seed 8's go-arounds) answered
above, owner pending VIR9519; 4 (variance) is in a sense right, since which gates pair up is seed luck, but the
mechanism is a deadlock, not noise; 5 (missed windows) is downstream: fewer departures out, more windows missed.

## Next (Q to decide)

- Whether the ramp deadlock is fixed in 3A.18 (it's what 3A.18 exposes) or as its own task first, and how: re-pick the
  push plan when blocked; keep such stand pairs from being occupied together; or both. Plus a harness check for it.
- Optional, cheap: one run of main seeds 1–10 counting departure ↔ departure mutual blocks, to say if it's latent.
- VIR9519 on seed 8: who left it on DAL9032's exit.

## Raw lines

3B.10:
soak seed 8 at 1 of the peak: 180 min, session running; took off 31L 55 / 31R 46 (34.9/h after 20 min); landed 117, at gate 112, towed 68, go-arounds 0; 4L crossings n 109 max 15 s p95 3 s; 31R crossings none; opposing holds 9 (longest 115 s), re-routes 69, holding 8; lost 0, stuck 1, gridlocks 0, collisions 0, unauthorized crossings 0; zaps 1 [ANA9199 134.8 min: clear-of-runway to gate], jammed 0; released takeoffs 56, missed windows 8 (the bot's 8), ATC delay 252 min; failure none; wall 675 s
soak seed 4 at 1 of the peak: 180 min, session running; took off 31L 44 / 31R 45 (31.1/h after 20 min); landed 119, at gate 105, towed 59, go-arounds 0; 4L crossings n 98 max 3 s p95 3 s; 31R crossings none; opposing holds 18 (longest 983 s), re-routes 89, holding 16; lost 0, stuck 6, gridlocks 0, collisions 0, unauthorized crossings 0; zaps 6 [ICE2273 100.0 min: unmoved] [JAL2597 121.0 min: clear-of-runway to gate] [ANA2110 122.1 min: unmoved] [QTR3731 149.6 min: same blocker] [EIN4381 149.9 min: unmoved] [BAW3404 164.4 min: unmoved], jammed 0; released takeoffs 49, missed windows 12 (the bot's 6), ATC delay 977 min; failure none; wall 1412 s
soak seed 2 at 1 of the peak: 180 min, session running; took off 31L 45 / 31R 48 (33.0/h after 20 min); landed 116, at gate 108, towed 62, go-arounds 0; 4L crossings n 102 max 12 s p95 3 s; 31R crossings none; opposing holds 10 (longest 445 s), re-routes 127, holding 7; lost 0, stuck 1, gridlocks 0, collisions 0, unauthorized crossings 0; zaps 1 [EIN2559 166.7 min: clear-of-runway to gate], jammed 0; released takeoffs 43, missed windows 12 (the bot's 5), ATC delay 444 min; failure none; wall 1082 s

3A.18 (with 3A.15–3A.17):
soak seed 8 at 1 of the peak: 180 min, session running; took off 31L 40 / 31R 30 (23.6/h after 20 min); landed 116, at gate 107, towed 85, go-arounds 3; 4L crossings n 77 max 9 s p95 3 s; 31R crossings none; opposing holds 6 (longest 94 s), re-routes 71, holding 4; lost 0, stuck 4, gridlocks 0, collisions 0, unauthorized crossings 0; zaps 4 [ICE9526 34.7 min: unmoved] [CPA2060 162.8 min: unmoved] [DLH593 177.2 min: unmoved] [ICE106 179.4 min: unmoved], jammed 0; released takeoffs 39, missed windows 12 (the bot's 1), ATC delay 438 min; failure none; wall 787 s
soak seed 4 at 1 of the peak: 180 min, session running; took off 31L 37 / 31R 31 (22.9/h after 20 min); landed 117, at gate 109, towed 80, go-arounds 0; 4L crossings n 71 max 15 s p95 4 s; 31R crossings none; opposing holds 9 (longest 1183 s), re-routes 63, holding 7; lost 0, stuck 1, gridlocks 0, collisions 0, unauthorized crossings 0; zaps 1 [CCA9088 139.6 min: clear-of-runway to gate], jammed 0; released takeoffs 35, missed windows 21 (the bot's 8), ATC delay 1062 min; failure none; wall 805 s
soak seed 2 at 1 of the peak: 180 min, session running; took off 31L 42 / 31R 36 (27.0/h after 20 min); landed 117, at gate 109, towed 78, go-arounds 0; 4L crossings n 83 max 12 s p95 4 s; 31R crossings none; opposing holds 8 (longest 145 s), re-routes 108, holding 8; lost 0, stuck 3, gridlocks 0, collisions 0, unauthorized crossings 0; zaps 3 [AAL5971 74.1 min: unmoved] [SWR8403 139.9 min: clear-of-runway to gate] [THY7916 142.1 min: clear-of-runway to gate], jammed 0; released takeoffs 43, missed windows 22 (the bot's 12), ATC delay 1337 min; failure none; wall 544 s
