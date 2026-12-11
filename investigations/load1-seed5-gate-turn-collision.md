# Load-1 seed 5's collision: a 777's tail, turning in to its gate (tick 86112, 143.5 min)

**Fixed 2026-12-10 (P1, Q), and the fix corrected 2026-12-11: see the last two sections.**

_2026-12-10. HEAD 26adc89, before the fix. Reproduce there with
`npm run soak-sweep -- --loads 1 --seeds 5`. It's there before 3B.4 too (d5cc647), identically. The
trace, replay and survey scripts are scratch, not committed._

## FACTS (verified)

F1. **The parties.**
- **QTR3890** (B77W, 73.9 m): an arrival, ramp's, taxiing in through S to T8 gate 32F
  (`g1011515879`) at 5.1 m/s.
- **QTR968** (A359, span 64.8 m): an arrival, ground's, northbound on A
  (`w5847003-n45366528-n4057425340`) at 10.7 m/s, with no reason to slow.
- QTR968's wing met QTR3890's tailplane, at (−923, 656). Origin: mixed.

F2. **The place.**
- 32F's lead-in runs 64 m south beside A, then curls left about 160° on a 15 m radius.
- On the straight, QTR3890's wing reaches x = −908. On the curl its tail swings west to x = −927.
- A's centreline there is x = −949.5, so an A359 or B77W on it reaches x = −917. **They overlap by
  up to 10 m**, over about 20 m of QTR3890's nose travel (4 s).

F3. **Ramp had reserved the turn.** Its reservation holds about 42 m ahead of the nose. By tick 86050
  it held to s = 292, the whole swing. It grants ground clear of an outsider's **present** footprint
  (`reservations.ts`, rule 1), and QTR968's wasn't there yet.

F4. **QTR968 couldn't know.** A ramp reservation isn't anything see-and-avoid looks at; it sees
  bodies where they are now.
- It first stopped for QTR3890 at tick 86084, 52 m ahead, 2.8 s before impact, and braked at
  `MAX_DECEL` throughout.
- The contact came toward it as the tail swung (from 52 m ahead to 2 m ahead in 16 ticks). At rest
  it would have stopped in 38 m.

F5. **A push is already covered.** See-and-avoid counts an aircraft pushing back, or under tow, as
  the ground it has still to sweep (`traffic.ts` `pushBodyOf`, F2 of 1.14). An aircraft turning in
  isn't. The header's "a body ahead never moves back" is wrong for its tail.

F6. **The replay.** From the world saved at tick 85900, with no bot:
- unchanged: the same collision at tick 86112 (so the bot's re-route at 86100 played no part);
- with `pushBodyOf` extended to a taxi-in, as the ground it holds ahead: QTR968 sees it at tick
  86018 (6.7 s earlier), slows, and passes; QTR3890 parks. No collision by tick 86800.

F7. **The sim overstates the swing.** `bodyAxisOf` puts the main gear on the nose's path, 0.48 of the
  length back. A real gear trails the nose and cuts the corner. Modelled that way, QTR3890's tail
  reaches x = −915 and misses the A359's wing by about 2 m.

F8. **It isn't one gate.** Turning in at KJFK, clear of a widebody on A or B and then swinging into it,
  over 1,740 stand, type and way-in combinations:
- as the sim models it: **9 gates** (T4 B46A, B46, B48; T5 514; T7 5, 6, 7; T8 31D, 32F);
- with a trailing gear: **2 gates** (T7 5; T8 32F for an A388 only).
- An upper bound: the ways in are every lane back from the stand, not only those the ramp uses.
- Only A and B were checked.

## THEORIES

T1. **Root: a turning-in aircraft's sweep isn't seen by ground's traffic.** Confirmed by F4, F5, F6.

T2. **Contributing: the sim's tail swings too far** (F7). It turns a near miss at 32F into a hit. Not
  the root: T7 5 swings into A/B with a trailing gear too.

T3. **Contributing: ramp grants against present positions** (F3). The same gap from the other side.

T4. **Ruled out: the bot.** The replay has none (F6). QTR968 was cleared along A, legally.

T5. **Ruled out: 3B.4.** The same collision at d5cc647.

T6. **Not shown: a 777 doesn't belong at 32F.** The sim has no gate size limits. I first argued this
  from the nosewheel angle the lead-in needs (116°), but the measure is worthless: it flags most
  stands, A321s included.

T7. **Related: `1.14-seed1-ua-collision.md`.** The same shape: the footprint rule plans against where
  a body is, and the contact came toward the one stopping.

## PROPOSED (P1 done; P2 in BACKLOG)

P1. **Extend the pushback rule to taxi-ins** (T1): about 10 lines in `traffic.ts`, plus this case as a
  test. It's what a pilot can see: a 777 turning in to a gate.
- Tested on this one case only. Risks, for the soak to show:
  - more waiting on A and B beside the gates;
  - a lock, where ground's aircraft stops for what ramp holds while ramp waits for that aircraft.
- It needs the passer to have room to stop. If ramp reserves the turn with one too close, it can
  still touch (T3). The fuller fix would also make ramp wait for a passer that can't stop.

P2. **A trailing main gear** (T2): truer tails at every turn, 9 gates → 2. But it changes every
  footprint in a turn, the map's drawing, and every soak result. A task of its own.

P3. **Leave it.** 3B.7 can't pass at load 1.0 with seed 5 as it is.

## The fix (P1)

- `traffic.ts` `turnInBodyOf` counts an aircraft ramp is taxiing in as the ground it **holds**
  (`reservations.ts` `heldGround`), not a sweep computed afresh as in the replay's prototype.
- Load 1 then runs 10 of 10 seeds for 180 min. Seed 3's gridlock (AFR5231 and JBU4257, tick 46751)
  went too, and was the same thing: JBU4257 now holds off while AFR5231 turns in and parks.
- STATUS, Deviations, "The load-1 collision" has the sweeps.

## The standoff the fix caused (2026-12-11)

- **Found** in an opt-in sweep (0.75, `--releases 0.3 --traffic-manager busy --ground-stops on`), seed
  10, tick 102269. CPA365 (B77W) was turning in to T8 32F (`g1011515879`); CPA6859 (A359), northbound
  on A, had stopped for it. Each waited for the other.
- **Why:** the fix counted only the ground ramp had granted **so far**, which is the first risk P1
  names. An aircraft that held off just that could stop inside the next part; ramp then wouldn't
  grant that part, since it was occupied.
- **Not hard mode's doing.** Nothing in it needs a ground stop.
- **The fix** (`traffic.ts` `turnInBodiesOf`): a turn-in counts as all the ground it has still to
  sweep to where it parks, as a pushback does. What ramp has granted counts by itself too: one
  already inside the turn when it starts isn't stopped for it, and drives on out, but not into the
  part the turning aircraft may enter.
- **Measured** by a scan of 244 passes of that gate (4 speeds and distances, every 0.8 s): standoffs
  10 → 0, contacts 0 → 0. A coarser scan is the test (`traffic.test.ts`). Seed 10 now runs 180 min with
  no gridlock.
- **Not covered:** P1's other risk stands. Ramp can still grant the turn with a passer too close to stop.
