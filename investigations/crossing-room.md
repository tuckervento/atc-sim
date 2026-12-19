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

- **The cause, both seeds (crossings task 2, 2026-12-18; probe replaying the soak's run, the same zaps, to each
  approval): theory 3, not theory 1.** At the approval the blocker was already there, beside the room, not on it:
  - seed 1, t57679: EIN953 on K4, 8.3 m from K/K4 (n4057398142), inside its 30.1 m half-span. `roomBeyond` looked only
    at bodies on the route's own edges (K south of 31L) and parked on its nodes, and approved. See-and-avoid from the
    hold would stop AIC5335 at s 815.1, behind EIN953, against 938.6 to be clear of 13R/31L. Nobody entered the room
    after the approval; AIC5335 stopped at exactly s 815.1.
  - seed 2, t19332: AAL6621 on K4, 19.9 m from K/K4 (outside its 17.9 m half-span, so a footprint or junction-box stop,
    not the occupied-node rule). See-and-avoid from the hold: s 3377.8 behind AAL6621, against 3466.6. ANA3862 stopped
    there.
  - Theory 2 holds no surprise: a stopped follower keeps SPACING_M (traffic.ts's in-line rule), the room's own figure.
- **The fix (crossings task 2):** tower's room check is see-and-avoid itself, run for the crosser set at its hold line;
  the room is kept until the crosser is clear (crossing-room.ts, traffic.ts); a crossing held for room doesn't take a
  turn from departures. Rerun at the soak's settings (`soak-sweep --loads 1 --seeds 1-2 --config 4s-31L --minutes 120
  --releases 0.4 --traffic-manager peak`): seed 1, 55 takeoffs (47 before), zaps only JBU1116 and DAL1278 at 49–50
  min, the same ticks as before (a ground queue, not at K); seed 2, 55 takeoffs (53 before), no zaps (3 before).

## The smoke after the fix (crossings task 2, 2026-12-18): 8 of 9, three new failures

The smoke at the soak's settings, against task 1's run (9 of 9). Each probed by replaying the run (throwaway scripts,
the same zaps).

- **Where each run first differs from HEAD (81172eb), stepping both side by side and comparing `stateHash`:** a
  crossing decision, about 12.5 min in. 4s-4L seed 2, t7559, and seed 3, t7568: a 4L departure lines up on the tree
  where HEAD waited (the turn-taking change: a crossing held for room no longer takes a turn). 4s seed 3, t7474: an
  aircraft stopped behind WJA6044's crossing. Everything below happens long after, in traffic that has moved.
- **Stops behind a crosser are rare:** 32 and 36 aircraft-seconds in 4s-4L seeds 2 and 3 (97 and 120 min). The rooms
  don't pile traffic up.
1. **4s-4L seed 2, collision at t58275 (97 min), origin player.** ANA2888 (B77W) came down J from B/J and turned
   south onto K at J/K (n1743802426), its body trailing back up J. WJA6295 (B738) on A at 10.6 m/s, by A/K
   (n1743802427, 116.5 m up K), saw it only at t58250 and hit it braking from 9.1 m/s. No room or approval anywhere
   in its last 5.5 s, so main's see-and-avoid. This is the K/J/A triangle: traffic.ts's unhandled "lanes within a
   wingspan, no shared junction" (3A.20 notes K/B/J's tails swinging over the next taxiway).
2. **4s seed 3, ICE688 zapped at 58 min.** A head-on at F across 4L. ICE688 was cleared to 31L via W A F Z at t26929;
   JBU362, off 4R, was cleared to T5 via FA F B at t27337, crossing 4L on F the other way. The bot's shared-lane
   check (bot.ts `opposed`) counts the other way only within `MEET_FACTOR × distance + MEET_MARGIN_M`. ICE688 was far
   off then, and both were later held at the crossing, which the check's own note names as its limit. JBU362 crossed
   first (t28887) and stopped nose to nose with ICE688 on F's south side. Tower then held ICE688 "no room", correctly:
   see-and-avoid from its hold stops it 11 m on, behind JBU362. On HEAD the old check, looking only past the runway,
   would have approved it into the same nose-to-nose stop.
3. **4s-4L seed 3, JBU3285 and WJA1662 zapped as a gridlock at 23 min.** A head-on on K between J/K and B/K
   (`w1355659410-n1743802426-n1743722042`, 51 m): JBU3285 from A south down K, WJA1662 from B north up K. The same
   shared-lane check didn't hold either.

## The soak's new zaps (crossings task 2, 2026-12-18)

After the bot's two fixes (Q's (a), widened to `crossingEdges`, and (b), a re-route's first edge), the soak's 10 seeds
ran clean with 12 zaps (HEAD 81172eb: 9) and 993 takeoffs (998), and the 4s smoke had two zaps HEAD didn't. Each was
replayed tick for tick (run.ts's loop with zaps; the same zap ticks as the runs) and compared with HEAD's own replay.
For each, whose, and whether a crossing room or the turn-taking was in it:

1. **31s seed 2, SWR8403 (140.2 min, clear-of-runway to gate): T1 short of gates.** `gatesFor` empty for T1 at
   t66000, t72000, t80000 and t84000, waiting at QUEBEC. It had a gate at t53745 and lost it while tower held it 4.7
   min at 31L/K for landing and departing traffic (no room hold). Seed 2's THY7916 (142.9 min) isn't new: HEAD zaps it
   at the same tick, also short of a T1 gate, at ZULU. No room or turn-taking. BACKLOG.
2. **31s seed 5, JAL5514 (178.6 min, unmoved): at a closed ramp entrance.** Ramp closed T8's NB (`ramp-entrance-
   closed`, others TA) 16 ticks before it arrived; T8 had 5 to 7 gates free, all by TA. The bot re-routes only while
   REROUTE_MIN_M is left, and from the entrance `findRoute` finds no way to any T8 entrance. The bot's. BACKLOG.
3. **31s seed 9, ANA5762 (145.9 min, clear-of-runway to gate): the ZULU pad's trap.** Sent to ZULU for want of a T7
   gate. When gates freed (t62000, t80000, t87000) every way out went back along Z against departures standing there
   (distance 0: the old meeting distance holds them too, not only (a)). HEAD's THY7916 is the same. BACKLOG.
4. **4s seed 1, EIN3547 (94.2 min, unmoved): caused by (a).** Off 4R onto F with T7 gates free, it was held by (a)
   for CPA9068, a T7 departure 2,086 m off on its way to cross 4L south on F (the old distance: 958 m). A replay with
   only EIN3547 exempt from (a) is the same until t50520, then clears it at once (T7 via F B); it crosses 4L at t51360,
   before CPA9068 reaches the hold line (t52815). That run: no zaps, 53 takeoffs (51). CPA9068 was held only for
   departing traffic, never for room: no deadlock with tower. After CPA9068 passed (t54476) EIN3547 still waited
   3.4 min, likely A1 'busy' (not checked). Fixed: (a) now adds CROSSING_HOLD_S (110 s, the 4s' held-crossing p90)
   at TAXI_MPS to the meeting distance instead of counting any distance (Q, 2026-12-18: "narrow rule (a)").
5. **4s seed 2, JBU2888 (73.4 min, same blocker): the 4L line crawling.** In line on K behind EIN5647, behind
   ETD129, which stood 6 min behind ICE8893 at the line's front. HEAD's BAW5322 in the same run is the same kind.
   No room: aircraft stopped for a crosser or its room 80 s in the whole run (HEAD 174). The turn-taking helped 4L:
   `runway-occupied` holds 847 s fewer, `crossing-waiting` 268 s fewer than HEAD. BACKLOG.
6. **31s seed 9's 91 takeoffs (HEAD 106): not explained.** Level to 40 min (23 each), then about 1.3 fewer per 10 min
   from 50 to 150. The loss is at the gates: 101 pushbacks (116), metering gate holds 1,518 min (556), 18 missed
   release windows (10). Not crossings: crossing holds 716 s (HEAD 1,153), stops for a room or crosser 69 s (75),
   `crossing-waiting` 133 s (214). Not (a): with it off for everyone the run is identical to the number. Not tested:
   (b), and tower's changes. The change goes both ways across seeds (seed 2: 103 against 96).

How the probes worked: as "The smoke after the fix" says, plus a tally each second of every tower departure's
`hold` and every crossing request's reason, and event counts; a check at chosen ticks of `gatesFor` and of each
entrance's route against a copy of the bot's `usesBy`/`opposed` (which edge, whose use, its distance, and whether the
old distance alone would count it); and experiments in a copy of the tree with (a) exempt for one callsign or all.

## Crossings task 3's smoke and soak (2026-12-18): unused runways are ground's

Each run was replayed with run.ts's loop and zaps (a copy with a per-tick hook, outside the project), and HEAD a76d4b2
was run in a scratch worktree for the baseline.

- **Soak, 10 seeds:** no sim faults. 1,002 takeoffs (HEAD 993): 111/106, 103/103, 91/94, 103/99, 103/103, 92/92,
  98/103, 95/87, 91/91, 115/115. Seed 9: 91 (the BACKLOG watch: 91, was 106). Tower's crossings: 31L only (HEAD:
  31L, and 4L 99–121 a seed with waits of 3–32 s). 17 zaps (HEAD 12). The 12 are HEAD's: the same aircraft, at the same
  minute, except seed 7's ANA1082 (179.4 at HEAD, 178.0 here). The 5 new ones, read:
  - Seed 8, FIN2547 (104.5, same blocker): in the 31L line at Z behind VIR4170 for 10 min. The line moved about one
    aircraft every 3 min. Seed 8 took off more from 31L than HEAD (46 against 44). The line crawling, as task 2's item 5.
  - Seed 8, EIN8225 (141.0, clear-of-runway to gate): no T7 gate, sent to pad ZULU (arrived 98.12), still there at
    60 min from clear. The ZULU pad's trap, as task 2's item 3 (BACKLOG).
  - Seed 3, EIN8310 (151.4, unmoved): at T7's ramp entrance from 141.43, no gate. ICE6852 (150.9, same blocker):
    behind it there from 141.5. T7 short of gates.
  - Seed 3, AAL1985 (154.0, same blocker): in the 31R line at YA. Its front, ANA9613, waited for its handoff (a
    release window) from 137 to 143, then the line crawled. Whether ANA9613 was re-timed wasn't checked.
  - None has a crossing, a room or tower's turn-taking in it. Each seed first differs from HEAD at a direct `cross` of
    a runway not in use (4L in the 31s), and these come after.
- **Smoke:** 9 of 9; no zaps HEAD doesn't have (31s seed 3's and 4s seed 2's three each are HEAD's). First
  differences: 31s seed 3 at t2915 (`JBU3772 cross 4L` with no request); 4s seed 1 at t32135 (`JBU5983 cross 13L`).
  4s-4L seed 3: 31 takeoffs against 39, from the bot gap logged in BACKLOG ("a departure re-timed near its line's
  front waits there and holds the line"): JBU3772 and AMX9939, each about 10 min at the front of 4L's one line.

## Crossings task 4's smoke, soak and sweep (2026-12-18): a crossing asked for several at once

Single requests take the same path through tower as before (one crosser: no mates to set aside, its group itself), so
a run first differs from task 3's where the bot first asks for two or more together. Replayed with run.ts's sim and
bot (no harness zaps, so exact only until a run's first zap), outside the project.

- **Group requests by the bot, 120 min:** 31s seeds 1–3 none; 4s seed 1: 4, first at t29147 (48.6 min, `ANA9393
  JBU6634`); seed 2: 3, first at t16175 (27.0, `JBU9218 ICE5485`); seed 3: 6, first at t26316 (43.9, `ICE3934
  WJA5070`).
- **Smoke:** 9 of 9, no sim faults. Takeoffs (task 3's): 31s 69, 61, 61 (the same); 4s 55, 55, 56 (52, 53, 56);
  4s-4L 37, 32, 31 (the same). 4s seed 2's zaps: ANA1427 (40.0, HEAD's, BACKLOG: T7's VA closed) and JBU8567 (54.5,
  new; task 3's ASA2399 and JBU2888 are gone). JBU8567 came off 4R at FA at 44.5 min. Every T5 route starts north on
  F, and the bot held it as opposed by departures south on F to the 4L crossing, one after another (JBU6134 at 46 min,
  CPA1752 at 50, CPA1752 and EIN5647 at 54). Replayed with ANA1427 zapped at 40.0, as in the run: the same. Each
  crossing in that chain was asked for alone. BACKLOG: "an arrival with a gate but every route to it opposed".
- **Soak, 10 seeds 180 min:** no sim faults, 20 of 20. 1,002 takeoffs and 17 zaps, both the same as task 3's seed for
  seed (seed 9: 91). Not checked: whether any 31s soak seed asked for a group after 120 min, or in seeds 4–10.
- **4s-31L sweep, seeds 1 and 2** (PLAN's Gotchas command): 54 and 55 takeoffs (task 2's 55, 55), 0 zaps each (task
  2's seed 1 had 2, a K queue behind arrivals). No K4-line front zapped.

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
