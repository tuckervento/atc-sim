# Seed-123456789 gridlock: a tower rollout and a taxiing arrival at B/MB/P

Reported (Q, 2026-11-17, from a manual run): `14:46 SESSION OVER: gridlock of CAL1775 and EIN8429,
near B (origin: mixed)`. KJFK, the app's traffic, `seed: 123456789`. EIN8429 never appears in the
log before the end. Q's log, with commands, is reproduced below.

Working tree: HEAD 41673fa plus the uncommitted 1.13b changes (git status at the start of the
session). Nothing in the repo was changed for this investigation.

## FACTS (verified)

F1. **Reproduced headless.** Scratch driver: `createSession(loadAirport(KJFK), { seed: 123456789,
counters: scoreCounters() })`, speed 1, `advance(session, 1/40)` per step, each command `submit`ted
once sim time reaches its logged second (`request-crossing` submitted as text, which is what T
does). Commands, from Q's log:

| sim time | command |
|---|---|
| 3:40 | `AFR4534 taxi 31l via a j z`, then `AFR4534 taxi 31l via l:a j z` |
| 4:34 | `ICE2911 taxi 31l via r:a f z` |
| 4:47 | `ICE2911 taxi 31l via vv r:a f z` |
| 5:36 | `IBE8916 taxi ramp via n b nc, contact ramp` |
| 5:38 | `IBE8916 taxi ramp via n l:b nc, contact ramp` |
| 5:42 | `AFR4534 request-crossing` |
| 5:49 | `AFR4534 cross 4l` |
| 6:02 | `ASA5670 taxi 31l via ta r:a f z` |
| 6:17 | `KLM7293 taxi 31l via l:a j z` |
| 6:41 | `CAL1775 taxi ramp via c1 u1 u l:b r:g, contact ramp` |
| 6:42 | `CAL1775 taxi ramp via c1 u1 u v b r:g, contact ramp`, `… via c1 u1 u v r:b l:g, …`, `… via c1 u1 u r:b l:g, contact ramp` |
| 6:51 | `KLM7293 request-crossing` |
| 6:56 | `KLM7293 cross 4l` |
| 7:00 | `AFR4534 contact tower` |
| 7:16 | `ICE2911 request-crossing` |
| 7:21 | `ICE2911 cross 4l` |
| 7:50 | `CAL1775 request-crossing` |
| 7:56 | `CAL1775 cross 31r` |
| 8:01 | `KLM7293 monitor tower` |
| 9:25 | `ASA5670 request-crossing` |
| 9:32 | `ASA5670 cross 31l` |
| 10:00 | `JBU152 taxi 31l via a g z` |
| 10:22 | `JBU152 taxi 31l via f r:a g z` |
| 10:37 | `ASA5670 request-crossing` |
| 10:49 | `ASA5670 cross 4l` |
| 11:20 | `ICE2911 monitor tower` |
| 11:42 | `JBU152 request-crossing` |
| 11:53 | `JBU152 cross 4l` |
| 12:21 | `ASA5670 monitor tower` |
| 12:31 | `JBU152 monitor tower` |

The log matched Q's line for line, up to one-second offsets (my commands land on whole seconds).
It ended `14:45 SESSION OVER: gridlock of CAL1775 and EIN8429, near B (origin: mixed)`, tick 8857,
`sinceTick` 8257.

F2. **The parties at the end** (`getSession(sim).cause`):
- CAL1775, A359 (span 64.8 m), controller ground, status `stopped-for-traffic`, on B
  (`w5786355-n45349123-n45345623`), s 3988.0, `blockedBy` EIN8429.
- EIN8429, A333 (span 60.3 m), controller **tower**, status **`landing`**, motion `controller`,
  runways `[]`, on MB (`w5786235-n45349123-n12554106999`), s 2438.5, `blockedBy` CAL1775.
- Noses about 15 m apart: (-803.2, -322.5) and (-789.0, -327.0).

F3. **The tracks.**
- EIN8429 landed **31L** (track from Z along 13R/31L), left the runway at MB (n4058790036,
  s 2214.6), and crosses B at **B/MB/P** (n45349123) at s 2428.3. Its track ends one edge past
  that, at n4057465074. Its nose stopped 10.2 m past the junction, so its 63.7 m body lies back
  across B.
- CAL1775 is on B toward G (its `r:b l:g`). B/MB/P is at s 4008.0 on its track. Its nose stopped
  20.0 m short of the junction.

F4. **Timeline** (each tick, `trafficStop(index, occupancyOf(sim), ac, 200)` and the junction's
`occupancy.approaches`):

| tick | CAL1775 | EIN8429 | approaches at B/MB/P |
|---|---|---|---|
| 8170 | taxi 10.13 m/s, s 3937.0, no stop | 17.05 m/s, s 2363.5, no stop | CAL1775 only (70.9 m) |
| 8187 | first stop for EIN8429, at 4028.0 (past the junction); brakes | 14.51 m/s, no stop | CAL1775 only |
| 8193 | stop jumps to **3957.8**, behind its nose (s 3960.0) | 13.61 m/s, no stop | CAL1775 only |
| 8198 | still braking, s 3964.4 | first stop for CAL1775, at 2458.4 | |
| 8257 | v 0, s 3988.0 | v 0, s 2438.5, stop = its own s | |

- 3957.8 = 4008.0 − (30.15 + 20): EIN8429's half-span plus SPACING_M, short of the junction. That's
  the occupied-node rule. It fires once EIN8429's body is within its half-span of the node.
- EIN8429 is **never** in the junction's `approaches`, even 60 m out at 16 m/s.
- CAL1775 braked 0.15 m/s per tick, which is MAX_DECEL_MPS2 (1.5 m/s², `braking.ts`), from its
  first stop at 8187. From 10.1 m/s that's about 34 m: 3954 + 34 ≈ 3988, where it stopped.

F5. **Why EIN8429 is never an approach.** `approachesOf` (`traffic.ts`, line 175) returns nothing
unless `ac.motion === 'taxi'`, and the Converging block in `trafficStop` (line 266) runs only for
`motion === 'taxi'`. A tower rollout has motion `controller`. So:
- taxiing aircraft don't yield to a rollout at a junction ahead;
- a rollout yields to no one at a junction.

The header's Converging section (lines 32–50) defines a mover as taxiing. It gives no reason for
leaving out the other motions, and `investigations/merge-throughput-17-takeoffs.md` doesn't mention
rollouts. The rule was built for the TEST airport's taxi merges.

F6. **No way out.** Aircraft don't reverse and there are no tugs, so neither can move (rules.ts's
header). No player command frees either one. EIN8429 isn't the player's, and CAL1775 is stopped
for traffic whatever its clearance.

F7. **No warning in the player's log.** EIN8429 has no log line before the session ends. Landing
traffic shows only on the map.

## THEORIES

T1. **Verified (F4, F5): the rollout is invisible to the yield rule.** CAL1775 learns of EIN8429
only from where its body is now. By then it can't stop short at 1.5 m/s². Both stop, each inside
the other's swept footprint.

T2. **The player's job, not the pilots'.** A real ground controller would hold CAL1775 short of
B/MB/P with an arrival on the MB exit. Against: Q chose "pilots yield" (STATUS, 2026-11-16,
"Pilots yield at junctions"), the player had no log cue (F7), and once they met nothing could
clear it (F6). As a design question, it's Q's call.

T3. **EIN8429's own stop may be over-cautious.** Unverified: I didn't check whether carrying on
would have put its wing into CAL1775's nose, or only into CAL1775's 20 m spacing. If it's only the
spacing, a rollout that keeps going while its tail is over a taxiway would have broken this jam.

T4. **Not specific to MB.** Unverified: any runway exit that crosses a parallel taxiway within the
rollout's track could do this (on KJFK, 31L/13R exits crossing B; 31R/13L exits crossing others).
How often it happens across seeds is unknown. The STATUS sweep (20 seeds × 60 min) reported its
gridlocks as origin player, all ground pairs; it may have had none with a tower party.

T5. **Tower's exit choice.** Tower picks an exit regardless of ground traffic near it. Making
tower avoid busy exits would prevent some of these, but it's a different fix, and it changes
runway occupancy.

T6. **Gridlock origin label.** `originOf` says 'mixed' for one ground party and one tower party.
F6 means the player couldn't have resolved it once it formed. 'mixed' is accurate by definition,
but this case reads as a sim deadlock.

## Candidate fix (not implemented; for Q)

Count a tower rollout that has left the runway as a mover in `approachesOf`, one that always goes
first: taxiing aircraft yield to it; it yields to no one. It shouldn't yield itself: stopping on
the exit can leave its tail over the runway.

- With LOOKAHEAD_M 300, CAL1775 would have seen EIN8429 at about tick 8100 (EIN8429 within 300 m of
  the junction), with about 140 m to go instead of 54. Not tested.
- To check first: the rollout's track needs a mandatory stop for `approachesOf` to stop listing at
  (`nextStop` is defined for taxiing aircraft); which junctions count (off the runway only, since
  runway hold lines already stop taxiing aircraft); and `goesFirst`'s tie-breaks, which assume
  both sides can yield.
- Test first: a failing test with a rollout crossing a taxiway junction as a taxiing aircraft
  converges (TEST airport if it has an exit like this, else KJFK MB/B), then the session check.

## Open for Q

1. Pilots yield to rollouts (the candidate fix), or is this the player's to sequence (T2)?
2. Worth a KJFK sweep for gridlocks with a tower party (T4) before or after the fix?
3. Should a log line announce arrivals before they reach ground, so the player can sequence
   around them (F7)?
