# The full soak of all eight KJFK configurations (runway-configs 4.1)

Run 2026-12-19 on the laptop, commit 0bc6d9b plus 4.1's reporting change (no sim, bot or airport data change). Verdicts: at the end.

For each configuration, 10 seeds × 180 min at its own peak, with the soak's settings:

```
npm run soak-sweep -- --config <id> --seeds 1-10 --releases 0.4 --traffic-manager peak
```

## Result

| Configuration | Seeds passed | Takeoffs | Landings | Collisions | Gridlocks | Zaps |
|---|---|---|---|---|---|---|
| 31s | 10 of 10 | 1,002 | 1,169 | 0 | 0 | 17 |
| 4s | 10 of 10 | 825 | 878 | 0 | 0 | 5 |
| 22L-22R | 10 of 10 | 554 | 764 | 0 | 0 | 4 |
| 22s | 10 of 10 | 843 | 887 | 0 | 0 | 31 |
| 13s | 10 of 10 | 611 | 940 | 0 | 0 | 2 |
| 13L-22L | 10 of 10 | 618 | 940 | 0 | 0 | 8 |
| 4s-4L | 10 of 10 | 501 | 823 | 0 | 0 | 10 |
| 4s-31L | 8 of 10 | 713 | 909 | 2 | 0 | 6 |

A seed passes with no sim fault (`simFaults`, `src/web/soak/run.ts`); zaps (stuck aircraft removed so the run can go on) don't fail it. The
31s match their last record seed for seed (1,002 takeoffs, 17 zaps). The two failed seeds ended early, at 20.4 min (4s-31L seed 5) and 88.4 min
(seed 9), so 4s-31L's totals are short. 4s seed 5's old collision (3A.23, t79433) and the 22s' seed 3 one (t68128) no longer happen:
the timings have moved since, probably with the crossings work. 3A.23 itself isn't fixed. "Gridlocks" counts those with tower's or ramp's
aircraft in them; nine between ground aircraft were broken by a zap (A2, A9, E1-E7).

By seed (4s-31L seeds 5 and 9 stopped early):

| Configuration | Takeoffs, seeds 1-10 | Landings | Zaps |
|---|---|---|---|
| 31s | 111, 103, 91, 103, 103, 92, 98, 95, 91, 115 | 117, 118, 117, 117, 118, 117, 115, 118, 115, 117 | 0, 2, 7, 0, 1, 1, 1, 3, 2, 0 |
| 4s | 85, 81, 85, 80, 85, 86, 72, 83, 83, 85 | 90, 88, 88, 86, 89, 88, 87, 87, 86, 89 | 0, 2, 0, 1, 1, 0, 1, 0, 0, 0 |
| 22L-22R | 56, 57, 56, 54, 57, 54, 56, 58, 49, 57 | 77, 77, 76, 75, 76, 76, 76, 77, 77, 77 | 1, 0, 0, 0, 1, 1, 0, 0, 0, 1 |
| 22s | 82, 86, 85, 84, 85, 88, 84, 84, 85, 80 | 85, 88, 90, 90, 90, 87, 88, 90, 90, 89 | 1, 1, 2, 3, 2, 5, 1, 3, 4, 9 |
| 13s | 65, 62, 66, 54, 60, 63, 64, 62, 61, 54 | 95, 95, 94, 92, 96, 93, 94, 94, 93, 94 | 0, 0, 0, 0, 0, 1, 0, 0, 0, 1 |
| 13L-22L | 66, 60, 65, 65, 60, 62, 64, 59, 60, 57 | 94, 94, 94, 94, 94, 95, 93, 94, 93, 95 | 1, 2, 0, 0, 0, 0, 0, 3, 0, 2 |
| 4s-4L | 51, 51, 46, 54, 52, 50, 56, 47, 47, 47 | 83, 82, 83, 81, 83, 81, 82, 83, 82, 83 | 0, 0, 1, 1, 0, 2, 3, 0, 2, 1 |
| 4s-31L | 85, 85, 85, 82, 6, 83, 80, 84, 37, 86 | 106, 106, 105, 105, 11, 105, 107, 107, 50, 107 | 1, 0, 1, 0, 0, 2, 1, 1, 0, 0 |

## Findings

### 1 and 2. Two collisions in 4s-31L, one cause

Two lanes pass within a wingspan and the routes share no junction ahead. See-and-avoid's yielding rule ("Converging", `src/sim/traffic.ts`) only
compares aircraft coming up to the same junction, so neither yields. The footprint rule is left, and it goes by where the other body is now, so it
finds the contact a few seconds ahead.

| # | Seed, tick | Place | Who | First seen |
|---|---|---|---|---|
| 1 | 5, t12214 (20.4 min) | K/B/J | EIN8602 (A333 departure) down K toward J/K; FIN6492 (A333, off 4L) from J onto B toward HB, its wing swinging over K | 1.9 s before, at 9.8 m/s |
| 2 | 9, t53060 (88.4 min) | F, Y and FA | TAP3977 (A321) from F onto Y southbound; JBU3490 (E175) on FA across Y toward F. F/Y and FA/Y are 10 m apart | 5.2 s and 2.5 s before |

- Verified: each pair alone, from a copy of the run's world, collides at the same tick. Shifting one by up to 60 m either way, 3 of 11 timings
  collide for #1 and 5 of 11 for #2.
- Not 3A.23 (a follower turning behind a leader). It's the general case 3A.20 left out when it was built as a junction rule (Q). Same kind:
  `crossing-room.md`'s 4s-4L seed 2 collision at K/B/J. Maybe also the 13s' N/Q one in `3a20-kjfk-collisions.md` (not checked).
- The bot's `avoid` of J's side of the triangle (`kjfk-flows.ts`) covers J/K to B/J. #1 came up J from the runway and turned onto B, so it isn't covered.

### 3. Two pilots stop for each other at a junction and neither ever goes

Both start and stop every 0.2 s, one or both creeping about 2.5 cm/s, until something removes one.

- **How often:** 14 in the 28 runs searched (all ten of the 31s, nine of the 22s, and nine others with a queued zap), from 70 s to 22 min. 13 are
  at K/B/J (22s, 4s-4L, 4s-31L); one is in the **default 31s** (seed 3, KLM2469 and QTR1819 at P/MD, 170.5 min to the end).
- **The soak doesn't report it.** The gridlock rule sees neither as steadily blocked, so it's only noticed if one is zapped. The 31s' one wasn't.
- **It doesn't clear.** Three cases continued for 300 s from a copy of the world, and with the pair alone: all still stuck, 1,500 to 3,000 stop events.
- **A player can clear it, if they pick the right one.** Telling the aircraft on B to hold sent the one on J off within 16 s (3 of 3). Holding the
  one on J didn't help (0 of 3).
- **Cause, read from the code, not yet tested by a change:** both are stopped in each other's way on through the junction. `goesFirst` sends the nearer
  one. The tick it moves it's no longer `waiting`, so `inBox` is false for it and still true for the other, which now goes first; it stops, and it
  starts again two ticks later.

**Fixed in 4.1a (2026-12-19).** The cause was confirmed tick by tick on the B/J scene and on 13 stand-offs saved from 4.1's runs, and it's wider than
the line above:

- **The fault:** the one waiting in the other's way goes first, and stops counting as waiting the tick it moves. So it loses its turn by using it.
- **A second form, one-sided:** only one is in the other's way. It stutters while the other, told half the time that it goes first, drives on into it.
  That's how the 31s pair at P/MD got wedged: once there, neither order frees them. Zap A3 (22s seed 6) also had only one aircraft stuttering.
- **"The one let go first keeps going" isn't enough:** it freed 11 of the 13 and locked 2 for real. At B/J the one on B can meet the other's tail.
- **The rule** (`goesFirst`, `src/sim/traffic.ts`): the one in the way goes first by where it is, waiting or not, unless it's moving and the other can't
  stop. If each is in the other's way, the one that can get past goes (`getsPast`).
- **The soak reports one now:** the harness's `stand-off`, a minute of stops for the same aircraft within 1 s of each other. It fails the seed. Checked against
  the old rule: it flags 4s-4L seed 7's at 12.2 min.

Soaked again, same settings:

| Configuration | Seeds passed | Takeoffs | Landings | Collisions | Stand-offs | Zaps |
|---|---|---|---|---|---|---|
| 31s | 10 of 10 | 1,002 (was 1,002) | 1,170 (1,169) | 0 | 0 | 17 (17) |
| 22s | 9 of 10 | 833 (843) | 868 (887) | 1 (0) | 0 | 15 (31) |
| 4s-4L | 10 of 10 | 504 (501) | 824 (823) | 0 | 0 | 5 (10) |
| 4s-31L | 8 of 10 | 715 (713) | 907 (909) | 2 (2) | 0 | 4 (6) |

- **22s seed 1 is finding 1 again,** at 143.7 min (t86207): EIN7442 (A333, off the runway) from J onto B toward HB, ANA8418 (B789) down K. They share no junction
  ahead, so who goes first is never asked; the seed's timings moved onto it. The run stopped there, which is why the 22s' totals are lower. The other nine took off 766 (761).
- 4s-31L's two are the same as before, at the same ticks.
- Two new zaps are the bot's, as group E: cleared head-on along Z (22s seed 3, IBE6855 and JBU5718) and K (22s seed 9, JBU2840 and SAS6900).
- 4s-4L seed 10 took off 43 (47): IBE5401, re-timed to 157.0 when 2 m from the 4L line's front, held the line from 138 to 152.9. BACKLOG has it.

### 4. Ramp and an arrival hold each other (zap H1)

22s seed 7. AAL1409 reached T8's S entrance at t67719 and was given a gate. IBE2222 had begun its pushback at t67647. Ramp's check (`startTaxiIn`) was
refused by that push for the next 10 min, and the push had stopped 58 m short of its next point. It moved again once AAL1409 was removed. Why ramp
started a push toward an entrance an arrival was cleared to isn't traced. Seen once in 80 runs.

## The scenes

Findings 1 to 3 from scratch, two aircraft each. From the repo root: `node scenes.ts`, with this saved outside the project and `R` set to the repo.

```ts
import { readFileSync } from 'node:fs';
const R = '<the repo>/';
const { withConfiguration, indexAirport } = await import(R + 'src/airport/graph.ts');
const { loadAirport } = await import(R + 'src/airport/load.ts');
const { addAircraft, applyCommand, createSim, step, drainEvents, footprintsOverlap } = await import(R + 'src/sim/sim.ts');
const { parseTerse } = await import(R + 'src/sim/terse.ts');
const read = (n: string) => JSON.parse(readFileSync(R + 'data/airports/' + n, 'utf8'));
const idx = indexAirport(withConfiguration(loadAirport(read('KJFK.json'), read('KJFK.overrides.json')), '4s-31L'));
const at = (edge: string, from: string, distanceM: number) => ({ kind: 'edge' as const, edge, from, distanceM });
const scene = (name: string, a: any, b: any, ticks: number) => {
  const sim = createSim(idx, { seed: 1 });
  for (const x of [a, b]) { addAircraft(sim, { callsign: x.c, type: x.type, at: x.at }); const p = parseTerse(`${x.c} ${x.say}`); if (!p.ok) throw new Error(JSON.stringify(p)); applyCommand(sim, p.command); const un = drainEvents(sim).filter((e: any) => e.type === 'unable' || e.type === 'ambiguous'); if (un.length) throw new Error(JSON.stringify(un)); }
  for (const x of [a, b]) { const ac = sim.world.aircraft.find((y: any) => y.callsign === x.c)!; ac.v = x.v; if (x.cruise) ac.cruiseMps = x.cruise; }
  let stops = 0;
  for (let t = 1; t <= ticks; t++) { step(sim, 1); stops += drainEvents(sim).filter((e: any) => e.type === 'stopped-for-traffic').length; if (footprintsOverlap(sim, a.c, b.c)) return console.log(`${name}: CONTACT after ${t / 10} s`); }
  console.log(`${name}: no contact in ${ticks / 10} s; ${stops} stop events; speeds ${sim.world.aircraft.map((x: any) => `${x.callsign} ${x.v.toFixed(2)} ${x.status}`).join(', ')}`);
};
scene('collision 1, K/B/J', { c: 'EIN8602', type: 'A333', at: at('w1355659410-n1743802427-n1743802426', 'n1743802427', 25), v: 10, say: 'taxi 31L via K K4 R:KE' }, { c: 'FIN6492', type: 'A333', at: at('w5786911-n45354745-n5969626570', 'n5969626570', 65.5), v: 1.3, say: 'taxi ramp T8 via B L:HB L:A R:NB' }, 300);
for (const d of [471, 481, 486, 491, 496, 501, 511]) scene(`collision 2, F/Y/FA (TAP3977 ${d} m along F)`, { c: 'TAP3977', type: 'A321', at: at('w5786477-n45357551-n12213645048', 'n12213645048', d), v: 10.5, cruise: 10.55, say: 'taxi ramp T1 via Y R:H L:A R:NA' }, { c: 'JBU3490', type: 'E175', at: at('w5786512-n460010260-n5607488399', 'n5607488399', 460), v: 11.3, cruise: 11.3, say: 'taxi ramp T5 via FA R:F R:B L:A4' }, 300);
scene('stand-off, B/J', { c: 'AMX8063', type: 'B738', at: at('w5786355-n45354745-n1743722042', 'n1743722042', 25), v: 0, say: 'taxi ramp T4 via B L:HB L:A R:KG' }, { c: 'IBE6766', type: 'A321', at: at('w5786911-n45354745-n5969626570', 'n5969626570', 49), v: 0, say: 'taxi ramp T8 via B L:TA' }, 3000);
```

It prints `CONTACT after 8.6 s` for 1; contact at 471, 481, 486, 491 and 501 m for 2; and `no contact in 300 s; 3000 stop events` for 3
(before 4.1a; the same scene is now a test in `traffic-converging.test.ts`, with one stop).

## The zaps

Each was placed by replaying its run (every run's totals matched the sweep's). Groups are by place and blocker; they weren't read one by one
(Q, 2026-12-19: that's review-fixes 3.4's). Not checked: whether a gate was in fact free for the aircraft in B and C.

- **A:** a stand-off of finding 3 is at the head of each. In A2 and A9 it turned into an ordinary gridlock first.
- **D:** their last event is leaving the runway. 14 of the 18 are in the 22s, off 22R at K4, K2 or K1. Likely the bot's rule against opposing traffic
  (`crossing-room.md` found that for D1); not checked for the others. A player would just give the taxi.
- **F:** tower's reason was mostly "no room beyond the runway", else "departing traffic". 28 crossings were held over 5 min in the same 28 runs, 23 of
  them in the 22s.

### A. Pilots standing each other off (finding 3) (15)

| # | Configuration, seed | Min | Aircraft | Where | Why zapped |
|---|---|---|---|---|---|
| A1 | 22s, 1 | 144.4 | SIA3387 (A359 departure) | on B, toward B/J, behind ASA8416 | same blocker since 134.3 |
| A2 | 22s, 3 | 67.0 | AIC8478 (B77W departure) | on K, toward J/K, behind UAE7990 | gridlock with JBU850,UAE7990 |
| A3 | 22s, 6 | 87.4 | UAE1960 (A388 arrival) | on B, toward B/J, behind AAL1473 | same blocker since 77.3 |
| A4 | 22s, 6 | 118.0 | JBU8938 (A320 arrival) | on B, toward B/J, behind ASA7964 | same blocker since 108.0 |
| A5 | 22s, 9 | 86.7 | VIR3654 (B789 arrival) | on B, toward B/J, behind ASA3167 | same blocker since 76.7 |
| A6 | 22s, 10 | 155.7 | ANA207 (B77W departure) | on K, toward J/K, behind AIC8644 | unmoved since 145.6; same blocker since 145.7 |
| A7 | 22s, 10 | 155.7 | JBU9131 (A321 arrival) | on B, toward B/K, behind AIC8644 | same blocker since 145.6 |
| A8 | 22s, 10 | 155.8 | LOT856 (B789 departure) | on B, toward B/KE, behind AIC3615 | same blocker since 145.8 |
| A9 | 4s-4L, 6 | 178.6 | CCA6990 (B77W arrival) | on J, toward J/KD, behind EVA7641 | gridlock with EVA7641 |
| A10 | 4s-4L, 7 | 29.3 | TAP438 (A321 arrival) | on A, toward K/A, behind AAL7579 | unmoved since 19.3; same blocker since 19.3 |
| A11 | 4s-4L, 7 | 29.3 | WJA2710 (B738 arrival) | on A, toward HB/A, behind TAP438 | same blocker since 19.3 |
| A12 | 4s-4L, 7 | 29.8 | AAL7579 (B77W departure) | on K, toward J/K, behind KLM3197 | unmoved since 19.8 |
| A13 | 4s-4L, 9 | 174.0 | UAE3655 (B77W departure) | on K, toward J/K, behind ASA9171 | unmoved since 163.9; same blocker since 163.9 |
| A14 | 4s-31L, 7 | 86.1 | AMX8063 (B738 arrival) | on B, toward B/J, behind IBE6766 | same blocker since 76.1 |
| A15 | 4s-31L, 8 | 179.6 | WJA9682 (B738 arrival) | on K, toward B/K, behind WJA7251 | same blocker since 169.5 |

### B. At a ramp entrance with no gate free, or queued behind one (23)

| # | Configuration, seed | Min | Aircraft | Where | Why zapped |
|---|---|---|---|---|---|
| B1 | 31s, 3 | 62.8 | AFR7503 (A359 arrival) | on M, at its end | unmoved since 52.8 |
| B2 | 31s, 3 | 72.9 | TAP5555 (A333 arrival) | on NA, at its end | unmoved since 62.9 |
| B3 | 31s, 3 | 150.9 | ICE6852 (B738 arrival) | on A, toward VA/A, behind EIN8310 | same blocker since 140.9 |
| B4 | 31s, 3 | 151.4 | EIN8310 (A321 arrival) | on VA, at its end | unmoved since 141.4 |
| B5 | 31s, 5 | 178.6 | JAL5514 (B789 arrival) | on NB, at its end | unmoved since 168.6 |
| B6 | 31s, 8 | 34.7 | ICE9526 (B738 arrival) | on W, at its end | unmoved since 24.7 |
| B7 | 31s, 9 | 34.8 | FIN9498 (A333 arrival) | on NC, at its end | unmoved since 24.8 |
| B8 | 4s, 2 | 40.0 | ANA1427 (B789 arrival) | on VA, at its end | unmoved since 29.9 |
| B9 | 22L-22R, 5 | 114.6 | JAL4054 (B77W arrival) | on NB, at its end | unmoved since 104.5 |
| B10 | 22L-22R, 6 | 120.2 | FIN9261 (A359 arrival) | on NC, at its end | unmoved since 110.2 |
| B11 | 22s, 3 | 77.3 | EIN8477 (A333 arrival) | on VA, at its end | unmoved since 67.2 |
| B12 | 22s, 5 | 32.2 | FIN6492 (A333 arrival) | on NB, at its end | unmoved since 22.2 |
| B13 | 13s, 6 | 117.5 | ICE3255 (B738 arrival) | on W, at its end | unmoved since 107.5 |
| B14 | 13s, 10 | 167.4 | EVA5881 (B77W arrival) | on M, at its end | unmoved since 157.3 |
| B15 | 13L-22L, 2 | 173.6 | JBU6620 (A320 departure) | on A, toward M/A, behind SWR8403 | same blocker since 163.6 |
| B16 | 13L-22L, 2 | 176.6 | SWR8403 (B77W arrival) | on M, at its end | unmoved since 166.6 |
| B17 | 13L-22L, 10 | 46.1 | IBE1993 (A321 arrival) | on A, toward A/NB, behind QTR7186 | same blocker since 36.1 |
| B18 | 13L-22L, 10 | 46.2 | QTR7186 (A359 arrival) | on NB, at its end | unmoved since 36.2 |
| B19 | 4s-4L, 4 | 95.4 | CPA7954 (A359 arrival) | on NB, at its end | unmoved since 85.4 |
| B20 | 4s-4L, 6 | 105.8 | BAW5205 (B77W arrival) | on NB, at its end | unmoved since 95.8 |
| B21 | 4s-4L, 9 | 165.1 | CPA9007 (A359 arrival) | on S, at its end | unmoved since 155.1 |
| B22 | 4s-31L, 3 | 142.2 | EIN3607 (A321 arrival) | on W, at its end | unmoved since 132.2 |
| B23 | 4s-31L, 6 | 98.8 | UAE1796 (A388 arrival) | on G, at its end | unmoved since 88.8 |

### C. No gate for 30 or 60 min: at or between holding areas, or queued behind one there (13)

| # | Configuration, seed | Min | Aircraft | Where | Why zapped |
|---|---|---|---|---|---|
| C1 | 31s, 2 | 140.2 | SWR8403 (B77W arrival) | a holding area | clear-of-runway to gate since 80.2 |
| C2 | 31s, 2 | 142.9 | THY7916 (B77W arrival) | a holding area | clear-of-runway to gate since 82.9 |
| C3 | 31s, 3 | 123.5 | EIN4094 (A333 arrival) | a holding area | clear-of-runway to gate since 63.5 |
| C4 | 31s, 6 | 128.6 | CCA6990 (B77W arrival) | a holding area | clear-of-runway to gate since 68.6 |
| C5 | 31s, 7 | 178.0 | ANA1082 (B77W arrival) | a holding area | clear-of-runway to gate since 118.0 |
| C6 | 31s, 8 | 141.0 | EIN8225 (A321 arrival) | a holding area | clear-of-runway to gate since 81.0 |
| C7 | 31s, 9 | 145.9 | ANA5762 (B789 arrival) | a holding area | clear-of-runway to gate since 85.9 |
| C8 | 22L-22R, 1 | 159.1 | ANA6955 (B77W arrival) | a holding area | clear-of-runway to gate since 99.1 |
| C9 | 22s, 10 | 178.0 | AAL3937 (A321 arrival) | on A, toward LA/A, behind ASA5235 | clear-of-runway to gate since 148.0 |
| C10 | 13L-22L, 8 | 141.2 | ANA6117 (B77W arrival) | on Z, toward Z/- | clear-of-runway to gate since 81.2 |
| C11 | 4s-4L, 3 | 156.7 | UAE7504 (A388 departure) | on K, toward K/K2, behind TAP5555 | unmoved since 146.7; same blocker since 146.7 |
| C12 | 4s-4L, 10 | 151.0 | ANA7997 (B789 arrival) | a holding area | clear-of-runway to gate since 90.9 |
| C13 | 4s-31L, 1 | 175.7 | ANA9713 (B77W arrival) | a holding area | clear-of-runway to gate since 115.7 |

### D. Clear of the runway and never given a taxi by the bot (18)

| # | Configuration, seed | Min | Aircraft | Where | Why zapped |
|---|---|---|---|---|---|
| D1 | 4s, 2 | 54.5 | JBU8567 (E175 arrival) | on FA, toward FA/Y | unmoved since 44.5 |
| D2 | 4s, 7 | 171.8 | AAL5137 (B789 arrival) | on F, toward F/Y | unmoved since 161.8 |
| D3 | 22s, 4 | 80.0 | WJA6006 (B738 arrival) | on K4, toward K/K4 | unmoved since 70.0 |
| D4 | 22s, 6 | 95.1 | JBU499 (E175 arrival) | on K4, toward K/K4 | unmoved since 85.1 |
| D5 | 22s, 6 | 97.7 | ETD9912 (B789 arrival) | on K, toward K/- | unmoved since 87.7 |
| D6 | 22s, 6 | 151.5 | IBE5042 (A321 arrival) | on K2, toward K/K2 | unmoved since 141.5 |
| D7 | 22s, 8 | 134.3 | ICE8712 (B738 arrival) | on K4, toward K/K4 | unmoved since 124.3 |
| D8 | 22s, 8 | 138.5 | EIN8225 (A321 arrival) | on K2, toward K/K2 | unmoved since 128.5 |
| D9 | 22s, 9 | 46.9 | WJA8037 (B738 arrival) | on K4, toward K/K4 | unmoved since 36.9 |
| D10 | 22s, 9 | 90.2 | ASA2680 (B738 arrival) | on K4, toward K/K4 | unmoved since 80.2 |
| D11 | 22s, 9 | 94.7 | WJA2193 (B738 arrival) | on K2, toward K/K2 | unmoved since 84.7 |
| D12 | 22s, 10 | 147.5 | AAL8157 (B738 arrival) | on K4, toward K/K4 | unmoved since 137.5 |
| D13 | 22s, 10 | 151.8 | TAP7670 (A321 arrival) | on K2, toward K/K2 | unmoved since 141.7 |
| D14 | 22s, 10 | 155.6 | CPA7183 (B77W arrival) | on K, toward K/K2 | unmoved since 145.6 |
| D15 | 22s, 10 | 162.8 | JBU6209 (A320 arrival) | on K4, toward K/K4 | unmoved since 152.8 |
| D16 | 22s, 10 | 166.8 | JBU5722 (A321 arrival) | on K2, toward K/K2 | unmoved since 156.8 |
| D17 | 13L-22L, 1 | 148.7 | ANA9713 (B77W arrival) | on D, toward D/A | unmoved since 138.7 |
| D18 | 13L-22L, 8 | 167.6 | ANA6113 (B77W arrival) | on D, toward D/A | unmoved since 157.6 |

### E. Two aircraft cleared head-on (7)

| # | Configuration, seed | Min | Aircraft | Where | Why zapped |
|---|---|---|---|---|---|
| E1 | 31s, 3 | 82.5 | ITY4258 (A333 departure) | on N, toward N/A, behind JBU4744 | gridlock with JBU4744 |
| E2 | 4s, 4 | 150.1 | FIN4541 (A359 arrival) | on J, toward J/JA, behind JBU3572 | gridlock with JBU3572 |
| E3 | 4s, 5 | 98.2 | ASA9575 (B738 departure) | on F, toward B/F, behind JBU4216 | gridlock with JBU4216 |
| E4 | 22L-22R, 10 | 147.1 | ANA6537 (B789 departure) | on Z, toward J/Z, behind JBU4909 | gridlock with JBU4909 |
| E5 | 22s, 2 | 132.9 | CPA1751 (A359 departure) | on B, toward B/J, behind SWR8403 | gridlock with SWR8403 |
| E6 | 22s, 4 | 156.2 | ASA975 (B738 departure) | on Z, toward J/Z, behind JBU2920 | gridlock with JBU2920 |
| E7 | 13L-22L, 8 | 24.0 | ETD8553 (B789 departure) | on PC, toward Q/PC, behind IBE7417 | gridlock with IBE7417 |

### F. A 31L crossing tower held over 10 min (3)

| # | Configuration, seed | Min | Aircraft | Where | Why zapped |
|---|---|---|---|---|---|
| F1 | 22s, 4 | 76.7 | CAL6493 (A359 arrival) | on KE, toward KE/- | crossing approval since 66.7 |
| F2 | 22s, 5 | 150.2 | JBU1782 (E175 arrival) | on K, toward rwy 13R/31L/K | crossing approval since 140.2 |
| F3 | 22s, 8 | 106.6 | JBU2708 (E175 arrival) | on K, toward rwy 13R/31L/K | crossing approval since 96.6 |

### G. In a moving departure queue, behind the same aircraft for 10 min (3)

| # | Configuration, seed | Min | Aircraft | Where | Why zapped |
|---|---|---|---|---|---|
| G1 | 31s, 3 | 154.0 | AAL1985 (B738 departure) | on YA, toward YA, behind EIN9126 | same blocker since 144.0 |
| G2 | 31s, 8 | 104.5 | FIN2547 (A333 departure) | on Z, toward Z, behind VIR4170 | same blocker since 94.5 |
| G3 | 4s-31L, 6 | 102.0 | JBU3746 (E175 departure) | on K4, toward K4, behind JAL9751 | same blocker since 92.0 |

### H. Ramp: an arrival with a gate and a pushback, each holding the other (1)

| # | Configuration, seed | Min | Aircraft | Where | Why zapped |
|---|---|---|---|---|---|
| H1 | 22s, 7 | 122.9 | AAL1409 (A321 arrival) | on S, at its end | unmoved since 112.9 |

## Verdicts

Q, 2026-12-19:

| What | Verdict |
|---|---|
| 1 and 2, the 4s-31L collisions | **Log**, as a sim task for later: one rule for nearby lanes that share no junction, beside Phase 3's 3A.22 and 3A.23 |
| 3, the stand-off (zaps A1-A15) | **Fix before Q plays**: runway-configs 4.1a. Done, 2026-12-19 |
| B, C, D, E, G (64 zaps) | **Accept**: the bot's, or capacity. Read one by one in review-fixes 3.4, once 3.2 has changed the soak's traffic |
| F1-F3, the 22s' 31L crossings held over 10 min | **Log.** Watch for it when playing the 22s (4.2) |
| 4, ramp and an arrival holding each other (H1) | **Log** |
| `smoke-22s-03.smoke.ts`, which expected a collision at t68128 | Expect a clean run |
