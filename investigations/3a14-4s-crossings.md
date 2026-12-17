# 3A.14: unauthorized crossings of 31L in the 4s

Status: fixed in 3A.14 (Q, 2026-12-12); checks below.

## FACTS (verified)

- **The sizing sweep** (4s, peak 40/41 × load, seeds 1–3, 120 min, releases 0.4, traffic manager peak):
  3 of 15 runs end on an unauthorized crossing of 13R/31L by a bot departure bound for 4L:
  EIN4096 (load 0.6 s3, t54213), ANA2901 (0.9 s1, t44391), ANA2239 (1.0 s2, t21258). Sorted "bot".
- **ANA2239 traced** (load 1.0 seed 2; reproduces at t21258). From T5 (VA) to 4L its route crosses
  13L/31R (inactive in the 4s) at h9328929520, then 13R/31L at K's hold h45352539.
  - t15689 holding short of 13L/31R, request; held "departing traffic" (13L) until t16746.
  - t16746 approved; t16747 **entered-runway 13L/31R**.
  - t17346, 600 ticks after the approval: **crossing-cancelled 13L, "not used"**, though it had entered.
  - The bot holds position where it is and asks again (bot.ts: "an approval tower cancels before the
    aircraft is on the runway: it holds position and asks again"). Tower approves the route's *next*
    crossing, K's hold on 13R/31L, still far ahead (t17376).
  - That approval is cancelled "not used" 600 ticks later (t17976), and the cycle repeats: t18006/18606,
    t18636/19236, (held for departing traffic t19266–t20003), t20003/20603, t20633/21233.
  - t21233: cancelled with ANA2239 about 20 m from the hold line at 8.3 m/s; the bot's hold-position
    can't stop it; t21258 entered-runway 13R/31L at 5.3 m/s: unauthorized crossing.
  - Its `crossings` list grows one duplicate 13R/31L entry per re-approval (4–5 by the end).

## THEORIES (unverified)

1. **Tower cancels an approval by time alone** (60 s, "not used"): even after the aircraft entered
   (13L at t17346), and even when it can no longer stop short (13R/31L at t21233). A tower-caused
   unauthorized crossing; likely latent on main, where crossings are near the request.
2. **Tower approves a request made away from any hold** for the next crossing on the route, however
   far; with a 60 s timeout a far approval always lapses.
3. The 31s rarely chain like this: their crossings are one per route or 7 m apart (31R's U2/U3).
4. The 4s add a crossing of 13L/31R, inactive but held for 4L departures rolling through its area.
5. Duplicate entries in `crossings` after re-approvals: a separate defect, possibly a stale clearance.

## The fix (Q: in 3A.14)

- **Past its hold line, an approval is never cancelled** (tower.ts `trackApprovals`): it stays while
  the aircraft's route still runs into the runway's area (`runwayAreaAhead`: a crossing under way,
  which tower protects), and is used, dropped silently, once nothing ahead does.
  - A second version dropped it as soon as the nose passed the line: tower-safety's 31s acceptance
    then failed (seed 1: tower lined JBU2 up on 31L while DAL1, past KE's hold line, was still
    crossing). Tower relies on the approval while the crossing is under way.
  EIN2577 and ANA2239 passed 13L/31R's hold h9328929520 on the way to 4L without their bodies ever
  entering 13L/31R's area (no crossed-runway); the old rule cancelled that approval at 60 s "not used",
  and the bot's hold-and-ask-again started the cycle above.
- **Tower doesn't cancel an approval the aircraft can no longer stop short of** (`cannotStopShort`):
  moving, short of the line, inside its stopping distance at DECEL_MPS2 plus 1 s. Stopped at the line
  it's still cancelled at 60 s (the existing test). Test: "doesn't cancel an approval the aircraft can
  no longer stop short of" (TEST), red then green.
- **A first version kept a past-the-line approval alive** instead: then the hold left the route at
  line-up and tower cancelled it late, and the bot sent a hold to an aircraft already tower's (EIN2577,
  traced: approval t3141, line passed t3142, cancelled t8196 at line-up). Every 4s sweep run threw.
  I first blamed the second fix (below) and dropped it; an A-only rerun failed identically. Oops.
- **Dropped (Q): tower holding a far-off request** ("not at the hold yet" until within 30 s). Dropped on
  my wrong theory that it caused the bot's throws (it didn't: see above). Not needed for safety: with
  the two rules above a far approval that lapses is cancelled only while the aircraft can still stop.
  Could come back if far approvals lapsing (the bot's stop-and-ask) matter in play.
- Theory 5 (duplicate `crossings` entries) not looked at.

## Theory 5, answered (runway-configs 3.1, 2026-12-17)

- **Confirmed, and it caused an unauthorized crossing.** Each `cross` added a clearance (`apply.ts` `applyCross`); each
  crossing used one (`stops.ts` `useCrossing`); a new taxi kept the rest. In 22L-22R's sizing (26/20, seed 5, t67866)
  BAW9413 was told "cross 13R" three times as approvals lapsed on its way to the Kilo pad, parked there, and on its
  taxi back to 22R crossed 31L at K without stopping: a spare clearance. The bot asked nothing, since it skips an
  aircraft with crossings left (`bot.ts` `recheckParking`).
- **Fix:** the same crossing said again (same runways, same taxiway or none) replaces the first. Test in `sim.test.ts`,
  red then green. Seed 5 then ran clean, and the 31s' and 4s' smoke seeds were unchanged.
