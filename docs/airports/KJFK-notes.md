# KJFK: import notes (PLAN 1.5)

_Stage a written 2026-11-14; stage b (Q's answers applied) 2026-11-15. Sources, choices and
dates for `data/airports/KJFK.json` (generated) and `data/airports/KJFK.overrides.json`
(hand-curated). Q's answers are in [`KJFK-questions.md`](KJFK-questions.md); what stage b set
for each is in "Q's answers, applied" below._

## Commands

```
npm run import-airport -- KJFK            # offline: raw file (+ the overrides' check-in points) → data/airports/KJFK.json
npm run import-airport -- KJFK --fetch    # one Overpass request first (don't repeat casually)
npm run render-airport -- KJFK            # → dist/maps/KJFK.html (open in Chrome)
npm run validate-airport -- KJFK
npx vitest run src/airport/kjfk.test.ts
```

## Sources

| What | Source | Date |
|---|---|---|
| Geometry, names, holds, stands, buildings | OpenStreetMap via Overpass, research doc Query A verbatim (`tools/airport-import/overpass.ts`), User-Agent `atc-sim/0.1 (personal research)` | fetched 2026-11-14T19:17:20Z; OSM base 2026-11-14T19:15:36Z |
| Raw response | `data/airports/raw/KJFK.overpass.json`: the Overpass body byte for byte, plus one first key `atcSimFetch` (fetch time, endpoint, User-Agent, query). 1,699,310 bytes (1.70 MB) | same |
| Closures, displaced thresholds, tower frequencies, ARP | FAA Chart Supplement NE, 29 OCT–24 DEC 2026, JFK pp. 224–225 (https://aeronav.faa.gov/afd/29oct2026/ne_224_29OCT2026.pdf); closure text as quoted in the research doc §2.4 | fetched 2026-11-14 |
| Name and hold spot checks | FAA airport diagram AL-610, cycle 2611 (https://aeronav.faa.gov/d-tpp/2611/00610ad.pdf), georeferenced from its graticule (meridians 1,011 px/min, parallels 1,328 px/min at 6000 px) and overlaid on the imported graph | fetched 2026-11-14 |
| Airlines per terminal | jfkairport.com: `/explore-jfk/terminals/terminal-5` and `terminal-7` (lists in the page), `/terminal-1/airlines-at-terminal-1`, `/terminal-4/Airlines-in-T4`, `/terminal-8/airlines-at-terminal-8` (Official, Port Authority) | fetched 2026-11-14T19:40–19:41Z |

The Overpass snapshot has exactly the research doc's counts (5,176 elements; every `aeroway`
type identical, §1.2), although its OSM base time is 13 hours later.

## How OSM maps to the format (`tools/airport-import/convert.ts`)

- **Frame.** `reference` = centre of the OSM aerodrome's bounding box (40.6429062,
  −73.7858125), projected with `src/airport/geo.ts`, rounded to 0.1 m. It's about 900 m from
  the FAA ARP (N40°38.40′ W73°46.72′); the frame's origin doesn't matter, and the bbox needs no
  extra input. Changing it would move every coordinate, so it's fixed at import.
- **Graph.** Every `runway`, `taxiway` and `taxilane` way, plus every `parking_position` way
  that touches one (gate lead-ins). Ways are split at shared nodes, way ends and hold
  positions; other vertices become `points`.
- **Ids** come from OSM ids, so overrides survive re-imports or fail loudly: nodes `n<osm>`;
  edges `w<way>-<from>-<to>` (a split change makes the old id vanish rather than move);
  hold-shorts `h<osm node>` or `hl<hold-line way>`; gates `g<way>`; areas `w<way>` / `r<rel>`.
- **Edge kind (stage b: the ramp boundary rule).** The importer reads the check-in points
  curated in the overrides file (`rampHandoffs`, Q7) and floods from the runways over every
  non-runway edge, stopping at those nodes. What it reaches is `taxiway` (ground's movement
  area); what lies behind a check-in point is `rampLane`. OSM's way class is ignored, because at
  JFK many check-in marks sit in the middle of one taxilane (MA, KF, KG, G, NC, S, SA, TA, T).
  Result: 144 named taxilane edges behind the check-in points became `rampLane` (G 21, H 21,
  KF 21, HB 19, NC 16, SA 10, TA 8, MA 7, NB 5, N 4, KG 3, S 3, T 3, D, DA, W), and 38 unnamed
  lanes and lead-ins outside any ramp (cargo and hangar stands, the GA aprons, the de-icing
  stands) became unnamed `taxiway`. Afterwards every ramp-lane/taxiway boundary is a check-in
  point, so `ramp-boundary-undeclared` is gone and every gate is reachable. Changing the
  check-in points means re-importing. (Stage a's first cut, by OSM class, applies only when the
  overrides curate no check-in points.)
- **Names** = `ref`, else `name`. Runway refs lose leading zeros (`04L/22R` → `4L/22R`).
- **Runways.** Grouped by ref; ends matched to designators by the centerline's true bearing.
  Centerline lengths are within 1% of the Chart Supplement (a test checks this).
- **Gates.** A parking lead-in with a `ref` whose stand (the end off the network) is within
  150 m of a terminal building and nearer to it than to any other `aeroway=terminal` polygon.
  Terminal buildings named "Termin… N" become terminal `TN` (so OSM's misspelt "Terminl 8" counts
  as T8). "New Terminal 1" is a plain building, so stands nearest it aren't gates. Repeated
  stand names in a terminal keep the first (lowest OSM id); the rest stay as lead-ins only.
  Result: 161 gates (T1 14, T4 64, T5 33, T7 11, T8 39). 45 stands aren't gates (no ref, too
  far from a terminal, nearest NTO, or a repeat); the map shows them grey.
- **Areas.** Aprons, terminal buildings, "New Terminal 1" and hangars (named from `name`,
  `name:en` or `ref`).
- **Not imported:** 103 parking_position ways that touch no runway, taxiway or taxilane
  (including HS1, HS1A, HS2, HS2A, HS2B near T1/T8, and 78A), stopways/EMAS, helipads, lights.

### Repairs to OSM topology (generic rules, each reported by the importer)

- **Taxiway crossing a runway without a shared node** → joined at the crossing (snapping to an
  existing vertex within 1 m). Two cases: Z at the 31L end (n8025529448, 0.08 m off the
  centerline; the chart has hold bars on Z both sides of the end) and KD (n1743801739, 0.00 m).
- **Taxiway dead-ending within 3 m of a runway centerline** → its end joined to the runway.
  10 cases, 0.2–2.2 m off: C3, U3, H, WW and 6 unnamed ways. No other dead end is within
  40 m of a runway. I believe the runways were redrawn in OSM in 2026 (all five runway ways
  were last edited in 2026, research §1.3) and these taxiway ends were left behind; not verified.
- **Hold lines drawn as short ways across a taxiway** get a node where they cross it, unless
  an OSM hold node sits on that way within 25 m (62 of them duplicate a node). 8 hold-line ways
  cross nothing (10–20 m off DB, GG, H and one unnamed taxiway, all of which have hold nodes);
  left out.

### Hold-short ownership (`tools/airport-import/holds.ts`)

OSM gives the kind (`runway`, `ILS`, `LAHSO`, `intermediate`, `movement`), never the runway.
- **runway / ILS:** protects the runway whose centerline is nearest in a straight line; faces
  the edge with the shortest way to that runway that passes no other runway hold line (else
  the shortest way). A runway hold also protects any further runway reachable through that
  edge before another hold line (none at JFK: the 4L/22R × 13R/31L crossing has hold lines on
  each side). Not imported: holds within 30 m of a centerline (1: h8025526864 on K4, at the
  4L/22R edge; Q15d). **Approach-area holds** (stage b, Q15c): a runway hold more than 50 m past
  a runway's end is imported as a runway hold for that runway, facing where the taxiways cross
  its extended centerline (the edge with the shortest way to that crossing). At JFK: h5607488398
  on FB and h5607488399 on FA, beyond 31R, both facing the FA/FB merge, the way to FB's
  crossing of 31R's extended centerline.
- **Untagged:** imported as `runway` only within 200 m of a centerline (2 imported, on F and
  GG at 84–85 m; 2 left out at 278 and 287 m).
- **LAHSO:** on one runway, facing along it to the nearest crossing runway, which it protects.
- **intermediate:** no runways; faces the nearest junction.
- **movement** (`holding_position:type=movement`, 39 on the graph) are the non-movement-area
  boundary markings. They aren't hold-shorts; the map draws them as black diamonds, as
  candidate ramp check-in points.
- **Checks:**
  - 77 runway holds sit 60–160 m from their runway's centerline, most at 83–98 m.
  - Every runway hold's toward edge leads closer to that centerline.
  - Each of 45 runway/taxiway pairs from the chart has a protecting hold.
  - All three are asserted in `kjfk.test.ts`. A deliberately reversed hold fails the facing check.
- **Spot-checked against the diagram overlay:** the 31L end (Z, JA, JB, J), the HS 1 / K
  complex (K, KD, KE, K4), the 31R/22L corner (FA, FB, E, Y, YA), H at 4R/22L.

## What the overrides file sets, and why (stage b)

Generated items keep OSM ids. Hand-made items start with `x`: `x14-…` (the drive-through pads,
1.14), `xs…` (hardstand, before 1.14), `xg…` (hangar spots), `xhD13L` (a hold node); their edges
`xk-…`, `xz-…`, `xs-…`, `xg-…`, `xM-…`, `xD13L-…`.

| Item | Value | Source |
|---|---|---|
| Closures | none (stage a's Z and VA closures removed) | Q1, Q11: temporary, ignore |
| Displaced thresholds 4L 140.2, 22R 1043.6, 13L 276.5, 31R 313.0, 13R 623.0, 31L 994.9 m | `displacedThresholdM` | Chart Supplement "Thld dsplcd" 460, 3424, 907, 1027, 2044, 3264 ft. 4R/22L: none |
| Tower 123.9 (4L/22R, 13R/31L), 119.1 (4R/22L, 13L/31R) | `towerPositions`, `runways[].towerPosition` | Chart Supplement / FAA diagram |
| Configuration `31s`: 31L arrivals + departures, 31R arrivals + departures with arrival priority (1.14a: departures take the gaps between 31R arrivals); default; arrival exits below | `configurations`, `set.defaultConfiguration` | Q (2026-11-14), Q8; Q (2026-11-17) for 31R departures and priority |
| The 31s' peak traffic (Phase 3, 3A.3): 15 arrivals an hour to 31L, 25 to 31R, 41 departures (turnarounds included). Moved from the soak's `PEAK` (src/web/soak/traffic.ts); a traffic level is a fraction of it | `configurations` `31s.peakTraffic` | 1.14a: the FAA's 81 operations an hour at the 31s; Q's 15/25 arrival split (2026-11-17); levels ¼ ½ ¾ 1, Q (2026-12-06) |
| `h8025529446` (ILS, on Z, the diagram's "CAT 2 HOLD"): protects 4R/22L | `holdShorts.patch` | Q15b: accepted |
| `h5607488397` (OSM ref "31R-APCH", on FB just past the 31R end): kept, faces down FB toward the crossing | `holdShorts.patch` (stage a removed it) | Q15c |
| Runway hold `hxD13L` on D north of 13L/31R, 84.1 m from the centerline like D's south hold h8025529400 (84.3 m); D's edge from C split at node `xhD13L` | `nodes.add`, `edges.remove`/`add`, `holdShorts.add` | Q12 |
| Runway hold `hxFA4R` onto 4R/22L at the FA/FB merge n45358355, facing only the edge onto the runway | `holdShorts.add` | Q12; see "Judgment calls" |
| 24 ramp check-in points (23 of Q's, plus VA's second mark) with name, use, terminal | `rampHandoffs.add` | Q7 |
| Ramp lane `M` from M's check-in (where OSM's M ends) to MA's lane, 164 m | `edges.add` | Q7: "M, arrivals, for gates also served by MA" |
| Stub names NA (A → T1), TT (B → JetBlue hangar); and the 6–11 m pieces from A1, W and VA to their check-in marks named A1, W, VA | `edges.patch` | Q14; a ramp entrance's way in is its named stub |
| Three links named for the taxiway they carry straight on, past where OSM's name stops: HB from A to B (87 m), C5 on to B (48 m), C6 from its bend toward W (91 m) | `edges.patch` | Q (2026-12-16, runway-configs 1.2: "can we just *also* call it hb?"). An exception to Q6. Not checked against the FAA chart. Plain `A B` at HB is refused since: say `A HB B` |
| 23 remote stands east of T4 as T4 gates: 72, 73 A380, 73A, 73B, 74, 78, 78B, 79, 79A, 79B, H1, H1A, H2–H11, H14 | `gates.add` | Q16 follow-up |
| 31L departure line `line31L`: Y from n45357551 to n45355700, then Z to n4057398125 (Q1's longer queue), then Z to h8025529445 (Q1's line, 3 edges, 563 m); exits H at n4057398125 (west branch), J at n4068921630 (west branch) | `departureLines.add` | Q1, Q2 |
| 31L staging lines `line31L-JA` and `line31L-JB` (3B.10, Q, playtest B): one edge each, from J to JA's hold h8025529443 and JB's h8025529444, about 100 and 200 m up 31L from Z's; exit J at the back. A departure there takes off from the intersection. A plain `taxi 31L via J` now ends at JB, the first line J reaches | `departureLines.add` | playtest B |
| 31R departure line `line31R` (1.14a): YA from the 4L/22R hold n8025529396 through Y/YA (n45360769) to the full-length hold h45360773 (4 edges, 473 m; the ILS hold h45360770 on it doesn't stop traffic); exit Y at n45360769, south-west toward F/FA | `departureLines.add` | Q (2026-11-17), from map images |
| Kilo pad, Zulu pad, penalty box, South Hardstand | `nodes.add`, `edges.add`, `holdingAreas.add` | Q3–Q5, Q9, follow-ups; below |
| 9 hangars | `nodes.add`, `edges.add`, `hangars.add` | Q10; below |
| 21 arrival exits (31L 8, 31R 13), in Q's order | `runwayExits.add`, `configurations[31s].arrivalExits` | Q8 |
| Area `w284907690` name "Terminl 8" → "Terminal 8" | `areas.patch` | OSM typo |
| Ramp-lane stubs for pushbacks (`x13b-…`): one at T1 off n5763789134 (84 m, 290°) for the four T1 stands off N; at T7, off n9328838876 (g1011144698) and n9328838893 (g1011144701), and off new junctions where the stand lanes of g1011144697 (VV, 4 m in) and g1011144695 (VA, 10 m in) are split | `nodes.add`, `edges.add`, `edges.remove` | Q, PLAN 1.13b: pushback stays inside the ramp; below |
| Terminal airlines | `terminals.patch` | jfkairport.com, below |

### Q's answers, applied

| Q | Answer (follow-up wins) | Set |
|---|---|---|
| Q1 | 31L line: Z from n4057398125 to h8025529445; could extend back along Y and northern Z; Z closure temporary | `line31L`; closure removed. The longer queue is modelled: Q's extension is one path back from n4057398125 (Z north through n46547996 to n45355700, then Y to n45357551 at F), so the line is that full extent, back to front Y, Z. A queue fills from its front hold, so the Y/northern-Z part is used only when it's long ("mostly" the Z part). |
| Q2 | Exits H @ n4057398125, J @ n4068921630 | `line31L.exits` = H, J (each takes the branch away from the 31L end: H west toward Y, J west toward JA/JB's junctions) |
| Q3 | Kilo pad (apron west of K between K1 and K2), Zulu pad (apron by Z at n8025529446), 3–4 each | `kilo`, `zulu`: 1 drive-through spot each since 1.14 (was 3 stubs each, which couldn't be left: nothing reverses). Zulu has no way back to 31L: Z meets J too sharply, and since 3B.10 a route can't reach 31L's line from the runway side (it turned on the spot). From Zulu: 31R, or a terminal |
| Q4, follow-up | Penalty box: the Q loop with Q1 by GA, plus the de-icing spots at n14158137952 and similar | `quebec`: since 1.14 the three de-icing stands H19-1 n14158137951, H19-3 n14158137952, H19-5 n14158137954, each drive-through (Q2 to Q1). The Q1 loop spot and tip and n5969625810 are no longer spots (dead ends, or ambiguous together with the stands) |
| Q5, follow-up | "Kilo pad", "Zulu pad", "Quebec box", "penalty box" | `spokenNames` (also the one-word forms Kilo, Zulu, Quebec, for terse) |
| Q6 | No names for the curved connectors; they're the turns | no charted names added; route rule changed (src/sim/route.ts) |
| Q7 | 23 check-in points | `rampHandoffs`, terminals as Q grouped them; ramp boundary moved there (importer) |
| Q8 | 31L: MB, MC, MD, PA, PC, PD, PE, PF; 31R: D, two unnamed, WW, W, unnamed (2,209/2,309 m), V, C5, U3, C3, U2 | `runwayExits` `x31L-*`, `x31R-*`; the unnamed ones have no `taxiway`. D is two edges (1,368 and 1,417 m); "unnamed at 2,209/2,309 m" is two edges; W is its 90° branch |
| Q9, follow-up | South Hardstand: aprons w158041999 and w5786176, via Q5/PB and Q3+Q4, 5–6 spots, ground controls; name not settled | `south`, kind hardstand, entrances PB, Q5, Q3; spoken "South Hardstand", "hardstand" (the default). Since 1.14, 2 drive-through spots: `x14-sE` (mid east loop), n4066683435 (west loop tip). `x14-sPB` was dropped as a spot (Q, 2026-11-17): Q6 reached it from the far side of the PB link, where it can't be left; its lane stays, and Q6 now leads on to `x14-sE` |
| 1.14 (Q, 2026-11-17) | Pads drive-through, PB link and junctions | Every holding spot can be left forward (nothing on the ground reverses). Kilo: one pull-through lane, K split at `x14-kN`. Zulu: a loop off Z, spot at its tip. Quebec: the stands extended west onto Q1 at about 60°. South: PB's lane linked on to Q6's end; junctions `x14-sJ1`, `x14-sJ2` where it crossed the Q5 lane and the east loop with no node (OSM). Q approved each from map images. From PB the resolver now reaches `x14-sE` (the nearest spot). `x14-sPB` was then dropped as a spot (Q): reached from Q6, it couldn't be left. A test checks every way in to every area lands on a spot that can be left |
| Q10 | Company hangars, each from its nearest taxiway | 9 hangars, below |
| Q11 | VA closure temporary | removed; VA is a T7 check-in, use both |
| Q12 | Add runway holds on D and FA | `hxD13L`, `hxFA4R` |
| Q13 | Keep all doubtful names; ignore the X glyphs | nothing changed |
| Q14 | NA and TT | `edges.patch` |
| Q15 | (a), (b), (d), (e) as derived; (c) approach holds as runway holds for 13L/31R facing the extended centerline | (c): importer rule plus the h5607488397 patch |
| Q16, follow-up | Remote stands are T4 parking handled by ramp | 23 T4 gates; reached through the T4 check-in points |

### Placing what OSM doesn't have (method)

Computed once by a scratch script from the base geometry, then written into the overrides.
Every added edge was checked: it crosses no existing edge (except at its ends) and no building,
and every pad and hardstand spot lies inside its apron polygon.

- **Pads, since 1.14** (replacing the stubs below, which couldn't be left): every spot is on a
  lane that continues back to a taxiway, so it's left forward. Kilo: one lane 70 m west of K,
  from the K1 junction to a new junction on K (`x14-kN`), spot `x14-kS`. Zulu: a round-tipped
  loop off Z at n8025529446, spot `x14-zT`. Quebec: the three de-icing stands extended west
  across paving to Q1 at about 60° (a 90° join left the resolver no way on). South: PB's lane
  linked 120 m on to Q6's end (its spot `x14-sPB` later dropped: from Q6 it couldn't be left), a
  spot mid east loop (`x14-sE`), the west loop's tip, and junctions where PB's lane crossed two
  lanes with no node. Generator and checks:
  1.14's scratch `pads/` scripts; every spot left to every terminal entrance (routes.test.ts).
- Before 1.14: **Kilo pad**, a lane 45 m west of K with three stub spots; **Zulu pad**, three
  stubs off an entry node; **South Hardstand**, the PB and Q5 lane ends, the west loop's tip and
  stubs `xsE`, `xsW` into the loops. All but the loop tip were dead ends.
- **Hangars**: an existing stand within 60 m of the building whose lead-in reaches a named
  taxiway, else a new spot 20 m outside the building toward its nearest taxiway node, with a
  straight unnamed lead-in from that node.

| Hangar | Airlines | Spot | Reached from |
|---|---|---|---|
| Delta (r3778810) | DAL | stand n12546344193 | S |
| American (w284907758) | AAL | `xgAAL` (lead-in 18 m) | SC |
| JetBlue (w843327546) | JBU | stand n4058675894 | TT |
| Korean Air (w284907751) | KAL | `xgKAL` (77 m) | SC |
| Singapore (w284907764, "SQ") | SIA | `xgSIA` (32 m) | SB |
| ANA (w284907702) | ANA | `xgANA` (115 m) | S / R junction |
| FedEx (w284907714 and "262 Federal Express" w284907711, one hangar, two spots) | FDX | `xgFDX1`, `xgFDX2` (127, 144 m) | C2 / C3 junction |
| United Cargo (w284907736) | UAL | `xgUAL` (144 m) | W |
| DHL Cargo (w284907684) | none (no single ICAO operator) | stand n9020941108 | SB |

Not attributed (no company in OSM): four hangars named "Cargo" (w284907886, w284907927,
w843327540, w843327541), "17" (w284911961, tagged abandoned), "19" (w842894938, next to the
de-icing stands), and six unnamed (w284907728, w284907733, w284907740, w284907867,
w284907891, w843327547). The IATA → ICAO codes (SQ → SIA, FedEx → FDX, United → UAL) are
mine, not sourced.

### Judgment calls

- **FA hold onto 4R/22L.** FA and FB merge at n45358355, already 39.5 m from 4R/22L's
  centerline, and FA's last edge (204 m) runs alongside the runway into it. So no point on it
  is ~95 m out like the nearby holds (F's h12213645048 is 95.7 m). The only places that far out
  are FA and FB before the merge, where the approach holds already stand; making those also
  protect 4R/22L would stop traffic just crossing between FA and FB for a runway it never
  enters. So `hxFA4R` sits at the merge and applies only to the edge onto the runway.
- **VA check-in.** Q listed VA as "closed" with no use; with the closure gone (Q11), it's
  `both`, at OSM's two marks there: n9328838863 (stand 7) and n5326590473 (stands 7M and 8).
- **SA check-in.** Q's second SA node, n6365384158, ends a 20 m dead-end stub with no ramp
  lane behind it, so SA is one check-in point, n5763789087.
- **A10/H** is named A10: the movement-area stub to it is A10; H is the ramp lane behind it.
- **31L line exits** take the branch away from the 31L end (H west, J west).

### Twin ramp handoffs merged (PLAN 1.13c, 2026-11-17)

Three check-in points were two nodes a few metres apart, joined by nothing: W/W2 (2.4 m, T7), VA's
two marks (4.2 m, T7) and S/SA (2.0 m, T8). They caused odd behaviour: seed 6's head-on between W
and W2, a near-reversal through the W pair, and seed 666's `via B SA` ending at S. Q decided to
merge them: each keeps one node (rhW, rhVA, rhS), the other's ramp lane is re-pointed to it
(`x13c-W2-lane`, `x13c-VA2-lane`, `x13c-SA-lane`, same shape), and its stub, node and handoff are
removed. S keeps its name; SA's taxiway stub is gone (my default: Q may prefer the name SA). No gate
gains or loses a type. This supersedes "VA check-in" and "SA check-in" under Judgment calls.

T8 from S: only the 11 stands on the north face of the north pier are reachable over lanes (the
pier lies between S's lane and NC's): the real layout. An arrival for the stands between the piers
comes in at NC (or TA's lane); for the south face, NB.

Open (Q): C3 and U3 meet runway 13L/31R at two nodes 7 m apart, so no route can go from one to the
other (a runway is crossed at a node, never travelled along). One crossing point, or as it is?

### Stands with room to push back inside the ramp (PLAN 1.13b, 2026-11-16)

Pushback never puts any of the aircraft on a taxiway (Q, after the 1.13 run). Nine stands had
no way out without one: T1 g632238189, …190, …191, …193 (N lane, toward NA) and T7
g1011144695 (VA), …697 (VV), …698 (A1), …701, and, for the 777 only, g1011116768 (W). Each
stub was found by a search: a straight ramp lane from a node on the push path, every 10°, long
enough for the longest type the stand takes plus 10 m; kept only if it stays on the apron,
crosses no lane, taxiway or building, ends 15 m clear of other edges, and gives the ramp's own
planner a plan inside the ramp for those types. Q approved them from rendered maps.

**Open, needs data work by hand (Q, 2026-11-16):** two T7 stands can't take a B777-300ER
(B77W), arriving or departing, because no pushback for one stays inside the ramp:
- **g1011144695 (by VA):** the corner has no room for a stub long enough for a 777's tail. It
  takes every other type up to the A333 (not the A359 or A380 either).
- **g1011116768 (by W):** its only workable stub would make every other type there leave by W
  instead of W2, head-on with arrivals coming in at W (the seed-6 test, traffic.test.ts). Left
  without one: it takes every type except the B77W.

T7 still takes the B77W at g1011144698 and g1011144701. KJFK has 71 stands a B77W can use
(73 before 1.13b, all of the difference being these two).

### Airlines (jfkairport.com, fetched 2026-11-14T19:40–19:41Z)

The site gives IATA codes; the format wants ICAO. **The IATA→ICAO mapping is mine, from ICAO
designators I know, not fetched.** Check any that look wrong.

- **T1 (25):** Air China CA/CCA, Air France AF/AFR, Air New Zealand NZ/ANZ, Air Serbia JU/ASL,
  Asiana OZ/AAR, Austrian OS/AUA, SATA International (Azores Airlines) S4/RZO, Brussels SN/BEL,
  China Eastern MU/CES, EgyptAir MS/MSR, EVA Air BR/EVA, Gulf Air GF/GFA, ITA AZ/ITY,
  Korean Air KE/KAL, LOT LO/LOT, Lufthansa LH/DLH, Neos NO/NOS, Philippine PR/PAL,
  Royal Air Maroc AT/RAM, Saudia SV/SVA, SAS SK/SAS, SWISS LX/SWR, TAP TP/TAP,
  Turkish TK/THY, Viva Aerobus VB/VIV.
- **T4 (21 on the page; 20 here):** Aeromexico AM/AMX, Air Europa UX/AEA, Air India AI/AIC,
  Arkia IZ/AIZ, Avianca AV/AVA, Caribbean BW/BWA, China Airlines CI/CAL, Copa CM/CMP,
  Delta DL/DAL, El Al LY/ELY, Emirates EK/UAE, Etihad EY/ETD, Kenya Airways KQ/KQA, KLM KL/KLM,
  LATAM LA/LAN, Singapore SQ/SIA, Uzbekistan HY/UZB, Virgin Atlantic VS/VIR,
  WestJet WS/WJA, Xiamen MF/CXA. The 21st, JetBlue, is listed for T4 only for international
  arrivals 10:30 p.m.–5:00 a.m. I put JBU in T5 only.
- **T5 (3):** JetBlue B6/JBU, Cape Air 9K/KAP, Sun Country SY/SCX.
- **T7 (6):** ANA NH/ANA, Aer Lingus EI/EIN, Condor DE/CFG, Kuwait KU/KAC, Norse N0/NBT,
  Icelandair FI/ICE.
- **T8 (14):** Alaska AS/ASA, American AA/AAL, British Airways BA/BAW, Cathay CX/CPA,
  China Southern CZ/CSN, Finnair AY/FIN, GOL G3/GLO, Hawaiian HA/HAL, Iberia IB/IBE,
  JAL JL/JAL, LEVEL LL/LVL, Qantas QF/QFA, Qatar QR/QTR, Royal Jordanian RJ/RJA.

Gates have no `airlines` yet (any of the terminal's).

### The 4s (PLAN 3A.14, 2026-12-12)

Land 4R, depart 4L and 31L (docs/research/airport-data.md §6.1). Made as the 31s' data was: from
the geometry, checked with Q on the map sheet.
- **4R's exits** `x4R-F`, `x4R-FA`, `x4R-E` (west side; every ramp entrance is north-west of 4L,
  so every 4R arrival crosses 4L). From the candidates by distance: Z (40 m) and J (732 m) can't be
  planned; H is angled for 22L (Q). FB leaves FA at FA's 4R hold, so an arrival off FA can go on
  by FB (Q). Order F, FA, E from the rollout model (`rollout-occupancy`: F about 50 s threshold to
  clear, FA 52, E 66), mine. Arrivals may wait anywhere along F, FA, FB and E up to Y (Q: a
  waiting room; nothing new in the sim). FA's 4R hold (hxFA4R, at the FA/FB merge) is 40 m from
  4R's centreline, so an arrival off FA is clear only past n5607488399, 148 m out (`clearOf`; Q,
  after a landing B77W met an A333 stopped just past the merge in a sweep).
- **The bot avoids the connector from F (n9328972991) toward A in the 4s**, and in 4s-4L since runway-configs 3.5 (`KJFK_FLOWS.avoid`): it
  runs 21.7 m beside F west of the F/A junction, and two 4R arrivals met side by side there (Q: the
  player's to manage in play).
- **4L's lines** (Q): `line4L` is K from south of the 13R/31L crossing (n45352545) to K1's hold
  h5969626559, leaving by K4 west (K4 east leads onto the runways: not a line exit); `line4L-K2`
  is K2 to its hold h5969626560, leaving by K. A taxi to 4L on K takes K1's lane; "via … K K2"
  takes K2's. K3 (narrowbodies only, Q) waits for a size limit on lines.
- **The approach holds beyond 31R** h5607488397/98/99 are kind `approach` (Q), with `approachEnd` 31R: they bind as
  runway holds only in a configuration landing 31R (the 31s), not in the 4s, nor in the 13s, which land 13L on the
  same runway (runway-configs 3.3).

### The six new configurations (runway-configs 2.1, 2026-12-17)

**Approved by Q on 2026-12-17 for all six runways: 22L, 22R, 13L, 4L, 13R and 31L.** Tasks 3.1–3.6 add this to the
airport data: 22L's exits and 22R's lines since 3.1, 22R's exits and 31L's lines past the crossing since 3.2, 13L's exits
and 13R's lines since 3.3 (below, and used again by 13L-22L since 3.4), 4L's exits since 3.5. Q ruled from a numbered map sheet,
and `#` is the number on it. The ids are the ones the data uses, or will.

Times are threshold to clear, from the sim's own rollout (`tower.ts` `rolloutOccupancy`). An unnamed exit is called by its
distance from the start of its runway's pavement. The order is the one tower tries (`exitOrder`). 4R keeps the 4s' exits.

Checked on an in-memory copy of the airport: all six configurations validate with 0 errors and 0 warnings; every trip of
the junction audit's kind, from each exit to each terminal entrance and from each ramp to each line, works said plainly;
and a lone B77W takes off from every line.

#### Landing 22L (`22L-22R`, `22s`, `13L-22L`)

| Order | # | Exit | A320 / B77W, s | Node | Edge |
|---|---|---|---|---|---|
| 1 | 1 | H | 50.7 / 53.9 | `n12782080276` | `w632238100-n12213645052-n12782080276` |
| 2 | 2 | J | 60.0 / 63.4 | `n1702839398` | `w5786911-n12213645054-n1702839398` |
| 3 | 3 | Z | 69.4 / 72.4 | `n48857274` | `w5938318-n48857210-n48857274` |

Every exit faces 4L/22R, so every arrival crosses it.

#### Landing 22R (`22s`)

| Order | # | Exit | A320 / B77W, s | Node | Edge |
|---|---|---|---|---|---|
| 1 | 4 | unnamed, 2204 m | 38.3 / 39.9 | `n4058549619` | `w403505038-n4058549608-n4058549619` |
| 2 | 5 | J | 59.6 / 67.6 | `n2994352441` | `w5786911-n4058549608-n2994352441` |
| 3 | 6 | K4 | 51.9 / 54.3 | `n5326590520` | `w551324788-n5326590520-n8025526864` |
| 4 | 7 | K2 | 67.0 / 70.2 | `n4058549575` | `w403505035-n5969626560-n4058549575` |
| 5 | 8 | K1 | 68.4 / 71.7 | `n4058549560` | `w551554036-n5969626559-n4058549560` |

- K4, K2 and K1 come off beyond 31L and cross it to get back, so they're the last choices (Q), though K4 is quicker than J.
- The curves onto H and G can't be used. The threshold is displaced 1,043.6 m and touchdown is 300 m past it: G's curve
  (`n9328973016`) comes 5 m before touchdown, and H's (`n4057398119`) would take 4.8 m/s², over the 3.5 limit.
- Left out: K3. A B77W clear of the runway there has no route anywhere, and Q has K3 as narrowbodies only.

#### Landing 13L (`13L-22L`, `13s`)

| Order | # | Exit | A320 / B77W, s | Node | Edge |
|---|---|---|---|---|---|
| 1 | 9 | D (first) | 41.4 / 44.1 | `n46582840` | `w162539730-n46582735-n46582840` |
| 2 | 10 | D (second) | 46.0 / 49.8 | `n13771028760` | `w5824776-n13771028760-n46582735` |
| 3 | 11 | DB | 49.2 / 52.1 | `n4068921832` | `w404609270-n4068921818-n4068921832` |
| 4 | 12 | ZA | 50.2 / 51.6 | `n9328972977` | `w5786361-n9328972974-n9328972977` |
| 5 | 14 | E | 72.6 / 80.6 | `n5326590656` | `w162537464-n9328972987-n5326590656` |
| 6 | 13 | unnamed, 2565 m | 62.1 / 64.5 | `n8025526884` | `w861079337-n1744026548-n8025526884` |

- The unnamed exit is past the 4L/22R crossing, so its arrivals cross 4L/22R to get back: last (Q), though quicker than E.
- Left out: Y and YA (89–103 s).

#### Landing 4L (`4s-4L`, `4s-31L`)

| Order | # | Exit | A320 / B77W, s | Node | Edge |
|---|---|---|---|---|---|
| 1 | 15 | unnamed, 1298 m | 38.3 / 40.1 | `n4058549598` | `w403505037-n4058549598-n4058549608` |
| 2 | 16 | unnamed, 1714 m | 46.7 / 48.6 | `n4057398100` | `w403393355-n4057398100-n4057398098` |
| 3 | 17 | GG | 50.6 / 52.1 | `n4057398119` | `w1356065549-n4057398119-n5326590578` |
| 4 | 18 | unnamed, 2125 m | 54.3 / 55.6 | `n4058789608` | `w403530909-n4058789602-n4058789608` |
| 5 | 19 | J | 54.0 / 60.5 | `n2994352441` | `w5786911-n4058549608-n2994352441` |
| 6 | 27 | unnamed, 2637 m | 65.0 / 66.4 | `n12794286562` | `w403530911-hl1354727179.2-n12794286562` |
| 7 | 20 | G | 65.6 / 70.5 | `n45356051` | `w1356065550-n45356051-n5326590543` |
| 8 | 21 | H | 67.2 / 75.1 | `n45361441` | `w5786464-n4057398098-n45361441` |

- The unnamed exit at 2,637 m is Q's addition.
- Left out: Z, C, F and YA, far down the runway (65–100 s).

#### Departing 22R (`22L-22R`, `22s`)

- **29, `line22R-C`:** C. Hold `h8025526874`.
  - Edges, back to front: `w5823300-n46568645-n8025526874`
  - Ways out: E at `n46568645` by `w162537464-n46568645-n5326590764`
- **28, `line22R-FB`:** FB, near side. Hold `h8025526875`.
  - Edges, back to front: `w5786535-n8025526875-n5326590764`
  - Ways out: E at `n5326590764` by `w162537464-n46568645-n5326590764`
- **22, `line22R`:** E, full length. Hold `h45359194`.
  - Edges, back to front: `w162537464-n8025526871-n46568645`, `w162537464-n46568645-n5326590764`, `w162537464-n5326590764-n4058589706`, `w162537464-n4058589706-n45359194`
  - Ways out: C at `n46568645` by `w5823300-n46568654-n46568645`; FB at `n5326590764` by `w5786535-n5326590764-n5287043642`
- **23, `line22R-EE`:** EE. Hold `h9328929824`.
  - Edges, back to front: `w551554025-n4058589706-n9328929824`
  - Ways out: E at `n4058589706` by `w162537464-n5326590764-n4058589706`
- **30, `line22R-E-east`:** E, far side. Hold `h8025526877`.
  - Edges, back to front: `w162537464-n8025526877-n45360364`
  - Ways out: Y at `n45360364` by `w586977161-n45360366-n45360364`
- **31, `line22R-FB-east`:** FB, far side. Hold `h8025526870`.
  - Edges, back to front: `w5786535-n45360366-n8025526870`
  - Ways out: Y at `n45360366` by `w586977161-n45360366-n45360364`

- Every 22R departure crosses 13L/31R (Q: fine). The two far-side lines cross 4L/22R itself as well.
- E's queue runs through the junctions where C's and FB's lines start. Where several lines touch a junction, the router
  takes one on the last taxiway named first (2.3), so they can be listed in any order.
- C has no far side: it ends at the runway.

#### Departing 13R (`13L-22L`, `13s`)

- **24, `line13R`:** PF, full length, queue back along P. Hold `h5969626546`.
  - Edges, back to front: `w5786157-n2994349332-n14158138013`, `w5786157-n14158138013-n45347345`, `w5786157-n45347345-n45346571`, `w5786138-n5969626546-n45346571`
  - Ways out: PD at `n14158138013` by `w403551270-n4059010898-n14158138013`; PE at `n45347345` by `w5787234-n45347349-n45347345`; PF at `n45346571` by `w5786138-n45346571-n45345857`
- **25, `line13R-PE`:** PE. Hold `h5969626545`.
  - Edges, back to front: `w5787234-n45347345-n5969626545`
  - Ways out: P at `n45347345` by `w5786157-n45347345-n45346571`
- **32, `line13R-PD`:** PD. Hold `h5969626544`.
  - Edges, back to front: `w403551270-n14158138013-n5969626544`
  - Ways out: P at `n14158138013` by `w5786157-n14158138013-n45347345`
- **33, `line13R-PC`:** PC. Hold `h5969626547`.
  - Edges, back to front: `w5786191-n2994349332-n5969626547`
  - Ways out: P at `n2994349332` by `w5786157-n2994349332-n14158138013`

Every ramp comes in by N and P, passing PC, PD and PE. Plain `taxi 13R via N P` goes to the full-length line.

#### Departing 31L past the 4L crossing (`22s`: K, KD, KE; `4s-31L`: K4, KD, KE)

- **26, `line31L-K`:** K. Hold `h45352539`.
  - Edges, back to front: `w1355659410-n1743802426-n1743722042`, `w1355659410-n1743722042-n45352539`
  - Ways out: B at `n1743722042` by `w5786355-n45354745-n1743722042`
- **34, `line31L-KD`:** KD. Hold `h5969626553`.
  - Edges, back to front: `w162511347-n1743722025-n5969626553`
  - Ways out: B at `n1743722025` by `w5786355-n1743722025-n45369878`
- **35, `line31L-KE`:** KE. Hold `h5969626554`.
  - Edges, back to front: `w5786872-n5969626554-n45369878`
  - Ways out: B at `n45369878` by `w5786355-n45369878-n45352239`
- **`line31L-K4`** (3.6, Q; not on 2.1's sheet): K4, lining up from KE's south side. Hold `h5969626555`. About 330 m.
  - Edges, back to front: `w551324788-n4057398142-n5969626556`, `w551324788-n5969626556-n4057398141`, `w5786872-n4057398141-n5969626555`
  - Ways out: K at `n4057398142` by `w162510739-n4057398142-n4059009286`
  - It comes in by K, crossing 31L at K, so every departure to it crosses 31L once.

- These replace 31L's other lines in these two configurations, and must not appear in the 31s or 4s: each lists its own
  (`departureLines`, 2.3), the 31s and 4s too, since a configuration with no list uses every line of the end.
- A B77W at K's hold is clear of B (78 m). KD and KE have 40 and 37 m, so one waiting there blocks B: the player's to route
  around (Q). Arrivals off 4 and 5 (22R), 15 and 19 (4L) come in on J, beside K's queue.

### 22L-22R in the data (runway-configs 3.1, 2026-12-17)

Land 22L, depart 22R: the exits and lines above, with 22R's lines listed E's first (the test bot takes an end's first line).
- **Peak 26 arrivals and 20 departures an hour, [Unverified]**, sized in the sim. Ramp metering lets 5 departures out of
  their gates for each departing end (`metering.ts` `METER_PER_END`); with one end and long taxis to 22R that gives about
  20 takeoffs an hour, whatever the demand. About three in four arrivals turn round and leave again, so more than 26
  arrivals would bring more than 20 departures (the game won't start a level whose turnarounds alone pass its departures).
  Letting 8 out here gave 38–48 takeoffs in two hours against 35–36 (sizing runs, 3 seeds): a setting to add if Q wants it
  after playing.
- **Every arrival crosses 4L/22R** to reach a ramp: the longest wait for a crossing in the sizing runs was about 2½
  minutes. **Every departure crosses 13L/31R**, not in use here: it still asks, and tower approves within seconds.
- **A stop at a line's front is a taxi to that runway only where the configuration departs from it** (`graph.ts`
  `departsFrom`): 22R's lines sit on E, FB and C, where the 31s and 4s cross 4L/22R, so "hold short of 22R" there stays a
  hold short. The same rule turned the 31s' stops at 4L's lines and the 4s' at 31R's into hold shorts too.
- **The bot needs no change** for this configuration.

### The 22s in the data (runway-configs 3.2, 2026-12-17)

Land 22L and 22R, depart 22R and 31L (from K, KD and KE): the exits and lines above.
- **31L's lines by configuration** (`departureLines`, 2.3): the 31s and 4s list their own four (`line31L`, `-JA`, `-JB`,
  `-Z`); the 22s K's three. So `taxi 31L` in the 31s and 4s ends where it did, and a refused one there now ends "(31L's
  departure lines in use: Z, JA, JB)".
- **22R interleaves landings and takeoffs** (no `arrivalPriority`, Q): sized both ways, arrivals first gave no more
  takeoffs (54–55 in two hours either way) and more stuck planes (22L's arrivals waiting to cross 22R).
- **Peak 15 + 15 arrivals and 30 departures an hour, [Unverified]**, sized in the sim: departures keep up there (54
  takeoffs against 60 asked for in two hours, few gate holds). At 12 + 12 and 24 every seed was clean.
- **The K/B/J triangle:** 22R's arrivals going up J met 31L departures turning from B onto K's line (soak seeds 1 and
  2). The test bot avoids J's side of the triangle here (`kjfk-flows.ts`); in play it's the player's to manage (Q).
  Details in `investigations/3a20-kjfk-collisions.md`.
- **The smoke's seed 3 ends on a known collision at T8 at 113 min**, 3A.23's kind (Q): the run expects it until 3A.23
  is fixed.

### The 13s in the data (runway-configs 3.3, 2026-12-17)

Land 13L, depart 13R: the exits and lines above.
- **Peak 32 arrivals and 25 departures an hour, [Unverified]** (Q's ILS figure), sized in the sim: two-hour soaks,
  seeds 1-3, all clean, 37-44 takeoffs and 62-63 landings. 13R's taxis are long (2-5 km), so with 5 out at once
  departures wait at the gate, a median of 3-11 minutes. At 30 / 23 one seed zapped a stuck plane; at 26 / 20 seed 2
  collided at N/Q (`investigations/3a20-kjfk-collisions.md`).
- **The approach holds beyond 31R** don't bind here (`approachEnd`, above).
- **No bot rule.** All 388 of the 13s' trips work said plainly.
- **`taxi 13R` in the configurations that don't use it** now reaches 13R's lines, as `taxi 22R` and `taxi 4L` do in the
  31s (Q, 3.3); before, "runway 13R has no departure line".

### 13L-22L in the data (runway-configs 3.4, 2026-12-17)

Land 13L and 22L, depart 13R: the 13s' exits and lines with 22L-22R's exits for 22L. No new exits or lines.
- **Peak 20 arrivals on 13L, 12 on 22L and 25 departures an hour, [Unverified]**, sized in the sim. Q's figure is about
  60 arrivals; the gap is the ramp's metering (Q, 3.4: size within it, as the 13s). With one departing end, 5 departures
  out at once gives about 22-24 takeoffs an hour, and about three in four arrivals turn round and leave again, so a
  peak much over 32 arrivals would bring more departures than 13R can take (the game won't start a level whose
  turnarounds alone pass its departures). 60 arrivals would mean about 45 takeoffs an hour off 13R.
- **The split** was sized with the soak's own settings (`soak-sweep --config 13L-22L --minutes 120 --releases 0.4
  --traffic-manager peak`, seeds 1-3), 32 arrivals and 25 departures each time:

  | 13L + 22L | Takeoffs | Landings | Zaps |
  |---|---|---|---|
  | 20 + 12 | 42, 43, 41 | 63, 63, 62 | none |
  | 16 + 16 | 42, 41, 40 | 63, 63, 62 | seed 1: ANA951, gridlock with JBU9877 at 114 min |
  | 12 + 20 | 43, 41, 39 | 63, 63, 62 | none |

  20 + 12 has all three seeds clean and the most takeoffs, though by little: all three are held to the same rate by
  metering. Without releases and the traffic manager, 16 + 16 also zapped a stuck plane, on seed 3 (TAP5555 with WJA2796,
  84 min). Neither gridlock was traced to a place.
- **No bot rule.** All 514 of 13L-22L's trips work said plainly.
- **ATIS** centres its wind between the landing runways' headings (175°, so 160-210°), a headwind on both (Q, 3.4).

### 4s-4L in the data (runway-configs 3.5, 2026-12-17)

Land 4R and 4L, depart 4L: the 4s' exits for 4R, and 4L's eight exits from the table above (`x4L-U1298`, `-U1714`, `-GG`,
`-U2125`, `-J`, `-U2637`, `-G`, `-H`, in that order), with both of 4L's lines (`line4L`, `line4L-K2`).
- **Peak 18 arrivals on 4R, 10 on 4L and 22 departures an hour, [Unverified]**, sized in the sim within metering (Q's rule
  at 3.4). 4L shares its time between landings and takeoffs, so it takes off only 16-22 an hour, fewer than the 13s'
  13R. At 32 arrivals and 25 departures the turnarounds alone (about 24 an hour) outran it and departures backed up through
  the ramps: every way of sizing there zapped stuck planes on one seed (`investigations/3a20-kjfk-collisions.md`).
- **4L interleaves landings and takeoffs** (no `arrivalPriority`), as 22R does in the 22s. Sized both ways with the soak's
  settings (`soak-sweep --config 4s-4L --minutes 120 --releases 0.4 --traffic-manager peak`, seeds 1-3):

  | 4L | 4R + 4L | Departures | Takeoffs | Landings | Zaps |
  |---|---|---|---|---|---|
  | interleaved | 20 + 12 | 25 | 35, 30, 33 | 62, 63, 63 | seed 1: 2 |
  | arrivals first | 20 + 12 | 25 | 31, 35, 33 | 62, 62, 63 | seed 1: 2, the same |
  | arrivals first | 16 + 16 | 25 | 34, 26, 29 | 62, 62, 62 | seed 3: 2 |
  | interleaved | 16 + 16 | 25 | 36, 29, 35 | 63, 62, 62 | seed 3: 1 |
  | **interleaved** | **18 + 10** | **22** | **38, 34, 39** | **53, 55, 56** | none |
  | arrivals first | 18 + 10 | 22 | 38, 30, 39 | 54, 54, 56 | none |
  | arrivals first | 14 + 14 | 22 | 36, 31, 32 | 55, 56, 56 | none |
  | interleaved | 14 + 14 | 22 | 41, 33, 34 | 54, 56, 55 | none |

  At 28 / 22 all four ran clean; interleaved 18 + 10 had the most takeoffs and landings together (275), by little.
- **Every 4L departure crosses 13R/31L** on K to `line4L`, not in use here: it still holds short and asks (the session test crosses it when approved).
- **The bot avoids F's connector** here as in the 4s (above): the same 4R arrivals by the same exits. All 530 of 4s-4L's
  trips work said plainly.
- **The 4s don't change:** they don't land 4L, so its exits aren't theirs (tower and the bot read exits only for the
  configuration's landing ends).

### 4s-31L in the data (runway-configs 3.6, 2026-12-18)

Land 4R and 4L, depart 4L and 31L: 4s-4L's runways and exits, with 31L departing from `line31L-K4`, KD and KE (above).
- **K4's line, not K's** (Q): every 4L departure crosses 31L at K and runs south on K, through the front of K's line. The
  K4 line also crosses at K, queues on K4 and lines up from KE's south side. It comes first in the data, so the test
  bot aims at it (routes.ts `goalOf` takes an end's first line).
- **The bot overflows** from K4's line to KD, then KE, by length, nose to tail (`bot.ts` `OVERFLOW_FROM`, Q). In play,
  which line is the player's.
- **T4's KF and KG to the K4 line go the long way said plainly** (Q accepted, #68 and #69): `taxi 31L via KF L:A J R:K
  R:K4 R:KE`, 1,079 m against 477 m. The short way, `KF B KE`, crosses 31L on KE and meets the line's hold from the
  runway side.
- **The crossing at K needed tower's room to be kept** (`docs/plans/crossings/`): before it, a plane that crossed 31L at K
  could stop with its body on 31L, behind the K4 line's back, and hold that line's takeoff, so sizing seeds 1 and 2
  locked up (`investigations/crossing-room.md`).
- **Peak 24 arrivals on 4R, 12 on 4L and 30 departures an hour, [Unverified]**, sized in the sim. Two departing ends let
  10 out at once, as in the 22s. Sized with the soak's settings (`soak-sweep --config 4s-31L --minutes 120 --releases
  0.4 --traffic-manager peak`, seeds 1-3):

  | 4R + 4L | Departures | 4L | Takeoffs | Landings | Zaps |
  |---|---|---|---|---|---|
  | **24 + 12** | **30** | **interleaved** | **54, 55, 57** | **70, 70, 70** | none |
  | 24 + 12 | 30 | arrivals first | 55, 56, 54 | 70, 70, 70 | none |
  | 18 + 18 | 30 | arrivals first | 53, 51, 53 | 69, 68, 70 | seed 1: 5; seed 3: 1 |
  | 18 + 18 | 30 | interleaved | 54, 54, 54 | 70, 71, 71 | seed 3: 4 |
  | 27 + 13 | 32 | interleaved | 55, 56, 58 | 78, 79, 79 | seed 1: 2; seed 2: 2 |
  | 27 + 13 | 32 | arrivals first | 55, 59, 59 | 79, 77, 77 | seed 1: 1 |

  Both 24 + 12 ways ran clean; interleaved had one more takeoff. Most of the other zaps are at J/K and the K/B/J triangle,
  where 4L's arrivals come up J into K's traffic: more on 4L brings more of them (`investigations/3a20-kjfk-collisions.md`).
- **The bot avoids** F's connector, as in the 4s and 4s-4L, and J's side of the K/B/J triangle, as in the 22s
  (`kjfk-flows.ts`). In play both are the player's.

## Validation now (stage b)

`npm run validate-airport -- KJFK`: **OK, 0 errors, 0 warnings** (since 3A.14). Until then, 3
warnings, all `hold-short-far-from-runway` on the approach holds h5607488397, h5607488398 and
h5607488399. They protect 13L/31R's extended centerline beyond the 31R end, not its pavement, so by
design no 13L/31R node lies within 500 m beyond them; kind `approach` (3A.14) isn't checked for
reach.

## Route search on KJFK (stage b)

`resolveRoute` on the real data (no probe pads), 30 runs each, median / worst: every route
0.01–0.20 ms / ≤ 0.47 ms, except the first call (JIT warm-up, 1.88 ms worst). Routes timed:
A R:KE K4 K to the Kilo pad; A B F over the A/B fillet; A B K to the Kilo pad (8.3 km); the
hardstand via Q Q5 and Q Q3; the Delta hangar via S; 31L via Z; the Zulu pad via Z; the penalty
box via Q Q2 and Q Q1 (ambiguous at the Q1 fork). The connector search adds nothing noticeable.
