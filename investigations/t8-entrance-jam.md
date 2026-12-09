# T8 entrance jam (playtest A, 2026-12-09)

Seed 123, KJFK, busy, ~31:17 elapsed (14:31). Screenshot: `Screenshot 2026-12-09 at 8.25.15 AM.png`
(repo root). Not replayable: the voice log has no mouse routes and no sim state.

## FACTS (verified)

- **Q:** BAW9506 (B789, T8) is "waiting for a gate at T8" at entrance **NC**, but the map shows
  size-matched T8 gates highlighted. It looks stuck behind **AAL1067** (B738, T8), just inside NC.
  Both are jammed at the entrance, and Q sees only a tug getting them out. Q doesn't think
  they caused it.
- **Q:** FIN256, IBE7397 and FIN1879 are arrivals with no destination yet.
- **Code:** the map's highlighted gates are `gatesFor(sim, callsign)` (`src/web/main.ts:197`).
  `gatesFor` (`src/sim/ramp.ts:1128`) takes the union over **every** entrance serving the
  terminal, with a made-up trail: arriving fresh along the entrance's stub.
- **Code:** the gate actually given is `assignGate` (`ramp.ts:1005`). It uses **only** the
  entrance the aircraft is stopped at, with its **real** body (`trailOf`) and the edge it arrived
  along (`arrivedEdge`). Both go through the same gate test, `acceptableGates` (`ramp.ts:1029`).
- **Code:** while no gate is free, the arrival stays ground's, stopped at the entrance
  (`callArrivals`, `ramp.ts:953`). Each tick it's offered a gate again, and it isn't taken in until
  it gets one.
- **Data:** T8 has five entrances (`KJFK.overrides.json`): **NC** arrivals, **S** arrivals,
  **NB** both, **TA** and **T** departures. 39 T8 gates.

## THEORIES

1. **The highlight and assignment disagree on the entrance.** The highlighted gates are reachable
   from S or NB, not from NC. *Test:* the selected arrival's card and entrance markers come from
   `entrancesFor` and show which entrances are open. If NC is closed and S/NB open → this.
2. **AAL1067 blocks NC's way in.** AAL1067 is ramp's (taxi-in) and stopped. Its planned parked
   footprint, or its body, shuts the way in to every NC-reachable gate (`parkedBlocksWay` /
   `parkedInTheWay` in `acceptableGates`). That leaves the question of why AAL1067 is stopped.
3. **AAL1067 and BAW9506 block each other.** AAL1067 waits on something that BAW9506's body (at
   the entrance, ground's) holds, such as the lane or a swing. Neither moves: a two-aircraft
   deadlock on the ramp.
4. **BAW9506's real trail kills the way in.** It arrived along a different edge from the stub
   `gatesFor` assumes (for example, from the NB side along the lane). From its real heading,
   `wayInTrack` finds no way to any gate, even though a fresh arrival would.
5. **AAL1067 is also waiting for a gate**, at NC or just past it. It's ground's, sitting where
   BAW9506's way in runs. It's only "visually" ahead because it's a few metres inside.
6. **`keepsWaysOut` refuses every gate for a B789.** With T8 warm-started half full, any B789
   parked anywhere would shut some occupied gate's way out. But `gatesFor` runs the same test,
   so this alone can't explain a highlight. It's ruled out if gates are highlighted *for
   BAW9506*.

## Tests

| # | What | Why | Found | Means |
|---|------|-----|-------|-------|
| 1 | Q selected BAW9506 and AAL1067 in the paused tab | Theories 1, 2, 5 | NC entrance **dark** for BAW9506, **TA lit**, gates behind still free. AAL1067's card: "talking to ramp · where: at north-east of A/NC", no waiting line (ramp's, on a node, not waiting: parked) | Theory 1 holds; theory 5 ruled out; AAL1067 parked at a gate by NC |
| 2 | Scratch probe (`scratchpad/t8-probe.ts`): empty KJFK, B738 parked at each T8 gate named "north-east of A/NC", B789 T8 arrival; `entrancesFor` | Does a B738 parked there shut NC for a B789? | Empty: TA 11 · NB 3 · **NC 9** · S 1 · T 1. B738 at **31C (g974788094): NC 0**, TA 11. At 31A: NC 1. At 31B: NC 8. At 33: NC 9 | A B738 at 31C alone shuts NC to a B789 entirely |
| 3 | Voice log timeline (`voice-logs/session-2026-12-09T12-55-28.940Z.jsonl`) | Was BAW9506 already cleared to NC when AAL1067 got its gate? | 13:15:23 AAL1067 at NC (ground's, waiting). **13:22:08 BAW9506 cleared `taxi ramp via WW B L:NC`.** 13:23:14 AAL1067 → ramp (gate picked). 13:23:46 BAW9506 → ramp | Yes: ramp picked AAL1067's gate after BAW9506 was cleared to NC |

## ROOT CAUSE (code read + tests 1–3)

- **Immediate:** ramp gave AAL1067 gate 31C (or 31A). Parked there, a B738 shuts NC's way in to
  every gate a B789 fits. BAW9506 was already cleared to NC, so it reached a dead entrance. Ground
  aircraft can't turn around, so only a tug gets it out.
- **Systemic:** `acceptableGates` (`ramp.ts:1029`) protects only the ramp's own `taxi-in` arrivals'
  ways in (`parkedBlocksWay` loop) and occupied gates' ways out (`keepsWaysOut`). An arrival ground
  has **cleared to an entrance, or that is waiting at one**, isn't in `ramp.aircraft`, so a gate
  that shuts its way in is still handed out. `pickGate` picks at random among acceptable gates, so
  31C was a coin flip.
- **Why it was breakable:** "the ways in stay open" is enforced only for aircraft ramp already owns.
  The player's view (`entrancesFor`) is correct when the route is drawn and goes stale with no
  signal. Per Q's rule, a hazard the player couldn't see coming is the sim's, not the player's.

## OUTCOME

Fixed in **3A.11** (2026-12-09): gate choice prefers gates that keep cleared arrivals' entrances
open (`keepsEntrancesOpen`), and ramp says so when one closes (`ramp-entrance-closed`). The staged
jam (`ramp.test.ts`) was red on seeds 2, 4, 5, 8, 9 and 13 (31C), and is green after the fix.
Evidence in STATUS.md, 3A.11.
