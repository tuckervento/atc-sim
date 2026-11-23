# P.6 probe: the three junctions Q found (B–F–Z, B–U–V, F–A at T5)

Probe only, 2026-11-23, on HEAD = main at 66e47c9 (includes 2.13's look-ahead and P.5's stub rule).
No code or data changed. Q's notes said the commands were typed and not logged, so these are
reconstructed: the commands a controller would plausibly give, run through the sim's own
`resolveRoute` and terse parser (as `src/sim/route-kjfk.test.ts` does), with KJFK base + overrides.

How to read it:
- "Result" is the path summary (`name metres > name metres …`, `.` = an unnamed edge) or the refusal
  text verbatim (UNABLE / AMBIGUOUS). Metres are rounded.
- Turns are written the terse way (`L:B`, `R:F`). The sign of a turn depends on the heading, so each
  table says which way the aircraft is going.
- "North/south/east/west" is from the node coordinates (inferred: the node names say "B north of F"
  for a node with the larger y, so y is north-positive). Not verified in code.
- Marked **Q?** = looks like what Q hit. The numbers are for Q to pick by.
- I could not check the FAA diagram (no access from here). Every "data vs routing" call below is from
  the graph and the resolver, not from the chart.

## Starts used

Real starts, not invented ones:
- **Departures:** each T5 / T7 ramp handoff, arrived along its ramp lane: T5 F (lanes OUTER, HEAVY,
  INNER: all three give identical results since P.5), DA, D; T7 VV, VA, A1, W.
- **Arrivals:** where tower leaves an A320 / B77W at each 31L and 31R exit (the same sim run
  `route.test.ts` uses to build `arrivalStart`), 21 exits × 2 types. Those that matter here:
  - 31L exits MC (on N), MD (on MD): they reach B/F via P, Q, B.
  - 31R exit V: A320 stops **on V at B/V** (n1744034740); B77W stops **on B just past B/V**
    (n9328929600, 33 m short of B/U).
  - 31R exit WW: on WW, joins B 152 m west of B/V.
  - 31R exits D1, U1790 (W): join A and run south toward A/F.
- **On-taxiway starts** I added to test both directions: B north-bound at the B/F fillet; A heading
  north and south through A/F; F heading west through A/F.
- What the test bot says for the same trips (`findRoute`, flow rules on) is quoted where it helps:
  T5 F → 31L is `F R:Z`; T7 VA → 31L is `VA L:A R:VA L:B R:J R:Z`; 31L exit → T5 is `P B L:F`; V/WW exit
  → T7 is `B L:U A R:VV`; 31R D1 → T5 is `A R:F`. None of the bot's routes use B→Z, V→U or a
  northbound A→F, so no soak run has exercised these.

## Geometry (facts, from the graph)

**B–F–Z.** B and Z share no node. B/F proper is n45298966 (B 22 m from n4058789628, F). South of it,
B has a node "B north of F" (n45298965) from which an unnamed fillet `w403530911-n45298965-n4058789617`
(62 m) runs to "F east of B" (n4058789617). From there F runs 7 + 66 = 73 m to F/Z (n5326590825). So
B→Z is: B, 62 m of fillet, 73 m of F, then Z. Z beyond F/Z runs 35 m to the 4L/22R runway node
(n13858896748) and on; F continues 18 m to the runway too.

**B–U–V.** V is a 63 + 3 m stub off B at B/V (n1744034740). B/U is n45294124, 56 m west of B/V along
B. Between them, B has a node n9328929600 (23 m west of B/V) with an unnamed fillet
`w1011156080-n9328929590-n9328929600` (51 m) to a node on U's north branch (n9328929590, 33 m from
B/U): so B→U is possible 23 m west of B/V without reaching B/U. A mirror fillet on U's south side
(n9328929601, 49 m) joins B 31 m west of B/U. U's far end forks onto A at n9328929569 (`AMBIGUOUS at`
quotes it). V and U share no node.

**F–A at T5.** A/F is n45355722. F runs 60 m west to T5's F entrance (rhF) and 45 m east to
n9328972991. A node on A 31 m south-west of A/F (n4058789627, "A south-west of F") has an unnamed
fillet `w403530912-n4058789627-n9328972991` (62 m) to F, 45 m east of A/F. So the fillet joins A
**before** A/F for an aircraft heading north, and joins F **after** A/F for one heading west.
A second unnamed fillet (48 m) joins B to F at n9328972991 for B-to-F arrivals ("B R:F").

## Rule behind most of it (reading `route.ts`)

- A route item turns onto the next item at the **first node the two share, or a connector off that
  node** (an unnamed edge ≤ 250 m and ≤ 90° turn is part of "meets"). It never skips a node for a
  better one. 2.13 added: if the *said turn* can't be made at that node, look ahead 60 m along the
  same taxiway for one that can (`walkItem`, `Skipped`).
- Two things 2.13 did not cover:
  1. **First item.** `leadOut` (the walk from the start to the first item) has no look-ahead.
  2. **No turn said, first node is a dead end.** A first node that offers the item but leads
     nowhere is a failure for that way, so only another way (often the long way round the ring)
     can complete.
- Two named taxiways joined by a short stretch of a **third** named taxiway are "don't meet"
  (B–F–Z, V–B–U, U–A–VA). Only unnamed edges bridge.

## Junction 1: B–F–Z

Headings: **B north** = the aircraft goes from n5326590639 / "B north of F" toward B/F (it passes the
fillet node first). **B south** = it comes from the north-west down to B/F first (what T7 VA's
`L:B` does: B 5841 m around the ring). The two directions get different turn signs for F.

| # | Command | Start | Result | A controller expects | Q? |
|---|---|---|---|---|---|
| 1.1 | `taxi 31L via B Z` | T7 VA, `L:A R:VA L:B Z`; also on B north at n5326590639 or n45298965 | `UNABLE: taxiways B and Z don't meet` | B, fillet, F 73 m, Z: `B 57 > . 62 > F 73 > Z` | **Q?** |
| 1.2 | `via B R:Z`, `B L:Z`, `L:A R:VA L:B R:Z` | same | same refusal | same | **Q?** (same case) |
| 1.3 | `via Z` (first item) | B north, at n45298965 | `UNABLE: reaching Z means crossing runway 4L/22R on B, which the route doesn't name` | B, fillet, F, Z, as 1.1 | odd wording: the walk went straight on B, not into the fillet |
| 1.4 | `via Z` (first item) | B north, at n5326590639 or at B/F | `UNABLE: taxiways B and Z don't meet` | as 1.1 | same case |
| 1.5 | `taxi ramp via B` (a ramp trip from Z) | on Z at F/Z, heading toward B | `UNABLE: taxiways Z and B don't meet` | Z, F 73, fillet, B | the reverse of 1.1; rare traffic |
| 1.6 | `via B F Z` | B north (n45298965, n5326590639, B/F) | `. 62 > F 73 > Z 1714` (via the fillet) | as expected | works |
| 1.7 | `via B L:F Z` / `B F R:Z` | B north | same path | | works |
| 1.8 | `via B R:F Z`, `B R:F R:Z` | B north | `UNABLE: taxiway F doesn't reach Z in the direction of travel (they meet only at F/Z)` | `R:F` heading north on B is F west, away from Z: refusing is right. The message is poor ("doesn't reach Z" when the real problem is the way F goes) | low |
| 1.9 | `via R:F Z` (first item) | B north, at n45298965 | `UNABLE: taxiway F doesn't go right from B north of F` | same as 1.8 | low |
| 1.10 | `via B R:F Z` | T7 VA via `L:B` (B south) | `B 5841 > F 109 > Z 1714` (B/F proper, no fillet) | `L:F` is refused here (`F doesn't reach Z in the direction of travel`) | works; opposite sign to 1.6 |
| 1.11 | `via F Z` / `F R:Z` | T5 F entrance, all three lanes | `F 256 > Z 1714` | | works (P.5) |
| 1.12 | `via F L:Z` | T5 F lanes | `UNABLE: taxiway Z doesn't go left from F/Z` | correct | |
| 1.13 | `via F B Z` | T5 F entrance | `UNABLE: taxiways B and Z don't meet` | nonsense order, fine | |
| 1.14 | `via A F Z` | T5 DA, D; T7 VV, W, A1 | `AMBIGUOUS at n45368787 on A` (DA); also at the first A node for the others | `A L:F Z` works (short way, 512 m for DA). Both A directions complete: 512 m or ~6 km | see 3.4 |
| 1.15 | `via A R:F Z` | T5 DA, D | `DA 56 > A 6182 > . 62 > F 151 > Z`: **8.1 km, silently** (round the A ring, in by the A/F fillet) | `L:F` is the short way (heading south on A, F east is a left). `R:F` is the wrong side, so the sim goes round the ring to meet the fillet. A player error that is accepted silently | see 3.4 |

Departure routes the bot actually uses (all fine): T5 / T7 → 31L is `F R:Z`, `R:A L:F R:Z` or
`L:B R:J R:Z` (VA); 31R is via FA/Y.

**What is wrong here.** One thing: **1.1/1.2/1.4/1.5**, B and Z don't meet, because F (73 m) sits between
them. The rest works.

**Data or routing.** Routing, I think. The unnamed fillet and F are real taxiway geometry (OSM way
403530911 and F); nothing is missing a name. The rule "only unnamed edges bridge" is what stops it.
- *Routing fix:* let an item reach the next through ≤ N m (73 m here) of one third named taxiway, as
  a connector does. The same rule fixes 2.1 below.
- *Data fix instead:* an unnamed edge B(n45298965)→F/Z that overlaps fillet + F; or renaming
  F's last 73 m "Z" (breaks `F Z`, 1.11, so no). The overlay edge is the only data option I'd call
  safe, and it draws a second line over F. I couldn't check the FAA diagram for whether the chart
  shows B meeting Z at F/Z through a fillet (Q's "that unnamed section to the left" suggests it does).

## Junction 2: B–U–V (arrivals to T7)

Starts: **V** = A320 at exit V, on V at B/V (n1744034740, arrived on V). **B** = B77W at exit V, on
B at n9328929600 heading west (the fillet to U is on its left). **WW** = A320 at WW (joins B 152 m
west of B/V). The `ramp` destination means any T7 entrance (A1, VA, VV, W).

| # | Command | Start | Result | A controller expects | Q? |
|---|---|---|---|---|---|
| 2.1 | `taxi ramp via V U A VV`, `V U …`, `U A VV`, `U` (first) | V | `UNABLE: taxiways V and U don't meet` (all 81 turn variants) | V, B 23 m, fillet 51 m, U: `B 23 > . 51 > U …` | **Q?** |
| 2.2 | `via B U A VV` | V, B, WW, 31L exits MD / MC (with `P B …`) | `AMBIGUOUS at n9328929569 on A` | both A directions reach a VV: 157 m or 6492 m. Controller means the 157 m way (`R:VV`) | **Q?** |
| 2.3 | `via B U A A1`, `B U A W`, `U A VV` (B77W) | same | same ambiguity at n9328929569 | same: short way is `R:A1` 24 m / `R:W` 375 m | **Q?** |
| 2.4 | `via B U A VA` | V, B, WW, MD, MC | `B 23 > . 51 > U 73 > A 6395 > VA 57` = **6.6 km, silently** | `R:VA` gives `A 254 > VA 57` = 479 m | **Q?** ("goes round A") |
| 2.5 | `via B U A R:VA` / `B U A R:VV` | V | 479 m / 380 m, correct | | works (2.13) |
| 2.6 | `via B U VA`, `B U VV`, `U VA`, `V U VA` | V, B | `UNABLE: taxiways U and VA don't meet` (or `U and VV`, `V and U`) | U, A (154–254 m), VA; the controller left out A | **Q?** |
| 2.7 | `via B U` (ramp) | V, B, WW | `UNABLE: taxiway U doesn't lead to a ramp entrance for T7 in the direction of travel (T7's ramp entrances: A1, VA, VV, W)` | correct, route stops short | |
| 2.8 | `via B` (ramp) | V, B | `B 6807 > W 143 => rhW` 6.9 km, silently round B | probably not meant | low |
| 2.9 | `via R:U A VV` (first item), B77W | B | `UNABLE: taxiway U doesn't go right from B south-west of V` | geometry: the fillet to U is a **left** from here. `L:U` / no turn work. Correct | |
| 2.10 | `via B R:U A R:VV` | V, B, WW | resolves, **7.6–13.9 km**: it goes round the whole of B to take U on the right | a player error (should be L:U or none) but accepted silently | low |
| 2.11 | `via B L:U A R:VV` | V, WW, MD, MC | `. 51 > U 93 > A 157 > VV 56` | the bot's form | works |
| 2.12 | `via B U A VV` from exits U2, U3 | on U (31R exits U2, U3) | `UNABLE: taxiway U doesn't reach B in the direction of travel (they meet only at B/U and through unnamed connectors from U north-west of B, U south-east of B)` | those exits leave the aircraft heading away from B (known: 1.14 notes, "U2 and U3 … 31R between it and every terminal") | not Q's; message is hard to read |

Departures through U→B→V are not a real use (V is an exit stub, not a way to a departure line): `A U B V`
from T7 VV / VA / W refuses at `V doesn't lead to runway 31R's departure line` (not pursued).

**What is wrong here.** Three separate things:
1. **V and U don't meet** (2.1, 2.6): a short stretch of a third named taxiway sits between (B for
   V→U, A for U→VA/VV). Same class as 1.1.
2. **Two A/U fork nodes → ambiguity** (2.2, 2.3). Both A directions from the fork complete. The
   other direction is ~6.4 km round the ring; no player means that.
3. **VA first-node dead end** (2.4). VA crosses A as two nodes 21 m apart (2.13 found this). Heading
   the short way along A, the first A/VA node offers VA on the side that leads nowhere (the rhVA
   entrance is on the other side, at the second node), so for a plain `VA` (no turn) that way fails
   and only the 6.4 km way completes. `R:VA` works only because 2.13's look-ahead honours a said turn.

**Data or routing.**
- 2.1 / 2.6: routing (the bridge rule above); or data: an unnamed overlay B/V→fillet edge for V→U. I
  couldn't check the diagram.
- 2.2 / 2.3: routing. When one completing way is hundreds of metres and the other kilometres, ask
  nothing and take the near one (or: shortest wins when the longer is > N× the shorter). This is a
  rule change in `choose`, and it's Q's call: it's the "ambiguous means ask" rule.
- 2.4: either. Data: merge the two A/VA nodes (21 m apart), the way KJFK-notes line 220 merged W/W2
  and VA/VA2 for the check-ins. That changes the A/VA junction for every route, so it needs a sweep.
  Routing: extend the 2.13 look-ahead to "no turn said, first node is a dead end: try the next one
  within 60 m". The routing change also fixes 3.1.

## Junction 3: F–A in front of T5

Headings: **A south** = the aircraft goes from the north end of A toward A/F (arrivals from D1, W,
MC: `A R:F` is the bot's). **A north** = from the south end of A (n1743805030, 461 m south of the
fillet node) toward A/F: it meets the fillet node (n4058789627) before A/F. **F west** = on F
heading toward T5, from B/F or from the F/Z side.

| # | Command | Start | Result | A controller expects | Q? |
|---|---|---|---|---|---|
| 3.1 | `taxi ramp via F`, `A F`, `A R:F`, `R:F` | A north: at n4058789627, or 461 m back at n1743805030 | `UNABLE: taxiway F doesn't lead to a ramp entrance for T5 in the direction of travel (T5's ramp entrances: A4, D, DA, F)` | A to A/F, F west 60 m: `A 31 > F 60` (or `A 492 > F 60` from 461 m back) | **Q?** |
| 3.2 | `taxi ramp via L:F` (first item) | A north (same two starts) | `UNABLE: taxiway F doesn't go left from A south-west of F` (verbatim, matches Q's) | same as 3.1 | **Q?** |
| 3.3 | `taxi ramp via A L:F` / `A` | A north | `A 31 > F 60` / `A 492 > F 60` | | works (look-ahead) |
| 3.4 | `taxi 31L via A F Z`, `A F R:Z` | T5 DA, D; T7 VV, W, A1 | `AMBIGUOUS at n45368787 on A` (DA); first A node for the others | `A L:F Z` (DA: 512 m). Both A directions complete | **Q?** (F–A) |
| 3.5 | `taxi 31L via A R:F Z` | T5 DA, D | `DA 56 > A 6182 > . 62 > F 151 > Z`: 8.1 km, silent | a wrong turn; accepted | low |
| 3.6 | `taxi ramp via R:A A4`, `R:A` (first item) | F west at n9328972991 (45 m east of A/F) | `UNABLE: taxiway A doesn't go right from F west of B` | A north at A/F, 934 m to A4: `F 45 > A 934 > A4 56` | **Q?** |
| 3.7 | `taxi ramp via F R:A A4` | F west, same | `F 45 > A 934 > A4 56 => rhA4` | | works |
| 3.8 | `taxi ramp via A A4`, `F A A4`, `A` | F west, same (or at n4058789617 from Z side) | `. 62 > A 5760 > A4 56 => rhA4`: **5.9 km, silently**, taking the 62 m fillet onto A heading south | A4 is 934 m the other way; with no turn said the first node (the fillet) is taken | **Q?** |
| 3.9 | `taxi ramp via F` | F west, anywhere | `F 105` / `F 183 => rhF` | | works |
| 3.10 | `taxi ramp via A F`, `A R:F`, `L:A F` | A south: D1, U1790 | `A 722 > F 60` / `A 1175 > F 60` (the bot's route) | | works |
| 3.11 | `taxi ramp via A L:F` | A south: D1, U1790 | `A 6003 > F 60` / `A 5550 > F 60`: 6 km silently round A | a wrong turn; accepted | low |
| 3.12 | `taxi ramp via F` (first item) | A south at A/F | `F 60 => rhF` (R:F works, L:F refused: `doesn't lead to a ramp entrance`) | | works |
| 3.13 | `via F`, `F Z`, `F FA Y YA` | T5 F entrance (departure) | `F 256 > Z …`, `F 502 > FA 19 > Y 278 > YA 314` | | works (P.5) |
| 3.14 | `via F R:FA …` | T5 F entrance | `UNABLE: taxiway FA doesn't go right from F/FA` | correct (FA is a left) | |

**What is wrong here.**
- 3.2 and 3.6: the **first-item look-ahead gap** (`leadOut`): the item's side is offered at the next
  node (A/F, 31 m on, or A/F 45 m on), but the first-item walk doesn't look ahead. 2.13 fixed this for
  later items only. P.5 did not change `leadOut`'s turn rule (it changed what `current` is). **This
  is Q's "F:left as a first item fails", reproduced.**
- 3.1 and 3.8: the **first-node dead end** (see 2.4): the fillet is the first place A and F meet,
  heading north on A or west on F, and the way beyond it is lost.
- 3.4: the same two-directions-complete ambiguity as 2.2.
- A south (3.10) works: the fillet is after A/F for that heading, so the first node is the right one.

**Data or routing.** Routing, I think. Data fix only if the fillet should not count as a way onto F
(or onto A) at all, which would be a data change to make it a *one-way* edge, and the resolver has no
direction on edges. I could not check the diagram for whether the fillet is a real turn. The first-item
gap (3.2, 3.6) is plainly a routing gap: it's in `route.ts`'s `leadOut`, where 2.13's look-ahead was not applied.

## Not covered / limits

- Typed `taxi … via …` commands only; clearances with `hold short`, `cross` and the console's `hs`
  forms were not varied. All used `taxi <dest> via …`.
- The ramp handoffs probed are T5 F, DA, D and T7 VV, VA, A1, W; T5 A4 (arrivals use) and the T7 ones
  not listed were tried only as destinations.
- The U2/U3 starts (2.12) are in the sweep only to show the message. Q's 2.10 notes cover them.
- 2.13's and P.5's tests were not re-run (no `npm test`, per the brief). Every result above is from a
  fresh script run on HEAD.
- 31L exits MD, PA, PC–PF "don't meet" B directly (they are on their own named taxiways), so
  `via B F` from them fails with `MD and B don't meet`; only the bot's `P B L:F` works. That's the
  usual "name the exit's taxiway" rule, not one of Q's three.

## Facts vs theories

**Facts** (each a script run or a graph read on HEAD): every Result column; the geometry sections; the
`choose` and `leadOut` behaviours quoted from `route.ts`.

**Theories** (not verified): that Q's complaints are 1.1, 2.1–2.6, 3.1/3.2/3.6/3.8; that "routing" is
the right place for the bridge; that merging the two A/VA nodes is safe; the FAA chart (not checked).
Verification that would settle them: Q's picks; then a routing-rule trial (the bridge, a dead-end
look-ahead, a first-item look-ahead) against the `route-kjfk` sweeps.

## Part 2: what was fixed (Q's picks, 2026-11-23)

All in `src/sim/route.ts`; tests in `src/sim/route-kjfk.test.ts` ("P.6" describes). No data change.

- **No bridge rule; the refusal says what joins them** (cases 1, 2, 4, 7). `dontMeet`: "taxiways B and Z
  don't meet: F joins them (via B F Z)" when exactly one other named taxiway meets both within
  `JOIN_MAX_M` (300 m) along itself; none or several: the old text.
- **Shortest if clearly shorter** (cases 5, 6, 8, 11, 12). `CLEARLY_SHORTER` = 3 in `choose`: when
  several ways complete, the shortest is taken if every other is at least 3x longer, measured over
  the part where they differ (the shared tail is dropped, or Z's 1.7 km would blunt the ratio).
  Otherwise still ambiguous.
  - A junction that leads nowhere no longer ends the walk (case 8, 6): the look-ahead (60 m) now
    also runs when the first junction fails for a reason other than the said side, and a later
    node's failure beyond the turn is reported in preference to the first junction's.
  - A junction that completes the route but 3x longer than a later node within 60 m is passed over
    (case 11: the fillet onto A south vs A/F).
- **First-item look-ahead** (cases 9, 10): `leadOut` has the same look-ahead as `walkItem`.
- **P.5 follow-ups:** (a) at NA, an unnamed lane leads into both NA and N (they fork 11 deg either
  side of it, so geometry can't pick): the lead-out may follow either; a lane named N is N. (b) the
  lead-out's runway-crossing refusal outranks its other dead ends: G to 31L without naming G now
  says "reaching Z means crossing runway 4L/22R on G, which the route doesn't name".
- **Unchanged:** all 908 bot routes (every departure handoff x lane x 31L/31R, every 31s exit x
  type x every terminal entrance: via text and edge ids) are identical before and after;
  `src/sim/test/routes.test.ts` and P.5's stub sweep (same four asserted exceptions) pass.
- **Existing tests this changes** (not edited): see the commit message / report: two in
  `route.test.ts` (wording "B and E don't meet: E2 joins them"), two in `route-kjfk.test.ts`
  (`U1 L:U A A1` now resolves instead of asking; `C1 U1 U A VA` is 31 nodes, not 70).
