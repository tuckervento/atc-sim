# A crossing that strands its aircraft on the runway (found in runway-configs 3.6, 2026-12-18)

Tower approves a runway crossing when there's room beyond it (`roomBeyond`, `src/sim/tower.ts:1017`). The room is
checked once, at approval, and not kept: the queue beyond can still be closing up into it. A plane that crosses then
stops with its body on the runway. If that runway is in use, its takeoffs are held (`runway-occupied`), and when the
queue beyond is waiting for one of those takeoffs, nothing moves again.

Q (2026-12-18): fix it as its own task before 3.6 goes on (STATUS, Blocked). Q's other crossing changes for that task are
at the end.

## FACTS (verified)

All in 4s-31L (land 4R and 4L, depart 4L and 31L from the K4 line, KD and KE), as in the uncommitted 3.6 work: 120 min,
releases 0.4, traffic manager peak, 36 arrivals (4R 24, 4L 12) and 30 departures, 4L interleaved. Probed with
`runSession`, zapping on, at the minute given.

- **Seed 1 (probe at 97 and 100 min).** At 97 min the K4 line holds FIN4199 (A333) at its front, then AFR2576 (B77W),
  JBU8581 (A321) and EIN953 (A333): 305.8 m nose to tail with 20 m gaps, in a line of 329.7 m. EIN953's tail is about
  24 m from K/K4 (n4057398142), at the line's back. AIC5335 (B77W, to **4L** by K south) was approved at t57679 to cross
  31L at K. It stopped at K's south hold (n45352545, edge `w1355659410-n45352540-n45352545`), blocked by EIN953, with its
  body on 31L. FIN4199, tower's, is held `runway-occupied` by AIC5335. Unmoved from t58799; zapped at t64801.
- **Seed 2 (probe at 40 min).** JBU2077 (A321) is at the K4 line's front, tower's, held `runway-occupied` by ANA3862.
  ANA3862 (B77W, to **4L**, `A1 R:A K K1`) entered the crossing at K at t19332 and stopped at K's south hold, blocked by
  AAL6621 in 4L's own line on K. CAL7757 (A359) entered the same crossing behind it at t22746. Only three planes are on
  the K4 line (about 186 m), so the K4 line isn't the block here; 4L's line is.
- **The first sweep, before the bot's overflow, seed 2 (30 min):** ASA7108, to the K4 line, held at K's north hold for
  more than 10 min with tower's correct `no room beyond the runway`. The line was full behind JBU2077, which was waiting
  for its release window (tick 23400). Zapped by the stuck bound, not stranded.
- The bot's overflow (3.6, uncommitted: K4's line, then KD, then KE, by length) leaves seed 1 the same tick for tick.
  The K4 line wasn't over-full there.

## THEORIES (unverified)

1. Room is checked at approval and nobody keeps it: traffic already cleared into that space fills it while the crosser
   waits for its gap or taxis up. The likeliest.
2. The room needed is length + `SPACING_M` (20 m), while an aircraft stopping behind another keeps a larger gap, so the
   room check is too generous even when nothing else moves.
3. In seed 1, EIN953's tail 24 m from K/K4 trips see-and-avoid for traffic passing on K (`traffic.ts`), though it isn't
   on K's edge, so the K4 line's back blocks K. The room check looks only at bodies on the crosser's own edges.
4. A 4L departure's crossing at K competes with 31L takeoffs from the K4 line, which wait for 31L to be clear; with 31L
   in use, any stop on it holds a takeoff. The 4s have the same crossing into 4L's line, with 31L in use from Z, so the
   gap is probably already on main, just rarer. Not checked in the 4s.
5. Tower could cancel an approval not yet used when the room goes (it cancels some today: bot.ts's header). Not checked
   whether it does so for room.

## For the new task (Q, 2026-12-18)

- Tower's crossing room holds until the crosser is clear (theories 1–3).
- Cross a group of planes at once.
- Ground routes across runways not in use without calling tower.
- Possibly: tower takes 4R arrivals across 4L when 4L isn't in use, and hands them to ground only once across.
- These change the PRD's crossing rules, which are [Q]-tagged in places: check `docs/prd/ground-control-v1.md` when
  planning.
