# Junction audit (runway-configs 1.1)

2026-12-16, on main at 40f1d95 plus this task's tool. Nothing in the router or the airport data was
changed. Rerun with `npm run audit-routes`; the same numbers are on the map sheet it writes,
`dist/maps/KJFK-audit.html` (click a badge or a list entry to see the way).

**Q ruled on all 67 on 2026-12-16 (1.2): 47 to fix, 20 accepted.** The verdicts a test reads are in
`src/sim/test/kjfk-route-verdicts.ts`. The fixes, by cause, are under "Verdicts" below.

**The counts and the table are as the audit stood on 2026-12-16, before any fix.** 1.3 to 1.6 have
landed since, and 47 are gone: 20 failures left, all accepted ("as built" below). #48 is accepted (Q,
2026-12-17), and #59, accepted in 1.2, works since 1.6.

## Result

| | |
|---|---|
| Turns between named taxiways | 1,196 |
| Work said plainly | 853 |
| Need a side said | 1 |
| Go the long way round, without saying so | 14 |
| Ask which way, and no side settles it | 17 |
| Refused | 45 |
| Not a real turn (a bend over 120°) | 266 |
| Unclassified | 0 |

The 77 that fail are 62 distinct failures (the same turn approached both ways along X counts once).

| Trips | Departures | Arrivals |
|---|---|---|
| 31s | 170: 128 work, 8 long way round, 34 no route | 840: 808 work, 32 long way round |
| 4s | 204: 164 work, 6 long way round, 34 no route | 126: all work |

Those are 5 numbered failures (63–67), one per place they start or line they can't reach.

## How it asks

- A **turn** is X onto Y, directly or through up to 250 m of unnamed taxiway that touches no runway.
- Each is typed to the sim's own router with no side, then `L:`, then `R:`, from two places (at the
  junction; up to 300 m back along X) and for up to 4 endpoints ahead on Y.
- It **works** if the route is at most 150 m longer than the turn's own way. The worst answer counts.
- **Trips** use the test bot's route finder without its one-way flows. Over twice the shortest way on the
  taxiways is "long way round". That shortest way ignores which way the aircraft is pointing.

Checked in the sim itself, through the game's own command path: #7, 12, 14, 18, 34, 55 and 58 all got the
answer in the table.

## The plan's figures were wrong

PLAN.md's context quotes a scratch probe: 1,196 turns, 662 tested, 81 with no wording that works. Two
faults in that probe, both verified:

- It read `.x` and `.y` from points that are `[x, y]` pairs, so every angle was `NaN` and its 100° limit
  never applied. Its 1,196 includes the 266 hairpins here.
- It started every turn at the junction. "B to G at B/G" (#13, 14) works from there, and fails for an
  aircraft coming down B.

## Causes

**Facts** (each measured on the graph or through the router):

1. **An earlier meeting with Y takes the turn** (12: #5, 6, 13, 14, 20, 21, 28, 30, 59–62). X meets Y
   first at a fillet or side branch 66–180 m before the junction. The router turns at the first meeting and
   looks only 60 m past it (`LOOK_AHEAD_M`). The turn works when asked from the junction.
   #26 was listed here at first. Its earlier meeting is at 59 m, inside the look-ahead, and the trial below
   shows that it belongs with the forks (2).
2. **X forks on the way in, and the turn bends over 90°** (13: #23–27, 31–34, 40, 49, 50, 56). After a
   fork the router won't take a direct turn over 90° (`sidedWays`). Four miss by under half a degree
   (#33, 40, 50, 56: 90.3–90.4°; #34 is 90.02°).
   #31 also fails when asked from the junction: with no side said, straight on wins there, the long way
   round. `R:A` works.
   Eight of the 13 go round A or B for 6.6–7.2 km, or Q for 1 km, and the pilot doesn't say so.
3. **Y splits in two, and both halves reach the place named** (13: #7, 8, 16–19, 46–48, 51–54). U splits
   before A, and SA splits before both A and B. `via B U hs A` asks "which way on U?", and a side said on U
   answers the turn onto U, not the split.
4. **The A–B link at HB bends 90.4–90.7°** (6: #2, 4, 9, 11, 15, 29). The router's limit for an unnamed
   connector is 90° (`CONNECTOR_MAX_TURN_DEG`).
5. **The unnamed run isn't a simple link** (17). The router takes only runs with no fork and no other
   taxiway inside.
   - A–B across F (#1, 3, 10), W–C6 (#22, 57, 58), V–B by C5 (#55).
   - The Quebec pad's lanes, Q1–Q2 (#35–39, 41–45). I haven't traced these ten one by one; some also have
     a bend of 90.0–90.2°.
6. **#12, B to F**: the fillet bends 119°, over the same 90° limit. The pilot accepts a 94 m turn and sets
   off on 7.3 km.

Trips:

- **#63, T7's VA** goes 2.4 times the shortest way to 31L and 3.4 times to 31R. VA's awkward fork onto A is
  already known (1.14).
- **#64, `line31L-Z`**: no ramp entrance can reach it. It's on the Zulu pad's side of 31L (BACKLOG).
- **#65–67, 31R exits C5, U2311 and U3** leave the aircraft pointing away from the terminals, so it goes
  about 1 km further round.

**Not checked:** any of these junctions against the FAA chart.

## Verdicts

Each change was tried in memory on 2026-12-16, with the audit rerun on it (both configurations' 1,340 trips
included). No file was changed. The tasks still have to make them, and run the bot's routes and the tests.

| Verdict | Failures | What was tried |
|---|---|---|
| **1.3:** turns up to 120° after a fork (`sidedWays`) | #23–27, 32–34, 40, 49, 50, 56, 63 (13) | Clears all 13. 18 trips routed differently, 14 of them VA's long ones, fixed. Alone, it makes 3 turns from SA to B ask which way; 1.5's rule settles them. |
| **1.4:** name the links HB (A to B), C5 (to B) and C6 (toward W) | #2, 4, 9, 11, 15, 22, 29, 55, 57, 58 (10) | Clears all 10. Then `A HB B`, `V C5 B` and `W C6` work. **Plain `via A B` at HB is refused**, as at every other taxiway between A and B (Q accepted this). |
| **1.5:** where a taxiway splits and both halves reach the place named, take the shorter | #7, 8, 16–19, 46–48, 51–54 (13) | Clears 12, and #48 with 1.3 as well. No trip changes. |
| **1.6:** look past an earlier fillet | #5, 6, 13, 14, 20, 21, 28, 30, 60–62 (11) | Looking 100 m ahead instead of 60 clears all 11, but breaks 4 trips to T1's NA, makes 2 to T7's A1 140 m longer, and changes 139. So Q wants a narrower rule; if none does it, they come back to Q. |
| **Accepted:** other wording works | #1, 3, 10, 12, 31, 59 (6) | #59 (WW to B) would take a 200 m look-ahead, and has no shorter wording. |
| **Accepted:** Quebec's other stand lanes | #35–39, 41–45 (10) | Along Q, `Q Q1 Q2` and `Q Q2 Q1` already go through the pad, by the nearest lane. If a plane is parked on it, no other lane can be picked. |
| **Accepted:** Zulu's 31L line, straight from a ramp | #64 | `taxi pad ZULU via … Z`, then `taxi 31L via Z`, routes from all 34 ramp starts. Flown in the sim from NA (A320 and B77W, the 31s and the 4s): takes off on 31L from the pad's side. |
| **Accepted:** 31R exits C5, U2311 and U3 | #65–67 | They go round by C1 and U1. |
| **Accepted** (runway-configs 3.6, Q 2026-12-18): T4 to 4s-31L's K4 line | #68 (KF), #69 (KG) | Said plainly, `taxi 31L via KF L:A J R:K R:K4 R:KE`, 1,079 m (KG 1,178 m), against a shortest of 477 m (575 m). The short way is `KF B KE`: up KE through 13R/31L's area to the line's hold (`n5969626555`) from the runway side, facing away. Every sayable way crosses 31L at K and enters the line at its back, K/K4: 1,079–1,364 m. |

**1.3, as built** (Q approved the narrower rule, 2026-12-16). A flat 120° lets the pilot onto the branch
built for the other way along the next taxiway, which is what the 90° limit was for: SA to B then asks which
way (3 turns), and the bot's route from T8's S gets 122 m longer. So a turn of 90–120° after a fork is taken
only where no branch of the fork turns that side at 90° or less (`gentleSides` in `route.ts`, looking 250 m
along each branch; 100–300 m gives the same result, 350 m loses #34).
- All 13 clear and nothing new fails. #31 (accepted) now needs a side said instead of going the long way.
- 68 of the bot's 1,102 routes change, all shorter: T7's VA (8), and 31R's W, U1787, U2, U3 and C3 to T4 and
  T5's F by `DB L:A` (60).
- **#48 is left to 1.5, and may not clear there.** Only `via SA B hs R` still asks: R meets B between SA's two
  branches, so the gentler branch joins B past R.

**1.4, as built** (Q approved the router change, 2026-12-16). With the names alone, `C6 R:C` was refused: C6 forks
300 m before C, and from the fork C north-west is straight ahead, not right. That also sent four trips (31R's W
and U1787 to T1's NA) 12.7 km round. So a side that no branch turns from the fork may now be said of a way
straight ahead from it, by the turn at the branch's end (`turnOnto` in `route.ts`).
- All 10 clear and nothing new fails. None of 9,189 phrases at KJFK's forks that worked with the names changes.
- 16 of the bot's 1,102 routes change, all shorter: 31L to T4's HB by `B L:HB` (14, about 370 m), and 31R's D2
  to T5's D by `W L:C6 L:C R:D` (2, 39 m).
- **#55 cleared in the audit more than in play.** `V C5 B` and `V L:B` worked before, and plain `V B` toward WW
  still goes 7.2 km round; the audit now counts that turn as C5's.

**1.5, as built** (Q approved stopping at the split, 2026-12-17). Where the last taxiway splits and both branches
reach the place it holds short of, the pilot takes the shorter (`takeSplit` in `route.ts`). But at U, SA, TT, Q3
and U3 the branches end at different places, one built for each way along the next taxiway, and which is right
depends on the next clearance. With "shorter" alone, `B U hs A` left the aircraft just past the split, committed
to the branch facing away from T7's A1: `A A1` then went 6.7 km round, and `U L:A A1` turned 167°. So there it
stops at the split (36–71 m before the junction), and both ways are still open.
- 12 clear. Of 44,614 phrases at and before KJFK's splits, 90 that asked now go, and no working one changes. No
  bot route changes.
- **The next clearance has to name the taxiway it's on** (`U L:A`, `SA R:B`): both ways then work at all six
  splits, at most 90°. Without it, U's `L:A` still turns 167°, and SA and TT ask. Judging a first taxiway's side
  from the split, as a later one's is, would fix that, but it swapped left and right onto B at DB's split, where
  40 working phrases became refusals. Left for later.
- **#48, `SA B hs R`, still asks,** even with turns up to 120° let in when nothing gentler settles it. Accepted:
  `SA hs B`, then `R:B hs R`.
- The pilot still asks for `penalty via Q2`, whose branches lead to two different stands.

**1.6, as built** (Q approved 200 m, 2026-12-17). The router looks 60 m past the first junction, as before. Only
if that refuses the route, or a second look 200 m past it (`LOOK_AHEAD_FAR_M`) finds a way at least 3 times
shorter, does it take the second look's. A route that asks which way still asks.
- The 11 clear, and so do #59, one of #37's two approaches and three of #67's four trips. The second look gives
  the same audit anywhere from 180 to 300 m; at 160 m, #59 and #37 don't clear.
- Of 223,740 phrases ("X Y hs Z", from every point on X), 1,229 refused ones now go and 134 (`J B`, `WW B`) go at
  least 3 times shorter. None goes longer, or is newly refused or asked about. No bot route changes.
- Used as the first look instead, 200 m breaks the same 4 trips to T1's NA as the 1.2 trial did. The verdicts
  test catches it.

**Tried and dropped:** raising the 90° limit on unnamed links to 91°. It clears 15, but 1.3 and 1.4 cover all
of those except three Quebec lanes (#35, 44, 45).

## Taxiways joined by a third

158 pairs don't meet but are joined by one other named taxiway within 300 m, as B and Z are by F. The
router refuses them and names it: "taxiways B and Z don't meet: F joins them (via B F Z)". Q settled that
on 2026-11-23 (P.6), so they aren't numbered. The tool lists them all.

## Limits

- Turns are asked in the 31s. In the 4s, 2 of the 1,196 get a different nearest endpoint (some hold lines
  bind only when 31R lands) and none changes class.
- A command ending in "…" had nothing on Y ahead that could be named, so the router was asked to stop just
  past the turn. It can't be typed as shown.
- Only the first 4 endpoints are tried, so a turn that fails only for a farther one isn't found.
- Accepting a turn in the wrong direction without comment (`L:` where only the long way goes left) isn't
  looked for. `playtest-junctions.md` has examples.
- The numbers follow the names, so they change once fixes land. The table's Verdict column gives the number
  each had on 2026-12-16, which is what PLAN.md and the verdicts file use.

## The failures

"Expected / got" is the turn's own way against the route given; for a trip, the shortest way against it.

| # | What | Verdict | Class | Where | Say | Answer | Expected / got |
|---|---|---|---|---|---|---|---|
| 1 | A to B (north) at A south-west of F | accepted (#1) | refused | on A heading north-east, at A south-west of F | `taxi via A B hs EA` | unable: hold short of EA: the route meets EA on A, before B | 266 m / –, bend 64° |
| 2 | A to B (north-east) at A/HB | fix in 1.4 (#2) | refused | on A heading south-west, at A/HB | `taxi via A B hs H` | unable: taxiway A doesn't reach B in the direction of travel (they meet only through unnamed connectors from A/HB) | 268 m / –, bend 91° |
| 3 | A to B (south) at A south-west of F | accepted (#3) | refused | on A heading north-east, at A south-west of F | `taxi via A B hs J` | unable: hold short of J: the route meets J on A, before B | 1543 m / –, bend 119° |
| 4 | A to B (south-west) at A/HB | fix in 1.4 (#4) | refused | on A heading south-west, at A/HB | `taxi via A B hs J` | unable: taxiway A doesn't reach B in the direction of travel (they meet only through unnamed connectors from A/HB) | 321 m / –, bend 91° |
| 5 | A to NA (east) at A/NA | fix in 1.6 (#5) | refused | on A heading south-east, 398 m before A/NA | `taxi via A NA hs N` | unable: hold short of N: taxiway NA doesn't meet N in the direction of travel | 472 m / –, bend 10° |
| 6 | A to NA (west) at A/NA | fix in 1.6 (#6) | refused | on A heading north-west, 348 m before A/NA | `taxi via A NA hs B` | unable: hold short of B: taxiway NA doesn't meet B in the direction of travel | 436 m / –, bend 101° |
| 7 | A to SA (north-west) at A/SA | fix in 1.5 (#7) | asks which way, no side settles it | on A heading north, at A/SA | `taxi via A SA hs B` | which way on SA at SA west of A? | 100 m / –, bend 47° |
| 8 | A to SA (west) at A/SA | fix in 1.5 (#8) | asks which way, no side settles it | on A heading south-west, at A/SA | `taxi via A SA hs B` | which way on SA at SA west of A? | 99 m / –, bend 51° |
| 9 | B to A (north-east) at B south-east of A/HB | fix in 1.4 (#9) | refused | on B heading north-east, at B south-east of A/HB | `taxi via B A hs H` | unable: taxiway B doesn't reach A in the direction of travel (they meet only through unnamed connectors from B south-east of A/HB) | 275 m / –, bend 91° |
| 10 | B to A (south-west) at B north of F | accepted (#10) | refused | on B heading south, at B north of F | `taxi via B A hs G` | unable: hold short of G: the route meets G on B, before A | 571 m / –, bend 64° |
| 11 | B to A (south-west) at B south-east of A/HB | fix in 1.4 (#11) | refused | on B heading north-east, at B south-east of A/HB | `taxi via B A hs K` | unable: taxiway B doesn't reach A in the direction of travel (they meet only through unnamed connectors from B south-east of A/HB) | 198 m / –, bend 90° |
| 12 | B to F (west) at B north of F | accepted (#12) | long way round | on B heading north, at B north of F | `taxi via B F hs A` | goes, 7337 m | 94 m / 7337 m, bend 119° |
| 13 | B to G (north-west) at B/G | fix in 1.6 (#13) | refused | on B heading south, 527 m before B/G | `taxi via B G hs A` | unable: hold short of A: taxiway G doesn't meet A in the direction of travel | 614 m / –, bend 97° |
| 14 | B to G (south-east) at B/G | fix in 1.6 (#14) | refused | on B heading south, 527 m before B/G | `taxi via B G hs 4L` | unable: hold short of runway 4L: taxiway G doesn't meet runway 4L in the direction of travel | 565 m / –, bend 83° |
| 15 | B to HB (north-west) at B south-east of A/HB | fix in 1.4 (#15) | refused | on B heading north-east, at B south-east of A/HB | `taxi ramp T4 via B HB` | unable: taxiway B doesn't reach HB in the direction of travel (they meet only through unnamed connectors from B south-east of A/HB) | 145 m / –, bend 90° |
| 16 | B to SA (east) at B/SA | fix in 1.5 (#16) | asks which way, no side settles it | on B heading north, at B/SA | `taxi via B SA hs A` | which way on SA at SA west of A? | 99 m / –, bend 70° |
| 17 | B to SA (south-east) at B/R/SA | fix in 1.5 (#17) | asks which way, no side settles it | on B heading north-east, at B/R/SA | `taxi via B SA hs A` | which way on SA at SA west of A? | 100 m / –, bend 114° |
| 18 | B to U (south-east) at B south-west of V | fix in 1.5 (#18) | asks which way, no side settles it | on B heading south-west, at B south-west of V | `taxi via B U hs A` | which way on U at U north of A? | 125 m / –, bend 10° |
| 19 | B to U (south-east) at B/U | fix in 1.5 (#19) | asks which way, no side settles it | on B heading north-east, at B/U | `taxi via B U hs A` | which way on U at U north of A? | 106 m / –, bend 90° |
| 20 | C to C5 (north-east) at C/C5 | fix in 1.6 (#20) | refused | on C heading north-west, 479 m before C/C5 | `taxi via C C5 …` | unable: taxiway C5 doesn't go that way in the direction of travel | 531 m / –, bend 90° |
| 21 | C to C5 (south) at C/C5 | fix in 1.6 (#21) | refused | on C heading south-east, 304 m before C/C5 | `taxi via C C5 hs 13L` | unable: hold short of runway 13L: taxiway C5 doesn't meet runway 13L in the direction of travel | 345 m / –, bend 67° |
| 22 | C6 to W (south-west) at C6 north-east of C | fix in 1.4 (#22) | refused | on C6 heading south-east, at C6 north-east of C | `taxi via C6 W hs C` | unable: taxiways C6 and W don't meet: C joins them (via C6 C W) | 393 m / –, bend 90° |
| 23 | D to A (south-east) at A/D | fix in 1.3 (#23) | long way round | on D heading south-west, 148 m before A/D | `taxi via D A hs DA` | goes, 6660 m | 358 m / 6660 m, bend 99° |
| 24 | D to B (south-east) at B/D | fix in 1.3 (#24) | long way round | on D heading south-west, 60 m before B/D | `taxi via D B hs DA` | goes, 7135 m | 257 m / 7135 m, bend 99° |
| 25 | DB to A (south) at A/DB | fix in 1.3 (#25) | long way round | on DB heading south-west, 153 m before A/DB | `taxi via DB A hs EA` | goes, 6634 m | 395 m / 6634 m, bend 114° |
| 26 | DB to B (south-east) at B/DB | fix in 1.3 (#26) | refused | on DB heading south-west, 59 m before B/DB | `taxi via DB B hs YA` | unable: hold short of YA: the route meets YA on the way out, before B | 112 m / –, bend 113° |
| 27 | DB to ZA (north-west) at DB/ZA | fix in 1.3 (#27) | refused | on DB heading north-east, 126 m before DB/ZA | `taxi via DB ZA …` | unable: taxiway ZA doesn't go that way in the direction of travel | 170 m / –, bend 103° |
| 28 | H to Z (north) at H/Z | fix in 1.6 (#28) | refused | on H heading north-west, 72 m before H/Z | `taxi via H Z hs G` | unable: hold short of G: taxiway Z doesn't meet G in the direction of travel | 549 m / –, bend 66° |
| 29 | HB to B (south-west) at A/HB | fix in 1.4 (#29) | long way round | on HB heading south-east, at A/HB | `taxi via HB B hs J` | goes, 7124 m | 321 m / 7124 m, bend 90° |
| 30 | J to B (west) at B/J | fix in 1.6 (#30) | long way round | on J heading north-west, 75 m before B/J | `taxi via J B hs K` | goes, 7222 m | 150 m / 7222 m, bend 54° |
| 31 | MB to A (south-east) at A/MB/Q | accepted (#31) | long way round | on MB heading north, 150 m before A/MB/Q | `taxi via MB A hs MA` | goes, 6641 m | 382 m / 6641 m, bend 118° |
| 32 | MB to B (south-east) at B/MB/P | fix in 1.3 (#32) | long way round | on MB heading north, 52 m before B/MB/P | `taxi via MB B hs MA` | goes, 7157 m | 218 m / 7157 m, bend 117° |
| 33 | Q1 to Q (north) at Q/Q1 | fix in 1.3 (#33) | refused | on Q1 heading south-west, 242 m before Q/Q1 | `taxi via Q1 Q …` | unable: taxiway Q doesn't go that way in the direction of travel | 518 m / –, bend 90° |
| 34 | Q1 to Q (south-east) at Q/Q1 | fix in 1.3 (#34) | long way round | on Q1 heading south-west, 242 m before Q/Q1 | `taxi via Q1 Q hs Q2` | goes, 979 m | 449 m / 979 m, bend 90° |
| 35 | Q1 to Q2 (north-east) at Q1 north-east of Q | accepted (#35) | refused | on Q1 heading north-east, at Q1 north-east of Q | `taxi via Q1 Q2 …` | unable: taxiway Q2 doesn't go that way in the direction of travel | 294 m / –, bend 90° |
| 36 | Q1 to Q2 (north-east) at Q1 north-east of Q | accepted (#36) | refused | on Q1 heading north-east, at Q1 north-east of Q | `taxi via Q1 Q2 …` | unable: taxiway Q2 doesn't go that way in the direction of travel | 303 m / –, bend 90° |
| 37 | Q1 to Q2 (south-east) at Q1 north-east of Q | accepted (#37) | refused | on Q1 heading north-east, 198 m before Q1 north-east of Q | `taxi via Q1 Q2 …` | unable: taxiway Q2 doesn't go that way in the direction of travel | 560 m / –, bend 76° |
| 38 | Q1 to Q2 (south-west) at Q1 north-east of Q | accepted (#38) | refused | on Q1 heading north-east, at Q1 north-east of Q | `taxi via Q1 Q2 hs Q` | unable: hold short of Q: taxiway Q2 doesn't meet Q in the direction of travel | 406 m / –, bend 90° |
| 39 | Q1 to Q2 (south-west) at Q1 north-east of Q | accepted (#39) | refused | on Q1 heading north-east, at Q1 north-east of Q | `taxi via Q1 Q2 hs Q` | unable: hold short of Q: taxiway Q2 doesn't meet Q in the direction of travel | 486 m / –, bend 99° |
| 40 | Q2 to Q (north-west) at Q/Q2 | fix in 1.3 (#40) | refused | on Q2 heading west, 398 m before Q/Q2 | `taxi via Q2 Q hs Q1` | unable: hold short of Q1: taxiway Q doesn't meet Q1 in the direction of travel | 604 m / –, bend 90° |
| 41 | Q2 to Q1 (north-east) at Q2 north-east of Q | accepted (#41) | refused | on Q2 heading north-east, at Q2 north-east of Q | `taxi via Q2 Q1 …` | unable: taxiway Q2 doesn't reach Q1 in the direction of travel (they meet only through unnamed connectors from Q2 north-east of Q) | 288 m / –, bend 120° |
| 42 | Q2 to Q1 (north-east) at Q2 north-east of Q | accepted (#42) | refused | on Q2 heading north-east, at Q2 north-east of Q | `taxi via Q2 Q1 …` | unable: taxiway Q2 doesn't reach Q1 in the direction of travel (they meet only through unnamed connectors from Q2 north-east of Q, Q2 south-east of Q1) | 305 m / –, bend 120° |
| 43 | Q2 to Q1 (south-west) at Q2 north-east of Q | accepted (#43) | refused | on Q2 heading north-east, at Q2 north-east of Q | `taxi via Q2 Q1 hs Q` | unable: taxiway Q2 doesn't reach Q1 in the direction of travel (they meet only through unnamed connectors from Q2 north-east of Q) | 468 m / –, bend 99° |
| 44 | Q2 to Q1 (south-west) at Q2 north-east of Q | accepted (#44) | refused | on Q2 heading north-east, at Q2 north-east of Q | `taxi via Q2 Q1 hs Q` | unable: taxiway Q2 doesn't reach Q1 in the direction of travel (they meet only through unnamed connectors from Q2 north-east of Q) | 386 m / –, bend 90° |
| 45 | Q2 to Q1 (south-west) at Q2 north-east of Q | accepted (#45) | refused | on Q2 heading south-west, at Q2 north-east of Q | `taxi via Q2 Q1 hs Q` | unable: taxiway Q2 doesn't reach Q1 in the direction of travel (they meet only through unnamed connectors from Q2 north-east of Q) | 283 m / –, bend 90° |
| 46 | R to SA (south-east) at B/R/SA | fix in 1.5 (#46) | asks which way, no side settles it | on R heading south-east, at B/R/SA | `taxi via R SA hs A` | which way on SA at SA west of A? | 100 m / –, bend 0° |
| 47 | S to SA (west) at S/SA | fix in 1.5 (#47) | asks which way, no side settles it | on S heading north-west, at S/SA | `taxi via S SA hs B` | which way on SA at SA west of A? | 169 m / –, bend 62° |
| 48 | SA to B (north-east) at B/SA | fix in 1.5 (#48) | asks which way, no side settles it | on SA heading west, 169 m before B/SA | `taxi via SA B hs R` | which way on B at SA west of A? | 233 m / –, bend 113° |
| 49 | SA to S (north-west) at S/SA | fix in 1.3 (#49) | refused | on SA heading east, 107 m before S/SA | `taxi via SA S hs B` | unable: hold short of B: taxiway S doesn't meet B in the direction of travel | 239 m / –, bend 120° |
| 50 | U to B (south-west) at B/U | fix in 1.3 (#50) | long way round | on U heading north, 56 m before B/U | `taxi via U B hs TB` | goes, 7054 m | 315 m / 7054 m, bend 90° |
| 51 | U1 to U (south) at U/U1 | fix in 1.5 (#51) | asks which way, no side settles it | on U1 heading south-west, at U/U1 | `taxi via U1 U hs A` | which way on U at U north of A? | 759 m / –, bend 12° |
| 52 | U2 to U (south-east) at U/U2 | fix in 1.5 (#52) | asks which way, no side settles it | on U2 heading south-west, at U/U2 | `taxi via U2 U hs A` | which way on U at U north of A? | 617 m / –, bend 90° |
| 53 | U3 to U (south-east) at U/U3 | fix in 1.5 (#53) | asks which way, no side settles it | on U3 heading south-west, at U/U3 | `taxi via U3 U hs A` | which way on U at U north of A? | 433 m / –, bend 90° |
| 54 | U3 to U (south-east) at U/U3 | fix in 1.5 (#54) | asks which way, no side settles it | on U3 heading south-east, at U/U3 | `taxi via U3 U hs A` | which way on U at U north of A? | 394 m / –, bend 13° |
| 55 | V to B (south-east) at V north-east of C5 | fix in 1.4 (#55) | needs a side said | on V heading south-west, at V north-east of C5 | `taxi via V B hs WW` | goes, 7217 m; L:B works | 125 m / 7217 m, bend 16° |
| 56 | VA to A (south-east) at A/VA | fix in 1.3 (#56) | long way round | on VA heading north-east, 50 m before A/VA | `taxi via VA A hs W` | goes, 6652 m | 170 m / 6652 m, bend 90° |
| 57 | W to C6 (north-west) at W north-east of C | fix in 1.4 (#57) | refused | on W heading north-east, at W north-east of C | `taxi via W C6 …` | unable: taxiways W and C6 don't meet: C joins them (via W C C6) | 170 m / –, bend 90° |
| 58 | W to C6 (south-west) at W north-east of C | fix in 1.4 (#58) | refused | on W heading north-east, at W north-east of C | `taxi via W C6 hs C` | unable: taxiways W and C6 don't meet: C joins them (via W C C6) | 420 m / –, bend 90° |
| 59 | WW to B (north-west) at B/WW | accepted (#59) | long way round | on WW heading west, 180 m before B/WW | `taxi via WW B hs V` | goes, 7074 m | 309 m / 7074 m, bend 9° |
| 60 | YA to ZA (south) at YA/ZA | fix in 1.6 (#60) | refused | on YA heading south-east, 86 m before YA/ZA | `taxi via YA ZA hs E` | unable: hold short of E: taxiway ZA doesn't meet E in the direction of travel | 131 m / –, bend 51° |
| 61 | Z to H (north-west) at H/Z | fix in 1.6 (#61) | refused | on Z heading north-east, 433 m before H/Z | `taxi via Z H hs Y` | unable: hold short of Y: taxiway H doesn't meet Y in the direction of travel | 714 m / –, bend 59° |
| 62 | ZA to YA (south-east) at YA/ZA | fix in 1.6 (#62) | refused | on ZA heading south-east, 93 m before YA/ZA | `taxi via ZA YA hs E` | unable: hold short of E: taxiway YA doesn't meet E in the direction of travel | 122 m / –, bend 49° |
| 63 | T7 VA to line31L, line31L-JA, line31L-JB, line31R | fix in 1.3 (#63) | long way round | at ramp entrance T7 VA | `taxi 31R via VA A DB R:B YA` | goes, 6967 m | 2043 m / 6967 m |
| 64 | any entrance (21) to line31L-Z | accepted (#64) | no route found | at ramp entrance T1 NA | `(no route to say)` | no way there on the taxiways | 2886 m / – |
| 65 | x31R-C5 to T5 A4, T7 VV, T7 VA, T7 A1, T7 W, T8 TA | accepted (#65) | long way round | where tower leaves it at x31R-C5 A320 | `taxi ramp T7 via C C1 R:U1 L:U A R:A1` | goes, 1647 m | 598 m / 1647 m |
| 66 | x31R-U2311 to T5 A4, T7 VV, T7 VA, T7 A1, T7 W, T8 TA | accepted (#66) | long way round | where tower leaves it at x31R-U2311 A320 | `taxi ramp T7 via C C1 R:U1 L:U A R:A1` | goes, 1647 m | 598 m / 1647 m |
| 67 | x31R-U3 to T7 VV, T7 VA, T7 A1, T8 TA | accepted (#67) | long way round | where tower leaves it at x31R-U3 A320 | `taxi ramp T7 via U R:U1 L:C1 C R:V B L:U A R:A1` | goes, 1731 m | 717 m / 1731 m |
