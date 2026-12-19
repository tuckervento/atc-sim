# 3A.20: collisions at K/B in the 4s

Status: K/B/J fixed in 3A.20; the follower turning behind a leader (4s seed 5) is pre-existing and
logged as 3A.23 (Q, 2026-12-13).

## FACTS (verified)

### K/B/J (4s, load 0.9 seed 1, releases 0.4, traffic manager peak; collision at t17543)

- AMX467 (B789, A → K → K1 for 4L) and BAW8744 (B789, B → J → Z for 31L) both come up to K/B
  (n1743722042). BAW8744 goes first (converging rule). AMX467 waits half a span plus SPACING_M
  short of K/B, 1019 m along its track: just past K/J (n1743802426), wings over K/J.
- K, B and J make a triangle: K/J, K/B and B/J (n45354745), J's stub K/J–B/J 53.8 m.
- BAW8744 goes on east along B and turns right onto J at B/J, 74.6 m past K/B. In the turn its
  tail and left wing swing back over J's stub onto AMX467. Its real path overlaps AMX467's yield
  spot with its nose 90.4 m past K/B; the contact is 70 m from K/B in the plane.
- `throughSweeps` swept one aircraft length along the straightest way out (B east), so the turn at
  B/J was never checked; each aircraft's footprint sweep saw the other only once it was in its path
  (BAW8744 at 0 m ahead, 6 m/s).
- After the first fix (every way on, until out of reach): AMX467's stop was 101.1 m short while
  BAW8744 approached, then jumped to 50.0 m the tick BAW8744's nose passed K/B (tick 7): from then
  on it's the occupied-node rule, which had no way-on check. Fixed by `clearOfGoingOn`.
- Isolated as a test (traffic-converging.test.ts, "a triangle"): red on main at tick 144, green
  after; AMX467 holds 101.1 m short throughout.

### The follower turning behind a leader (4s seed 5 at its peak; collision at t79433)

- Seen in the 4s soak after 3A.20 (seed 5 was clean on main: the change moved its timing).
- DAL8114 (B763) waits at K's hold short of 13R/31L (n45352539), 77.7 m past K/B, then creeps off
  across (1.3–1.8 m/s). AFR5355 (B77W) comes east along B to turn onto K behind it, for 4L.
- AFR5355's stop is the in-line stop, 20 m behind DAL8114's tail along the track (about 3 m past
  K/B), moving forward with DAL8114. The footprint contact shows only at t79430, at 2.7 m/s.
- Contact (485,-1091): AFR5355's body swinging through the turn against DAL8114's tail.
- **Pre-existing: identical on main (b4bcfbe, a worktree) and with 3A.20.** The scene below, 12
  timings: the same 3 collide on both (release at 95 ticks with AFR5355 49.6 m out at 1.65 m/s:
  tick 132, the run's own timing; 95/80 m/8: 132; 60/49.6 m/5: 102). With no crossing for DAL8114
  (it stays at the hold), none collide: AFR5355 stops 2.8 m past K/B, clear.

### Seen again in the 22s (runway-configs 3.2, 2026-12-17; 120 min at 15+15/30, releases 0.4, traffic manager peak)

- **K/B/J from a new pair of directions** (seeds 1 and 2, t17612 and t10505). 22R's arrivals go up J
  from K/J (n1743802426) toward B/J (n45354745); 31L departures come along B and turn onto K's line at
  K/B (n1743722042). Seed 2: ASA2239 (B738, J at 8.8 m/s) and TAP5972 (A333, on K's line at 5.7 m/s)
  each had the other as `blockedBy` only one second before contact. Not fixed in the sim: the bot
  avoids J's side of the triangle in the 22s (`kjfk-flows.ts`), the player's to manage in play (Q).
- **A follower turning behind a leader moving off, at T8** (seed 3, t68128, with that avoid). QTR1822
  (B77W) followed CPA2309 (B77W) east along A, held behind it. CPA2309 turned off into T8's ramp at S
  (n5763789112, ramp's); QTR1822's block cleared at t68040 and it sped up to 9.8 m/s; the bot then
  rerouted it onto SA (entrance T had closed, t68101). Turning onto SA it was blocked by CPA2309 again
  at t68110, still swinging into the ramp lane, and they met at t68128. 3A.23's kind (Q); the 22s'
  smoke seed 3 expects this exact end until 3A.23 is fixed (`smoke-22s-03.smoke.ts`).

### Two departures converging at N/Q in the 13s (runway-configs 3.3, 2026-12-17; 26 / 20, seed 2, t42197)

- Not at the chosen peak (32 / 25, where seeds 1-3 ran clean): a timing that the lighter traffic happened to make.
- KLM3375 (B77W, from KF: `taxi 13R via KF R:A Q L:N R:P L:PF`) came west along A and turned onto Q at 10.4 m/s, south
  from B/Q (n45345623). SAS616 (A333, `taxi 13R via N R:P L:PF`) waited on N behind ICE8893, then moved off, reaching
  8.7 m/s on N (n45350009→n45350011). At t42001 the bot rerouted SAS616 ("taxi penalty quebec via N R:Q R:Q2").
- KLM3375 had SAS616 as `blockedBy` from about t42160 and slowed (8.3, then 5.3 m/s); SAS616 never had KLM3375 as
  `blockedBy` in that time. They met at t42197: KLM3375 on Q (w5786123-n45345623-n4057452591), SAS616 on N
  (w162499979-n45350011-n45350009).
- Not traced further: whether this is 3A.23's kind (one seen too late through a turn) or a converging rule that
  didn't sequence them. Logged for 4.1.

### Stuck planes in 4s-4L at 32 / 25 (runway-configs 3.5, 2026-12-17; 120 min, releases 0.4, traffic manager peak)

No collisions, but every way of sizing 4s-4L at 32 arrivals and 25 departures zapped stuck planes on one seed. Its peak
was set at 28 / 22, where all four ways ran clean (KJFK-notes.md, "4s-4L in the data"). 4L takes off only 16-19 an
hour while it also lands, against about 24 turnarounds an hour, so departures back up through the ramps.
- Interleaved, 20 + 12, seed 1: ANA2901 unmoved since t45271 behind DAL7283, TAP2088 behind ANA2901; zapped at t51281.
- 4L arrivals first, 20 + 12, seed 1: the same two at the same ticks, so 4L's priority isn't in it.
- Arrivals first, 16 + 16, seed 3: BAW7342 in a gridlock with JBU3283 (t48274); EIN3607 unmoved in ground/arrived since
  t61822 (zapped t67831).
- Interleaved, 16 + 16, seed 3: UAE7504 behind EIN4094 since t64534 (zapped t70541).
- Not traced to places or causes: logged for 4.1.

### Stuck planes in 4s-31L's sizing (runway-configs 3.6, 2026-12-18; 120 min, releases 0.4, traffic manager peak)

The peak stayed at 24 + 12 arrivals and 30 departures, 4L interleaved, clean on seeds 1-3 (KJFK-notes.md, "4s-31L in the
data"). The zaps of the other settings, each placed by a throwaway probe replaying the run to just before the zap:
- **J/K (n1743802426), a 4L arrival on J heading for A against K's traffic:** 18 + 18 arrivals first, seed 1 (AFR2576,
  to the K4 line, gridlocked with EVA4847, then CAL6796, TAP2088 and CPA1114 behind them, t58230-63111); 18 + 18
  interleaved, seed 3 (AFR7503 with KAL6206, t35404); 27 + 13 / 32 both ways, seed 1 (BAW7121 with UAE1765, t17824,
  the same tick both ways, so 4L's priority isn't in it). The K/J/A collision in BACKLOG is at the same junction.
- **The K/B/J triangle:** 18 + 18 arrivals first, seed 3 (UAE1335 on K between J and B, behind JBU2633 on J, t61021);
  27 + 13 / 32 interleaved, seed 2 (ANA2888 on K at J/K, QTR9217 on J, WJA3536 on B at K/B, t29022-29818).
- **4R arrivals held at 4L's hold lines on F and H** for a crossing approval over 10 min: 18 + 18 interleaved, seed 3
  (AAL8153 on F, VIR7179 on H, IBE6692 behind on F, t28161-33471). A busier 4L.
- **Idle with no clearance:** 27 + 13 / 32 interleaved, seed 1, ANA9713 (B77W, a 4R arrival on F, unmoved from t62083,
  zapped t68091). The bot never gave it a taxi. Not traced.
- More 4L arrivals bring more traffic up J into K, where every 31L departure to the K4 line and every 4L departure runs.

## THEORY (the follower)

The footprint rule counts a contact with a body the graph's rules found (here in line) only up to
their stop for it ("their stop already keeps them apart", traffic.ts header). For a follower turning
a sharp corner behind a leader moving off slowly, the in-line stop advances metre for metre with the
leader along the track, but the turning body swings toward the leader's tail faster than that. The
contact stays just beyond the in-line stop until it's inside the braking distance. Not verified
line by line. The exemption exists because applying the footprint rule to every body held queues
looser through bends and cost a mixed runway takeoffs (tower-capacity.test.ts).

## The scene (run from the repo root: `node --input-type=module-typescript < scene.ts`)

```ts
import { readFileSync } from 'node:fs';
import { withConfiguration, indexAirport } from './src/airport/graph.ts';
import { loadAirport } from './src/airport/load.ts';
import { addAircraft, applyCommand, createSim, step, footprintsOverlap } from './src/sim/sim.ts';
import { parseTerse } from './src/sim/terse.ts';
const read = (n) => JSON.parse(readFileSync('data/airports/' + n, 'utf8'));
const idx = indexAirport(withConfiguration(loadAirport(read('KJFK.json'), read('KJFK.overrides.json')), '4s'));
const KB = 'n1743722042';
const tx = (sim, t) => { const r = parseTerse(t); if (!r.ok) throw new Error(t); applyCommand(sim, r.command); };
const run = (releaseAt, afrShort, afrV) => {
  const sim = createSim(idx, { seed: 1 });
  addAircraft(sim, { callsign: 'DAL8114', type: 'B763', at: { kind: 'node', node: 'n45352539', arrivedVia: 'w1355659410-n1743722042-n45352539' } });
  addAircraft(sim, { callsign: 'AFR5355', type: 'B77W', at: { kind: 'edge', edge: 'w5786355-n1743722042-n1743722025', from: 'n1743722025', distanceM: 97.4 - afrShort } });
  tx(sim, 'AFR5355 taxi 4L via B K K1');
  const afr = sim.world.aircraft.find((a) => a.callsign === 'AFR5355');
  afr.v = afrV;
  for (let t = 0; t < 900; t++) {
    if (t === releaseAt) tx(sim, 'DAL8114 taxi 4L via K K1, cross 31L');
    step(sim, 1);
    if (footprintsOverlap(sim, 'DAL8114', 'AFR5355')) return `OVERLAP tick ${t}`;
  }
  return 'clear';
};
for (const rel of [95, 60, 120, 140]) for (const [d, v] of [[49.6, 1.65], [49.6, 5], [80, 8]]) console.log(rel, d, v, run(rel, d, v));
```
