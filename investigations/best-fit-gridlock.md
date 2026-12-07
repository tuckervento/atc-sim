# Scoring-path gridlock after best-fit gate choice (3A.10)

_Opened 2026-12-07. Status: **fixed** (2026-12-07, in 3A.10; see "The fix")._

## The failure

`src/web/soak/scoring-path.test.ts`, "KJFK at the peak, seed 1, 30 min" (no zapping):
`gridlock at tick 17072: THY5498, VIR8257 (origin player)`. It passed at 59cf36f (3A.8). The only
change its run saw is gate choice (best-fit, `ramp.ts` `pickGate`); there's no warm start in the
soak harness.

## Facts (verified)

- **The record:** logged at tick 17072 (28.5 min); the jam has lasted since 16472 (27.5 min);
  origin `player`, so both aircraft are ground's (the bot's clearances).
- **The aircraft** (diag at the end of the 30 min run):

  | Aircraft | Type | From | Cleared | Where it is |
  |---|---|---|---|---|
  | THY5498 | A359, 66.8 m long, 64.8 m span | T1 | 31L via B → J → Z | nose on J, just past the B/J junction n45354745 |
  | VIR8257 | A333, 63.7 m long, 60.3 m span | T4 | 31L via HB A K → J → Z | nose on J's north arm, short of that junction |

  - From the junction on, both tracks are the same edges (n45354745 → n5969626570 → … → Z).
  - Each is `stopped-for-traffic` with `blockedBy` the other.
- **How it formed** (state sampled at minute marks; runs are deterministic):

  | min | THY5498 | VIR8257 |
  |---|---|---|
  | 27.00 | nose 172 m before the junction, moving 8.5 m/s | nose 240 m before, blocked by THY (yielding) |
  | 27.20 | nose 65 m before | 122 m before, yielding to THY |
  | 27.30 | nose 15 m before, 6.6 m/s | 78 m before, yielding to THY |
  | 27.40 | nose 11.3 m past, tail 55.5 m back on B, 1.0 m/s, **blocked by VIR** | 55.7 m before, 2.0 m/s, blocked by THY |
  | 27.50 | stopped at nose +11.6 m, tail −55.2 m: its body over the junction | stopped at 52.4 m before |

- **Reading:** the merge order was right (VIR yielded and THY went first), but THY stopped in the
  junction, blocked by VIR. VIR's stop at 52.4 m matches holding off an occupied junction by
  half its span plus `SPACING_M` (30.15 + 20 = 50.15 m), with its braking.

- **The junction's geometry** (node to node; the B edge is slightly curved): n45354745 at
  (588.7, −1050).

  | Arm | Direction | Note |
  |---|---|---|
  | B | 194.6° | THY's way in |
  | J north | 151.2° | VIR's way in; **43° from B** |
  | J south | 328.5° | both leave by it; THY turns ~46°, VIR goes straight |

  When stopped, THY's tail (55 m back along B) and VIR's nose (52 m up J north) are about
  2 × 53 × sin 21.7° ≈ 39 m apart, while their half-spans sum to 62.6 m. At this sharp Y, VIR's
  hold-off (its half-span + 20 m, measured along its own arm) leaves THY's body and wings inside
  VIR's.

- **HEAD vs now** (KJFK peak, 30 min, no zapping, seeds 1–5; `gridlock-sweep.ts`, scratchpad):

  | | Seeds clean | Gridlocks |
  |---|---|---|
  | HEAD, 59cf36f, random gates | 5 of 5 | none |
  | Now, best-fit | 3 of 5 | seed 1: THY5498 A359 + VIR8257 A333 on J (28.5 min, origin player); seed 4: SAS5683 A333 + JBU1301 A320 on Z (26.4 min, origin player) |

  Two of five against none of five is a hint, not a pattern (Q's evidence standard), but it
  weakens theory 3. The 3A.8 soak (0.75, 180 min, zapping) does show ground-only gridlocks at
  HEAD (seed 2's AIC9050 with JBU124), so the class exists without best-fit.

- **Seed 4, the same mechanism at another junction.** The J/Z junction n4068921630, the last
  junction before the 31L hold. Arm directions: J (SAS's way in) 149.4°; Z east (JBU's way in)
  73.6°, **76° from J**; Z to the hold 239.3° (SAS turns ~90° onto it; JBU goes nearly straight).

  | min | SAS5683 (A333, 63.7 m, span 60.3, from T1) | JBU1301 (A320, 37.6 m, span 35.8, from T5) |
  |---|---|---|
  | 24.80 | stopped at −50.2 m behind KLM8442 (the 31L queue) | stopped at −37.9 m behind KLM8442 |
  | 25.10 | KLM gone; SAS moves first | holds, yielding to SAS |
  | 25.35 | nose +4.5 m, tail −59.2 m: blocked by JBU | holds at −37.9 m |
  | 25.45 | stopped with its body across the junction | stopped (jam from 25.4; logged 26.4) |

  **JBU's hold-off is −37.9 m = its own half-span 17.9 + `SPACING_M` 20**, while the aircraft
  turning through is a widebody with a 30.2 m half-span.
- **Common to both** (seeds 1 and 4): the follower holds off the junction by **its own** half-span
  + `SPACING_M`, along its own arm. That allows neither for the size of the aircraft turning
  through nor for the angle between the arms. A widebody turning through stops in the junction
  with the follower inside its swept ground, and each waits on the other. Both are merges feeding
  the 31L departure queue.

- **Seeds 1–10, HEAD vs now** (KJFK peak, 30 min, no zapping; `exit-sweep.ts` drives the same bot
  as `runSession` without the harness, and reproduces seeds 1 and 4 exactly):

  | | HEAD, random gates | Now, best-fit |
  |---|---|---|
  | Gridlocks | **0 of 10** | **3 of 10**: seed 1 (B/J), seed 4 (J/Z), seed 10 (J/Z: CCA6700 B77W from T1, through J onto Z, blocked by AMX9459 B738 holding on Z east at the very point JBU1301 held in seed 4) |
  | Ramp exits used | 15, HHI 0.089 | 14, HHI 0.097 (barely changed) |
  | Top exits | TA 30, NA 23, A1 21, G 20 … | NA 32, G 25, D 20, NB 17 … (**NA, T1's only exit, +39%**) |
  | Pushbacks | 213 from **85 gates**, max 11 from one gate | 197 from **54 gates**, max 24 from one gate (fewer pushbacks because 3 runs stopped early) |

- **All three jams share a signature:** the leader is a **T1 widebody** (THY A359, SAS A333,
  CCA B77W) leaving by NA → N → B → J. It turns through an acute junction feeding the 31L queue,
  near a follower holding off by its own half-span.

## Theories (unverified)

1. **Turn sweep vs. hold-off distance (leading):** THY's swept ground while turning from B onto J
   (the tail and wing swinging) reaches into the space where VIR waits. So a widebody can't finish
   this turn with another widebody holding 50 m up J's north arm. This depends on the angle
   between B and J-north at n45354745. A see-and-avoid / junction geometry fault: the sim's.
2. **The bot's hazard, not the sim's:** two widebodies cleared onto the same merge close together.
   A scanning player could see it and sequence them, so it would be the player's per Q's rule. The
   soak zaps ground-only jams for this reason; the scoring-path test doesn't zap, so it's stricter
   than the soak.
3. **Latent, surfaced by changed traffic:** nothing best-fit-specific. The same class happens at
   HEAD on other seeds: 3A.8's soak zapped ground-only gridlocks, e.g. seed 2's AIC9050 with
   JBU124. Best-fit only changed timing so two widebodies met here.
4. **Best-fit clusters widebodies:** the aircraft are from T1 and T4, different terminals; no sign
   of it yet.
5. **The ways-out checks differ by pick order:** not involved; both are on taxiways, under ground.
6. **Best-fit concentrates departures onto fewer ramp exits and routes** (new, after the sweep):
   the smallest-tier gates are reused, so more departures leave by the same exits and meet at the
   same merges. That would raise the rate of a latent merge fault (theories 1 + 3) without causing
   it. Testable: departures per ramp exit, and per first taxiway, at HEAD and now.

## Where the theories stand (2026-12-07, after the three checks)

| Theory | Status |
|---|---|
| 1, the hold-off misses the turner's size and the arms' angle | **supported**: 3 of 3 cases fit, and seed 4's hold-off is exactly the follower's own half-span + 20 m |
| 2, the player's hazard | Q's call |
| 3, latent | **supported in part**: the mechanism is in traffic.ts, not best-fit; but HEAD shows 0 of 10 and now 3 of 10, so best-fit raises its rate |
| 6, best-fit concentrates traffic | **on gates, yes** (85 → 54 gates used, up to 24 pushes from one); **on exits, barely** (HHI +9%) except T1's NA (+39%) |

The leading reading, unverified in detail: best-fit puts T1's widebodies on the same few gates,
all leaving by NA and the B → J → Z route through two acute junctions on the 31L queue. That is
where theory 1's fault bites.

## Decision (Q, 2026-12-07)

Fix it in 3A.10. PLAN's non-goal "changing junction yield anywhere other than 3D.1" is lifted for
this fix only.

## The rules involved (from reading traffic.ts; not yet confirmed tick by tick)

**Seed 4 (J/Z).**
- JBU1301 stopped behind KLM8442 (in line) and was pulled back to its own reach by
  `clearOfJunctions`: half-span 17.9 + `SPACING_M` 20 = 37.9 m. Stopped, it is a **waiter**.
- In the converging rule, a waiter yields to every mover, unless `inBox(waiter, mover)`: its nose
  is within the **mover's** half-span of the junction (the C3 seed 2 rule). 37.9 m > SAS's 30.15 m,
  so SAS went first.
- SAS then stopped mid-turn, most likely under the **footprint** rule (its swept footprint ahead
  meeting JBU's), its body across the junction. **To confirm.**
- JBU sees an occupied node and waits.

**Seed 1 (B/J).**
- VIR8257 was a **mover** that yielded. It stopped at
  `yieldPoint(at − (THY's half-span 32.4 + 20))` = 52.4 m, exactly as written.
- `yieldPoint`'s "clear of its lane in" uses only the ground the mover sweeps **into** the
  junction; by design "nothing of its route beyond the junction is used" (a pilot can't know it).
- At a 43° Y, THY's sweep while turning on through the junction still reaches VIR.

**Gap:** both measures go along the yielder's own arm and use only the mover's half-span. Neither
allows for the angle between the arms or for the turner's swept ground through the junction.

**Candidate fixes (untested):**
1. **The mover checks its own way through.** Before entering, the mover sweeps its own footprint
   through the junction along its own route (a pilot knows their own route). If that would meet a
   waiter or a stopped yielder, it doesn't enter, and that one goes first. This generalizes
   `inBox` from "nose within half-span" to "in my sweep through". It keeps "nothing of the
   **other's** route is used".
2. **A circular box in the plane.** For the `inBox` exception and the yield point, measure in the
   plane: the waiter's footprint against a circle of radius (mover half-span + `SPACING_M`) around
   the junction. Simpler, needs no route, but conservative. Throughput risk at the 31L merges:
   `tower-capacity.test.ts` (≥ 41 takeoffs an hour) is the check.

## Confirmed (contact.ts, scratchpad: the sim's own `trafficStop`, `footprintOf`, `polygonsOverlap`)

In all three cases the leader's `trafficStop` is 0 m ahead, behind the follower: the
**footprint rule** stops it. Moving the leader's footprint along its own track until it first
overlaps the follower's footprint, and the follower back along its own track until the leader's
whole sweep through clears it:

| Seed | Junction | Contact | Follower holds | Clear at | Follower half-span / leader |
|---|---|---|---|---|---|
| 4 | J/Z, 76° | SAS's tail × JBU's fuselage, 20 m on (SAS's tailplane swinging in its ~90° turn) | 37.9 m | 39.9 m | 17.9 / 30.1 |
| 10 | J/Z | CCA's tail × AMX's fuselage, 20 m on | 37.9 m | 45.4 m | 17.9 / 32.4 |
| 1 | B/J, 43° | THY's wing × VIR's wing, 5.75 m on | 52.4 m | 63.4 m | 30.1 / 32.4 |

What each fix would do:
- **Hold off by the larger half-span + `SPACING_M`:** J/Z yes (50.1 ≥ 39.9; 52.4 ≥ 45.4); **B/J no**
  (52.4 < 63.4).
- **A circle in the plane:** B/J no (VIR's nearest point is its nose, at 52.4 m).
- **B/J needs the hold point clear of the turner's swept path through the junction:** the rule Q
  dropped on 2026-11-21 (`investigations/1.14-rules-and-load.md`, rule 6: it needs the other's
  route ahead, which a pilot can't know).

## The fix (Q: "every way it could go"; give-way to Phase 4)

Q picked the rule and its limits:
- Fix **where the yielder stops**. Who goes first stays the pilots' courtesy; ground's give-way is
  Phase 4 (C11; BACKLOG.md).
- The rule uses no one's route: the yielder keeps clear of the turner's sweep onto **every** way it
  could leave, which is what a pilot can see.

In `src/sim/traffic.ts`, the converging rule:
- **`throughSweeps(other, node)`:** the ground the mover's body sweeps going on through the
  junction onto each open taxiway or ramp lane out of it, except its own way in. The route is its
  track to the junction, then that way out and the straightest way on (`straightOn`, no turn past
  90°), swept from the nose at the junction until the tail is past. Cached per aircraft and
  junction until its track changes.
- **`yieldPoint`:** also held back until the yielder's footprint is clear of those sweeps, leaving
  out the way back along its own arm. Fixes B/J (seed 1).
- **`inBox`:** a waiter inside the mover's sweeps (same exclusion) goes first, generalizing C3
  seed 2's half-span test. Never against tower's movers (Q's 2026-11-17 exit-guard note). Fixes
  J/Z (seeds 4 and 10): the waiter had stopped at its own reach before the turner came, and
  can't back out.

Evidence:
- **Tests** (`src/web/soak/merge-jams.test.ts`): seed 10 from 16.5 min and seed 1 from 27.0 min,
  then the sim alone for 3 min. Each was red before (gridlock at ticks 10769 and 17072), and is
  green after.
  - Mutant A (no sweep in `inBox`): seed 10 fails, seed 1 passes.
  - Mutant B (no sweep in `yieldPoint`): seed 1 fails, seed 10 passes.
  - Each half does the work claimed.
  - A from-scratch J/Z scenario was tried first and dropped: it reproduced a legitimate queue,
    not the lock.
- **Seeds 1–10, KJFK peak, 30 min, no zapping:** **0 of 10** with the fix (before: 3 of 10; HEAD
  0 of 10). Check-ins 198 (HEAD 200); gates still concentrated (54 used), as the fix doesn't touch
  gate choice.
- `traffic.test.ts`, `traffic-converging.test.ts`, `tower-capacity.test.ts` and
  `tower-safety.test.ts` are unchanged and pass (23 tests). tower-capacity only asserts its
  bounds (≥ 41 takeoffs/h); it prints no throughput figure to compare.

## Next steps

- [x] The junction's geometry at B/J (theory 1 fits).
- [x] HEAD vs now, seeds 1–10 (HEAD 0 of 10, now 3 of 10); exit and gate spread.
- [x] Seeds 4 and 10 traced: the same class, at J/Z.
- [x] **Confirm which rule stops the leader**, and where the contact is. Use the sim's own
      functions (`occupancyOf`, `trafficStop`, footprint.ts) on the jam state: seed 4 at tick
      15270, seed 1 at 16500. Also find the nearest hold-off at which the leader's sweep would
      clear the follower.
- [x] Pick fix 1 or 2 (or another) with Q ("every way it could go"). Note the playtest rule "nothing of the other's route
      beyond the junction is used" (investigations/1.14-rules-and-load.md, rule 6), and the
      header's "Not handled: a waiter beside a narrow wedge … the player's to sequence".
- [x] Red first (seed-based, `merge-jams.test.ts`): a scenario at KJFK's J/Z (seed 4's geometry: a widebody from J turning onto Z
      past a narrowbody holding on Z east) and at B/J (two widebodies), in traffic.test.ts or
      traffic-converging.test.ts.
- [ ] After the fix:
  - the seeds 1–10 sweep, target 0 of 10 (`exit-sweep.ts`, scratchpad; recreate from this file
    if the scratchpad is gone);
  - `tower-capacity.test.ts` (throughput);
  - the full `npm test`;
  - `npm run test:soak` against 3A.8's per-seed record.

Scratch scripts used (session scratchpad, not in the repo): `gridlock-diag.ts` (seed, minutes →
the gridlock and each aircraft's state), `gridlock-trace.ts` / `gridlock-trace2.ts` (state at
minute marks; env SEED, JN, A, B), `gridlock-sweep.ts`, `exit-sweep.ts` (root path, label →
seeds 1–10, gridlocks, exits, gates). A HEAD (59cf36f) worktree is at `<scratchpad>/head`, with
`node_modules` symlinked.
