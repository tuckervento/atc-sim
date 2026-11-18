# Wake turbulence on departure (PLAN task 1.14a)

_Researched 2026-11-17 by Claude for Q. The question: can wake separation by category raise the
31s' departure rate toward 1.14's peak (41 an hour), given KJFK's generated traffic?_

**How to read this doc**
- **Verified** = I fetched the source and read the quoted text or data myself.
- **[Unverified]** = I couldn't confirm it. Each one says why.
- **Mine** = my own reasoning or estimate, not a source.
- Raw downloads were kept in the session scratchpad, not the repo.

---

## 0. Summary

- **The categories are already "by category".** FAA JO 7110.65BB uses the Consolidated Wake
  Turbulence (CWT) categories A–I for the tower's departure intervals (3-9-6 f). Verified.
- **Four of our five heavies are Category B ("upper heavy").** The A333, B789, A359 and B77W
  are all B. Only the B763 is C, and the A388 is A (7360.1K). Verified.
- **So the time-based intervals gain almost nothing at our mix.**
  - Behind a B, every follower B–I still waits 2 minutes.
  - Behind a C, only E–I followers wait.
  - Behind an A, every follower waits 3 minutes, worse than today's 2.
  - Projected 31L rate beside 10 arrivals an hour: about 30 departures today, about 30 with CWT
    times (§3).
- **The radar minima, allowed in lieu of the times, would gain more.**
  - 3-9-6 says the radar wake minima of 5-5-4 g / TBL 5-5-1 "may be applied in lieu of the time
    interval requirements". Verified.
  - They are distances: for example, B behind B is 3 NM.
  - Projected by my estimate of climb speed: about 37 departures an hour on 31L (§3).
  - [Unverified]: whether JFK tower is authorized to apply them (JO 7210.3 2-1-16 and 10-5-3,
    not read).
  - Modeling them means modeling the leader's airborne distance after lift-off, which tower
    doesn't do today.

## Decision (Q, 2026-11-17)

- **Radar minima as times.** Tower (wake.ts, tower.ts `wakeIntervalS`) lets a follower roll once
  the leader will be the 5-5-4 g minimum ahead of it at the follower's lift-off.
  - The interval is derived from tower's own takeoff model, with the leader held at its
    lift-off speed once airborne. That's conservative, and slower than the 170 kt used in §3.
  - Examples: B738 behind B77W, 114.6 s; B77W behind B77W, 65.5 s.
- **Measured on 31L** beside 10 arrivals an hour, with a full queue in the generated mix, seeds
  1–3:
  - 30/30/29 departures an hour before;
  - 35/36/35 after.
- The open items in §4 stay open.

## 1. Sources

All official, fetched 2026-11-17.

- **FAA JO 7110.65BB**, Air Traffic Control:
  - the HTML edition at faa.gov, `atpubs/atc_html/chap3_section_9.html` (3-9-6, 3-9-7);
  - and `chap5_section_5.html` (5-5-4).
- **FAA JO 7360.1K**, Aircraft Type Designators, page date 06/12/2025, Appendix A:
  `faa.gov/documentLibrary/media/Order/FAA_Order_JO_7360.1K_Aircraft_Type_Designators.pdf`.
  - The orders index lists it as current, amended by notice N JO 7360.7 (2025-10-14 to
    2026-10-14). I didn't read N JO 7360.7.
  - 7360.1K defers the category definitions to JO 7110.126, which I didn't read.

## 2. What the sources say

### 7110.65BB 3-9-6, same runway separation (Verified, quoted)
- **f** (wake): "Separate aircraft taking off from the same runway or a parallel runway separated
  by less than 2,500 feet":
  - "Category B, C, D, E, F, G, H, or I aircraft behind Category A aircraft – 3 minutes."
  - "Category B, C, D, E, F, G, H, or I aircraft behind Category B or D aircraft – 2 minutes."
  - "Category E, F, G, H, or I aircraft behind Category C aircraft – 2 minutes."
  - The time runs from the leader's start of takeoff roll: "Takeoff clearance to the following
    aircraft should not be issued until the time interval has passed after the preceding
    aircraft begins takeoff roll."
- **g**: the same intervals for "a parallel runway separated by 2,500 feet or more if projected
  flight paths will cross".
- **i**: the same intervals on "a runway with a displaced landing threshold if projected flight
  paths will cross when either a departure follows an arrival or an arrival follows a
  departure".
- **Radar in lieu:** "The minima in paragraph 5-5-4, Minima, subparagraph g and TBL 5-5-1, may be
  applied in lieu of the time interval requirements in subparagraphs f, g, and h. When paragraph
  5-5-4, TBL 5-5-1, is applied, ensure that the appropriate radar separation exists at or prior
  to the time an aircraft becomes airborne."
  - Its references: JO 7210.3 2-1-16 (authorization for separation services by towers) and
    10-5-3 (certified tower radar displays).
- **Also:**
  - "Do not approve pilot requests to deviate from the required intervals contained in
    subparagraphs f through k."
  - No rolling takeoffs cleared for super or heavy aircraft.

### 7110.65BB 5-5-4 g, radar wake minima (Verified)
The page's directly-behind table, in NM, by leader (rows) and follower (columns).

| Leader | A | B | C | D | E | F | G | H | I |
|---|---|---|---|---|---|---|---|---|---|
| A | – | 5 | 6 | 6 | 7 | 7 | 7 | 8 | 8 |
| B | – | 3 | 4 | 4 | 5 | 5 | 5 | 5 | 5 |
| C | – | – | – | – | 3.5 | 3.5 | 3.5 | 5 | 5 |
| D | – | 3 | 4 | 4 | 5 | 5 | 5 | 5 | 5 |
| E | – | – | – | – | – | – | – | – | 4 |

- Two caveats on the table:
  - The page labels it TBL 5-5-3, "Wake Turbulence Separation for Directly Behind", while 3-9-6
    cites TBL 5-5-1. Its caption numbering may be off by the page's styling, as with 7110.65's
    subparagraph letters (tower.ts).
  - The extraction dropped the blank cells. For rows A, B and D the values fill the columns
    exactly. **Row C's five values under E–I is my reading [Unverified].**
- "Consider runways separated by less than 700 feet as a single runway."

### 7360.1K Appendix A, our types (Verified)

| Ours | Designator in 7360.1K | FAA weight class | ICAO WTC | **CWT** | SRS |
|---|---|---|---|---|---|
| A388 | A388 | Super | J | **A** | III |
| B77W | B77W | Heavy | H | **B** | III |
| A359 | A359 | Heavy | H | **B** | III |
| A333 | A333 | Heavy | H | **B** | III |
| B789 | B789 | Heavy | H | **B** | III |
| B763 | B763 | Heavy | H | **C** | III |
| A320, A321 | A320, A321 | Medium | L | **F** | III |
| B738, B739 | B738, B739 | Medium | L | **F** | III |
| E175 | E75L / E75S | Medium | L | **G** | III |

- Our `E175` isn't an ICAO designator: 7360.1K lists the ERJ-170-200 (the E175) as E75L (long
  wing) and E75S (short wing), both G. Renaming it is out of 1.14a's scope; noted.

### KJFK (from our data, Verified)
- **The 31s are independent for wake.**
  - The 13L/31R centerline is 2,042 m (6,700 ft) from 13R/31L's, more than 2,500 ft. So 3-9-6 f
    doesn't tie 31L's departures to 31R's.
  - g would, if their projected flight paths cross. [Unverified]: JFK's departure procedures
    weren't read. I assume they don't: same direction, 6,700 ft apart. Mine.
- **3-9-6 i (displaced threshold) doesn't apply**, by my reading.
  - 31R's landing threshold is displaced 313 m.
  - A same-direction arrival touches down about 613 m in, before a departure's lift-off
    (1,500–2,250 m). So their flight paths don't cross. Mine.

## 3. Projection for 31L at the generated mix (Mine)

**The generated mix**, `trafficFor` at KJFK over seeds 1–5, 1,000 flights per seed:

| Category | Share | Types |
|---|---|---|
| A | 1.0% | A388 |
| B | 58.1% | B77W 19.7, B789 14.4, A333 12.8, A359 11.2 |
| C | 1.6% | B763 |
| F | 32.8% | |
| G | 6.6% | |

**The base slot.** Measured 2026-11-17 on 31L beside 10 arrivals an hour, seeds 1–3:
- A320s only: 43 departures an hour, so about 84 s a departure.
- One in three a B77W: 34–35 an hour. That's about 60 s more for each heavy leader, the 120 s
  heavy spacing against the 60 s base.

So a departure's slot is 84 s, plus whatever the leader's wake interval adds above 60 s, averaged
over leader and follower pairs at the mix.

| Rule | Added per departure | 31L departures an hour |
|---|---|---|
| Today: every heavy leader 120 s | 0.617 × 60 = 37 s | ≈ 30 |
| CWT times (3-9-6 f) | A 180 s, B 120 s, C 120 s before E–I only: ≈ 36.5 s | ≈ 30 |
| CWT radar (5-5-4 g), as time | ≈ 14 s | ≈ 37 |

**How I turned the radar distances into time.**
- Lift-off: 53 s for a heavy, 39 s otherwise (tower.ts).
- The leader climbs out at about 170 kt.
- For the follower, the distance must exist when it lifts off. A narrowbody lifts off about
  750 m (0.4 NM) before a heavy's lift-off point.
- Results:
  - B behind B (3 NM) needs about 64 s between roll starts.
  - F or G behind B (5 NM) needs about 111 s.
  - C behind B (4 NM) needs about 85 s.
  - Behind an A, 5–7 NM needs about 105–160 s.
  - F or G behind C (3.5 NM) needs about 75 s.

These are estimates: climb speed is the biggest unknown.

## 4. Open

- [Unverified] Whether JFK tower applies radar wake minima to departures (7210.3 2-1-16,
  10-5-3).
- [Unverified] Whether 31L's and 31R's projected departure paths cross (3-9-6 g).
- [Unverified] Row C of the radar table (§2).
