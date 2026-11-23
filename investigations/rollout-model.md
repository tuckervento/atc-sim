# The rollout model (playtest P.18, 2026-11-23)

## The question

Q's playtest: 31R arrivals kept taking W, and then needed a runway crossing. Q wants far exits
usable, through P.19's priority list.

Q on the rollout: "touchdown at high speed with braking covering a lot of ground at first while the
plane is still at high speed, until it comes down to the fastest taxi speed it can, at which point
it travels that speed the rest of the way". Later, refined: "the initial slowdown to a realistic
fast speed, then the main portion that slows down more slowly, then the final piece is a braking
length of a fixed negative acceleration but for whatever length is required to meet the exit".

## FACTS

**The old model** (`tower.ts` before P.18):
- One constant braking from touchdown (300 m past the threshold, at 135 kt) to the exit's speed at
  the exit node.
- The default pool was the exits needing 1.2–3.5 m/s².
- Below 1.2 the code accelerated at 0.5 m/s² after touchdown before braking. Its header didn't
  say so.

**How it was measured:**
- `tools/rollout-occupancy.ts`, through `tower.ts` `rolloutOccupancy`: a lone arrival flown with
  the sim's own `rolloutStep` from the threshold.
- KJFK, the 31s, A320.
- Seconds from the threshold to clear; no traffic.

Two shapes were measured.

**"Brake early, then roll at V"**, braking at 3.0 m/s² from touchdown:

| exit | needs (old) m/s² | old | 30 kt | 40 kt | 60 kt |
|---|---|---|---|---|---|
| 31L MC | 1.72 | 50.7 | 73.7 | 64.5 | 55.2 |
| 31L PA | 1.20 | 60.5 | 96.6 | 89.2 | 71.1 |
| 31L PF | 0.76 | 82.5 | 186.0 | 149.0 | 112.0 |
| 31R W | 1.82 | 61.2 | 80.6 | 72.2 | 63.9 |
| 31R C5 | 1.33 | 61.7 | 100.9 | 84.9 | 69.0 |
| 31R U3 | 1.12 | 64.1 | 106.0 | 97.6 | 77.2 |
| 31R U2 | 1.04 | 70.9 | 133.1 | 109.3 | 85.5 |

**"Brake to V, hold it, brake at 3.0 into the exit"**. At V = 135 kt this is "hold touchdown
speed, brake late":

| exit | old | 80 kt | 100 kt | 110 kt | 120 kt | 135 kt |
|---|---|---|---|---|---|---|
| 31L MC | 50.7 | 51.2 | 49.5 | 49.1 | 48.9 | 48.9 |
| 31L PA | 60.5 | 62.6 | 58.2 | 56.9 | 55.9 | 54.9 |
| 31L PC | 73.7 | 82.5 | 74.4 | 71.6 | 69.5 | 67.1 |
| 31L PF | 82.5 | 94.1 | 84.1 | 80.7 | 78.0 | 74.9 |
| 31R W | 61.2 | 60.4 | 59.0 | 58.7 | 58.6 | 58.6 |
| 31R C5 | 61.7 | 61.8 | 58.1 | 57.1 | 56.3 | 55.6 |
| 31R U3 | 64.1 | 67.5 | 62.3 | 60.6 | 59.4 | 58.1 |
| 31R U2 | 70.9 | 74.2 | 68.1 | 66.2 | 64.7 | 63.1 |

**Generic curves**, computed by hand (python, not the sim), from 135 kt to the exit's speed over a
fixed distance:
- **The fastest:** hold speed, then brake at the maximum.
- **Steady braking** (the old model) sits between.
- **A logarithmic, drag-like curve** (speed falling exponentially with distance) took about 27%
  longer than steady braking.
- **An S-curve:** 5 s at 3.0, a middle at a realistic 0.5–1.0 m/s², and 3.0 into the exit. It saved
  0–6 s on near exits and lost 1–2 s on far ones. With a 1.0 middle it couldn't reach far exits at
  all: the middle slows it below the exit's speed too soon.

**What's in the sim now** (Q's pick, 2026-11-23): brake at 3.0 (`BRAKE_MPS2`) to 100 kt
(`ROLLOUT_KT`), hold it, then brake at 3.0 into the exit, harder up to 3.5 only where the exit
needs it.

**Two limits from before P.18 still apply** in `rolloutStep`:
- the lead-off's bends
- a stopping reserve: always able to stop by the exit's stop point braking at
  `LEADOFF_DECEL_MPS2` 1.5

So a near exit (31R D1, U1790) brakes at the 3.5 maximum from touchdown, and a curving lead-off
(31R U2311) arrives at its exit node below the exit's speed. Both were checked with probes.

## THEORIES and judgement

- **Time is bought only by staying fast in the middle.** Every realistic curve that brakes harder
  early is slower than steady braking. The faster curves are the less realistic ones.
- **Realism, from memory, not checked against a source:**
  - autobrake engages at touchdown
  - pilots don't hold touchdown speed down a long runway
  - a jet can't hold 135 kt at idle on the ground
- **100 kt is Q's trade:** 0–4 s saved on KJFK's exits, and plausible enough to look right.

## Not done

- **Softening the stopping reserve** for near exits, so they brake at 3.0, not 3.5, from
  touchdown. It's a change to behaviour from before P.18. Left for Q.
- **The S-curve's look:** a visible gentle middle. Polish, not time.

## With the 100 kt rollout in the sim (2026-11-23)

**The sweep:** `npm run soak-sweep -- --loads 0.75 --seeds 1-10`, against the last sweep on the old
model (P.1's no-op check, before P.5 and P.6; P.6 found all 908 of the bot's routes unchanged).
- **All 10 seeds:** 180 min, no failure, 0 go-arounds in both.
- **Takeoffs:** 834 → **840** (31L 516 → 530, 31R 318 → 310).
- **Landings:** 889 → 890.
- **Zaps:** 18 → 15.
- The bot's zaps moved around as timings changed: seeds 1 and 8 have none; seed 5 has four.

**The checks:**
- `npm run test:soak`: 10 of 10, exit 0 (706 s).
- `npm test`: 883 of 883.

## Open: seed 3's THY2797, held by tower for 10 minutes (logged for Q, not fixed)

### FACTS (a replay of soak seed 3, the sweep's only new kind of zap)

THY2797 was zapped at t104051 (173.4 min), "unmoved since t98048, tower/arrived". It was tower's,
at the 31L departure hold on Z. Tower's reason was read with `waitingOf` and each held request's
`reason`:

| tick | THY2797 (tower's hold) | crossing requests |
|---|---|---|
| 98060 | beat | (CAL3121 approved) |
| 99000 | crossing-waiting | JAL1822 at Z over 13R/31L, held: departing traffic |
| 101000 | crossing-waiting | JAL1822 held: landing traffic; CPA1819 at V over 13L/31R, held: departing traffic |
| 104040 | crossing-waiting | JAL1822 held: **no room beyond the runway** |

### THEORIES

1. **A mutual wait (best fit).** THY2797 waits for JAL1822's crossing to have its turn, under 1.14's
   turn-taking (Q, 2026-11-17). By the end, JAL1822 waits for room beyond 31L at Z. If THY2797, at
   the 31L hold on Z, is what takes that room, neither can go. **Unverified:** who occupies the
   room beyond wasn't read.
2. **Starvation without a deadlock:** the crossing is held for one reason after another (departing,
   landing, no room), and the departure waits behind it every time.

Either way, P.18 didn't cause it. Its timings changed which aircraft met where; seed 3's
old-model zaps were other aircraft. By Q's rule a scanning player could see it and re-route
JAL1822, so it counts as the bot's. But tower's two rules can wait each other out.

### Next step, if Q picks it up

1. Read `roomBeyond`'s blocker at t104040.
2. Decide whether a departure should skip a crossing's turn while that crossing is held for
   something other than runway traffic (room beyond, crossing traffic).

The replay (about 9 min; run from the repo root with `node <file>`):

```ts
import kjfkBase from './data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from './data/airports/KJFK.overrides.json' with { type: 'json' };
import { indexAirport } from './src/airport/graph.ts';
import { loadAirport } from './src/airport/load.ts';
import { createSim, drainEvents, step, waitingOf } from './src/sim/sim.ts';
import { createBot } from './src/sim/test/bot.ts';
import { configuredExits, flowRules } from './src/sim/test/flows.ts';
import { KJFK_FLOWS } from './src/sim/test/kjfk-flows.ts';
import { PEAK, scaledRates, soakTraffic } from './src/web/soak/traffic.ts';
const airport = loadAirport(kjfkBase as never, kjfkOverrides as never);
const index = indexAirport(airport);
const seed = 3;
const traffic = soakTraffic(airport, seed, scaledRates(PEAK, 0.75), createSim(index, { seed }));
const sim = createSim(index, { seed, arrivals: traffic.arrivals, departures: traffic.departures, turnaround: traffic.turnaround });
const bot = createBot(sim, { flows: flowRules(index, KJFK_FLOWS, configuredExits(index)) });
while (sim.world.tick < 104041) {
  step(sim, 1);
  bot.step(drainEvents(sim));
  if ([98060, 99000, 101000, 104040].includes(sim.world.tick)) {
    console.log(sim.world.tick, JSON.stringify(waitingOf(sim, 'THY2797')));
    console.log('  requests:', sim.world.tower.requests.map((r) => `${r.callsign} held=${r.held} ${r.reason ?? ''}`).join(' | '));
  }
}
```
