# PLAN: KJFK runway configurations and junction audit

_Drafted: 2026-12-16_

## Goal

The setup screen offers eight KJFK configurations: today's 31s and 4s, plus the six below, each
playable with its own exits, departure lines and traffic. Every drivable taxiway turn at KJFK either
works when said plainly or is on a list Q accepted, and a test keeps it that way. All eight have been
through the full soak, with every failure fixed, accepted or logged.

## Context

**The configurations** (Q's list, 2026-12-16). Ids are proposals; they show in `?config=`.

| Q's # | Id | Land | Depart | Wind |
|---|---|---|---|---|
| 1 | `31s` (exists, unchanged) | 31L, 31R | 31L, 31R | NW |
| – | `4s` (exists, unchanged) | 4R | 4L, 31L | NE |
| 2 | `22L-22R` | 22L | 22R | SW |
| 3 | `22s` | 22L, 22R | 22R, 31L from the 4L intersection | SW |
| 4 | `13L-22L` | 13L, 22L | 13R | S–SE |
| 5 | `13s` | 13L | 13R | SE |
| 6 | `4s-4L` | 4R, 4L | 4L | NE |
| 7 | `4s-31L` | 4R, 4L | 4L, 31L from the 4L intersection | NE |

**Q's decisions (2026-12-16)**
- Keep `31s` and `4s` as they are, so their baselines stay comparable.
- Junctions: audit, Q triages, then fix. The rest are recorded as accepted.
- Exits and lines: proposed on one map sheet, and Q corrects it once before anything is built.
- Done bar: a 3-seed smoke per configuration, and one full soak of all of them at the end.

**Real arrival rates from Q's list** (good weather, arrivals an hour): #4 about 60; #5 about 32 by ILS,
38 by VOR. None given for the others.

**Geometry, measured from the airport graph**
- 4L/22R crosses 13L/31R (3,209 m from the 4L end) and 13R/31L (1,166 m from the 4L end, 3,758 m from
  the 13R end). 4R/22L crosses nothing.
- Displaced thresholds: 4L 140 m, 22R 1,044 m, 13L 277 m, 31R 313 m, 13R 623 m, 31L 995 m.
- Exit candidates, in metres from that end's start of pavement:
  - 22L: H 1,367, J 1,828, Z 2,520.
  - 22R: H 1,897, unnamed 2,204, J 2,301, K4 2,590, K3 3,091.
  - 4L: unnamed 1,298, J 1,380, unnamed 1,714, H 1,784, GG 1,860, unnamed 2,125, G 2,243.
  - 13L: D 1,519 and 1,577, DB 1,815 and 1,987, ZA 1,941, E 2,201, Y 2,655, YA 2,919.
- Departure hold candidates, existing hold lines:
  - 22R: E `h45359194`, EE `h9328929824`, FB `h8025526875`.
  - 13R: PF `h5969626546`, PE `h5969626545`, PD `h5969626544`.
  - 31L past the 4L crossing: K `h45352539` and `h45352545`, KD `h5969626553`, KE `h5969626554` and
    `h5969626555`.

**Where things are**
- Data: `data/airports/KJFK.overrides.json` (hand-made) over `KJFK.json` (generated; don't edit).
  Types: `src/airport/types.ts`. Sources and reasons: `docs/airports/KJFK-notes.md`; "The 4s" there is
  the pattern to follow.
- Router `src/sim/route.ts`; tower `src/sim/tower.ts`; test bot `src/sim/test/bot.ts`, `routes.ts`,
  `kjfk-flows.ts`; soak `src/web/soak/`, `tools/soak-sweep.ts --config`; exit timing
  `tools/rollout-occupancy.ts`; map `npm run render-airport -- KJFK`.
- Earlier junction work: `investigations/playtest-junctions.md`. Read it before changing `route.ts`.

**Rules carried over**
- Airports are data: no KJFK ids in `src/sim/` or `src/web/` outside tests.
- A hazard a scanning player could see is the player's, not a sim fault.
- Every task: typecheck, `npm test`, and a smoke run: the existing six (31s and 4s, seeds 1–3) plus the
  configuration being built, not every configuration built so far (24 runs, about 20 minutes). The
  long-term set is settled in 4.1.
- A task that changes how aircraft behave also runs the 31s' `npm run test:soak`.
- The `31s` and `4s` smoke takeoffs stay seed for seed the same, unless the task says why not.

## Non-Goals

- Changing configuration mid-session, or choosing one from the wind. The player picks at setup.
- The curved Canarsie approach: 13L arrivals fly a straight final, like every other runway.
- LGA/EWR/TEB airspace limits, departure-fix limits on 31L, and ATIS or tower frequency simulation.
- FAA intersecting-runway separation beyond task 2.2.
- The collision-rule tasks in Phase 3 (3A.22, 3A.23, `docs/plans/phase3/PLAN.md`). Collisions found
  here are logged there.
- Paid voice runs.

## Tasks

### Phase 1: Junctions

- [ ] **1.1 — Audit every junction and trip**
  - Scope: a repeatable tool (`npm run audit-routes`) and `investigations/junction-audit.md`.
    - **Turns:** every drivable move from one named taxiway to another, directly or through unnamed
      connectors, put to `resolveRoute` plainly, then with `L:` and `R:`. Classes: works plainly; needs
      a side; goes the long way round; refused; not a real turn.
    - **Trips:** for a given configuration, every departure handoff to every departure line, and every
      arrival exit to every terminal entrance, without the bot's flow rules.
    - A map sheet with each failure marked and numbered.
  - Depends on: none
  - Acceptance: the tool exits 0 and leaves no turn unclassified. It reproduces three known cases: W/C6
    refused, "via B Z" refused naming F, and B to G at B/G. Each reported failure gives its typed
    command and the answer. Both existing configurations are covered.
  - Context: a scratch probe on 2026-12-16 found 1,196 drivable turns. Of 662 tested, 575 worked
    plainly, 5 went about 7 km round unless a side was said, 1 worked only to a farther limit, and 81
    (48 distinct) had no wording that worked. 534 were untested because the probe found no endpoint
    ahead. These are unverified; some failures come from the probe's choice of hold-short. Start by
    separating those out.

- [ ] **1.2 — Triage with Q, and lock the result**
  - Scope: Q marks each numbered failure fix or accept. Accepted ones go in a list, with reasons, that
    a test reads. Group the fixes by cause in the audit doc.
  - Depends on: 1.1
  - Acceptance: every failure has Q's verdict. A test in `npm test` fails on any failing turn that is
    neither accepted nor marked to fix, shown by removing one entry and watching it fail.

_1.3 to 1.6 were set by the triage (Q, 2026-12-16). Failure numbers are 1.1's, in
`src/sim/test/kjfk-route-verdicts.ts`; causes and trials in `investigations/junction-audit.md`, "Verdicts"._

- [ ] **1.3 — A sharp turn after a fork**
  - Scope: in `src/sim/route.ts`, a direct turn up to 120° is allowed after the taxiway has forked
    (`sidedWays`; 90° today). Clears #23–27, 32–34, 40, 49, 50, 56 and T7 VA's long trips (#63).
  - Depends on: 1.2
  - Acceptance: starts from a failing test in `route-kjfk.test.ts`. Those entries work and leave the
    verdicts file. Every bot route in the 31s and 4s is identical before and after (the P.6 check in
    `playtest-junctions.md`), or each change is listed and approved by Q.
  - Context: tried in memory, it also makes 3 turns from SA to B ask which way, until 1.5. They need a
    verdict of their own in between, or do 1.5 straight after.

- [ ] **1.4 — Name the HB, C5 and C6 links**
  - Scope: in `KJFK.overrides.json`, the unnamed edges that carry these taxiways straight on take their
    names: HB from A to B (`w403521117-n4057398094-n4057398092`), C5 to B
    (`w1380633255-n12782406400-n45299585`), C6 toward W (`w448170248-n4452051911-n46558969`). Reasons in
    `KJFK-notes.md`. Clears #2, 4, 9, 11, 15, 22, 29, 55, 57, 58.
  - Depends on: 1.2
  - Acceptance: `A HB B`, `B HB`, `V C5 B` and `W C6` work; those entries leave the verdicts file;
    `npm run validate-airport -- KJFK` gives 0 errors and 0 warnings; bot routes as in 1.3; the 31s soak
    is 10 of 10.
  - Context: plain `via A B` at HB is then refused, as elsewhere between A and B (Q accepted this). The
    W/C6 test in `route-audit.test.ts` changes, and BACKLOG's "north side of 31R" entry is answered.

- [ ] **1.5 — A taxiway that splits on its way to the place named**
  - Scope: in `route.ts`, when a taxiway splits and both halves reach the same limit (`via B U hs A`,
    `via A SA hs B`), the pilot takes the shorter instead of asking. Clears #7, 8, 16–19, 46–48, 51–54.
  - Depends on: 1.3 (#48 needs both)
  - Acceptance: starts from a failing test. Those entries leave the verdicts file. The pilot still asks
    where the two ways really differ: a test for one that does. Bot routes as in 1.3.
  - Context: 1.3 landed with a narrower rule than its scope says (STATUS, Deviations), so #48 may not clear
    here. Only `via SA B hs R` still asks, because the branch SA now takes joins B past R. If no rule for
    splits settles it, take it back to Q.

- [ ] **1.6 — Look past an earlier fillet**
  - Scope: in `route.ts`, a rule that reaches the junction when an earlier fillet or side branch leads
    nowhere useful, past today's 60 m look-ahead. Clears #5, 6, 13, 14, 20, 21, 28, 30, 60–62.
  - Depends on: 1.2
  - Acceptance: those entries leave the verdicts file, trips to T1's NA still work, and bot routes as in
    1.3. If no rule does all that, stop and take the 11 back to Q.
  - Context: simply looking 100 m ahead broke 4 trips to NA and changed 139. `route-kjfk.test.ts` pins B
    to G's refusal at 76 m (2.13); that expectation changes here.

### Phase 2: Groundwork

- [ ] **2.1 — The map sheet: exits and lines for all six**
  - Scope: one rendered sheet proposing arrival exits and their order for 22L, 22R, 13L and 4L (from
    the candidates above and `rollout-occupancy`), and departure lines with their ways out for 22R, 13R
    and 31L from the 4L intersection. Q corrects it. Record the result in `KJFK-notes.md`. No airport
    data changes.
  - Depends on: none
  - Acceptance: Q's approval is recorded per runway, with node, edge and hold ids, so 3.1–3.6 need no
    more map decisions. Each exit lists its A320 and B77W time from threshold to clear.
  - Context: `rollout-occupancy` covers only exits in a configuration, so propose them in a scratch
    copy of the overrides.

- [ ] **2.2 — A 31L takeoff past the crossing doesn't block 4L/22R**
  - Scope: in `tower.ts`, two movements conflict when their actual paths conflict, not because their
    runways cross somewhere. `dependent()` (line 1337) compares whole runways, and lines 605 and 881
    pass the whole runway's areas. Takeoffs that start before the crossing must behave as now.
  - Depends on: none
  - Acceptance: tests, failing first. A 31L departure starting past the crossing lines up and rolls
    with a 4L arrival on short final; one from Z's line still waits. The 31s soak and 4s smoke takeoffs
    are unchanged seed for seed.

- [ ] **2.3 — Departure lines chosen per configuration**
  - Scope: an optional list of departure line ids on `RunwayUse` (`types.ts`), like `arrivalExits`;
    omitted means every line of that end. The loader, validator, router (`route.ts:1002`, `1303`),
    tower and bot honour it.
  - Depends on: none
  - Acceptance: on the TEST airport, `taxi 27 via …` reaches only a listed line, and the refusal for an
    unlisted one names the runway's lines in use. The validator rejects an unknown id or one for
    another end. KJFK routes are unchanged.
  - Context: without this, adding the 4L-intersection line would change `taxi 31L` in the 31s and 4s.
  - Also (Q, 2026-12-17, from 2.1): where several lines touch a junction, one on the last taxiway named comes first.
    Today the router takes the first in the file (`tryWayIn`), named or not, so with 22R's approved lines
    `taxi 22R via … DB C E` stops at FB instead of E. Test it, failing first. Every KJFK route stays the same.

### Phase 3: The configurations

_Each task adds its approved data from 2.1, a peak traffic level sized in the sim (marked [Unverified],
as the 4s' was), whatever the bot needs (`HEADWAY_S`, `MAX_UNACCEPTED`, flows) and smoke files for seeds
1–3. Each passes these **common checks**: the airport validates with 0 errors and 0 warnings; a session
test lands and departs an aircraft on every runway in use; the audit's trips for that configuration have
no unaccepted failure; its smoke is 3 of 3; ATIS names its runways with a wind that suits them._

- [ ] **3.1 — `22L-22R`: land 22L, depart 22R**
  - Scope: 22L's exits and 22R's departure lines, plus the common work.
  - Depends on: 2.1
  - Acceptance: the common checks, and a test that a 22L arrival stops short of 4L/22R and crosses only
    once approved.
  - Context: 22L's exits all come off on the side facing 4L/22R, so every arrival crosses the departure
    runway.

- [ ] **3.2 — `22s`: land 22L and 22R, depart 22R and 31L**
  - Scope: 22R's arrival exits and the 31L line from the 4L intersection, used only here and in 3.6.
    Whether 22R's arrivals get priority over its departures is settled by sizing both ways.
  - Depends on: 2.2, 2.3, 3.1
  - Acceptance: the common checks, and a test that `taxi 31L` here ends at the intersection line while
    in the 31s it still ends where it does today.
  - Also (from 2.3): with no `departureLines`, a configuration uses every line of the end. So when K, KD and KE go in,
    give the 31s and 4s a list of their own 31L lines (`line31L`, `line31L-JA`, `line31L-JB`, `line31L-Z`).

- [ ] **3.3 — `13s`: land 13L, depart 13R**
  - Scope: 13L's exits and 13R's departure lines. The approach holds beyond the 31R end must bind only
    when 31R itself lands; today any landing on that runway binds them (`withApproachHolds`,
    `graph.ts:59`).
  - Depends on: 2.1
  - Acceptance: the common checks, and a test that those three holds don't bind here but still do in
    the 31s.
  - Also (from 3.1): one departing runway caps takeoffs at about 20 an hour, because metering lets 5 out
    per departing end (`METER_PER_END`). And arrivals are capped by departures: about three in four turn
    round, so a peak needs departures above roughly 0.76 × arrivals or the game won't start. Size within
    that, or settle a per-configuration metering limit with Q first (3.1 measured 8 out: KJFK-notes.md).

- [ ] **3.4 — `13L-22L`: land 13L and 22L, depart 13R**
  - Scope: combines 3.1's and 3.3's data; new traffic sizing and bot limits for two arrival streams.
  - Depends on: 3.1, 3.3
  - Acceptance: the common checks. The sized peak is recorded against Q's figure of about 60 arrivals
    an hour, with the reason for any gap.
  - Also (from 3.1): 60 arrivals an hour would send about 45 departures back out through one runway,
    where metering allows about 20 (see 3.3). Settle with Q before sizing.

- [ ] **3.5 — `4s-4L`: land 4R and 4L, depart 4L**
  - Scope: 4L's arrival exits, with 4L taking landings and takeoffs. Arrival priority is settled by
    sizing both ways.
  - Depends on: 2.1
  - Acceptance: the common checks, and the existing `4s` smoke unchanged seed for seed.
  - Also (from 3.1): 4L is the one departing runway here, so the limits under 3.3 apply.

- [ ] **3.6 — `4s-31L`: land 4R and 4L, depart 4L and 31L**
  - Scope: 3.5 plus 3.2's intersection line.
  - Depends on: 3.2, 3.5
  - Acceptance: the common checks, and a test that a 31L departure rolls while a 4L arrival is on short
    final.

- [ ] **3.7 — Eight choices on the setup screen**
  - Scope: `src/web/game/setup.ts`: group the choices by wind direction, each saying what lands and
    departs. `31s` stays the default.
  - Depends on: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6
  - Acceptance: `setup.test.ts` covers all eight in order with their traffic; in the browser at
    1280×800, every choice and the start button are reachable and `?config=` opens each one.

### Phase 4: Acceptance

- [ ] **4.1 — The full soak, all eight**
  - Scope: 10 seeds × 180 min at each configuration's peak, through `soak-sweep --config`. Sort every
    failure into fix, accept or log, with Q. Settle what the routine smoke run covers from here on.
  - Depends on: 1.3, 1.4, 1.5, 1.6, 3.1, 3.2, 3.3, 3.4, 3.5, 3.6
  - Acceptance: a table in STATUS by configuration (seeds passed, takeoffs, landings, collisions,
    gridlocks, zaps). No failure is left unsorted, and `31s` is 10 of 10.
  - Context: about 20 minutes per configuration going by the 31s' soak, so roughly 2 h 40 min of
    machine time. The 4s has one known collision (seed 5, Phase 3's 3A.23).
  - Idea (Q, 2026-12-16): run the soak's seeds in Fly.io containers. Decide when this task is planned; until
    then one 31s soak per task runs in the background on the laptop (15–16 min on 2026-12-16, an 8-core M3).
    The seeds are independent, so with a dedicated core each, a pass should take about as long as its slowest
    seed: alone on the laptop, seed 8 takes 218 s and seed 6 takes 168 s, against 484 and 285 s in a soak on
    four workers. Four workers are no faster than the default seven (950 s, 901 s). Not measured on a Fly CPU. Use dedicated CPUs: the voice server's shared size is throttled under
    steady load. It costs money, so it needs Q's go-ahead.

- [ ] **4.1a — Two pilots stop for each other and neither goes** (added 2026-12-19, Q, from 4.1's soak)
  - Why: at a junction, two stopped aircraft in each other's way start and stop every 0.2 s for as long as they're left.
    14 in 28 soak runs, 13 at K/B/J (22s, 4s-4L, 4s-31L), one in the default 31s (P/MD, seed 3). It caused zaps A1-A15. Neither the
    gridlock rule nor the soak reports it. `investigations/runway-configs-soak.md`, finding 3.
  - Scope: in `src/sim/traffic.ts`, once one of the two is let go first it keeps going (`goesFirst`, `inBox`: the one that
    starts stops counting as `waiting`, so the other is put first again). That cause is read from the code, so test it first. The soak
    or the harness reports a stand-off if one happens again.
  - Depends on: 4.1
  - Acceptance: starts from the two-aircraft B/J scene in the investigation file as a failing test; both get through without
    touching. The existing converging, K/B/J and B/Q tests still pass. The 31s soak 10 of 10; the 22s, 4s-4L and 4s-31L swept again,
    with no stand-off and no new kind of collision, and takeoffs and zaps beside 4.1's table.
  - Context: pilots' behaviour changes everywhere, so every takeoff baseline may move. Read the header of `traffic.ts` first, and
    `investigations/best-fit-gridlock.md`: the "waiter goes first" rule is there for a reason (C3 seed 2, 3A.10). Findings 1 and 2, the
    collisions, are a different cause and stay out of scope (Q).

- [ ] **4.2 — Q plays them**
  - Scope: Q plays each new configuration. Notes go to an investigation file, and fixes become new
    tasks.
  - Depends on: 3.7, 4.1, 4.1a
  - Acceptance: Q's verdict on each of the six is recorded in STATUS.

## Parallelizable Tracks

- 1.1, 2.1, 2.2 and 2.3 depend on nothing. 2.2 and 1.3 touch different files; 1.3, 1.5 and 1.6 all edit
  `route.ts`.
- After 2.1, tasks 3.1, 3.3 and 3.5 are independent, but all edit `KJFK.overrides.json` and the bot's
  tables, so expect merge conflicts.
- Preferably do 1.3 to 1.6 before Phase 3. The new configurations use parts of the airport no soak has
  tried.
- The 22s come first because 3.2 and 3.4 reuse their data. 3.3 or 3.5 can go first if Q would rather
  play the 13s or 4s sooner.
