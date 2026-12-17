# Junction audit (runway-configs 1.1)

2026-12-16, on main at 40f1d95 plus this task's tool. Nothing in the router or the airport data was
changed. Rerun with `npm run audit-routes`; the same numbers are on the map sheet it writes,
`dist/maps/KJFK-audit.html` (click a badge or a list entry to see the way).

**For Q (task 1.2):** mark each number below *fix* or *accept*. Most share a cause, so the groups
under "Causes" may be quicker to rule on than the rows.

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

1. **An earlier meeting with Y takes the turn** (13: #5, 6, 13, 14, 20, 21, 26, 28, 30, 59–62). X meets Y
   first at a fillet or side branch 59–180 m before the junction. The router turns at the first meeting and
   looks only 60 m past it (`LOOK_AHEAD_M`). The turn works when asked from the junction.
   #26's is at 59 m, just inside that; it fails for only 1 of its 4 endpoints, and I haven't found why.
2. **X forks on the way in, and the turn bends over 90°** (12: #23–25, 27, 31–34, 40, 49, 50, 56). After a
   fork the router won't take a direct turn over 90° (`sidedWays`). Four miss by under half a degree
   (#33, 40, 50, 56: 90.3–90.4°; #34 is 90.02°).
   #31 also fails when asked from the junction, which a fork on the way in doesn't explain.
   Eight of the 12 go round A or B for 6.6–7.2 km, or Q for 1 km, and the pilot doesn't say so.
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

**Theories** (not tested):

- Letting the router's 90° limits through at about 91° would clear group 4 and the near misses in group 2.
  The bends suggest it; nobody has tried it or checked what else it would change.
- Most of #35–45 may not matter: they're lanes inside the pad, where a player would say `penalty quebec`.
- Groups 1 and 2 are router rules and 4 could be either a rule or the map data. I haven't checked any of
  these junctions against the FAA chart.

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
- The numbers follow the names, so they change once fixes land. 1.2's list should use the keys
  (`numberedFailures`, `keys`).

## The failures

"Expected / got" is the turn's own way against the route given; for a trip, the shortest way against it.

| # | What | Class | Where | Say | Answer | Expected / got |
|---|---|---|---|---|---|---|
| 1 | A to B (north) at A south-west of F | refused | on A heading north-east, at A south-west of F | `taxi via A B hs EA` | unable: hold short of EA: the route meets EA on A, before B | 266 m / –, bend 64° |
| 2 | A to B (north-east) at A/HB | refused | on A heading south-west, at A/HB | `taxi via A B hs H` | unable: taxiway A doesn't reach B in the direction of travel (they meet only through unnamed connectors from A/HB) | 268 m / –, bend 91° |
| 3 | A to B (south) at A south-west of F | refused | on A heading north-east, at A south-west of F | `taxi via A B hs J` | unable: hold short of J: the route meets J on A, before B | 1543 m / –, bend 119° |
| 4 | A to B (south-west) at A/HB | refused | on A heading south-west, at A/HB | `taxi via A B hs J` | unable: taxiway A doesn't reach B in the direction of travel (they meet only through unnamed connectors from A/HB) | 321 m / –, bend 91° |
| 5 | A to NA (east) at A/NA | refused | on A heading south-east, 398 m before A/NA | `taxi via A NA hs N` | unable: hold short of N: taxiway NA doesn't meet N in the direction of travel | 472 m / –, bend 10° |
| 6 | A to NA (west) at A/NA | refused | on A heading north-west, 348 m before A/NA | `taxi via A NA hs B` | unable: hold short of B: taxiway NA doesn't meet B in the direction of travel | 436 m / –, bend 101° |
| 7 | A to SA (north-west) at A/SA | asks which way, no side settles it | on A heading north, at A/SA | `taxi via A SA hs B` | which way on SA at SA west of A? | 100 m / –, bend 47° |
| 8 | A to SA (west) at A/SA | asks which way, no side settles it | on A heading south-west, at A/SA | `taxi via A SA hs B` | which way on SA at SA west of A? | 99 m / –, bend 51° |
| 9 | B to A (north-east) at B south-east of A/HB | refused | on B heading north-east, at B south-east of A/HB | `taxi via B A hs H` | unable: taxiway B doesn't reach A in the direction of travel (they meet only through unnamed connectors from B south-east of A/HB) | 275 m / –, bend 91° |
| 10 | B to A (south-west) at B north of F | refused | on B heading south, at B north of F | `taxi via B A hs G` | unable: hold short of G: the route meets G on B, before A | 571 m / –, bend 64° |
| 11 | B to A (south-west) at B south-east of A/HB | refused | on B heading north-east, at B south-east of A/HB | `taxi via B A hs K` | unable: taxiway B doesn't reach A in the direction of travel (they meet only through unnamed connectors from B south-east of A/HB) | 198 m / –, bend 90° |
| 12 | B to F (west) at B north of F | long way round | on B heading north, at B north of F | `taxi via B F hs A` | goes, 7337 m | 94 m / 7337 m, bend 119° |
| 13 | B to G (north-west) at B/G | refused | on B heading south, 527 m before B/G | `taxi via B G hs A` | unable: hold short of A: taxiway G doesn't meet A in the direction of travel | 614 m / –, bend 97° |
| 14 | B to G (south-east) at B/G | refused | on B heading south, 527 m before B/G | `taxi via B G hs 4L` | unable: hold short of runway 4L: taxiway G doesn't meet runway 4L in the direction of travel | 565 m / –, bend 83° |
| 15 | B to HB (north-west) at B south-east of A/HB | refused | on B heading north-east, at B south-east of A/HB | `taxi ramp T4 via B HB` | unable: taxiway B doesn't reach HB in the direction of travel (they meet only through unnamed connectors from B south-east of A/HB) | 145 m / –, bend 90° |
| 16 | B to SA (east) at B/SA | asks which way, no side settles it | on B heading north, at B/SA | `taxi via B SA hs A` | which way on SA at SA west of A? | 99 m / –, bend 70° |
| 17 | B to SA (south-east) at B/R/SA | asks which way, no side settles it | on B heading north-east, at B/R/SA | `taxi via B SA hs A` | which way on SA at SA west of A? | 100 m / –, bend 114° |
| 18 | B to U (south-east) at B south-west of V | asks which way, no side settles it | on B heading south-west, at B south-west of V | `taxi via B U hs A` | which way on U at U north of A? | 125 m / –, bend 10° |
| 19 | B to U (south-east) at B/U | asks which way, no side settles it | on B heading north-east, at B/U | `taxi via B U hs A` | which way on U at U north of A? | 106 m / –, bend 90° |
| 20 | C to C5 (north-east) at C/C5 | refused | on C heading north-west, 479 m before C/C5 | `taxi via C C5 …` | unable: taxiway C5 doesn't go that way in the direction of travel | 531 m / –, bend 90° |
| 21 | C to C5 (south) at C/C5 | refused | on C heading south-east, 304 m before C/C5 | `taxi via C C5 hs 13L` | unable: hold short of runway 13L: taxiway C5 doesn't meet runway 13L in the direction of travel | 345 m / –, bend 67° |
| 22 | C6 to W (south-west) at C6 north-east of C | refused | on C6 heading south-east, at C6 north-east of C | `taxi via C6 W hs C` | unable: taxiways C6 and W don't meet: C joins them (via C6 C W) | 393 m / –, bend 90° |
| 23 | D to A (south-east) at A/D | long way round | on D heading south-west, 148 m before A/D | `taxi via D A hs DA` | goes, 6660 m | 358 m / 6660 m, bend 99° |
| 24 | D to B (south-east) at B/D | long way round | on D heading south-west, 60 m before B/D | `taxi via D B hs DA` | goes, 7135 m | 257 m / 7135 m, bend 99° |
| 25 | DB to A (south) at A/DB | long way round | on DB heading south-west, 153 m before A/DB | `taxi via DB A hs EA` | goes, 6634 m | 395 m / 6634 m, bend 114° |
| 26 | DB to B (south-east) at B/DB | refused | on DB heading south-west, 59 m before B/DB | `taxi via DB B hs YA` | unable: hold short of YA: the route meets YA on the way out, before B | 112 m / –, bend 113° |
| 27 | DB to ZA (north-west) at DB/ZA | refused | on DB heading north-east, 126 m before DB/ZA | `taxi via DB ZA …` | unable: taxiway ZA doesn't go that way in the direction of travel | 170 m / –, bend 103° |
| 28 | H to Z (north) at H/Z | refused | on H heading north-west, 72 m before H/Z | `taxi via H Z hs G` | unable: hold short of G: taxiway Z doesn't meet G in the direction of travel | 549 m / –, bend 66° |
| 29 | HB to B (south-west) at A/HB | long way round | on HB heading south-east, at A/HB | `taxi via HB B hs J` | goes, 7124 m | 321 m / 7124 m, bend 90° |
| 30 | J to B (west) at B/J | long way round | on J heading north-west, 75 m before B/J | `taxi via J B hs K` | goes, 7222 m | 150 m / 7222 m, bend 54° |
| 31 | MB to A (south-east) at A/MB/Q | long way round | on MB heading north, 150 m before A/MB/Q | `taxi via MB A hs MA` | goes, 6641 m | 382 m / 6641 m, bend 118° |
| 32 | MB to B (south-east) at B/MB/P | long way round | on MB heading north, 52 m before B/MB/P | `taxi via MB B hs MA` | goes, 7157 m | 218 m / 7157 m, bend 117° |
| 33 | Q1 to Q (north) at Q/Q1 | refused | on Q1 heading south-west, 242 m before Q/Q1 | `taxi via Q1 Q …` | unable: taxiway Q doesn't go that way in the direction of travel | 518 m / –, bend 90° |
| 34 | Q1 to Q (south-east) at Q/Q1 | long way round | on Q1 heading south-west, 242 m before Q/Q1 | `taxi via Q1 Q hs Q2` | goes, 979 m | 449 m / 979 m, bend 90° |
| 35 | Q1 to Q2 (north-east) at Q1 north-east of Q | refused | on Q1 heading north-east, at Q1 north-east of Q | `taxi via Q1 Q2 …` | unable: taxiway Q2 doesn't go that way in the direction of travel | 294 m / –, bend 90° |
| 36 | Q1 to Q2 (north-east) at Q1 north-east of Q | refused | on Q1 heading north-east, at Q1 north-east of Q | `taxi via Q1 Q2 …` | unable: taxiway Q2 doesn't go that way in the direction of travel | 303 m / –, bend 90° |
| 37 | Q1 to Q2 (south-east) at Q1 north-east of Q | refused | on Q1 heading north-east, 198 m before Q1 north-east of Q | `taxi via Q1 Q2 …` | unable: taxiway Q2 doesn't go that way in the direction of travel | 560 m / –, bend 76° |
| 38 | Q1 to Q2 (south-west) at Q1 north-east of Q | refused | on Q1 heading north-east, at Q1 north-east of Q | `taxi via Q1 Q2 hs Q` | unable: hold short of Q: taxiway Q2 doesn't meet Q in the direction of travel | 406 m / –, bend 90° |
| 39 | Q1 to Q2 (south-west) at Q1 north-east of Q | refused | on Q1 heading north-east, at Q1 north-east of Q | `taxi via Q1 Q2 hs Q` | unable: hold short of Q: taxiway Q2 doesn't meet Q in the direction of travel | 486 m / –, bend 99° |
| 40 | Q2 to Q (north-west) at Q/Q2 | refused | on Q2 heading west, 398 m before Q/Q2 | `taxi via Q2 Q hs Q1` | unable: hold short of Q1: taxiway Q doesn't meet Q1 in the direction of travel | 604 m / –, bend 90° |
| 41 | Q2 to Q1 (north-east) at Q2 north-east of Q | refused | on Q2 heading north-east, at Q2 north-east of Q | `taxi via Q2 Q1 …` | unable: taxiway Q2 doesn't reach Q1 in the direction of travel (they meet only through unnamed connectors from Q2 north-east of Q) | 288 m / –, bend 120° |
| 42 | Q2 to Q1 (north-east) at Q2 north-east of Q | refused | on Q2 heading north-east, at Q2 north-east of Q | `taxi via Q2 Q1 …` | unable: taxiway Q2 doesn't reach Q1 in the direction of travel (they meet only through unnamed connectors from Q2 north-east of Q, Q2 south-east of Q1) | 305 m / –, bend 120° |
| 43 | Q2 to Q1 (south-west) at Q2 north-east of Q | refused | on Q2 heading north-east, at Q2 north-east of Q | `taxi via Q2 Q1 hs Q` | unable: taxiway Q2 doesn't reach Q1 in the direction of travel (they meet only through unnamed connectors from Q2 north-east of Q) | 468 m / –, bend 99° |
| 44 | Q2 to Q1 (south-west) at Q2 north-east of Q | refused | on Q2 heading north-east, at Q2 north-east of Q | `taxi via Q2 Q1 hs Q` | unable: taxiway Q2 doesn't reach Q1 in the direction of travel (they meet only through unnamed connectors from Q2 north-east of Q) | 386 m / –, bend 90° |
| 45 | Q2 to Q1 (south-west) at Q2 north-east of Q | refused | on Q2 heading south-west, at Q2 north-east of Q | `taxi via Q2 Q1 hs Q` | unable: taxiway Q2 doesn't reach Q1 in the direction of travel (they meet only through unnamed connectors from Q2 north-east of Q) | 283 m / –, bend 90° |
| 46 | R to SA (south-east) at B/R/SA | asks which way, no side settles it | on R heading south-east, at B/R/SA | `taxi via R SA hs A` | which way on SA at SA west of A? | 100 m / –, bend 0° |
| 47 | S to SA (west) at S/SA | asks which way, no side settles it | on S heading north-west, at S/SA | `taxi via S SA hs B` | which way on SA at SA west of A? | 169 m / –, bend 62° |
| 48 | SA to B (north-east) at B/SA | asks which way, no side settles it | on SA heading west, 169 m before B/SA | `taxi via SA B hs R` | which way on B at SA west of A? | 233 m / –, bend 113° |
| 49 | SA to S (north-west) at S/SA | refused | on SA heading east, 107 m before S/SA | `taxi via SA S hs B` | unable: hold short of B: taxiway S doesn't meet B in the direction of travel | 239 m / –, bend 120° |
| 50 | U to B (south-west) at B/U | long way round | on U heading north, 56 m before B/U | `taxi via U B hs TB` | goes, 7054 m | 315 m / 7054 m, bend 90° |
| 51 | U1 to U (south) at U/U1 | asks which way, no side settles it | on U1 heading south-west, at U/U1 | `taxi via U1 U hs A` | which way on U at U north of A? | 759 m / –, bend 12° |
| 52 | U2 to U (south-east) at U/U2 | asks which way, no side settles it | on U2 heading south-west, at U/U2 | `taxi via U2 U hs A` | which way on U at U north of A? | 617 m / –, bend 90° |
| 53 | U3 to U (south-east) at U/U3 | asks which way, no side settles it | on U3 heading south-west, at U/U3 | `taxi via U3 U hs A` | which way on U at U north of A? | 433 m / –, bend 90° |
| 54 | U3 to U (south-east) at U/U3 | asks which way, no side settles it | on U3 heading south-east, at U/U3 | `taxi via U3 U hs A` | which way on U at U north of A? | 394 m / –, bend 13° |
| 55 | V to B (south-east) at V north-east of C5 | needs a side said | on V heading south-west, at V north-east of C5 | `taxi via V B hs WW` | goes, 7217 m; L:B works | 125 m / 7217 m, bend 16° |
| 56 | VA to A (south-east) at A/VA | long way round | on VA heading north-east, 50 m before A/VA | `taxi via VA A hs W` | goes, 6652 m | 170 m / 6652 m, bend 90° |
| 57 | W to C6 (north-west) at W north-east of C | refused | on W heading north-east, at W north-east of C | `taxi via W C6 …` | unable: taxiways W and C6 don't meet: C joins them (via W C C6) | 170 m / –, bend 90° |
| 58 | W to C6 (south-west) at W north-east of C | refused | on W heading north-east, at W north-east of C | `taxi via W C6 hs C` | unable: taxiways W and C6 don't meet: C joins them (via W C C6) | 420 m / –, bend 90° |
| 59 | WW to B (north-west) at B/WW | long way round | on WW heading west, 180 m before B/WW | `taxi via WW B hs V` | goes, 7074 m | 309 m / 7074 m, bend 9° |
| 60 | YA to ZA (south) at YA/ZA | refused | on YA heading south-east, 86 m before YA/ZA | `taxi via YA ZA hs E` | unable: hold short of E: taxiway ZA doesn't meet E in the direction of travel | 131 m / –, bend 51° |
| 61 | Z to H (north-west) at H/Z | refused | on Z heading north-east, 433 m before H/Z | `taxi via Z H hs Y` | unable: hold short of Y: taxiway H doesn't meet Y in the direction of travel | 714 m / –, bend 59° |
| 62 | ZA to YA (south-east) at YA/ZA | refused | on ZA heading south-east, 93 m before YA/ZA | `taxi via ZA YA hs E` | unable: hold short of E: taxiway YA doesn't meet E in the direction of travel | 122 m / –, bend 49° |
| 63 | T7 VA to line31L, line31L-JA, line31L-JB, line31R | long way round | at ramp entrance T7 VA | `taxi 31R via VA A DB R:B YA` | goes, 6967 m | 2043 m / 6967 m |
| 64 | any entrance (21) to line31L-Z | no route found | at ramp entrance T1 NA | `(no route to say)` | no way there on the taxiways | 2886 m / – |
| 65 | x31R-C5 to T5 A4, T7 VV, T7 VA, T7 A1, T7 W, T8 TA | long way round | where tower leaves it at x31R-C5 A320 | `taxi ramp T7 via C C1 R:U1 L:U A R:A1` | goes, 1647 m | 598 m / 1647 m |
| 66 | x31R-U2311 to T5 A4, T7 VV, T7 VA, T7 A1, T7 W, T8 TA | long way round | where tower leaves it at x31R-U2311 A320 | `taxi ramp T7 via C C1 R:U1 L:U A R:A1` | goes, 1647 m | 598 m / 1647 m |
| 67 | x31R-U3 to T7 VV, T7 VA, T7 A1, T8 TA | long way round | where tower leaves it at x31R-U3 A320 | `taxi ramp T7 via U R:U1 L:C1 C R:V B L:U A R:A1` | goes, 1731 m | 717 m / 1731 m |
