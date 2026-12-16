# STATUS

_Last updated: 2026-12-16 (3C.3 done: the report counts uncaught pilot mistakes; before it, 3A.26)_

## Snapshot

41 of 48 tasks done: 3A.1–3A.20, 3A.24–3A.26, 3B.1–3B.11, 3C.1–3C.3 and 3D.1–3D.4.

**3C.3:** the end report counts the pilot mistakes the player didn't catch, and lists them: "12:30 DAL4 took B, not A".
- **Caught** (Q): corrected before the plane acts on it, or within 20 s of game time after the taxi if that's later. An
  old ATIS letter: the current one given by the first taxi.
- **Nothing shows during play,** and there's no row with mistakes off.
- **Mistakes are off by default now, and ATIS with them** (Q): the help screen's ATIS line goes too.

**3A.26:** an 8× speed, and Auto: 1× while a pilot needs the player.
- **8×** by button or the `8` key.
- **Auto** (a toggle, `A`), only with `?autospeed=on` until Q has played it: the speed picked, or 1× while a pilot
  has no taxi yet, or could go and waits on the player: staged, not handed off, or a crossing not asked for.
- **The status bar says why:** "1× · DAL4 +2 need you". The speed picked stays lit.
- **At busy it will mostly sit at 1×:** one or two planes were waiting on Q at any moment on 12-15.

**3C.2:** now and then a pilot hears a taxi wrong, reads it back wrong, and does it until corrected.
- **Four kinds:** a wrong taxiway (most of them), a wrong turn, a missed taxiway hold-short, the old ATIS
  letter at check-in. Never a runway (Q: "too high context").
- **Always one it can fly:** the same destination, at most 1.5× as long; else the pilot gets it right.
- **The fix always works:** a correction is never misheard, nor the taxi after a mistake.
- **About 1.5 / 4 / 8 an hour** at Q's pace for low / medium / high (Q's pick). **Off is the default at setup** (Q, 2026-12-16, in 3C.3; low before).
- **ATIS only with mistakes on** (Q): off, there's no letter at check-in, in the status bar or in the log.

**3A.25:** the event log, pinned, with room, and less in it (Q: "only a few lines visible … always drifting
up"). Web only, no sim code.
- **It stays at the bottom whatever resizes,** until the player scrolls up; then "↓ N new lines" goes back.
- **It keeps 8 lines (152 px).** Short of room, the strips and cards shrink and scroll instead.
- **`?log=full|quiet`,** a dev switch, full until Q has played both. Quiet leaves out what's in the radio
  log (pilots' calls, the player's instructions to them) and routine events.

**3A.24:** 31L from the Zulu pad (Q, the 4s playtest: "i can route an aircraft onto it, but it can't
loop back to takeoff"). On the 4s the pad had no way back: 31L refused since 3B.10, 31R not departing,
4L 11.3 km round. **A fourth 31L line, `line31L-Z`, on the pad's side of Z** (data only): hold short at
`h8025529447`, line up on 31L at its end, a 90° turn, full length. In the 31s and the 4s. Smoke and
soak unchanged seed for seed (the bot doesn't use the pad). Q's check in play pending.

**3D.2:** time the pipeline, and the pauses inside a line (Q widened it: "the cadence and pacing of some
of the voices", "3 -pause- 1-R").
- **The latency measure** (PLAN's 3D.2): each transmission's `pipelineMs`, release to the answer's first
  sample less its wait for the frequency. `voice-report` puts PRD §6.3's targets on it, with release to
  answer beside it. 3E.1 reads it.
- **The pauses are the voices' own, not late audio.** A paid probe (`npm run voice-pacing-probe`, 10
  real lines × 6 voices): no line ran out of audio before the next chunk came; silences of 250 ms or
  more inside the lines: Daniel 20, Rob 13, Gary 7, Derrick 3, Russell 3, Sebastian 2, many around "three
  one left/right". Hyphenating ("three-one left") didn't help (34 → 29 on one take; Daniel still pauses
  there): not adopted.
- **A pause cap, `?pausecap=<ms>`** (dev switch; off by default until Q plays it): pauses inside a line
  cut to that as the audio streams, no delay. At 150 ms on the probe's lines: 1 of 48 long silences
  left; Daniel's and Rob's lines 8% shorter.
- **Gaps are logged in play:** each line row's `gaps`/`gapMs`, and `voice-report` by voice, in case a
  browser stall makes some (the probe can't see those).

**3A.20:** a wingspan from traffic on a nearby lane, as a junction rule (Q's scope; a general nearby-lane
rule not built).
- **A yielder waits clear of every way the mover could go on through the junction,** followed past the
  next junctions until its body is a wingspan plus 20 m out of reach. Before, it was one aircraft length
  straight on. It holds whether the mover is still coming up to the junction or already in it.
- **K/B/J fixed:** 4s load 0.9 seed 1 collided (a B789 turning onto J swung its wing back over the one
  yielding on K); now clean. **B/Q no longer gridlocks** (Q accepted: the waiter stops 83 m short, out
  of the wedge).
- **The 31s soak 10 of 10, but takeoffs 976 → 954** (seed 9 −12). **The 4s soak 9 of 10:** seed 5
  collides at K/B, a follower turning behind a leader moving off. It's pre-existing (identical on main in
  isolation) and logged as 3A.23. The bot's `avoid` and FA's `clearOf` stay.
- **Logged:** 3A.22, fuselage-only bodies behind a dev switch (Q: "are the collision rules too
  complex?"); 3A.23, the seed 5 follower.

**3A.14:** the 4s at KJFK: land 4R, depart 4L and 31L (Q, after checking real use: JFK's documented 4s flow).
- **Picked on the setup screen** (the 31s stay the default), with their own levels: peak 30 landings and
  31 departures an hour, sized in the sim ([Unverified]).
- **The data:** 4R's exits F, FA, E; 4L's lines on K (lanes K1 and K2, leaving by K4 west); FA clear only
  148 m out (`clearOf`); the approach holds beyond 31R bind only when 31R lands (a hold kind, `approach`:
  KJFK now validates with no warnings).
- **Tower never cancels a crossing approval past its hold line while the runway is ahead, nor one the
  aircraft can't stop short of** (the 4s' unauthorized crossings).
- **The 4s smoke 3 of 3; the 31s soak 10 of 10, seed for seed as before (976).** Sporadic collisions where
  two widebody lanes pass within a wingspan: 3A.20. K3's narrowbody lane: 3A.21.

**The batch (2026-12-12): 3B.11, 3C.1 and 3D.3,** one helper each in a worktree; reviewed, finished and merged by me.
- **3B.11, gentler missed windows:** a dev switch `?misses=strict|late|short` (strict by default until Q has
  played all three). Seeds 1–3, takeoffs strict / late / short: 281 / 287 / 316; misses after tower took
  the aircraft 16 / 7 / 10. Seed 2 (the 3A.18 loop): 81 / 85 / 102.
- **3C.1, ATIS:** a seeded letter that advances every 40–70 min; check-ins carry it; `ATIS V ▸` first in the
  status bar, a click opens the readout (weather for the configuration's runways, NOTAMs).
- **3D.3, interpreter to 90%:** lines 21/22 now expect a refusal (Q); two paid runs, 33 and 31 of 33, with
  no prompt change. Spend $0.0725.
- **3A.14 designed** (Q): land 4R / depart 4L, picked on setup, a smoke run now (PLAN.md). Not built.
- **Checks, all three merged:** typecheck exit 0; `npm test` 1261 of 1261; smoke 3 of 3 (takeoffs as
  before); **soak 10 of 10**, jammed 0, collisions 0: takeoffs seed by seed as at 3A.18, 976 (strict is
  the default; ATIS has its own generator). Ramp-safety's T4 alley timed out beside the seeds again
  (163 s against 120 s; 60 s alone): Q, 2026-12-12: left as is, it may be reported now and then.

**3A.18:** gates for the traffic a terminal gets (Q, seed 12345: T8's widebodies queued, its narrowbody stands empty).
- **Arrivals go to terminals by size:** widebodies by the widebody stands a terminal can fill at once,
  narrowbodies by the rest, each over its time at the gate; then an airline of that terminal flying that size.
- **Turnarounds:** narrowbodies 30–60 min, widebodies 50–90 (Q); toward the short end at busy and peak;
  widebodies towed 1 in 3 (Q). The warm start follows.
- **Seed 12345 at busy, T8:** arrivals waiting for a gate 125 min → 1. No terminal chronically full at busy
  or peak; T7 at peak is the tightest (10 widebody arrival-minutes in 3 seeds).
- **Soak 10 of 10, 976 takeoffs** (3A.19 alone 964). Seed 2 drops 106 → 81: a missed-window loop at 31L's
  front, not 3A.18's (releases off: 111 → 116). Logged under 3B.11 (Q).

**3A.19:** neighbours that can't push. Two departures at neighbouring gates, each one's only push blocked
by the other parked, held each other 40–110 min and metering's places with them (`investigations/3a18-soak.md`).
- **The departure streams don't fill such a stand:** a new one's own way out must be clear of what's
  parked next door, departures too, and every neighbour that will push keeps a way out (`keepsWaysOut`,
  as arrivals and the warm start already had).
- **A push blocked by something parked tries its other plans** (rare at KJFK: 5–8 gates a type have more than one).
- **The soak catches it:** `RampAircraft.pushBlocker`, and a harness bound `'push deadlock'` (60 s, the ramp's: jammed).
- **Soak takeoffs 926 → 964**; with 3A.18 on top, 976 (seeds 4 and 8: 68 → 93, 70 → 93).

**3A.15:** declutter.
- **A help screen:** `?` or the Help button; Esc closes it. The console's command help and the map's
  colour key moved into it. The map's corner keeps Fit airport and the OSM licence.
- **The radio log follows the selection** (Q): with aircraft selected, only their lines, and it says so.
- **The ground-stop notice names whom it holds:** "GROUND STOP ATL until 14:52 (DAL4, JBU12)".
- **"OUT 6/10" in the status bar:** departures out of their gates against metering's limit, orange
  while ramp holds departures at their gates.

**3A.16:** the report says who. Each count (unauthorized crossings, gridlocks, tows, missed windows,
ATC delay) opens to list its aircraft, with the time; misses say "(yours)"; the delay lists aircraft of
a minute or more, biggest first, with causes. Closed to start. The session log's report row has the same.

**3A.17:** cancel a tug. T again (or `DAL4 tow` again) while the tug is still coming calls it off: the
aircraft takes instructions at once, and the tow doesn't count in the report (Q). Once it's towing,
refused, saying why.

**3B.10:** staging the 31L line, from playtest B.
- **JA and JB are 31L departure lines,** one plane each, taking off from the intersection.
- **A plane waiting out its release time (or a ground stop) lets the next one go** from another line.
  So an early plane parked on JA or JB, handed off, no longer holds up the line on Z.
- **No more spinning back from Zulu:** a route can't reach 31L's line from the runway side. Zulu has
  no other way back to 31L, so from there it's 31R or a terminal.
- `taxi 31L via J` now stops at JB; `via J Z` is still Z.

**3B.9:** handoffs that work, from playtest B.
- **A stop at the front of a departure line is a taxi to that runway.** A route drawn just past the
  front of 31L used to go out as `taxi via G Z hs 13R`, and tower never took it. Now it's
  `taxi 31L via G Z`, and typed or spoken `hs 31L` there works the same.
- **Runways are named by the end in use** (`hs 31L`, not `hs 13R`).
- **A handoff that can't take is refused, saying why:** "not cleared to a runway: taxi it to one
  first". It used to be accepted, and nothing happened.
- **Unauthorized crossings show as they happen:** a red log line, and a red ring on the map for 30 s.
- **Automatic handoffs,** a new "Assists" choice at setup, off by default: Q plays both.

**3B.8, playtest B** (Q played 82 min at busy with ground stops, seed 13): 3B's verdicts are in
Completed. The hard part was the departure line: new release times on planes already in it,
misses at the front holding everyone, nowhere to stage early ones (JA/JB), and handoffs that
silently didn't take. Those are 3B.9–3B.11. The clutter is 3A.15.

**3B.7:** the soak runs at full peak, with release times and new ones, and passes **10 of 10**.
- **A ramp deadlock fixed,** that Q would have met: at T4, an arrival waiting at an entrance and another
  sent in past it blocked each other for good. Ramp now prefers a gate it can get to past it.
- **The soak's "stuck" doesn't count waiting for a release time or a ground stop.**
- **The everyday check** (`npm run test:smoke`) is seeds 1–3 for 120 min: about 3 minutes.

**3B.6:** delay accounting: what the player delayed, and which missed windows were theirs.
- **Only an aircraft that's stopped is delayed** (Q), and what it's waiting on says whose its delay is.
  The player's: no answer, no handoff, a crossing not asked for, a hold, stuck in their line, a gate
  hold for their congestion. The system's: a release time, a ground stop, no gate, tower's spacing.
- **Stuck behind one early for its release is the player's,** unless that one was trapped in the line
  when the restriction hit it (Q).
- **The report** has two new rows: missed release windows (and how many were yours), and the ATC
  delay with its three biggest causes. The log says "(yours)" on a miss that was.
- **Magenta on the map means "can't go yet"** (Q): early for its release, a ground stop, or no gate.
- **Q's play check is pending.**

Playtest B and after added 3B.9–3B.11 and 3A.15–3A.18.

**Checks (3A.15–3A.17, built alongside 3A.18 by three helpers):** typecheck exit 0; `npm test` 1234 of 1234
with all four; smoke 3 of 3; **soak 10 of 10 at full peak** with all four (3A.18's on 3A.19: its entry).
Next: Q orders.

## Completed

- [x] 3C.3 — Uncaught mistakes are counted — done 2026-12-16 (me, inline on main). Decisions in Deviations
  "3C.3". Verified:
  - **Each kind, caught and uncaught** (`mistakes.test.ts`, 12 new): a wrong taxiway, a wrong turn, a missed hold-short,
    an old letter. Also: 19 s caught and 21 s not; a refused correction and one to something else catch nothing;
    counted once; not after a tug, a removal or the session's end. The report's row: 2 more.
  - **15 deliberate breaks of the rules each failed a test.** 3 didn't at first: two cases were added (the player giving
    the pilot's own way; a hold-short put back, then "continue").
  - **KJFK, 90 min, both configurations, the bot:** with mistakes off, every event the same as before the change. With
    them on at 7.8% and at 33%, every mistake was counted or still open at the end, but five: each time the bot had
    given a new taxi first.
  - **In the browser** (seed 33, `errors=high`): UAE1185 told B, card A, strip B, no log line; the report's row opened
    to "3:53 UAE1185 took A, not B".
  - typecheck exit 0; `npm test` **1438 of 1438** (1424 before; one changed, the default `errors`, for Q); build exit 0; smoke 6 of 6.
  - **Not run:** the soak: it plays with mistakes off.
  - **Not verified: Q's play.**

- [x] 3A.26 — An 8× speed, and Auto: 1× while a pilot needs you — done 2026-12-16 (me, inline on main).
  Decisions in Deviations "3A.26". Verified:
  - **The measure** (the sim alone, full peak, seed 1, 90 min): 31s 0.31 ms a tick at the median, 6.4 at the 99th
    percentile, the worst 80 in a row 586 ms; 4s 0.15, 3.7, 493. 8× has 12.5 ms a tick. 13–19 ticks an hour are over
    50 ms, the worst 484: logged in BACKLOG.
  - **`needsPlayer`** (`delay.test.ts`, 7): a first call, early for its release or with no gate; staged (pad,
    limit) and at the front, before and after it could go; a crossing until tower's asked; an entrance with and
    without a gate; not a hold-short, a hold, a tug, one behind another or one with tower; longest wait first.
    Six deliberate breaks of the rule each failed the test meant for it.
  - **The rate** (`session.test.ts`, 3): 80 ticks a second at 8×; Auto 10 a second while DAL4 waits, 80 once it
    taxis, the speed picked unchanged. Keys, the parameter and the cue's text: 4 more. All red first.
  - **In the browser** (KJFK seed 12345, 1280×720): 1.0 sim seconds a real second at 8× with Auto on and VIR5072
    waiting, 8.0 with Auto off; "1× · VIR5072 +3 need you", gone once all four had taxis, back when WJA6695
    called. Without the switch, no Auto button, and A does nothing.
  - typecheck exit 0; `npm test` **1424 of 1424** (1410 before, none changed); build exit 0.
  - **Not run:** smoke and soak: the sim doesn't call `needsPlayer`, which only reads.
  - **Not verified: Q's play,** and 8× in the browser at full peak.

- [x] 3C.2 — Pilots make mistakes — done 2026-12-16 (me, inline on main). Decisions in Deviations "3C.2".
  Verified:
  - **Each kind** (`src/sim/mistakes.test.ts`, 14, red first): read back wrong and taxied (B C A for B D A; L:B
    for R:B; past C with its hold-short missed); each fixed by a correction in time; the old letter at check-in.
    Never on a correction, the taxi after a mistake, a taxi already unable, or a runway hold-short. The same
    seed and commands give the same mistakes. At 0, nothing is drawn.
  - **To the player** (`radio-log.test.ts`): the wrong readback airs, the strip's record keeps what was said.
  - **ATIS off** (`atis.test.ts`, `session.test.ts`, `status-bar.test.ts`): no letter, none announced, none at check-in.
  - **How often,** on the bot's 197 taxis in both configurations, each forced to go wrong: 80% found one, 1 ms at
    the median, 53 ms at the slowest. The chances (1.5 / 3.9 / 7.8%) allow for it.
  - **In the browser** (KJFK seed 12345): `errors=off`, no ATIS button, "VIR5072 taxiing on KF". `errors=high`,
    the 34th `taxi 31L via KF B J Z` taken as `KF B H Z` (card and map route; the strip kept J); "Bravo, Hotel,
    Zulu" aired; after `neg via KF B J Z`, "My mistake, … Juliet, Zulu" and the card right again.
  - typecheck exit 0; `npm test` **1410 of 1410**; build exit 0; smoke **6 of 6**; **soak 10 of 10** at no
    mistakes, collisions 0, gridlocks 0, jammed 0, takeoffs **954**, seed for seed as at 3A.24.
  - **Not verified: Q's play,** by voice above all. A missed turn or hold-short wasn't seen in the browser.

- [x] 3A.25 — The event log: pinned, with room, and less in it — done 2026-12-16 (me, inline on main).
  Decisions in Deviations "3A.25". Verified:
  - **The cause, reproduced** (KJFK seed 12345, 1280×720): the gap to the bottom 34 px with nothing selected,
    160 with one aircraft, 225 with two, 260 after a line; the log 203, 77, 12 px high.
  - **After, the same steps:** gap 0 at each; the log 203, 152, 152 px. Scrolled up (also 1 px at a time)
    it stays there, the button counts, and a click goes back to the bottom.
  - **Tests, red first:** `log-follow.test.ts` (5: a shrink, a scroll up, a growth, back at the bottom, stays
    stopped); `event-log.test.ts` `logShows` (4); `radio-log.test.ts` (4: what quiet leaves out is in the
    radio log; R, T and exits still echoed); `params.test.ts` `?log=` (2).
  - **Quiet in the browser:** 5 lines in the log, 9 in the radio log, pilots' calls and a typed taxi only there;
    a refused taxi and `tower exits` in the event log.
  - typecheck exit 0; `npm test` **1392 of 1392** (1377 before); build exit 0.
  - **Not run:** smoke and soak: they drive the sim directly, and no sim code changed.
  - **Not verified: Q's play,** and quiet with voice on.

- [x] 3A.24 — 31L from the Zulu pad — done 2026-12-15 (me, inline on main; committed 9075a75). Decisions
  in Deviations "3A.24". Verified:
  - **Route test** (`route-kjfk.test.ts`, the 31s and the 4s): red first, from the pad "taxiway Z doesn't
    lead to runway 31L's departure line in the direction of travel"; green with the line alone. From J,
    `taxi 31L via Z` still `line31L` at `h8025529445`.
  - **Session test** (`departure-line.test.ts`, the 4s): from the pad, `taxi 31L via Z, monitor tower`:
    tower-accepted, took-off; onto 31L at `n8025529447 → n8025529448`, never by the J side's hold.
  - **Re-baselined** (Q, "yes, go ahead"): 3B.10's "not to 31L" from the pad, now the pad's own line, its
    turn-on-the-spot refusal still pinned from Z just across 31L northbound; 3B.9's limit from the pad,
    now a taxi to 31L. My plan predicted only the second.
  - `kjfk.test.ts`'s 31L lines gain `line31L-Z`; `npm run validate-airport -- KJFK`: 0 errors, 0 warnings.
  - typecheck exit 0; `npm test` **1296 of 1296**; smoke **6 of 6**, takeoffs as at 3A.20 (4s 52, 50, 56;
    31s 72, 52, 60); **soak 10 of 10**, collisions 0, gridlocks 0, jammed 0, takeoffs **954** seed for seed
    as at 3A.20. Ramp-safety's T4 alley timed out beside the seeds (170 s against 120 s; known, Q
    2026-12-12).
  - **Not verified: Q's play.** On the 4s: a plane to the pad, then `taxi 31L via Z`.

- [x] 3D.2 — Time the pipeline, and the pauses inside a line — done 2026-12-13 (me, inline on main;
  committed c4f45f9). Q widened it 2026-12-13 (PLAN.md). Decisions in Deviations "3D.2". Verified:
  - **Part A, the measure** (`transmit.test.ts`, fake clock, PLAN's acceptance): a reply behind a 3 s
    line 2350 ms end to end, 1550 pipeline; a 5 s pause 6550 / 1550; a clear frequency equal, answered
    before and after the mic gap. JBU11 behind DAL4's readback: 3220 / 720. `voice-report` on Q's
    2026-12-12 log: "pipeline … no data: the log is from before 3D.2", release to answer 1.32 / 2.15 s.
  - **B1, gaps in play:** `radio-audio.test.ts` (a late chunk counts its silence: 2 gaps, 295 ms; a
    play after a cut starts from none); line rows refuse a row without `gaps`; `voice-report` test.
  - **B2, the probe** (2026-12-13, ≈$0.24: $0.233 for the lines by the meter's rates, the printed
    total cut off by my `tail`; over the $0.15 estimate, under the $0.30 cap): `pacing.test.ts` (the
    sink's scheduling on a trace; silences); results `spikes/voice-loop/results/pacing/summary.txt` and
    `traces.json`, WAVs `spikes/voice-loop/samples/pacing/` (gitignored): (a) 0 gaps in 60 lines,
    (b) 48 silences ≥250 ms inside the audio, (c) a prebuffer only adds delay.
  - **The cap:** `pause-cap.test.ts` (a 600 ms pause to 150 with the sound either side unchanged, split
    across chunks, the lead-in, -45 dBFS), `params.test.ts` (`?pausecap=`), the sink test (no empty chunk
    scheduled). On the probe's recordings (`--analyse`, free): silences left Sebastian 0, Derrick 0,
    Gary 1, Daniel 0, Rob 0, Russell 0; `-capped.wav` per line to listen to.
  - **The hyphen variant** (`--variant hyphen`, $0.1792, cap $0.25): 8 lines × 6 voices; silences
    as-is → hyphen: Sebastian 1 → 0, Derrick 3 → 0, Gary 5 → 5, Daniel 16 → 13, Rob 9 → 7, Russell
    3 → 4. Results `hyphen-summary.txt`, `hyphen-traces.json`.
  - typecheck exit 0; `npm test` **1292 of 1292**. Not run: the soak (nothing in the sim changed).
  - **Not verified: Q's ear.** Play with `?pausecap=150` and without; the session's `voice-report`
    shows the pipeline times and any gaps.
  - **In play (Q's 31s session, 2026-12-15, 39 min, `session-2026-12-15T02-46-24.640Z.jsonl`):** gaps
    mid-line 0 of 267 airings (no browser stalls either); pipeline median 1.02 s, p95 1.92 s (ok on
    both); release to answer p95 7.75 s with the waits.

- [x] 3A.20 — A wingspan from traffic on a nearby lane — done 2026-12-13 (me, inline on main;
  committed 3c7d1d2). Scope and decisions in Deviations "3A.20"; traces in `investigations/3a20-kjfk-collisions.md`.
  Verified:
  - **K/B/J test** (`traffic-converging.test.ts`, "a triangle", the 4s): red on main at tick 144 (the
    run's own 143), red again after the first fix (the occupied-node stop, probed), then green. A probe
    showed AMX467 holding 101.1 m short of K/B before and after BAW8744's nose passes (was 50.0).
  - **B/Q test flipped** (`traffic.test.ts`, Q): it pinned a gridlock; now the waiter stops more than
    80 m short (83.2, probed; 57 before) and both get through without touching. Red on main by
    construction (main gridlocks there).
  - typecheck exit 0; `npm test` **1269 of 1269**; smoke **6 of 6** (4s seeds 1–3 took off 52, 50, 56;
    31s seeds 1–3: 72, 52, 60).
  - **The reproducer** (4s, load 0.9, seeds 1–3, 120 min, releases 0.4, traffic manager peak): seed 1
    ran 120 min clean (it collided at t17543 on main); seeds 2–3 clean.
  - **The 4s soak at its peak** (seeds 1–10, 180 min, releases 0.4, traffic manager peak): **9 of 10.**
    Seed 5 collides at t79433 (3A.23, pre-existing: identical in isolation on main, 3 of 12 timings).
    The other nine took off 747 (main 749); zaps 20 → 11; wall about 5–20% longer.
  - **The 31s soak** (`npm run test:soak`) **10 of 10**, collisions 0, gridlocks 0, jammed 0; **takeoffs
    976 → 954**: 106, 81, 92, 89, 107, 93, 98, 93, 94, 101 (seed 9 −12, seed 3 −6, seed 1 +4).
  - Not done (Q): a test at F's connector (the router never takes the unnamed connector, so no
    clearance puts an aircraft there; 15 of 15 4s sizing runs without `avoid` were clean on main).
- [x] 3A.14 — The 4s at KJFK — done 2026-12-12 (me, inline on main). Q's verdict in play **pending**.
  Decisions in Deviations "3A.14"; the crossing failures in `investigations/3a14-4s-crossings.md`. Verified:
  - **Data** (`KJFK.overrides.json`): `validate-airport` 0 errors, **0 warnings** (the 3 old ones were the
    approach holds, now kind `approach`). Q checked line4L and the 4R exits on rendered map images.
  - **Tests, red then green:** the approach holds bind as runway holds in the 31s and not in the 4s
    (`kjfk.test.ts`); an arrival off 4R by FA is clear only past n5607488399 (`tower.test.ts`, KJFK 4s: red
    at 176 m short); `clearOf` off its taxiway is rejected (`validate.test.ts`); tower doesn't cancel an
    approval the aircraft can't stop short of (`tower.test.ts`, TEST); the bot avoids F's connector in the
    4s only (`flows.test.ts`). **Written after the data, checked by breaking it:** the 4s' shape and lines
    (`kjfk.test.ts`: red with an exit removed); a taxi to 4L takes K1's lane, "… K K2" K2's (red on my
    wrong guess first). **Not seen red:** the 4s session test (`session.test.ts`; fails on the 31s by
    construction); `setup.test.ts` (updated).
  - **Updated tests:** kjfk's hold tests read the index's resolved holds; the pinned warnings are now none.
  - **Sizing** (`soak-sweep --config 4s`, seeds 1–3, 120 min, releases 0.4, traffic manager peak; of 40/41):
    0.6: 23.5 landed / 22.3 took off an hour, delay 25 min; 0.7: 27.2 / 24.8, 38; 0.8: 31.2 / 28.3, 65; 0.9:
    31.4 / 25.8, 133, one collision (3A.20); 1.0: 34.3 / 30.3, 167. Peak set at 0.75: **30 and 31**.
  - **The failures found and fixed on the way:** unauthorized crossings of 31L (tower cancelled approvals by
    time alone; 3 of 15 runs), then the bot's throws and a 31s safety failure from my first two versions of
    that fix (the investigation has each); collisions at F's connector (the bot avoids it in the 4s) and FA
    beside 4R (`clearOf`). Left: the K/B/J triangle (two B789s, 40–54 m): 3A.20.
  - typecheck exit 0; `npm test` 1268 of 1268; **smoke 6 of 6** (4s seeds 1–3: took off 52, 55, 54, landed
    59, 57, 59; 31s seeds 1–3: 64, 62, 54, unchanged).
  - **Soak 10 of 10** (31s), jammed 0, collisions 0: takeoffs seed for seed as at 3A.18, 976; the T4 alley
    passed this time.
  - **In a browser** (KJFK, seed 12345): setup lists the 31s and the 4s, the 4s' levels from their data (peak
    30/31); a busy 4s session shows "4R ARR · 4L DEP · 31L DEP", 4R green and 4L/31L blue, strips "4L/31L",
    an arrival off 4R by F; the ATIS reads wind 040° at 10, "Landing 4R, departing 4L and 31L".

- [x] 3B.11 — Gentler missed windows — done 2026-12-12 (a helper in a worktree; finished, reviewed and
  merged by me). Q's pick in play **pending** (`?misses=late` or `short`; strict stays the default until
  then). Decisions in Deviations "3B.11". Verified:
  - **The modes** (`tower.test.ts`, 7 tests): a tower-caused miss at the front in `late` goes inside the
    grace, recorded, not a miss; past the grace re-timed; `short` re-times 5 min on, a whole minute; a
    player's miss re-timed in every mode. The first was seen red; the others were checked by mutation
    (the grace ignored, 600 s always, `missIsPlayers` forced true: each failed), the `strict` case of the
    player's-miss test never red (today's behaviour). `?misses=` (`params.test.ts`, 3): red then green.
    `RunOptions.missedWindows`: red then green. `session.test.ts`'s plumbing test not seen red.
  - **Mine, finishing it:** in `late` the soak's rolled-outside check counted the late launches as sim
    faults (seed 2: 4, the same 4 callsigns, 9–89 s past the close). `rolledOutsideWindow` (run.ts) lets a
    recorded late launch inside the grace through; +1 test, red (not a function) then green. Seed 2 `late`
    rerun: 0 outside, all else identical.
  - **Measured** (soak settings, 180 min, full peak; the soak's bot):

    | seed | takeoffs strict / late / short | missed (the bot's) | missed after tower took it | late launches |
    |---|---|---|---|---|
    | 1 | 102 / 101 / 108 | 10 (4) / 10 (7) / 6 (4) | 1 / 0 / 1 | 0 / 1 / 0 |
    | 2 | 81 / 85 / 102 | 23 (11) / 18 (8) / 10 (5) | 10 / 7 / 6 | 0 / 4 / 0 |
    | 3 | 98 / 101 / 106 | 10 (4) / 4 (0) / 7 (2) | 5 / 0 / 3 | 0 / 2 / 0 |

    No failures, nothing rolled outside after the fix. **The acceptance's "mostly gone" is half met:** in
    `late` misses after tower took the aircraft go 16 → 7, all 7 on seed 2 (past the grace or the player's).
    `short` gives seed 2 its takeoffs back (102; 3A.19 alone 106).
  - In its worktree, idle: typecheck exit 0, `npm test` 1252 of 1252 (the helper's 4 failures were
    timeouts beside soak-length runs). Merged: see the batch's checks.
- [x] 3C.1 — ATIS — done 2026-12-12 (a helper in a worktree; reviewed and merged by me). Q's look in play
  **pending**. Decisions in Deviations "3C.1". Verified:
  - **Sim** (`src/sim/atis.ts`, `atis.test.ts`): the letter advances every 40–70 min, deterministic per
    seed, Z wraps to A, in the state hash: red (no module) then green. A check-in carries the current
    letter, also after a change: red (`atis: null`) then green. C9 still overrides: green from the start
    (a guard).
  - **Web** (`src/web/game/atis.ts`, `atis.test.ts`): the readout names the configuration's runways (red
    then green), the wind stays 290–340° for 31s over 40 seeds × 3 letters, deterministic. The status bar's
    `atis` field: red then green. The log's "ATIS: information P is current": not seen red.
  - **Updated tests:** `ramp.test.ts` (check-ins now carry the letter), `ramp-turnaround.test.ts` (ignores
    `atis-changed` over two hours at a gate), `manual-test.test.ts` (the check-in cue has ", information X"),
    `status-bar.test.ts`. **The doc twin** (`docs/phase1-manual-test.md`, mine): the two check-in cues show
    information E; times unchanged.
  - **In a browser** (the helper; KJFK, seed 12345): `ATIS V ▸` opens the readout (I looked at the
    screenshot: information V, 14:00, wind 310° at 10, overcast 1,500, altimeter 29.76, "Landing 31L and 31R,
    departing 31L and 31R", two NOTAMs); Esc closes it. Not checked: it doesn't refresh while open.
- [x] 3D.3 — Interpreter accuracy to 90% — done 2026-12-12 (a helper in a worktree; reviewed and merged
  by me). Decisions in Deviations "3D.3". Verified:
  - **Lines 21/22 expect a refusal** (Q): `Line.refusal` (fixture.ts, script.md's expected kept and
    pinned), `scoreRefusal` (exact only when no command came; +2 tests), a test that KC and KK aren't
    KJFK's. Scored lines stay 33.
  - **Paid runs** (`--variant terse`, the current prompt, unchanged), from the run logs: run 1 **33 of 33**
    exact ($0.0364; lines 19, 23, 29 right; 21/22 refused, "no taxiway KC/KK at KJFK"); run 2 **31 of 33**
    ($0.0361; 19 dropped `at KE` and added `hs 31R`; 29 echoed the readback's `via B J`). Total **$0.0725**.
    Run 1's header said "31 scored" (a print bug fixed before run 2; its score line says 33/33).
  - No prompt change: acceptance met without one. Run-to-run variance: 33 vs 31 on the same prompt.

- [x] 3A.18 — Gates for the traffic a terminal gets — done 2026-12-12 (built 2026-12-11 on branch
  `3A.18-on-main`, held for its soak; cherry-picked onto 3A.19 and finished inline on main). Q's verdict in
  play **pending**. Decisions in Deviations "3A.18". Verified:
  - **The build** (2026-12-11): `traffic-by-size.test.ts` and `turnaround-time.test.ts` new; `traffic`,
    `warm-start` and `ramp-turnaround` tests updated.
  - **`willPushBack` by size** (the open note): an arrival on its way in counts as a future pusher by its
    own size's share. +1 test in `ramp.test.ts` ("by its own size's share"). Its first case was red before
    the change; the second wasn't seen red (the run stopped at the first). Green after.
  - **The scripted manual test** (`manual-test.test.ts`, `docs/phase1-manual-test.md`): failed on 3A.18 +
    3A.19 (it passed on main and on 3A.18's old base). WJA3571 pushes 41 s later (1:56, was 1:15), so it
    holds short of 31L at Z (7:55) 4 s after JBU7953 holds short of 31R at W (7:51); the test matched
    cues in the doc's order only, missed JBU7953's, and never asked its crossing. Q: each aircraft's steps
    in order, the two interleaved. Test and doc changed so, times re-derived; it passes on main (old order)
    and on 3A.18 (new).
  - typecheck exit 0; `npm test` 1239 of 1239; smoke 3 of 3, jammed 0.
  - **Soak 10 of 10,** jammed 0, collisions 0, lost 0: takeoffs 102, 81, 98, 93, 109, 92, 97, 93, 106,
    105 = **976** (3A.19 alone 964). Its suite failed one other test by timeout: ramp-safety's T4 alley
    (152.8 s against 120 s, beside the ten seeds). Alone: 60.2 s on 3A.18, 60.4 s on main. Contention.
  - **Seed 12345 at busy, T8** (`investigations/3a18-t8-scan.mjs`), main → 3A.18: arrivals waiting for a
    gate 125 min → 1 (longest 55 → 1); every other terminal 0 both.
  - **Stand use** (`investigations/3a18-stand-use.mjs`; the soak's harness and bot, 180 min, seeds 1–3,
    main → 3A.18; capacity: 3A.18's stands filled at once, `atOnce`; widebody use = widebodies at gates /
    `atOnce.wide`, all = everything at gates / both):

    | busy | atOnce wide/narrow | wide use mean | wide p95 (max) | all use mean | widebody arrival-min with no gate |
    |---|---|---|---|---|---|
    | T1 | 5.2 / 2.8 | 0.31 → 0.23 | 0.97 → 0.58 | 0.20 → 0.21 | 0 → 0 |
    | T4 | 30 / 19 | 0.28 → 0.12 | 0.63 → 0.27 | 0.20 → 0.13 | 3 → 0 |
    | T5 | 0 / 24.4 | – | – | 0.27 → 0.18 | 0 → 0 |
    | T7 | 4.0 / 4.0 | 0.11 → 0.24 | 0.50 → 0.75 | 0.18 → 0.21 | 0 → 0 |
    | T8 | 10.4 / 18.6 | 0.38 → 0.13 | 0.87 → 0.67 | 0.19 → 0.15 | 20 → 0 |

    | peak | | | | | |
    |---|---|---|---|---|---|
    | T1 | | 0.47 → 0.45 | 0.97 → 0.97 | 0.32 → 0.38 | 0 → 0 |
    | T4 | | 0.43 → 0.22 | 0.83 → 0.47 | 0.30 → 0.23 | 1 → 0 |
    | T5 | | – | – | 0.41 → 0.32 | 0 → 0 |
    | T7 | | 0.26 → 0.36 | 0.75 → **1.25** | 0.35 → 0.43 | 0 → **10** |
    | T8 | | 0.49 → 0.29 | 0.87 → 0.77 | 0.24 → 0.25 | 38 → 10 |

    Narrowbody arrivals never waited for a gate, either tree. None chronically full; T7 at peak is the
    tightest: at or over its widebody count 37 of 540 sampled minutes (`atOnce` is a greedy fill, so the
    ramp sometimes fits one more). The peak runs reproduce the soak's seeds 1–3 exactly.
  - **Seed 2** (`investigations/3a18-soak.md`, "Seed 2"): 106 → 81, all on 31L; release windows, not the
    ramp; logged under 3B.11 (PLAN.md), Q.

- [x] 3A.15 — Declutter — done 2026-12-11 (a helper in a worktree; reviewed and merged by me).
  Q's verdict in play **pending**. Decisions in Deviations "3A.15". Verified:
  - **The radio log filter** (`radio-log.ts` `filterLog`, `filterLabel`): +3, red then green.
  - **`?` toggles help, Esc closes it first** (`hotkeys.ts`): +1, red then green.
  - **The status bar** (`status-bar.ts`): the notice names its departures, three then "+n", only
    those held; `OUT n/limit`, orange only while metering holds (`sim.ts` `gateMetering`, read-only).
    +2, red then green.
  - **In a browser** (KJFK, seed 12345, busy): the help screen opens on `?`, two columns, opaque, the
    colour key in it; the corner has Fit airport and the licence; `OUT 6/10` shows. The helper saw the
    log's "· JBU1441 only" on TEST. **Not tried:** the ground-stop notice and the orange OUT (unit
    tests only).
  - Mine, merging: the help's tug line says T again calls it off (3A.17); an import's spacing.
  - typecheck exit 0; `npm test` 1234 of 1234 with the others; smoke and the full soak, with 3A.18.
- [x] 3A.16 — The report says who — done 2026-12-11 (a helper in a worktree; reviewed and merged by me).
  Q's verdict in play **pending**. Decisions in Deviations "3A.16". Verified:
  - **The rows** (`report.ts`, `details`): `report.test.ts` +3. Each count names its aircraft, and the
    delay by aircraft, biggest first: red then green. A row with nothing to list has no details: it
    passed at once, so checked by breaking `listed()` (3 failed) and restoring it.
  - **The session log** (`session-log.ts`): a report row's `details`, checked, old rows still valid. Red
    then green.
  - **In a browser** (KJFK, seed 12345, busy, about 6 min played): the ATC delay row opens to ten
    aircraft, "JBU4261 6 min: waiting for you 6" first. Two fixes from looking (mine): the bottom-left
    box drew over the opened report's buttons (the map is `position: fixed`, its own stacking
    context), so it hides while a report is up; and the delay's total floated mid-row, so cells align
    to the top.
  - typecheck exit 0; `npm test` 1234 of 1234 with the others.
- [x] 3A.17 — Cancel a tug — done 2026-12-11 (a helper in a worktree; reviewed and merged by me).
  Q's verdict in play **pending**. Decisions in Deviations "3A.17". Verified:
  - **Called off** (`tow.ts` `cancelTow`, a `tow-cancelled` event, the log's "DAL4: tug called off"):
    `tow.test.ts`, red (it was refused, "a tug is already on its way") then green: the tug's record and
    its `rules.tows` entry are gone, `DAL4 taxi 27 via A` is taken, and no tug comes.
  - **Under tow, refused:** "under tow: it can't be called off". The old refusal test was changed; red
    then green. `event-log.test.ts`: the log line, red then green.
  - **In a browser:** not tried. The only stopped aircraft was on a ramp lane, where a tug is refused,
    correctly. Q to try it in play.
  - typecheck exit 0; `npm test` 1234 of 1234 with 3A.15, 3A.16 and 3A.18; `npm run test:smoke` 3 of 3
    (the bot never calls a tug); the full soak 10 of 10, with 3A.18.
- [x] 3A.19 — Neighbours that can't push — done 2026-12-12 (me, inline on main; committed 20534bc). No play
  check: it's the ramp's own. Decisions in Deviations "3A.19". Verified:
  - **The streams** (`rampSpawns`, `choosePlan`/`wayOutBlocker` with departures, `keepsWaysOut`):
    `ramp.test.ts`, T1 g632238190/191 (B77W) and T4 g1010401581/583 (B738/B739). Red on main (spawned at
    the other gate of each pair beside a departure held at its gate), green after; without one held, both gates are used.
  - **Re-picking a blocked push** (`startPushback`, `admitPush`, `staysPut`): T8 g1011515877, an E175,
    a B77W parked at g1011515879 after it: red (no pushback in 5 min), then green (plan 2, swinging into
    g1011515876; g1011515878 freed).
  - **The harness** (`'push deadlock'`, `pushDeadlockS` 60): two B77Ws at the T1 pair (placed by
    addAircraft, which still allows it), both jammed; one alone, nothing. Red, then green.
  - typecheck exit 0; `npm test` 1230 of 1230 (main 1226, +4); smoke 3 of 3, jammed 0.
  - **Soak 10 of 10, jammed 0;** takeoffs 926 → 964 (seed 1 88→95, 2 93→106, 10 85→106; 4 89→85, 9 92→90).
    The first run failed two by timeout (soak-04 2105 s against 1800 s; ramp-safety's T4 alley 145 s
    against 120 s): a probe of mine was running alongside. Rerun alone: 744 s (the same line), 71 s.
  - **Scan, seeds 1, 4 and 10** (`investigations/3a18-seeds-scan.mjs`): `ready` departures blocked by a
    departure 200 / 39 / 91 min on main → 0 / 0 / 0; no mutual blocks. What's left of `ready` is
    arrival-bound entrances (the bot's arrivals).
  - **3A.18 on top, soak 10 of 10,** jammed 0: 976 takeoffs (3A.18 alone 894). Seed 2 still 81 (23 missed
    windows, the most ATC delay): 3A.18's to look at.
- [x] 3B.10 — Staging the 31L line — done 2026-12-11 (me, inline on main). Q's verdict in
  play **pending**. Decisions in Deviations "3B.10". Verified:
  - **The lines** (`KJFK.overrides.json`): KJFK validates, with the same 3 warnings as before.
    `route-kjfk.test.ts`: `via J JA`, `via J JB`, `via J Z` and plain `via J` reach their lines. Red then
    green.
  - **Tried in memory first:** Z, JA and JB all handed off, with and without arrivals on 31L: all took
    off in the order tower took them, no conflicts, no go-arounds.
  - **Stepping aside** (`tower.ts` `decideDepartures`): an early plane handed off on JA waits while two
    on Z take off, then goes inside its window. Red (it went first, holding them) then green.
  - **Zulu** (`route.ts` `tryWayIn`): `taxi 31L via Z` from Zulu is refused; to 31R still works. Red then
    green.
  - **Older tests changed:** `kjfk.test.ts` pinned 31L's one line; my 3B.9 test drew onto JA expecting a
    limit, now a taxi to 31L.
  - **The bot never uses JA or JB,** but its runs changed: release times are set from the shortest
    taxi to any 31L front, and JA and JB are a little nearer, so some come a minute earlier.
  - **Soak 10 of 10** at full peak: 926 takeoffs, 51 zaps, jammed 0 (3B.7's: 945 and 60). One of its slow
    tests (ramp safety, 100 seeds) timed out at 120 s with Q playing alongside; alone it passes in
    53 s, and 55 s before this change.
  - typecheck exit 0; `npm test` 1214 of 1214.
- [x] 3B.9 — Handoffs that work — done 2026-12-11 (me, inline on main). Q's verdict in
  play **pending**. Decisions in Deviations "3B.9". Verified:
  - **The front of a line** (`route.ts` buildPath; `apply.ts` `clearedAs`): red then green, on TEST and
    at KJFK. The playtest's case: `AIC2941 taxi via Z hs 13R`, then `contact tower`: tower takes it,
    and it takes off. From Zulu, the same limit stays a limit, before the runway.
  - **Drawn routes** (`say-route.ts`): drawn past 31L's front, `D1 taxi 31L via Z`; at JA, `hs 31L`.
    Red then green. Two older tests pinned TEST's runway as 18; it's 36 now, the end in use.
  - **Handoffs refused** (`apply.ts`): red then green, tower and ramp, and the reason given with a
    taxi back from tower. Four older tests pinned the old rule (a handoff kept with no clearance)
    and were changed to clear the plane first; the ramp's header said so too.
  - **Unauthorized crossings:** the log line, the map's `alert`, and the 30 s on the map. Red then
    green (the timing, by switching it off).
  - **Automatic handoffs** (`sim.ts` `autoHandoff`, `SimOptions.autoHandoffs`): both kinds taken with
    it on, none with it off. Setup, URL (`?handoffs=auto|said`), session: red then green.
  - **In a browser** (headless): the Assists checkbox, off by default; ticked, Start writes
    `handoffs=auto`; the session runs, no page errors. **Not tried there:** drawing past the front,
    and the red ring (the driver can't aim at map positions); unit tests cover both.
  - typecheck exit 0; `npm test` 1211 of 1211; `npm run test:smoke` 3 of 3, the same lines as before.
- [x] 3B.8 — Playtest B — done 2026-12-11 (Q played; me, notes). No code changed. Notes:
  `investigations/playtest-b-2026-12-11.md`. Decisions in Deviations "3B.8".
  - **Session:** KJFK, busy, ground stops on, seed 13, HEAD 640fdd3. 1:22:23 played; mouse, typing and
    voice (208 commands). Ended by Q, with the report: 31 departures, 37 at gate, 7 unauthorized
    crossings, 1 gridlock, 7 tows, 4 missed windows (yours: 4), ATC delay 242 min.
  - **Verdicts (Q's words where given):**
    - 3A.5 report (first seen): "reads well"; wants who caused each count, perhaps expandable → **3A.16**.
    - 3B.1: no notes raised beyond 3B.2's.
    - 3B.2: a miss at the front "is kind of brutal" → **3B.11**.
    - 3B.3: JA/JB can't hold planes, and Zulu is "very finicky" → **3B.10**, BACKLOG.
    - 3B.4: "the gate holds were hard to anticipate, but yeah i had some backed up sections" → **3A.15**.
    - 3B.5: "felt like a lot, right on the edge of manageable"; numbers stand. Whom a stop holds
      wasn't clear → **3A.15**.
    - 3B.6: magenta "definitely noticed it"; no objection to the delay.
    - 3B.7, 3A.12, 3A.13: "those are looking good". 3D.4: no notes raised.
    - Tows and the gridlock: not the game's fault; often an arrival at the ramp left unhanded.
  - **Notes routed (Q's OK):** PLAN 3B.9 (handoffs that work; unauthorized crossings you notice),
    3B.10 (staging the 31L line), 3B.11 (gentler missed windows), 3A.15 (declutter: the two playtest A
    backlog items, the ground-stop notice, gate holds you can see coming), 3A.16 (the report says
    who), 3A.17 (cancel a tug). BACKLOG: click-routing to Zulu.
- [x] 3B.7 — The soak at full peak — done 2026-12-11 (me, inline on main).
  Decisions in Deviations "3B.7". Verified:
  - **The gate:** `npm run test:soak` **10 of 10**, 180 min each, at 1.0 of the peak with its release times
    and new ones (19 of 19 with the slow tests; 19 min on battery). Jammed 0, collisions 0, lost 0.
    480 released takeoffs, every roll inside its window. 945 takeoffs, 60 zaps; the last load-1
    sweep's were 955 and 109.
  - **It took two runs.** The first was 8 of 10, both the test's doing: seed 5 ran past its 15 min
    limit (30 now), and seed 10 was the new "stuck" rule's (below).
  - **The deadlock** (`ramp.ts` `getsByEntrances`): `ramp.test.ts` +3. Two reproduce the soak's cases,
    at G and HB, red without the fix and green with it. One: with only a gate past it left, it's
    still given that.
  - **"Stuck"** (`harness.ts`): +2, red then green. One waiting out a release isn't, nor the one behind
    it; an arrival with no gate still is.
  - **The window check** (PRD §9.3): a soak fault (`soak.test.ts`, red then green), and in
    `scoring-path.test.ts`: one tower takes with 5 min or more of its window left makes it.
- [x] 3B.6 — Delay accounting — done 2026-12-11 (me, inline on main).
  Q's verdict in play **pending**. Decisions in Deviations "3B.6". Verified:
  - **The rule** (new `src/sim/delay.ts`; `rules.delays`, `cantGo`, `trapped`), counted once a second
    after everything moves. `delay.test.ts` 20, most red then green. They cover PLAN's five:
    - a release-time wait isn't charged, at the front or on a pad (nor a ground stop, with those, or
      at its own hold); parked on past the time to go, it is;
    - sitting at the hold-short with no handoff is, and an unrequested crossing;
    - a window missed for the player's delay is theirs; one it would have missed anyway isn't.
  - **Mutations:** 12 of its rules broken one at a time. 7 were caught; the other 5 had no test, so each
    got one, and all 12 are caught now.
  - **Metering's cause** follows the same rule (`metering.test.ts` +1, red then green).
  - **Seen:** the report, the log line and the map's role, tests red then green. In a browser (headless):
    a departure early for its release is magenta, and blue again once it's time to go; three 777s
    with no gate at T8 are magenta; the report has both rows; no page errors.
  - **Believable?** The bot at 0.3 of the peak, 70 min: **0.1 min** charged across 29 flights (PRD's rule
    gave 40). At load 1 with peak's release times, 100 min: 175 min across 124 flights: 92 of gate
    holds, 61 stuck in line, 14 waiting for a new time, 7 waiting for an answer. The five most
    charged read by hand, and fair: mostly the bot leaving an early departure at the front.
  - **Speed:** about 1% slower over a 40 min session. It was twice as slow at first: the gate check listed
    every gate an arrival could use, every second. Now it stops at the first (`ramp.ts` `noGateFor`),
    and gave the same answer all 18,965 times in two runs.
  - **No change in behaviour:** soak seeds 1–3 the same, line for line.
- [x] 3B.5 — The traffic manager — done 2026-12-10 (me, inline on main, with 3B.3).
  Q's verdict in play **pending**. Decisions in Deviations "3B.5". Verified:
  - **Issuing** (new `src/sim/traffic-manager.ts`; `SimOptions.trafficManager`): its own generator and a
    clock for each kind, before tower each tick. `traffic-manager.test.ts` 12 in all. Among them:
    none without the option; each kind only if asked for, each for one that's out, whole minutes,
    8–15 min, repeatable (8 seeds each); one stop at a time, lifted on time; a new time is always
    later; and trapped ones hit 10% ± 3% of 2,000 (fails, by mutation, with no sparing).
  - **A ground stop** (`tower.ts`, `ramp.ts`, `waiting.ts`), red then green but the second:
    - **acceptance:** with busy's numbers on KJFK, one it's issued for reaches 31L's front, tower
      takes it, and it isn't lined up until the stop lifts; then it takes off;
    - one lining up goes, and one bound elsewhere is untouched;
    - a window closing under it isn't a miss, and gets a new time when it lifts;
    - ramp keeps one at its gate while another pushes.
  - **Seen:** status bar, strips, card, log: tests red then green. Radio silent.
  - **Hard mode** (`setup.ts`, `params.ts` `?groundstops=on`, `session.ts`): tests red then green.
  - **In a browser** (headless, a scratch copy with the waits cut short): the checkbox, the notice, the
    flags and the log. It found two faults, both fixed:
    - ramp's draw at check-in overwrote a release time given on the ramp (a test, red then green);
    - in a small window the notice pushed tower's crossing requests off the bar. It shrinks now.
  - **Bot:** `bot.test.ts` +1, red then green.
  - **Soak:** **10 of 10**. The 0.75 sweep identical to 3B.3's, wall time aside (load 1's too, before the
    change to hard mode).
  - **Opt-in sweeps** (`soak-sweep --traffic-manager busy|peak`, `--ground-stops on`):
    - **busy** (0.75, `--releases 0.3`): 10 of 10. 89 new release times in 30 h.
    - **busy with ground stops:** 9 of 10. 31 stops in 30 h, 93 new release times; takeoffs 831, zaps
      22. Seed 10 ends in a gridlock: the collision fix's standoff.
    - **peak** (load 1, `--releases 0.4`): 10 of 10. 170 new release times in 30 h.
  - **Before Q's change** (half of restrictions were ground stops: 2 an hour at busy), busy's zaps were
    39, and 27 of those had spent over half their last 10 min behind one held for a stop or a release.
    17 of its 155 hits were trapped planes.
- [x] 3B.3 — Out of the departure line — done 2026-12-10 (me, inline on main, with
  3B.5). Q's verdict in play **pending**. Decisions in Deviations "3B.3". Verified:
  - **Stored handoff** (`commands.ts` `handoffStands`; `apply.ts`; `understood.ts`):
    `departure-line.test.ts` +1, red then green; `understood.test.ts` +1.
  - **Taken back** (`tower.ts` `recallable`, `recallDeparture`; `apply.ts`): `departure-line.test.ts`
    +4 at KJFK. Red then green: 31L's front to Zulu across the runway, the next becoming tower's;
    31R's front unable, still tower's, and it takes off. **Acceptance:** the third, short of J, exits
    for the penalty box and the fourth moves up. Anything but a taxi goes unheard.
    - Voice lists it (`context.ts`, +1 red then green), and a map click routes it.
    - `tower.test.ts`: "waiting at the hold" now refuses a taxi it can't follow, rather than not
      hearing it. Q's change.
  - **Metering** (`metering.ts`): +1, red then green.
  - **Bot** (`park`, `recheckParking`): `bot.test.ts` +2. 3B.2's deferred-handoff test now waits 90 s
    rather than 10 min, which it would park for.
  - **Soak:** **10 of 10**. 0.75 and load-1 sweeps identical to the collision fix's. With releases
    0.3: missed windows 20 → 14, takeoffs 837 → 840, zaps 12 → 14. JBU1460, zapped waiting at the
    front, still is: predicted otherwise.

- [x] 3B.4 — Ramp metering — done 2026-12-10 (me, inline on main; committed as 26adc89). Q's verdict in
  play **pending**. Decisions in Deviations "3B.4". Verified:
  - **Probe first** (scratch, the soak's bot at HEAD d5cc647, seeds 1–4, after 20 min):
    departures out of their gates and not airborne.
    - Load 1: median 8, 90th percentile 10, 95th 13, max 16.
    - Load 0.75: median 5, 90th 7, max 8.
    - My planned capacity (line length ÷ 60 m plus a pipeline) came to 34 or more, so metering
      would never have engaged. Q picked 5 per departing end instead.
  - **Metering** (new `src/sim/metering.ts`; `ramp.ts` `rampDecide`): `departureDemand`,
    `meterCapacity`, `backupCause`, `meterDepartures`; `RampState.metering`; `rules.gateHolds`
    (`getGateHolds`); the `metering` event.
    - `metering.test.ts` 2: capacity, demand. Red (no module), then green.
    - `ramp.test.ts` +2. Both were written after the code, so checked by mutation:
      - backed up: three departures stay at their gates, none pushes or calls, three `traffic`
        holds open, and they become `player` once the ones out have waited 30 s with no
        clearance. Fails with unlimited room (DAL1 pushes).
      - released one at a time, oldest first, each hold closing; metering off when all clear.
        Fails when it releases one extra.
      - My scenes were wrong twice: T1-3's pushback swings into T1-1 and T1-2, and DAL2 waits on
        T1's lane behind DAL1, whom no one clears. Neither was metering.
  - **Display:** `waiting.ts` `gate-hold` and `card.ts` (`card.test.ts` +2, plus `waitingOf` in
    the ramp test), red, then green. `event-log.ts` (`event-log.test.ts` +1), red, then green.
    Radio silent (`lines.test.ts` list +1).
  - **Checks:** typecheck exit 0; **`npm test` 1136 of 1136** (124 files). One run before that had
    10 timeouts, none an assertion: my sweep and probe, and Q's jobs, were loading the machine on
    battery. One of those tests ran alone in 65 s (67 s at HEAD without metering), so metering
    doesn't slow the sim.
  - **Soak:**
    - **`npm run test:soak` 10 of 10.**
    - **0.75 sweep:** all 10 lines identical to 3B.2's, wall time aside.
    - **Load-1 sweep** (`--loads 1 --seeds 1-10`), before (a worktree at d5cc647) and after:

      | | before | after |
      |---|---|---|
      | ran 180 min | 8 of 10 | 8 of 10 |
      | zaps (gridlock ones) | 30 (6) | 29 (7) |
      | takeoffs | 1003 | 999 |
      | landings | 1076 | 1076 |
      | go-arounds | 6 | 1 |

      - Both lose seed 3 (gridlock at tick 46751, AFR5231 and JBU4257) and seed 5 (collision at
        tick 86112, QTR3890 ramp's with QTR968 ground's), identically. **Pre-existing, not
        3B.4's.**
      - Seeds 1, 5, 7 and 10 changed, 1 most (zaps 5 → 4, takeoffs 114 → 109, go-arounds 5 → 0).
      - Metering was on 1.0–3.3 min a seed there, holding 4–5 departures, the longest 0.9 min;
        hold minutes 8.2 traffic's, 0.3 the player's.
      - Seed 1's new zaps aren't metering's: UAE7602 behind AMX7115 (an arrival waiting at its
        entrance), and JAL3706 (an arrival) in two gridlocks. AMX7115 and JAL3706 weren't held.

- [x] 3B.2 — Tower launches only inside the window — done 2026-12-09 (me, inline on main; not
  committed). Q's verdict in play **pending**. Decisions in Deviations "3B.2". Verified:
  - **The window** (`release.ts`):
    - `releaseWindow`, `RELEASE_RETIME_S` 600, `retimedReleaseTick`, `retimeRelease`.
    - The miss goes to `rules.missedReleases` (`getMissedReleases`), and the `release-missed`
      event fires.
    - `release.test.ts` +2, red (not functions), then green.
  - **Tower** (`tower.ts`), `tower.test.ts` +4:
    - Early at the front: LEAD1 holds `{release, opensTick 9000}`; FOLL2, still ground's, waits
      behind it. Red (it lined up), then green. My first expectation had FOLL2 held `behind` by
      tower, but tower only takes the one at the front hold.
    - Inside the window: LEAD1 rolls in [9000, 15000], then FOLL2.
      - Red: it rolled at 8966, 3.4 s early. `lineUp`'s estimate pads the line-up 10%, so the
        real roll came sooner.
      - Fixed in `startRoll`, which now also won't roll before the window opens: lined up, it
        waits out the few seconds. Then green.
    - Missed at line-up: the window closes 5 ticks after the tick it would line up without one.
      `release-missed` at that tick, a new time ≥ 10 min on, a whole minute, counted, no line-up,
      and it holds for the new window. Red (it lined up), then green.
    - Missed while taxiing (`checkReleases`, every tick): retimed at tick 101 when its window
      closed at 100. Once lined up, a release moved into the past isn't a miss, and it takes off.
      - Red, then green.
      - My first setup gave no crossing clearance for 18/36, so it never reached the line. That
        was the test's mistake; I added `cross 36`.
  - **Seen by the player:**
    - card `holdText` "waiting for its release window" (`card.test.ts` +1, red, then green);
    - log "… missed its release window: new release 15:07" (`LogContext.clock`, passed by the
      session; `event-log.test.ts` +1, red, then green);
    - radio: off the air (`lines.test.ts` silent list +1).
  - **Bot** (`bot.ts` `HANDOFF_LEAD_S` 60, `handOffDue`): `bot.test.ts` +1. A T4 departure with
    its window opening at 25 min is taxied with no "monitor tower", handed off at or after 24 min,
    and off inside the window, with no miss. Red (the handoff came with the taxi), then green.
  - **Soak, opt-in** (`RunOptions.releases`; `soak-sweep --releases <share>`, which adds
    `releases {share, missed, flights}` to each run's line only when given).
  - **Checks:** typecheck exit 0; **`npm test` 1129 of 1129** (123 files).
  - **Soak:**
    - **`npm run test:soak` 10 of 10.**
    - **Sweep** (`--loads 0.75 --seeds 1-10`): all 10 lines identical to 3D.4's, wall time aside,
      as predicted: no releases in the soak.
    - **Sweep with releases** (`--releases 0.3`, busy's share): 10 of 10, 180 min, no failure.
      - Takeoffs 846 → 831; landings 884 both; go-arounds 0 both.
      - 18 missed windows (18 flights, 0–4 a seed).
      - Zaps 12 against 13. I traced the two kinds not seen before:
        - **JBU1460** (seed 5): release 71400, window opening 68400. The bot taxied it with no
          handoff. It reached the front at 62441 and waited there; the bot handed off at 67800.
          The harness's unmoved bound zapped it at 68442. It's the PRD's cost of an early plane
          at the front. The bot has no pad strategy (3B.3, 3B.7). Not a sim fault.
        - **QTR1569** (seed 7): an arrival the bot hadn't cleared off 31R, stopped for traffic.
          The same kind as the baseline's arrival zaps, a different flight because traffic
          shifted.
        - The rest are the baseline's kinds.
  - **Not done:** a browser look. Q's play check carries it.

- [x] 3D.4 — Open routes: taxi to a clearance limit — done 2026-12-09 (me, inline on main; not
  committed). Q's verdict in play **pending**. Decisions in Deviations "3D.4". Verified:
  - **Stop distance** (`route.ts` `HoldPoint.aheadM`, `HOLD_SHORT_SETBACK_M` = 50,
    `taxiwayHoldPoint`; `stops.ts` `holdPointStop`):
    - `route.test.ts` +1: hs C on TEST's 200 m aTB-aC holds with `aheadM` 150. Red (no field),
      then green.
    - `sim.test.ts` +2:
      - DAL4 holds 150 m along aTB-aC, and continue releases it. Red (it stopped at aTB), then
        green.
      - Stopped by "hold" past that point, "hs C" holds it where it is. Red ("already past C"
        from `applyHoldShort`, which now uses `holdPointStop` too), then green.
    - A last edge shorter than 50 m stops at the node before: KJFK, via U, limit B (32 m edge).
      `route.test.ts` +1, green when written (the cap was already in).
  - **Resolving a limit** (`commands.ts` `Destination` kind `limit`; `route.ts` way-in `limit`,
    `reachesLimit`, `buildPath`): `route.test.ts` +6:
    - taxiway limit: red (no case), then green;
    - "doesn't meet": red on the wording, then green;
    - "meets C on A, before B", runway limit (stops on hAW), ambiguous on the E loop (my left-turn
      expectation was wrong, not the code), and "same point as an ordinary hs C": green when
      written.
  - **At the limit** (`stops.ts` `endStop`; `apply.ts` `applyContinue`): `sim.test.ts` +3:
    - arrives 150 m along aTB-aC: red (it rolled to aC), then green;
    - "continue" refused: red, then green;
    - a new taxi goes on from aC to ramp T2: green when written (`routeStartOf` already gave
      the node ahead).
  - **Corrections** (`commands.ts` `correctedEnd`, used by `apply.ts` and `understood.ts`):
    `sim.test.ts` +1. "neg hs TB" makes TB the limit (it arrives 350 m along aD-aTB); "neg to
    ramp T2" makes a ramp taxi. Red, then green. `copyTaxi` now copies a limit's target.
  - **Typed** (`terse.ts` `parseOpenTaxi`): `terse.test.ts` +2, and the "taxi via A" error case
    re-baselined. All three red, then green. The interpreter round-trip
    (`interpreter-commands.test.ts`, every terse test input through JSON and back) was red until
    the voice schema took the command's own shape; then green.
  - **Voice** (`schema.ts`, `answer.ts`, `prompt.ts`, `context.ts`, `lines.ts`, `names.ts`):
    - the readback ("Alpha, Bravo, hold short Delta and Charlie") and the context line:
      `lines.test.ts`, `context.test.ts`, written after the code (the typecheck needed it first),
      green;
    - the radio report at the limit: `lines.test.ts` +2 rows, red, then green.
    - `tools/interp-check/limits.txt`: five transcripts. `npm run interp-check -- --dry-run`
      (json and terse) and `npm run voice-regression -- --dry-run` clean. No paid run.
  - **Card, strip, log** (`card.ts`, `destination.ts`, `event-log.ts`): one test each, red,
    then green.
  - **Drawn** (`say-route.ts` `pullBack`, `limitsAt`, `SaidRoute.sentTo`; `route-draw.ts`
    `draftShape` `tail`/`stop`; `draw.ts`):
    - `say-route.test.ts` +5: on a junction, mid-taxiway, several taxiways, past a runway hold
      line, no junction. All red, then green.
    - `route-draw.test.ts` +1 (`tail`, `stop`), red, then green.
  - **KJFK** (`say-route.test.ts` +2): a 31R arrival off U1790, typed `taxi via W L:B R:DA L:A
    hs F`, holds on A short of F. "Continue" is refused; `taxi ramp T4 via A R:G` reaches T4 at
    G. Drawn past F, the route is sent to F (`taxi via W B DA A hs F`), with the same path.
  - **Re-baselined, each the junction-with-no-hold-line change or the end of "routes must end
    at a destination":**
    - `route.test.ts`: three expectations gain `aheadM: 0` (hold lines, unchanged).
    - `say-route.test.ts`: the aTB mark holds with `aheadM` 150 and the aircraft stops 150 m
      along aTB-aC, not at aTB. "Can't say a route that ends mid-taxiway" is now "sent whole as
      limit C".
    - `route-draw.test.ts`: the can't-say example is now a hold-short marked on the runway at
      r2A (still index-mapped); the drawn aTB bar sits 150 m along aTB-aC.
    - `terse.test.ts`: `DAL4 taxi via A` now asks for `hs`.
  - **Checks:** typecheck exit 0; **`npm test` 1120 of 1120** (123 files).
  - **Soak:** **`npm run test:soak` 10 of 10.** **Sweep** (`--loads 0.75 --seeds 1-10`): all 10
    lines identical to 3A.13's sweep (0ad1b8e's code), wall time aside: zaps 13, takeoffs and
    landings the same. As predicted: the bot gives neither hold-shorts nor limits.
  - **Not done:** the browser look (optional in the plan). Q's play check carries it.

- [x] 3A.13 — Default exit preferences for 31R — done 2026-12-09 (me, inline on main; not
  committed). Q's verdict in play **pending**. Decisions in Deviations "3A.13". Verified:
  - **Before:** the soak sweep at f35e9e9 (load 0.75, seeds 1–10): 10 of 10 ran 180 min with
    no failure, 15 zaps. Exit tally (scratch, soak traffic plus the bot, no harness, 10 seeds ×
    120 min): 31R 360 landings, 156 north (D2, U1787, W, C5, C3); 31L MC 68, MD 74, PA 73.
  - **Data:** `RunwayUse.exitOrder` (`types.ts`; read by `load.ts`).
    - `validate.ts` raises three errors: an order with no arrivals role, an exit tower doesn't
      use on that end, an exit listed twice. Test: `validate.test.ts` +1, red then green. The
      first red was the peak-traffic check, not mine, so I fixed the test case; the second red
      was the intended one.
    - KJFK 31s: 31R `U1790, U2212, V, WW, U2311, D1, U3, U2, U1787, D2, W, C5, C3`; 31L `MD,
      MC, PA, PC, PD, PE, PF`.
  - **Tower** (`tower.ts`):
    - `RunwayEndSetup.exitOrder` is resolved in `towerSetup`. An id that isn't one of the end's
      exits throws.
    - `decideLanding` picks the player's list, else the order's first usable, clear exit, else
      the old draw. The draw is still made every time.
    - Tests (`tower.test.ts` +2):
      - "with no list, takes the configuration's exit order…": red (seed 1 took `x31R-D1`), then
        green.
      - "skips the order's first exit when its way out is occupied…": DAL9 parked on W south
        sends seeds 1–3 to `x31R-U2212`. It was green when written, since the fallthrough was
        already in place; without the blocker the same seeds take U1790.
  - **Tests changed:**
    - Six sites restrict 31R or 31L to one exit. Each now also drops `exitOrder`:
      - `tower.test.ts`: three sites;
      - `crossers.test.ts`, `test/bot.test.ts`, `test/routes.test.ts`: one each.
    - The braking-pool test ("…drawn only from exits reached braking between 1.2 and 3.5…") now
      runs with the order removed. The draw is the fallback now. Its assertion is unchanged.
    - The Phase 1 manual test (`manual-test.test.ts` and `docs/phase1-manual-test.md`) failed:
      JBU7953 had left 31R north at the unnamed U1787 and crossed back at W.
      - Per Q, step 1 now types `tower exits 31R W`. JBU7953 leaves at W itself, 140 m on, and
        its line reads `clear of 31R at W`.
      - JBU7953's five steps are 15 s later (gate at 12:29), and the doc is re-timed from the
        scripted run. WJA3571's steps are unchanged.
  - **Checks:** typecheck exit 0; **`npm test` 1093 of 1093** (123 files); `npm run
    validate-airport -- KJFK` 0 errors (3 old hold-short warnings).
  - **Soak:**
    - **`npm run test:soak` 10 of 10.**
    - **Sweep after** (same arguments): 10 of 10, 180 min, no failure. Zaps 15 → 13 (a
      different set: unmoved and gridlock, the same kinds as before; not read one by one).
    - Go-arounds 0 → 0. Landed 886 → 884.
    - Takeoffs 828 → 846 (steady 28.6 → 29.3/h): 31L 524 → 435, 31R 304 → 411.
    - 31R crossings: some (longest wait 337 s) → none. Longest 4L crossing wait: 549 → 184 s.
    - The bot: re-routes 647 → 517, opposing holds 111 → 88.
    - **Why the split moved:** the bot sends a departure to whichever end scores quicker, and
      skips 31R while a 31R crossing is held (`bot.ts` `departureChoices`). With no arrivals
      crossing 31R, 31R isn't skipped and drains faster. The mechanism is read from the code;
      its size isn't measured.
    - **Exit tally after:** 31R 359 landings, 0 north (U1790 354, U2212 5). 31L: MD 200, MC 6,
      PA 3, PC–PF 6 (the slow ones, when the first three were blocked).
  - **Not done:** the optional browser look (skipped; the tally and soak cover it) and Q's play
    check. Both carried.

- [x] 3A.12 — Click-routing to ramps — done 2026-12-09 (me, inline on main; committed f35e9e9). Q's
  verdict in play **pending** (Q away). Decisions in Deviations "3A.12". Verified:
  - **Cause first** (PLAN): `investigations/click-route-ramps.md`.
    - `main.ts` `pick`: a plain click with no snappable node within `SNAP_PX / scale` (12 px) ran
      `select(click(sel, null, false))`, and `select` drops the route.
    - `nearestNode` snaps only to nodes on open taxiways: no gates, stands, ramp lanes or mid-edge
      points.
    - Six theories for "near a ramp area"; the strongest is clicking a highlighted gate in the
      ramp.
  - **Reproduction** (`route-draw.test.ts` +1, KJFK): T8 gate 14's node and the middle of B (the
    playtest's way home to NC) both give `nearestNode(…, 91) === null`. It pins the fact and stays
    green: F1 doesn't change snapping.
  - **Refactor, no behavior change:** `pick`'s decision moved into pure
    `src/web/game/map-click.ts` `mapClick` (select / extend / mark / none). `main.ts` applies it.
    New `map-click.test.ts` pins today's branches (3 tests, green). `npm test src/web` 355 of 355
    after.
  - **F1 (Q's pick):** near no node while a route is drawn, `mapClick` returns `missed`, so the
    route and selection stay. `main.ts` logs "<cs>: no taxiway there (Esc drops the route)". The
    same goes for Option-click. With no route, a miss still deselects. Test: `map-click.test.ts`
    "near no node while a route is drawn…", red (`{ kind: 'select', selection: [] }`), then green.
  - **Checks:** typecheck exit 0; **`npm test` 1090 of 1090** (123 files, 98 s). Nothing under
    `src/sim/` changed, so no soak or hashes.
  - **In the browser** (dev, no voice server, nothing paid; my own headless Chrome driven over
    CDP with real mouse events, since the DevTools MCP was held by another session), KJFK busy
    seed 123, paused, SIA7072 selected by its strip:
    - A click on node n45366528 (A/NC) drew a route (screenshot: white line along A and N).
    - A click on gate 14's node, then on mid-B (the two points `route-draw.test.ts` pins): both
      times "SIA7072: no taxiway there (Esc drops the route)" was logged, SIA7072 stayed
      selected and the route stayed drawn.
    - Esc: the route went, SIA7072 stayed selected. Esc again: deselected.
    - With no route, a click on gate 14 deselected and logged nothing. No page errors.
  - **Not done:** Q's play check. Carried.

- [x] 3A.11 — Ramp keeps cleared arrivals' entrances open — done 2026-12-09 (me, inline on main;
  not committed). Fixes A + C from `investigations/t8-entrance-jam.md`, as Q chose. Decisions in
  Deviations "3A.11". Verified:
  - **Sim (`src/sim/ramp.ts`):**
    - **A, `keepsEntrancesOpen`,** passed to `pickGate` as its lazy `passes`, falling back to
      today's pick. A gate fails if some other arrival meets all of these:
      - ground's, cleared to an entrance serving the gate's terminal, not yet ramp's;
      - it has gates from that entrance now (`acceptableGates` from the entrance's stub, as in
        `gatesFor`);
      - of those other than this gate, the parked aircraft (`parkedBlocksWay`) leaves none.

      With no such arrival, the test passes everything, so the draws are unchanged. Its
      `parkedBlocksWay` answers are geometry, cached in `waysInBlocked`, keyed like
      `waysOutBlocked`. The way-in spec moved into `wayInSpec`, which `acceptableGates` now uses
      too.
    - **C, `noteClosedEntrances`,** in `rampDecide` after `callArrivals`, once a second. Ground
      arrivals cleared to an entrance, not ramp's and not in `ramp.waiting`, whose entrance has
      no gate get one `ramp-entrance-closed` each. The event carries `rampHandoff`, `entrance`
      (name), `terminal` and `others` (names of the entrances still offering one).
      - Remembered in a new `RampState.closedNoted` (`world.ts`), so it's said again only after a
        reopening or for a new entrance. `rampDrop` clears it.
      - Skips an arrival cleared to an entrance that doesn't serve its terminal (`entranceOf`
        won't take it there anyway).
  - **Display:** `event-log.ts` "RAMP: <cs> no gate from <entrance> (<others> has/have one)", or
    "(no other entrance has one)", kind `tower`. `lines.ts` lists it off the air.
  - **New tests, each seen red first:**
    - **`ramp.test.ts` +2** (KJFK):
      - **the staged jam:** a B738 waits at NC; a B789 is cleared to NC from A/NC (NC's stub is
        5.4 m, so the stub's foot sits under the B738's tail); the B738 is handed to ramp. Seeds
        1–20: the B789 must keep a gate from NC. Red: seeds 2, 4, 5, 8, 9 and 13 gave the B738
        31C (g974788094).
      - **C:** a B738 added parked at 31C gives exactly one event (BAW1, rhNC, others ⊇ TA, not
        NC); parked at 33, none. Red: no event.
    - **`event-log.test.ts` +1:** the line, one other, two others, none. Red: no line.
    - **`lines.test.ts`:** the silent list gains it. Not seen red: the exhaustive switch forced
      the case in first.
  - **Existing test edited (Q's OK):** `ramp.test.ts` "with no gate free, it waits at the
    entrance…" (TEST T2) now expects `ramp-entrance-closed` among BAW1's events. It's cleared to
    TC with both gates taken, which is C as designed.
  - **Found by the suite:** `remove-aircraft.test.ts` "leaves nothing behind" failed on
    `closedNoted`, so `rampDrop` clears it now (Q's OK). No test change.
  - **Checks:**
    - typecheck exit 0; **`npm test` 1085 of 1085** (122 files, 102 s).
    - **`npm run test:soak` 10 of 10**, exit 0.
    - **Sweep** (`soak-sweep --loads 0.75 --seeds 1-10`; base from HEAD d6962d3 in a scratch
      worktree):
      - every seed 180 min, no failure;
      - zaps 15 → 15, seed for seed (0 2 2 2 2 3 3 0 1 0);
      - histories diverged in seeds 1, 5, 6, 7 and 8 (A changed a pick), with small count
        shifts; seeds 5 and 6 zapped different aircraft;
      - seeds 2, 3, 4, 9 and 10 identical line for line.
    - **Hashes:** a scratch script hashed game sessions (KJFK moderate 1–3, busy 3, peak 1; TEST
      moderate 1; at open and +10 min), leaving out `closedNoted`. All **12 identical**. That's
      weak evidence: with no player, nothing is cleared to an entrance. The runSession case was
      dropped (Q); the sweep covers it.
    - **Cost:**
      - Seed 10 alone (`--jobs 1`), run base / after / base: 86 / 96 / 86 s, about +12%.
      - The CPU profile of seed 8: `noteClosedEntrances` 8.4%. `gatesFor` overall is 68%, mostly
        the bot's own calls (unchanged).
      - The parallel sweeps' +28% (2717 → 3485 s) was load and heat: the after-sweep ran
        straight after the soak, and every seed slowed alike, identical ones included.

- [x] 3A.9 — Playtest A — done 2026-12-09 (Q played; me, notes and investigation). No code
  changed. Notes: `investigations/playtest-a-2026-12-09.md`. Decisions in Deviations "3A.9".
  - **Session:** KJFK, busy, seed 123, HEAD 3deadb1. About 31 min (paused at 31:17, 14:31). Mouse
    and voice; the voice log shows 3 typed commands. Ended jammed at T8; Q exited without the end
    report.
  - **Verdicts (Q's words where given):**
    - 3A.1 drawn routes → terse: no notes raised.
    - 3A.2 mouse drawing: works, but "clicking routes can still be super temperamental and
      frustrating, often end up deselecting the route, especially for returning to ramps" →
      **3A.12**.
    - 3A.3 traffic levels: no notes raised. "We need to start getting 4L and 4R in the mix" →
      **3A.14**.
    - 3A.4 setup screen: no notes raised.
    - 3A.5 end of session and report: **not seen.** Judged in playtest B (Q).
    - 3A.6 strips and status bar: no notes raised. The help paragraph under the console is "too
      hard" → BACKLOG (`?` help popup).
    - 3A.7 radio log toggle: works, but "too hard to read" → BACKLOG (log follows the selection).
    - 3A.8 tugs: no notes raised (Q expected a tug was the only way out of the jam).
    - 3A.10 warm start: "makes it a lot more fun at the beginning". `WARM_MAX_FILL` 0.5 and
      `WARM_FULL_MISSES` 50 stand.
    - Carried in: releases (3B.1) "look good"; crossers obey (3D.1) "good".
  - **The T8 jam** (Q: "dead … it didn't feel like i caused this"; dug into at Q's request):
    `investigations/t8-entrance-jam.md`.
    - Q in the paused tab: BAW9506 (B789) "waiting for a gate at T8" at NC, NC dark, TA lit.
      AAL1067 (B738) ramp's, at a gate node by NC, not waiting.
    - Scratch probe (empty KJFK, `entrancesFor` for a B789 at NC): **NC 9 gates; with a B738 at
      31C (g974788094), 0**; at 31A, 1; at 31B, 8; at 33, 9. TA 11 throughout.
    - Voice log: 13:15 AAL1067 waiting at NC; **13:22 BAW9506 cleared to NC**; 13:23 AAL1067 to
      ramp (gate picked); 13:23 BAW9506 to ramp.
    - Cause: `acceptableGates` protects the ways in only of the ramp's own `taxi-in` arrivals,
      not of arrivals ground has cleared to an entrance or that are waiting at one.
  - **Notes routed (Q's OK):** PLAN 3A.11 (the jam: fixes A + C, Q's pick), 3A.12 (click-routing
    to ramps), 3A.13 (31R default exits), 3A.14 (4L/4R). BACKLOG: `?` help popup, radio log
    follows selection, pauses in the middle of lines, routing on the north side of 31R.

- [x] 3D.1 — Crossers obey without second-guessing — done 2026-12-08 (me, inline on main, ahead
  of 3A.9; committed as 3deadb1). Built as PLAN's dev switch, then made the only behavior (Q). Decisions
  in Deviations "3D.1". Verified:
  - **Sim:** in `trafficStop`'s converging loop, a taxiing aircraft skips a tower mover
    (`other.tower`) at a node with a runway edge. traffic.ts header: "Crossers obey". No option,
    no state.
  - **Web:** `setupSearch` keeps the URL's other parameters, so `radiofx` and `interp` survive
    Start. Before this they were dropped. Kept from the switch, which needed it.
  - **Soak:** `soak-sweep`'s line now also shows the bot's cancelled crossings: those are the
    stale clearances that can now end in a collision.
  - **New tests, each seen red** (by mutation):
    - **`src/sim/crossers.test.ts` 2** (KJFK 31R at W, ARR1 off at V through W's crossing):
      - a crosser moving onto the runway (5 m/s, 50 m short) as ARR1 rolls 250 m short plans
        no stop for ARR1, and its nose gets within ARR1's half-span before ARR1 reaches the
        crossing. Red with the skip disabled; under the switch, its yield twin (the old
        behavior) passed.
      - **only runway crossings change:** tower.test.ts's B/V case (C3 seed 1) passes. Red with
        the runway condition removed.
    - **`params.test.ts` +1:** `setupSearch` keeps radiofx and interp after the setup's own.
  - **Existing tests edited (Q's OK):** `tower-capacity.test.ts`, both acceptance tests'
    timeouts 60 → 120 s.
    - The KJFK 31L one timed out in two full-suite runs ("Test timed out in 60000ms").
    - Alone it took 32.11 s, against 32.33 s at HEAD ea1f2e4 in a temporary worktree (since
      removed, Q's OK). So it's contention in the parallel suite, not a slowdown.
  - **Before dropping the switch:** with the default flipped to obey, `npm test` failed only the
    switch's own 3 tests (1082 of 1085). No other test depends on crossers yielding.
  - **Probes on the way** (each reported to Q, with the test changed after):
    - **Tower's 80/20/60 coincidence:** a held approval can't be cancelled for "landing
      traffic". Approved only with every arrival over 80 s out (`CROSSING_WINDOW_S`), with the
      arrival committing 20 s out (`DECISION_S`) and an unused approval lapsing at 60 s
      (`APPROVAL_TIMEOUT_S`), the timeout comes first.
    - **An airborne arrival is no one's traffic** (`occupancyOf` skips it). A crosser told
      `continue` as ARR1 committed was across before ARR1 touched down.
    - **Converging sees tower's movers only within `LOOKAHEAD_M` (300 m).** ARR1, 1,306 m out at
      touchdown, wasn't yielded to; ICE1 crossed about 10 s ahead of it.
    - **W's crossing is 121 m along ICE1's track, its hold line about 84 m short of it.** A
      yielding crosser stopped inside the runway area (about 60 m short of the crossing). From
      the hold line, ICE1 needs about 6 s to reach the area and about 11 s to reach an arrival's
      path.
  - **Checks (obey only):**
    - typecheck exit 0; **`npm test` 1082 of 1082** (122 files, 102 s). That's 1076 + 3D.1's 3,
      + 3 from a7c9983.
    - **Equivalence:** the 13 hashes (`equiv-hash.ts`, unstripped) identical to the switch's
      default-yield run, itself identical to HEAD ea1f2e4.
    - **`npm run test:soak` 10 of 10**, exit 0; every seed's line identical to 3B.1's (wall time
      aside).
    - **The switch's obey run, before:** (`soak-sweep --loads 0.75 --seeds 1-10 --crossers obey`)
      10 of 10 ran 180 min with no failure, every count matching yield seed for seed (zaps 0 2 2
      2 2 3 3 0 1 0), **crossings cancelled 0 on every seed**.
    - **Browser:** checked under the switch (the URL kept its parameters through Start; the
      marker showed only with it). Not rechecked after the switch went; main.ts lost only the
      switch's lines, and typecheck passes.

- [x] 3B.1 — Departures carry destinations and release times — done 2026-12-07 (me, inline on
  main, ahead of 3A.9; committed as ea1f2e4). Decisions in Deviations "3B.1". Verified:
  - **Sim** (off unless `RampOptions.releases` is given, so sim tests and the soak have none):
    - `src/sim/release.ts`: `RELEASE_WINDOW_S` 300 (±5 min) and `drawRelease`. A release is
      check-in + expected taxi-out + a late offset uniform in `lateS`, rounded up to a whole
      minute. Both numbers are always drawn.
    - `expectedTaxiOutS`: the shortest open taxiway way from the ramp exit to a front hold of a
      departing line, at `TAXI_SPEED_KT`, cached by airport, configuration and node. It uses
      `route.ts` `shortestWayM`, a thin export over the existing `shortestWay`.
    - `ramp.ts` `checkIn` draws from `RampState.releaseRng` (seeded from the session's, as the
      turnarounds' generator is).
    - `Aircraft` and `AircraftView` gain `destination` and `release`; the `check-in` event
      carries `release`.
    - `DepartureFlight`, `AircraftSpec` and the turnaround's `TurnaroundOptions.destination`
      pass destinations through.
  - **Web:**
    - `traffic.ts`:
      - `DESTINATIONS` per airline: every FLEETS airline, every code a city `citySpoken` says.
        Stream flights and `turnaroundDestination` pick from it.
      - `RELEASE_SHARE` light 0.1 / moderate 0.2 / busy 0.3 / peak 0.4, and `RELEASE_LATE_S`
        [0, 900].
    - `session.ts` passes them on, and has `startOfDayMin`.
    - New `time-of-day.ts`: `SESSION_START_MIN` 14:00 and `timeOfDay`.
    - The status bar's `clock` is the time of day; a new `elapsed` field is drawn dimmed beside
      it (`ui.ts`, `index.html`).
    - The strips flag `REL 14:52`.
  - **Voice:**
    - `LineContext.timeOfDay`. The check-in line ends with the release ("…, release fourteen
      fifty-two"; chatty "we've got a fourteen fifty-two release"), with no RNG draw without one.
    - `spoken.ts` `CITIES` gains 29 hub cities, and there's a new `isKnownCity`.
  - **New tests, each seen red before green (by mutation, since the code came first):**
    - **`src/sim/release.test.ts` 3:**
      - the draw: 20k draws; share within 1%; whole minutes; offsets in range and covering it;
        share 0 gives none;
      - the expected taxi-out from TEST's rb7: no longer than 3A.1's `taxi 27 via #7 A A9`, no
        shorter than the straight line; east differs;
      - TEST T1-2 with share 1: the check-in event and the aircraft carry the same release, in
        range. With share 0, none, and the same check-in tick. The destination rides along.
    - **`traffic-destinations.test.ts` 2:** DESTINATIONS covers FLEETS, and every code is a known
      city; 500 flights per KJFK stream and 200 turnarounds use their airline's; DAL varies;
      shares rise with the level.
    - **`time-of-day.test.ts` 1:** 14:00, minute boundaries, padding, midnight wrap.
    - **`strips.test.ts` +1:** `REL 14:52`, and none without a release.
    - **`lines.test.ts` +1:** a release at 52 min is said last as "fourteen fifty-two" or "one four
      five two" (16 seeds × both styles, more than 2 wordings); none without.
  - **Existing tests edited (each with Q's OK):**
    - `ramp.test.ts` (2), `lines.test.ts` (2) and `event-log.test.ts` (2): `release: null` in
      check-in events;
    - `lines.test.ts` `context()` gains a 14:00 `timeOfDay`;
    - `status-bar.test.ts` (in the plan): `14:00`, plus `elapsed` `0:00`.
  - **Equivalence** (Q's method): the 13 hashes from 3A.10's baseline (KJFK moderate seeds 1–3,
    busy 3, peak 1 and TEST moderate 1, each at open and +10 min; runSession KJFK peak seed 1):
    - computed with `destination`, `release` and `releaseRng` left out (the hash serializes the
      whole world, and the new fields can't be left undefined);
    - **identical** with the sim wired and again with releases on in game sessions;
    - so releases and destinations are only recorded: the sim behaves as before.
  - **Checks:**
    - typecheck exit 0; **`npm test` 1076 of 1076** (121 files, 103 s).
    - **`npm run test:soak` 10 of 10**, exit 0. Every seed ran 180 min; gridlocks 0, collisions 0.
      Zaps by seed are 0 2 2 2 2 3 3 0 1 0, each the same callsign, cause and minute as 3A.10's:
      **15** (see the correction there).
    - A headless KJFK busy seed 5 session, 30 min: releases on 2 of 9 check-ins (JBU6330 to LAX,
      5.5 min after check-in; SAS8116 to ARN, 7.7 min).
  - **In the browser** (dev, no voice server, nothing paid), KJFK busy seed 5:
    - the status bar shows `14:05` with `5:06` dimmed beside it;
    - JBU6330's strip shows `REL 14:10`;
    - the radio log shows `4:29 JBU6330: Ground, JetBlue sixty-three thirty, on Delta, ready to
      taxi, we have a release time of one four one zero.`;
    - console: only the voice server's refused WebSocket (none running).
    - Busy seed 5 opens at 4:17 on WJA3571; moderate still opens at 3:38 on JBU6330, as 3A.10
      recorded (checked headless).

- [x] 3A.10 — Warm start, best-fit gate choice, and the merge fix — done 2026-12-07 (me, inline
  on main; committed). Q's picks in Deviations "3A.10". Verified:
  - **Warm start** (`ramp.ts` `WarmStart`, `warmStartAt`, `warmTurnaroundDraw`,
    `startWarmTurnaround`, `WARM_FULL_MISSES`; `sim.ts` `warmStart`; `world.ts`
    `warm-start-short`; `traffic.ts` `warmStartTerminals`, `WARM_MAX_FILL`; `session.ts`;
    `event-log.ts`; `lines.ts`):
    - **What it does:**
      - Per terminal, `min(round(λ·share·meanGateS/3600), ⌊usable gates × 0.5⌋)` are parked at
        tick 0.
      - Candidates come from the terminal's flights, length-biased by meanGateS. One with no gate
        free is passed over; 50 misses in a row = full, and a log line says so.
      - Each one's time left is drawn as in steady operation (T length-biased, then r = v·T).
      - Their callsigns come first in the turnarounds' countdown.
    - **Tests:**
      - **`src/sim/warm-start.test.ts` 6:** the draw (20k: mean within 1% of E[T²]/2E[T]; the
        unbiased mutant fails); parked at tick 0, each turns around or is towed when due; a
        B77W at TEST's T1 passed over; full terminal says so; turnarounds off throws; empty =
        no option.
      - **`src/web/game/warm-start.test.ts` 8:**
        - TEST parks 1 at every level.
        - KJFK moderate seeds 1–3: 26 parked against 24.7 expected (±15%); distinct gates, each
          one its type can leave.
        - **Check-ins in the first 60 min: 24 / 19 / 20** (target 20.5 ± 25%; **5 with warm start
          off**, the mutant).
        - Every level × seeds 1–5 opens (light 12, moderate 26, busy 36, peak 50 parked; the
          throw-on-miss mutant fails at T8).
      - `event-log.test.ts` 1.
  - **Best-fit** (`ramp.ts` `pickGate`, `gateSize`, `smallestPassing`): the airline's gates first,
    then the smallest by the widest type a gate takes; ties at random; a costly test asked lazily.
    `src/sim/ramp-gate-choice.test.ts`, 10 seeds (red first: 9 of 10 failed).
  - **Shared geometry caches** (`ramp.ts` `RampGeometry`; `reservations.ts` cache by airport):
    - 13 stateHashes identical before and after.
    - Times alone (HEAD → before → now):
      - session seeds 1–10: 3.9 → 27.4 → 4.9 s;
      - second session: 0.4 → 2.7 → 0.2 s;
      - tower-capacity: 22.9 → 26.0 → 21.0 s;
      - ramp-safety T4: 50.9 → 57.0 → 40.2 s.
  - **The merge fix** (`traffic.ts` `throughSweeps`, `straightOn`, `yieldPoint`, `inBox`;
    `investigations/best-fit-gridlock.md`):
    - **The fault:** best-fit raised KJFK peak gridlocks (30 min, no zapping) from 0 of 10 seeds
      to 3 of 10. Each time a widebody turning through B/J or J/Z swept its tail or wing into the
      aircraft yielding to it (confirmed with the sim's footprints).
    - **The fix:** the yielder stops clear of the turner's sweep onto every way out (what a pilot
      sees), and a waiter already inside it goes first (never against tower's movers).
    - **Tests** `src/web/soak/merge-jams.test.ts` (seed 10 J/Z, seed 1 B/J; red first). Each half
      of the fix, removed, fails exactly its own case.
    - **Seeds 1–10 sweep: 0 of 10.** Check-ins 198 (HEAD 200).
  - **Existing tests edited (each with Q's OK):**
    - `strips.test.ts` and `transmit.test.ts` remove warm-parked aircraft before placing at T1-1;
    - `session-turnaround.test.ts` expects the offset callsign;
    - `ramp.test.ts` CPA5278: seed 2 → 1 (best-fit's tie-break);
    - **the Phase 1 manual test re-derived** (`docs/phase1-manual-test.md` and its twin): the same
      flights; opens 3:38 at `JBU6330 taxiing on D`; WJA3571 off 31L 8:34; JBU7953 lands onto W,
      `taxi ramp T5 via C6 L:C R:W L:B R:DA L:A R:F`, at T5 gate 504 at 12:14.
  - **Checks:**
    - typecheck exit 0; **`npm test` 1068 of 1068** (118 files, 107 s).
    - **`npm run test:soak` 10 of 10**, exit 0, 676 s. Every seed ran 180 min; gridlocks 0,
      collisions 0, jammed 0. Zaps by seed:

      | Seed | Zaps | Now | 3A.8 |
      |---|---|---|---|
      | 1 | 0 | | 0 |
      | 2 | 2 | WJA9864 unmoved; AFR1102 gridlock with JBU1588 | 1 |
      | 3 | 2 | AFR5231 clear-of-runway to gate; AUA3284 unmoved | 1 |
      | 4 | 2 | AIC649 unmoved; IBE3084 clear-of-runway to gate | 1 |
      | 5 | 2 | EVA3083 unmoved; FIN3730 clear-of-runway to gate | 4 |
      | 6 | 3 | THY4395 clear-of-runway; QTR6176, QTR1633 unmoved | 1 |
      | 7 | 3 | BAW6442, JAL5952 unmoved; QTR1409 clear-of-runway | 1 |
      | 8 | 0 | | 0 |
      | 9 | 1 | ANA405 gridlock with LOT6413 | 3 |
      | 10 | 0 | | 0 |

      **15 against 12** (corrected in 3B.1: first written as 17, but the column adds up to 15).
      Not diagnosed: best-fit changed every seed's traffic. Q: into playtest
      A.
  - **In the browser** (dev, no voice server, nothing paid), KJFK seed 5:
    - opened 3:38 at `JBU6330 taxiing on D`, after `2:49 JBU5032 turned around …`;
    - the terminals already full of parked aircraft;
    - three departures checked in by 3:43;
    - `WJA3571 taxi 31L via G` accepted (the console form);
    - console: only the voice-server error.
  - **In the browser, TEST seed 1:** no full-terminal line.
  - **Not tried in the browser:** the rest of the manual test (its twin passes); busy or peak by
    hand.

- [x] 3A.8 — Tugs — done 2026-12-07 (me, inline on main, 59cf36f) — verified:
  - **The code:**
    - **Gridlock logged, not ending** (`world.ts`, `rules.ts`): `SessionEndCause` is collision
      only. A jam that lasts `GRIDLOCK_S` is recorded once (`rules.gridlocks`, `Gridlock`; a jam
      entry is `logged`) and emitted once (`gridlock` event); the session runs on. `getGridlocks`.
      `session-end.ts` `gridlockLine` (who, since when, where; "Select one of yours and press T
      for a tug", or the origin when none is ground's), wired into the event log.
      `SessionOutcome.by` is `'player' | 'collision'`.
    - **Soak:** `run.ts` `sessionFailure(sim)` fails a run on a session end or a logged gridlock
      (ground-only jams are still zapped the tick before they'd be logged, so only one with tower
      or ramp in it is). The harness counts a `gridlock` event as a problem. The soak line prints
      gridlocks and collisions apart.
    - **New `src/sim/tow.ts`:** `callTow` (refusals; drops clearance, crossings, hold and
      handoff; `world.tows`, `rules.tows`; `tow-called`), `planTow` (the way back and the
      junction), `towDecide` (the tug arrives: a tow track, status `under-tow`, motion
      `controller`), `towMove` (the pushback's speed and braking; stops `SPACING_M` short of
      anything its swept ground would meet), `dropTow` (from `removeAircraft`). `TUG_DELAY_S`
      120, `MAX_TOW_M` 600. Events `tow-called`, `tow-refused`, `tow-started`, `tow-finished`.
    - `commands.ts` `TowRequest`; `terse.ts` `tow` (reserved; can't be combined); `apply.ts`: the
      tow after the frequency check, and every instruction `unable` ("waiting for a tug", "under
      tow") while one is coming or attached. `traffic.ts` `pushBodyOf`: an aircraft under tow
      counts as the ground it has still to sweep, as a pushback does. `waiting.ts`: a `tug`
      reason first.
    - **The game:** `hotkeys.ts` T `tow`, R `request-crossing`; `session.ts` `callTug`;
      `main.ts`; event-log lines for the four tow events; the card's "waiting for its tug, here
      in m:ss"; the map: `MapAircraft.tug`, the data block's "TUG"/"TOW", a tug drawn at the nose
      while towing; the report's Gridlocks and Tows rows (`getTows`). Text that named T for
      crossings says R (`ui.ts` hint, card, comments, `docs/phase1-manual-test.md`).
      `docs/terse-syntax.md`: `tow` (its object printed by the parser).
  - **Tests** (each red first, or shown to fail under a mutation of the code it covers, restored
    after):
    - `rules.test.ts` acceptance rewritten: the head-on logged once at the threshold, not before;
      still once, session running, 10 min on.
    - `tow.test.ts` 4: **acceptance** on TEST's head-on (red before `tow.ts`): nothing moves
      before the due tick; pulled back along A, never forward, never over 1.5 m/s; nose exactly
      `wingspan/2 + SPACING_M` short of A/TC; idle, no clearance; JBU11 goes on to TC; DAL4
      re-cleared reaches the hold short of 18/36 at aH1; 1 tow, 1 gridlock, session running.
      **Gives way** (red before the `traffic.ts` change: the follower blocked the tow): AAL1
      taxiing up behind stops short, never overlaps, the tow finishes. **Refusals:** moving, a tug
      coming, attached, a runway's area, the way back ends, no room behind, not ground's (three
      mutants each fail it). **Unable** while coming and towing (guard removed: fails).
    - `terse.test.ts` 4; `session-end.test.ts` 2 (`gridlockLine`; the old gridlock-end case
      replaced); `event-log.test.ts` 2; `harness.test.ts` 1; `run.test.ts` (a non-ground jam fails
      the run); `waiting.test.ts` 1; `card.test.ts` 2; `datablock.test.ts` 1; `aircraft.test.ts` 1;
      `report.test.ts` (rows).
  - **Existing tests edited** (Q's "unconditional"; in the approved plan): tests that relied on the
    gridlock end got a gridlock-record check beside their "session running" check (34 lines
    across 13 files, plus `gridlocks` counts in the `tower-capacity` and `ramp-safety` helpers);
    `traffic.test.ts`'s wedge gridlock and `rules.test.ts`'s acceptance now expect the record;
    `counters-score.test.ts` freezes on a collision end; `soak.test.ts` one more failure string;
    the R key in `hotkeys.test.ts` and `card.test.ts`; `manual-test.test.ts` (R label; report
    rows); three test titles say R.
  - **One failure in my own new test, reported to Q before fixing** (Q: "fix the test that
    way"): the acceptance test waited for DAL4 `arrived`, but its route to 27 crosses 18/36, so it
    holds short at aH1; the test now ends there (x > 700).
  - **Checks:** typecheck exit 0; **`npm test` 1040 of 1040** (114 files).
  - **`npm run test:soak`: 10 of 10, exit 0, 510 s.** Every seed 180 min, gridlocks 0, collisions
    0, jammed 0. Zaps: seed 2 AIC9050 (162.7 min, gridlock with JBU124); 3 THY2797 (173.4,
    unmoved); 4 AMX1950 (29.0, unmoved); 5 JAL6328 (111.7, unmoved), FIN3730 (137.3, unmoved),
    JBU3893 (138.4, same blocker), JAL4217 (155.3, clear-of-runway to gate); 6 THY4395 (101.4,
    clear-of-runway to gate); 7 QTR1409 (148.0, clear-of-runway to gate); 9 CPA6089 (62.9),
    CPA3330 (82.2), WJA3814 (136.5), all unmoved; 1, 8, 10 none. (The first per-seed record since
    1.14; it differs from 1.14's, as Phase 2 and the playtest changed the sim since.)
  - **Unchanged by this task:** seeds 2 and 9 run at HEAD (a scratch worktree) give the same lines
    as with the change, field for field (counts, crossings, holds, re-routes, every zap and its
    time).
  - **In the browser** (dev, no voice server, nothing paid; Chrome DevTools), KJFK seed 5:
    - The hint reads "R asks tower for its crossing, T calls a tug".
    - Strip click on SAS812 (checked in at 4:12), T: `› SAS812 tow`, `SAS812: tug called, here in
      about 2 min`; the card "waiting for its tug, here in 2:00".
    - 6:20 `SAS812: tug attached, towing back clear of N/NA`; zoomed in, the tug at the nose on
      its towbar, the data block `A333 31L/31R TOW`. 6:59 `SAS812 towed clear of N/NA, tug gone:
      waiting for instructions`.
    - Typed `SAS812 taxi 31L via N A J Z hs J`: no unable; it moved off along A.
    - End session: the report's rows end `Unauthorized crossings 0`, `Gridlocks 0`, `Tows 1`.
    - Console: only the expected voice-server connection error.
  - **Not tried in the browser:** a gridlock's log line (unit tested; a head-on is hard to set up
    live); R for a crossing (the hotkey test, and the same `requestCrossing` path as before); a
    tow stopped by traffic behind (sim tested).
  - **Rework: tugs work taxiways only** (Q asked to test the ramp-lane tow the browser showed,
    then picked A):
    - **Before** (scratch probe, not committed: KJFK, departures at 20 an hour from one of T1, T4,
      T5, T7, T8, seeds 1–5, 2 h, each towed the moment it checks in, removed once towed): **4
      collisions in 25 runs**, the towed aircraft against ramp's own: pushbacks (T1 seeds 1 and
      5, T7 seed 3) and a ramp taxi (T5 seed 2). And 1–3 tows per run that never finished (T1's
      TOW1 in every seed). Ramp's movements are kept apart by reservations, granted once and not
      rechecked, and a push doesn't look out for traffic; the tow didn't know the reservations.
      The stalls weren't diagnosed; the change removes their setting.
    - **The change** (`tow.ts`): the way back is taxiway edges only, never a ramp lane; an
      aircraft whose way back is one is refused, "its way back is a ramp lane: tugs work taxiways
      only".
    - **Test** (`tow.test.ts`, red first: it got `tow-called`): a KJFK T1 departure towed as it
      checks in is refused with that reason, nothing counted.
    - **After, the same probe:** 0 tows called, every one refused with that reason, 0
      collisions, none left towing.
    - **Tows on taxiways near the ramp exits** (a second scratch probe: the test bot plays
      departures from all five terminals, 8 an hour each, seeds 1–5, 2 h; 20 s or 40 s after each
      check-in the aircraft is taken from the bot, held, and towed once stopped; removed once
      towed or refused): 0 collisions, 0 overlaps with a towed aircraft, no tow towing more than
      10 min, no bot error. At 20 s: 41 called, all finished; 359 refused (most still had their
      tail on the ramp lane). At 40 s: 328 called, 321 finished (the rest under way when the run
      ended); 71 refused.
    - **Checks:** typecheck exit 0; **`npm test` 1041 of 1041**; **`npm run test:soak` 10 of
      10**, exit 0, 617 s, every seed's line identical to the run before the rework (wall time
      aside).

- [x] 3A.7 — The radio log on a toggle — done 2026-12-07 (me, inline on main; uncommitted) —
  verified:
  - **The code:**
    - New `src/voice/silent-sink.ts`: `silentSink(clock, msFor)`, an `AudioSink` that plays
      nothing and ends a clip after `readingMs` (words at `READ_WORDS_PER_S` 3, at least 1 s);
      `stop` cancels. New `src/web/game/silent-radio.ts`: a `Radio` on it and the speaker.
    - New `src/web/game/radio-log.ts`: `RadioLogEntry` (pilot: text and clip; player: `said`,
      and `heard` for voice only), `logTyped`, `logSpoken`, `logAired` (a clip already logged,
      cut by pause and aired again, isn't logged twice), `typedRow`.
    - `session.ts`: `radioLog`; `submit` (ground's transmissions only, not `request-crossing` or
      exit priorities) and `applyHeard` log the player's line **before** the radio hears the
      answer; `SessionRadio.onAir`, subscribed in `createSession` before the opening call;
      `SubmitResult` gains `command` and `events`.
    - `voice.ts`: the speaker's `onAir`, called as each line starts. `session-log.ts`: the
      `typed` row and its parser.
    - `hotkeys.ts` L; `ui.ts` `buildRadioLog` (the band, appended incrementally, last 500 kept)
      and the "Radio log (L)" button; `index.html` the band's CSS, the map and legend move up
      when it shows. `main.ts`: the silent radio when voice is off (pause, resume and End drive
      whichever radio is in use), the band and toggle, `typed` rows from `onSubmit` and
      `transmitText`.
  - **Tests** (each red first, or shown to fail under a mutation of the code it covers, restored
    after): `silent-sink.test.ts` 4 (`stop` not clearing: fails); `radio-log.test.ts` 8: typed
    line then its readback (logging after the radio: fails); back-to-back while a line airs,
    YOU₁ YOU₂ RB₁ RB₂; drawn the same as typed; spoken, understood / not understood / nothing
    heard (heard dropped: fails); T and tower exits not logged (logging every command: fails);
    cut and replayed once (no dedupe: fails); the opening call logged (subscribing after it:
    fails); `typedRow`'s unable (text null: fails). `session-log.test.ts` 1 (parser branch
    removed: fails); `hotkeys.test.ts` 1 (red first). Back-to-back and drawn-vs-typed passed on
    first run: the order is the radio's slots', and drawn goes through `submit`; no mutation of
    radio-log code applies.
  - **Three failures, reported to Q before fixing** (Q: "fix the test that way" ×2, "make the
    test fix that way"): my sink test played a clip it never loaded; my test's
    `toMatchObject({heard: undefined})` needs the key present (now `not.toHaveProperty`); and
    `session.test.ts`'s "applies a command, echoing it…" deep-equals `SubmitResult`, which now has
    `command` and `events` (added to its expected object, still deep-equal).
  - **Existing tests edited:** that one; and the two `SessionRadio` fakes gain `onAir: () => {}`
    (`session.test.ts`, `understood.test.ts`; in the approved plan).
  - **Checks:** typecheck exit 0; **`npm test` 1023 of 1023** (113 files, run alone).
  - **In the browser** (dev, no voice server, so the silent radio; nothing paid; Chrome
    DevTools), KJFK seed 5:
    - Band hidden at start, map bottom 0px; the log already held SAS812's 4:12 check-in.
    - L → shown, map bottom 170px, legend above it; L → hidden; the button the same both ways.
    - JBU6330's check-in (event log 4:22) aired 4:25: the radio's hold after an unanswered call.
    - Typed `SAS812 taxi 31L via N A J Z hs J` → `4:38 YOU: …`, then `4:38 SAS812: November,
      Alpha, Juliet, Zulu to three one left, hold short Juliet, Scandinavian eight twelve heavy.`
    - Strip click + M → `4:51 YOU: SAS812 monitor tower`; paused at once (ANA9089's call still
      on the frequency), the readback waited and aired at 4:52 after resume.
    - Console: only the expected voice-server connection error.
  - **Not tried in the browser:** a drawn route (same `transmitText` → `submit` path as M; unit
    tested); a line cut mid-air by pause (unit tested); voice's `heard` line and `typed`
    session-log rows (need the paid voice server; unit tested).

- [x] 3A.6 — Flight strips and the status bar — done 2026-12-07 (me, inline on main, c44cc37)
  — verified:
  - **The code:**
    - `src/sim/sim.ts` `crossingRequests(sim)`: tower's open requests (requested, held with why)
      and its unused approvals, runways as tower says them. Read only; nothing else in the sim
      changed.
    - New `src/web/game/understood.ts`: `understand(prev, command, events)`, the player's version
      of each aircraft's taxi (corrections and added hold-shorts folded in) and handoff. Only what
      the pilot took counts (each instruction's `command-applied` / `unable` / `ambiguous`, matched
      by position; it throws if the count differs); a refused taxi is kept one transmission for a
      correction (P.20), as apply.ts does.
    - `session.ts`: `understood` and `calledAt` maps; `submit` and `applyHeard` record what was
      understood (so typed, drawn, hotkey and spoken commands all do); `drain` notes first calls
      and drops both records for aircraft no longer ground's.
    - New `src/web/game/strips.ts` `stripsOf(session)`: ground's aircraft, by role, in call order
      (one that never called, as in sim tests, first); callsign, type, where, route (console
      syntax), `→TWR`/`→RAMP`, crossing (asked / held: why / approved, and clearances held),
      arrival gate (gate open / no gate free / waiting for a gate at T), `flags` empty for 3B.
    - New `src/web/game/status-bar.ts`: clock, configuration ("31L DEP/ARR · 31R DEP/ARR"),
      `TWR:` pending requests, counts (one line, from `counterRows`).
    - `card.ts`: `terse` exported (the strips use it). `ui.ts`: `buildStatusBar`; the strips area
      above the cards (redrawn on change, click and Shift-click select); the clock and the
      counters block left the panel (`setClock`/`setCounters` → `setPaused`/`setStrips`).
      `main.ts`: the bar on top; strips refreshed twice a second and at once after a command or
      a selection. `index.html`: `--status`, the map and panel below it, bar and strip CSS; the
      old clock and counters rules removed.
  - **Tests** (each red first, or shown to fail under a mutation of the code it covers, restored
    after): `sim.test.ts` 1 (`crossingRequests`: requested, approved, gone once used);
    `understood.test.ts` 7 (taxi; correction; refused taxi then correction; `hs`; handoff, and an
    unknown callsign records nothing; typed and drawn the same; spoken through `applyHeard` the
    same as typed); `strips.test.ts` 5 (which aircraft, grouping, call order; text after a taxi;
    after a correction; handoff `→TWR`, the crossing asked → approved → cleared, the strip and
    records gone when tower takes it; arrival gate states and none for a departure);
    `status-bar.test.ts` 3. The typed-versus-drawn test is an equivalence (both go through
    `submit`); no mutation applies. Not tested: the bar leaving out approved crossings.
  - **Two failures in my own new test, reported to Q before fixing** (Q: "fix the test that
    way", "make those test fixes"): the handoff test's route crosses 36 at aH1, so it needed a
    crossing (now the real request → approval → `cross 36` flow); and TEST's west configuration
    has live traffic, so the strip tests look only at the aircraft they add.
  - **No existing test edited.**
  - **Checks:** typecheck exit 0; **`npm test` 1009 of 1009** (111 files, run alone).
  - **In the browser** (dev, no voice server, nothing paid; Chrome DevTools), KJFK seed 5:
    - SAS812's check-in at 4:12 → a strip under Departures ("SAS812 A333 31L/31R / no taxi given").
    - A click on the strip selected it: the strip edged in its colour, its card shown, the
      console pre-filled.
    - Typed `SAS812 taxi 31L via N A J Z hs J, cross 4L at J` → "taxi 31L via N A J Z hs J",
      "cleared: cross 4L/22R at J"; M → `→TWR`.
    - At J, T → "cross 4L approved" (tower's 3 s beat passed at 4× before the read, so
      "requested" wasn't seen in the browser; the tests cover it).
    - C → tower took it at the 31L hold at 10:43 and its strip went; later check-ins filled the
      bay, arrivals "gate open". The status bar showed the clock with PAUSED, the configuration,
      `TWR: —`, the counts.
    - My own slow continue let the 4L approval lapse (`crossing 4L cancelled: not used`), and
      the crossing counted: `unauth 1` in the bar. The sim's rule, not a fault.
    - Console: only the expected voice-server connection error.
  - **Not tried in the browser:** a drawn route on a strip (unit tested), a held crossing, an
    arrival's "no gate free" / "waiting for a gate".

- [x] 3A.5 — End of session and the report — done 2026-12-06 (me, inline on main, 7641ef7) —
  verified:
  - **The code:**
    - `src/sim/score.ts` `scoreView(score, nowTick, fromTick = 0)` and `getScore(sim, fromTick?)`:
      averages over the time since `fromTick`; the default as before.
    - `src/web/game/session.ts`: `openedTick` (the first call, or 0), `endByPlayer` (stops the
      session for good: `advance` steps nothing after, whatever the controls say),
      `sessionOutcome` (player, or collision or gridlock with the banner's text).
    - `counters.ts`: `Counters.opened(tick)` (createSession calls it): averages from the opening;
      `unauthorizedCrossings` and its row.
    - New `src/web/game/report.ts`: `reportFrom` (pure) and `sessionReport(session)`; rows a count
      with its rates, or a single value, for later tasks to append to.
    - `ui.ts`: "End session", armed by the first click for 3 s ("Really end? (click again)");
      `setEnded` disables pause, speed and End. `main.ts`: the report card on either end (it
      replaces the collision/gridlock banner and its CSS), a log line for the player's end, and
      the report row to the session log (`GameVoice.logRow`). `index.html`: the card's CSS.
    - `src/voice/session-log.ts`: a `report` browser row, parsed field by field.
  - **Tests** (each red first): `score.test.ts` 1, `counters.test.ts` 1, `session.test.ts` 3
    (opened tick; the player's end stops the clock and says so; a collision's outcome carries the
    banner text), `report.test.ts` 2, `session-log.test.ts` 1; `manual-test.test.ts` now ends as
    the player and checks the report (departures 1, arrivals 1, total 2, unauthorized 0).
  - **Existing tests changed:** `counters.test.ts`'s two row tests gain the unauthorized row (in
    the approved plan); `counters-score.test.ts`'s three value tests gain
    `unauthorizedCrossings: 0` and the sixth row value. Not named in the plan: the same change,
    a sibling file; the diffs were only the new field (checked before editing).
  - **Checks:** typecheck exit 0; **`npm test` 993 of 993** (run alone).
  - **In the browser** (dev, no voice server; Chrome DevTools): KJFK seed 5 at 4× for 15 s; End →
    "Really end? (click again)"; End again → "Session over", disabled; the clock held at 5:19 two
    seconds apart; the card: "Session over at 5:19 / You ended it.", Played 1:06 (from the 4:13
    opening), departures, arrivals and total 0, unauthorized 0; the log's last line "5:19 Session
    over at 5:19: you ended it."; New session → `?airport=KJFK`, the setup screen. The card was
    then made nearly opaque (the map showed through the numbers in the screenshot).

- [x] 3A.4 — Setup screen — done 2026-12-06 (me, inline on main, 300e835) — verified:
  - **The code:**
    - `src/airport/graph.ts`: `configurationIdOf(airport)`, the one place the configuration is
      picked (replacing 7 copies in session.ts, traffic.ts, main.ts, voice/context.ts,
      voice/names.ts), and `withConfiguration(airport, id)`, a copy using the chosen one.
    - `src/web/game/params.ts`: `ERROR_RATES` (off, low, medium, high; default low),
      `parseSetupParams` (`?seed=`, `?level=`, `?config=`, `?errors=`; `skip` when the URL has a
      seed), `setupSearch`.
    - New `src/web/game/setup.ts`: `setupChoices` (pure) and `showSetup` (the card); CSS in
      `index.html`.
    - `session.ts`: `errors` kept on the session (no effect until 3C.2); and a session with no
      live traffic opens at 0:00 even with `startAtFirstCall` (below).
    - `main.ts`: reads the setup, shows the screen when the URL has no seed, writes the choice
      with `history.replaceState`, plays the configured airport; a session that can't start shows
      the error page.
  - **Tests** (each red first): `graph.test.ts` 2, `params.test.ts` 4, `setup.test.ts` 2,
    `session.test.ts` 2 (TEST's east: no traffic, said so, the tower in east so 27 takes no
    arrivals, the error rate kept; KLGA and TEST-east open at 0:00 with `startAtFirstCall`).
  - **Existing test changed** (Q: "change the test that way"): `session.test.ts`'s P.8 test
    "throws, naming the seed, when no call comes within 30 sim minutes" reached the limit through
    KLGA, which now opens at 0:00; it reaches it through TEST with live traffic and no terminals,
    same assertion.
  - **Checks:** typecheck exit 0; **`npm test` 985 of 985** (run alone); `grep -rn
    "defaultConfiguration ??" src/web src/voice`: none (the helper is in `src/airport/`).
  - **In the browser** (dev, no voice server, nothing paid; Chrome DevTools): `?airport=KJFK` shows
    the card (defaults moderate, low, seed 1; light 10 arrivals and 10.3 departures an hour …
    peak 40 and 41); busy and seed 7, Start → URL `?airport=KJFK&seed=7&level=busy&config=31s&errors=low`,
    the session opens at `3:38 AIC9202 taxiing on KF`; reload → no card, the same opening line;
    `?airport=KJFK&seed=5` → no card, `4:12 SAS812 taxiing on NA` (the manual test doc's);
    `?airport=TEST&seed=1&config=east` and `?airport=KLGA&seed=1` → the map, "No live traffic …"
    at 0:00 (both were blank pages before the fix below).

- [x] 3A.3 — Traffic levels in airport data — done 2026-12-06 (me, inline on main, 0a2ab2e)
  — verified:
  - **The code:**
    - `RunwayConfiguration.peakTraffic` (`src/airport/types.ts`), read by the loader (a new
      `numRecord` field reader in `load.ts`) and checked by the validator
      (`configuration-peak-traffic-invalid`: a rate for each arrival end and no other, all > 0).
    - Data: KJFK's 31s `{31L: 15, 31R: 25}`, 41 departures (the soak's old `PEAK`; cited in
      `docs/airports/KJFK-notes.md`); TEST's west `{27: 8, 36: 8}`, 24. KLGA none (map only).
    - `src/web/game/traffic.ts`: `TRAFFIC_LEVELS` (¼ ½ ¾ 1), `DEFAULT_LEVEL` moderate,
      `peakTrafficOf`, `levelRates`, and `levelTraffic`: the soak's traffic code moved here
      unchanged, with departure streams at `max(0, departures − turnaroundShare × arrivals)`.
      `TRAFFIC_RATES` is gone. The session plays `levelTraffic` at its level with
      `TURNAROUND_DEPART_SHARE`; the soak is `levelTraffic` with 0.
    - `src/web/soak/traffic.ts`: `PEAK` gone; `peakRates(airport)` reads the data. Its callers
      (`soak.ts`, `tools/soak-sweep.ts`, and four tests) use it.
    - `src/web/map/airports.ts`: `AIRPORT_IDS` is the base files in `data/airports/`
      (`airportIdsOf`), sorted: KJFK, KLGA, TEST.
    - Deleted `src/web/map/demo.ts` and its test (only its test imported it).
  - **The soak's traffic is unchanged:** `stateHash` of `runSession` at KJFK, 10 min, before the
    change and after: peak seed 1 `fcf83607`, peak seed 2 `03fd6b03`, 0.75 seed 3 (zapping)
    `4af583cd`, all identical. And a test: `levelTraffic` with no turnarounds gives exactly
    `soakTraffic`'s flights.
  - **Tests** (each red first): validation 1; levels 5 (`traffic.test.ts`: the fractions; the
    peak from data, KLGA none; peak with 80% turnarounds: arrivals 15/25, streams 9 an hour,
    shares equal the soak's; moderate: 7.5/12.5, streams 4.5; no turnarounds equals the soak);
    `airportIdsOf` 2.
  - **Existing tests changed** (in the approved plan, or with Q's OK when they failed):
    - `validate.test.ts`, the unknown-end case: its patch also sets a peak for 31L, so only the
      unknown end is wrong (Q: "make the fixture change").
    - `traffic.test.ts`: the `TRAFFIC_RATES` keys test removed (the data test covers it).
    - `session-turnaround.test.ts`: `trafficFor` with zero rates (turnaround numbers don't depend
      on rates). `session.test.ts`: KLGA's line is now "…Its data gives configuration 22-13 no
      peak traffic."
    - **The Phase 1 manual test** (`manual-test.test.ts` and `docs/phase1-manual-test.md`;
      Q: "re-derive the manual test"): seed 5's departure is unchanged (WJA3571); its arrival
      on 31R at D is now JBU7953 for T5 (was ANA7953 for T7; same number, same landing at
      4:53). New route `taxi ramp T5 via W L:B R:DA L:A R:F`, still crossing 31R at W, in at F:
      by A4, ramp's way to its gate is behind JBU6330 (a T5 departure the script leaves
      waiting), and it never parked. Steps reordered by when their cues come; times 5:31 … 11:11.
    - `say-route.test.ts`'s random-walk test: a `60_000` timeout (6.5 s under the full suite;
      Q: "fix the timeout").
  - **Checks:** typecheck exit 0; **`npm test` 975 of 975** (run alone); **`npm run test:soak`
    10 of 10**, exit 0, 656 s; `grep -rn KJFK src/web --include=*.ts` outside tests and the soak:
    two comments only.

- [x] 3A.2 — Draw routes with the mouse — done 2026-12-06 (me, inline on main, 4d314d3) —
  verified:
  - **The code:**
    - `src/sim/sim.ts` `routeStartOf(sim, callsign)`: apply.ts's own `routeStartOf`, exported (no
      behaviour change).
    - New `src/web/game/route-draw.ts` (pure): `nearestNode`, `startDraft`, `extendTo` (shortest
      way on open taxiways, no reversing, no reused edge, no unnamed run back onto the taxiway it
      left), `undo`, `toggleMarkAt` (crossing at a runway hold line, else hold-short), `trimTo`
      (from where the aircraft is now), `sendText` (→ `sayRoute` → `toTerse`), `draftShape`.
    - `hotkeys.ts`: H hold, C continue, M monitor (tower for a departure, ramp for an arrival);
      while drawing, Enter sends, Esc drops, Backspace undoes a leg.
    - `map-view.ts`: clicks carry the world point and Option; right-click calls `onSecondary`
      (the browser menu only kept away while drawing); `setDraft`. `draw.ts`: the draft layer
      (solid line in the selection color, outlined hold-short bars, crossing rings, a red cross
      where it can't be said). `main.ts` wires it; `ui.ts`'s hint line lists the keys.
  - **Tests** (each red first): `routeStartOf` 2 (`sim.test.ts`); `route-draw.test.ts` 16 (snap,
    legs, undo, marks, trim, send through a TEST session with the taxi and crossing applied and no
    unable, the shape, and KJFK below); `hotkeys.test.ts` 2.
  - **Checks:** typecheck exit 0; **`npm test` 971 of 971** (run alone). No soak: the only sim
    change is an export.
  - **In the browser** (dev build, no voice server, nothing paid; driven through Chrome DevTools
    with synthetic pointer events at nodes' screen points, the map fitted): KJFK seed 5, paused at
    4:17. SAS812 selected by click; four clicks along the bot's route (N, A, J, Z to 31L);
    Option-clicks for a hold-short before J and the 4L/22R crossing; Enter → log
    `› SAS812 taxi 31L via N A J Z hs J, cross 4L at J`, the card shows both, and the dashed path
    ahead lies on the drawn line; M → `› SAS812 monitor tower`; a new draft dropped by Esc, the
    aircraft still selected. **First try refused** (below, "a leg stays on its taxiway"); fixed
    test first, then sent. **Not tried in the browser:** right-click send, Backspace, H, C (unit
    tested; same wiring as Enter and M).

- [x] 3A.1 — Drawn routes become terse commands — done 2026-12-06 (me, inline on main, 8131611) —
  verified:
  - **The code:** new `src/sim/say-route.ts`, `sayRoute(index, start, drawn, marks)` →
    `{ ok, instructions, taxi, path }` or `{ ok: false, reason, at }`. Nothing else changed; the
    bot (`src/sim/test/routes.ts`) is untouched.
  - **Tests,** `src/sim/say-route.test.ts`, 12:
    - **Every bot path at KJFK:** 1,397 paths (departures off every entrance and ramp lane,
      arrivals off every configured exit, 30 seeded mid-taxiway starts; to each departure line,
      arrival entrance and holding area). All said; each resolves to exactly the drawn edges.
    - **500 seeded random paths** (a random walk of up to 8 steps, then the bot to a random
      goal): 435 said, every one resolving exactly; 65 not said, each with an `at` on the path.
    - **Turns only where needed:** 449 turns said on the bot paths; without any one, the
      clearance resolves elsewhere or is ambiguous.
    - **Round trip:** `parseTerse(toTerse(tx))` deep-equals `tx` on every bot path.
    - **Marks at TEST** (a T1 departure out of entrance 7 to 27): a hold-short before C says
      `hs C` and holds at that index; one at hold line hAW says `hs 18`; a crossing mark there
      says `cross 18 at A` after the taxi; three refusals (no hold there, a crossing off a hold
      line, hold-short and cross of the same runway); applied in a TEST sim with no `unable`,
      the aircraft stops at aTB and has the crossing `{runways: ['18/36'], at: 'A'}`; a path
      ending mid-taxiway can't be said.
    - **Can't be said at KJFK:** a real case from the random walks (on B, the drawn path reaches
      WW later through a connector; "B WW" turns at the first junction): `ok: false`, `at` 0,
      reason "…first junction…".
  - **Red first / mutations,** each restored after:
    - test 1 failed on its first run: 13 bot paths (below, "turns by geometry"), then 10 more
      (a turn guessed onto the taxiway the aircraft is on)
    - `offAt` treating any path as followed: tests 1 and 2 fail
    - the drop-unneeded-turns pass disabled: the turns test fails
    - holding-area names not uppercased: the round trip fails
    - the hold point matched off by one: 2 marks tests fail
  - **Checks:** `npm run typecheck` exit 0; **`npm test` 951 of 951** (106 files, run alone).
    The first full run had 2 failures, both in the new test file, reported to Q before fixing
    (Q: "make both fixes and rerun"): an event type `'command-unable'` that doesn't exist (it's
    `'unable'`, so that check couldn't fail), and test 1 timing out at 5 s under the parallel
    suite (8.0 s; about 4 s alone), now given `60_000` as `scoring-path.test.ts` does.
  - **Not run:** the soak. Nothing in the sim's runtime imports the new module.

## In Progress

## Blocked

## Deviations & Decisions

- **3C.3** (2026-12-16):
  - **20 s in any case** (Q): 37 of 158 wrong routes at KJFK were acted on within 15 s of the taxi, and a readback
    takes 5 to 8. It's game time: at 8×, 2.5 real seconds. Auto doesn't slow for a mistake, as that would give it away.
  - **An old letter counts at the first taxi** (Q), over the proposed handoff to tower.
  - **"Hold short of C" that fixes a missed one ends the mistake** (`misheard` too), as a correction did in 3C.2. So
    that pilot's next taxi can be misheard.
  - **Not counted** ([Builder]): one acted on less than 20 s before the session ends, as it could still be caught.
  - **Nothing during play** ([Builder]): no event, log line or live count.
  - **Added by Q at the end (2026-12-16):** mistakes off by default, and nothing of ATIS on screen without them. Only the
    help screen's line was left. One test's expectation changed with it: `params.test.ts`, the default `errors`, `low` →
    `off`. A player who says "information Victor is current" anyway still gets a readback.

- **3A.26** (2026-12-16):
  - **What counts** (Q): no taxi yet, a handoff not given, a crossing not requested; a staged plane once it's
    "ready to takeoff". "Ready" is the map's magenta rule (`cantGo`), used for all but a first call, which has
    called whatever its release. So a staged plane with no restriction counts at once.
  - **`needsPlayer` is in `delay.ts`, not PLAN's `waiting.ts`:** it reads `chargeOf`, and `delay.ts` already
    imports `waiting.ts`.
  - **With the switch on, a session starts with Auto on** ([Builder]).
  - **No cue while paused** ([Builder], not in the approved plan): "PAUSED" says why. Its room in the status bar is
    kept while Auto is on, so the bar doesn't jump.
  - **8× has no switch:** it's in the published site once `main` is pushed.

- **3C.2** (2026-12-16):
  - **No wrong runway** (Q, against PLAN and the PRD, both updated): "i feel like runways are too high context,
    it's mostly taxiways that will be messed up". Measured first: the runway alone swapped in a taxi resolved
    in 0 of 58.
  - **ATIS comes with mistakes** (Q). `SimOptions.atis` is its own option, on by default, so the sim's tests and
    the soak keep it; the session ties it to the setup's choice.
  - **`createSession` with no `errors` is off now, not low** ([Builder]): only tests call it so. The setup
    screen's default is still low.
  - **Middle of the route first, 12 tries** ([Builder]): the plan's random order found one for 71%, and wrong
    ends (Z as JA) before believable middles (A as B). 24 tries find 87%, but took up to 97 ms. Under the
    plan's 90%, so the chances were raised to keep Q's rates.
  - **The turn said is kept if there's one that way,** else left out of the readback.
  - **Not misheard** ([Builder]): crossings, a hold-short on its own, handoffs, an open taxi's limit.
  - **The screen gives a mistake away** until 3C.4: the selected aircraft's card and its route on the map. The
    map's route added to 3C.4's scope.
  - The sim keeps the taxi as said (`Aircraft.misheard`) for 3C.3 to count from. An old ATIS letter isn't kept.

- **3A.25** (2026-12-16):
  - **Quiet cuts the repeats, not just the routine** ([Builder], in the approved plan). Measured: routine
    lines are about an eighth of the log; the player's echoes (156 in Q's 63-minute session of 12-15) and
    pilots' calls (about 130 an hour, bot runs) are most of it, and both are in the radio log. Quiet should
    leave about 10% (an estimate, not measured in play).
  - **Departs from the plan:** it said quiet keeps a pilot's call the radio log doesn't have. One already
    handed off isn't spoken when it arrives (P.14), so that call is in neither. Left out as routine: it's
    tower's or ramp's by then. For Q to confirm.
  - A call dropped from the frequency because the player called that flight first (P.16) is in neither too.
  - **The cards pay for the room:** at 1280×720 with two selected, one card shows and the other is a scroll away.
    The panel used to overflow there and cut off the console's bottom; it fits now.
  - The radio log keeps its own 4 px rule (a fixed-height band; not reported as drifting).

- **3A.24** (2026-12-15):
  - **A line on the pad's side, not the way back across 31L** (Q: "as long as 31L can be departure in
    this configuration"). 3B.10's refusal stays: the J side's front from the runway side is still a
    turn on the spot.
  - **One plane, its way out Z south.** It sits on the stretch of Z that planes cross to reach the pad,
    the other way: one waiting there blocks that crossing, as any single lane. Not seen in the soak
    (the bot doesn't use the pad); watch in play.
  - **The pad's hold is now a line's front,** so 3B.9's rule makes a limit there a taxi to 31L.

- **3D.2** (2026-12-13):
  - **Q widened it** from the latency measure to "the cadence and pacing of some of the voices"; both
    in one task (Q's choice over a new task or replacing it). PLAN.md says so.
  - **The pipeline's time** ([Builder]): end to end less the time a ready answer waited for the radio
    to start it, counted from the later of the answer and the mic's gap after release. The mic gap is
    the pipeline's, so a clear frequency gives equal measures (PLAN's acceptance). Waiting for audio
    after the start is the pipeline's too.
  - **Required in new rows**, as `interp` is: `pipelineMs`, and a line's `gaps`/`gapMs`. Old logs on
    disk still report ("no data", "not measured").
  - **The plan's B3 (a prebuffer) dropped:** the probe found no underruns. Stopped and reported (the
    plan's decision point); Q picked the pause cap and a text test.
  - **The cap off by default** (`?pausecap=<ms>`), until Q has played both (Q decides by playing).
    Quiet is under -45 dBFS, from the probe's levels. The lead-in and the tail are capped too.
  - **Hyphenated runway names not adopted:** one take each, 34 → 29, and Daniel still pauses there.
  - **The probe lives in `src/server/`** beside `smoke.ts`, not `tools/` as the plan said: its
    analysis (`pacing.ts`) is tested, and only `src/` is.
  - **An empty chunk is now skipped by the sink** (it would make a zero-length buffer, which browsers
    refuse); before, none came, as no cap could empty one.

- **3A.1** (2026-12-06):
  - **A new module, not shared with the bot** (in the approved plan): the bot's `judge`
    (`src/sim/test/routes.ts`) does the same job wound through its search steering. Q's rule is
    three uses before extracting; this is the second. A third use makes the two a shared module.
  - **Turns by geometry, then dropped where not needed.** The plan said: start with no turns and
    repair one at a time. That failed 13 bot paths: the resolver reports an ambiguity where two
    whole routes part, which can be well before the item whose turn settles it (KJFK x31R-D2:
    without "left on A", it's "ambiguous onto C" at the start), and some paths need two turns
    set together (x31R-V: "right on VA" and "left on A"; either alone is worse). So each item
    first gets the turn the drawn path takes by the resolver's own geometry (`turnPicks`), then
    a repair pass over every item, then each turn the resolution doesn't need is dropped until
    none is. No turn is guessed onto the taxiway the aircraft is already on.
  - **The via names every taxiway on the path, including a departure line's own** (TEST: `7 A A9`
    to 27, where 27's line runs along A9). The PRD's route names every taxiway, and the bot does
    the same. A controller might leave the line's taxiway out: trimming trailing names the
    resolution doesn't need is a small follow-up, if Q wants it after playing 3A.2.
  - **A hold-short's target is found by the resolver**, not by naming rules: the candidate (a
    runway with a hold line there, else a taxiway meeting the next node) whose resolved hold
    point is exactly the mark. A taxiway hold-short holds at the first junction with that
    taxiway, so a mark anywhere else can't be said. A runway hold-short is said by the runway's
    first end designator (`18` for 18/36).

- **3A.2** (2026-12-06):
  - **A leg stays on its taxiway** (found in the browser; Q: "fix the leg search and the
    hold-short bar"): the shortest way along A from N cut an unnamed fillet and came back onto A
    (`N N A · A …`). No clearance can say that (the resolver uses an unnamed connector only to
    turn onto a *different* taxiway), so `sayRoute` refused it. The leg search now never takes an
    unnamed run back onto the taxiway it left. Test: at KJFK, clicks at the bot's junctions from
    NA give exactly the bot's path, and it's sent (red before: `N N A · A …`).
  - **Hold-short bar outlined** (same message): white on its white line it vanished at full view;
    now outlined in the background color, 18×6 px, axis-aligned (not across the line): Q to judge.
  - **Drawing is for the primary selected aircraft,** and only on ground's frequency; otherwise a
    click is selection, as before. A click near no node deselects, as before.
  - **Observed, not changed: `hs <taxiway>` holds a whole edge early at KJFK.** `hs J` on SAS812's
    route holds at node 12, the A/KE junction, not at A/J (node 13): the resolver puts a taxiway
    hold-short at the node *before* the first node on that taxiway (route.ts:1210–1218). A typed
    `hs J` does the same; it predates Phase 3. A candidate task for Q.

- **3A.3** (2026-12-06):
  - **Q's picks** (this cycle's plan): levels light ¼, moderate ½, busy ¾, peak 1 of the data's
    peak; the game at moderate until 3A.4; and a level means the same traffic in the game as in
    the soak: the level's departures include the game's turnarounds (80% of arrivals), the
    streams make up the rest, and arrivals go to terminals by gate share (1.14's F1). Before, the
    game ran about 12 arrivals and 25 departures an hour at KJFK, terminals picked uniformly.
  - **`trafficFor` kept as it was; the soak's code moved beside it as `levelTraffic`.** PLAN and
    the approved plan said `trafficFor` itself would change. Keeping it as the base flight
    generator left its tests untouched and made the soak identical by construction.
  - **The airport list is the data folder** (the glob the app already loads airports by), not an
    index file as PLAN said: the folder already is one. The list's order is now alphabetical
    (KJFK, KLGA, TEST; was TEST, KJFK, KLGA): the legend's airport links follow it.
  - **For playtest A:** at moderate, departure streams are about 4.5 an hour at KJFK; the rest
    come as turnarounds, about an hour after their arrivals land, so a session's first hour has
    fewer departures than later.

- **Plan revision, 2026-12-06: 3A.10 added** (Q: "add 3A.10"). Warm start, gates seeded
  mid-turnaround, so a session's departures run at its level's rate from the start (at moderate,
  KJFK's streams alone are about 4.5 an hour until turnarounds come, 45 min to 2 h in). Before
  playtest A: 3A.9 now depends on it. Front-loading the streams instead was rejected (they'd take
  the gates the first hour's arrivals need, and step down at the switch).

- **3A.4** (2026-12-06):
  - **The session's airport carries the chosen configuration** (`withConfiguration`), so every
    reader follows it with no plumbing: the map's runways in use, the legend, the tower (its
    default is the airport's), traffic, voice. PLAN said the re-derivations would read the
    session's choice; they were 7, now one helper.
  - **The URL is the session** (in the approved plan): Start writes `seed`, `level`, `config`,
    `errors`; a URL with `seed=` starts without the screen. Pre-3A.4 links keep working.
  - **No live traffic opened a blank page since P.8** (found in the browser; Q: "fix it as part of
    3A.4"): `startAtFirstCall` ran to a first call that can't come and threw after 30 sim minutes;
    `main.ts` didn't catch it. KLGA had been blank since 2026-11-23, unnoticed; the setup screen
    now offers such configurations (TEST's east). Now it opens at 0:00 with its "no live traffic"
    line, and a session that fails to start shows the error page.
  - **Pilot mistakes are off, low, medium, high** (low the default, PRD §4.1), kept on the session
    and in the URL; 3C.2 gives them their rates.

- **3A.5** (2026-12-06):
  - **Q's picks** (this cycle's plan): averages count from when the session opened (its first
    call), for the report and the live counters, so the minutes nobody played don't pull them
    down; "End session" takes two clicks.
  - **The player's end is the web session's, not the sim's:** the sim's session state stays
    running (its ends are collision and gridlock, rules.ts); the web session stops advancing. A
    command typed after the end still applies to the frozen sim (nothing moves): left as is.
  - **The report replaces the collision/gridlock banner**, carrying its text; the banner's CSS
    went with it.

- **3A.6** (2026-12-07):
  - **Q's picks** (this cycle's plan): a strip stays while the aircraft is ground's, marked
    `→TWR`/`→RAMP` once handed off, and goes when tower or ramp takes it (as the PRD mockup's
    "HOLD SHORT 31L→TWR"); the panel's six counters moved into the status bar as one line.
  - **The understood record holds the taxi and the handoff only:** what 3C.2's mistakes can change
    (runway, taxiway, turn, hold-short). Crossing clearances and tower's answers on the strip are
    read from the sim.
  - **A strip's route is as given:** hold-shorts already passed aren't struck off.
  - **The cleared crossing reads as the sim's runway id** ("cross 4L/22R at J", as the card does),
    while tower's request states use the designator ("cross 4L approved"). Small; changeable at
    playtest A.
  - **For playtest A, the panel is crowded:** at a 1440×700 window, the strips (up to 40% of the
    panel) and a selected card leave the event log about two lines. Q to judge by playing; 3A.7's
    radio log and its open question (whether the event log stays) bear on it.
  - **3A.5 committed at the start of this cycle** (Q), as 7641ef7.

- **3A.7** (2026-12-07):
  - **Q's picks** (this cycle's plan): **without voice the radio is silent, not absent**: the
    speaker runs on a `Radio` with a sink that plays nothing (each line ~3 words/s, ≥ 1 s), so
    readbacks, and from 3C.2 pilots' mistakes, show as text in the build and in dev without the
    voice server. L toggles the log, a band under the map (the PRD's layout C). PLAN's open
    question: the event log stays as it was (PLAN's default).
  - **This changes the no-voice game:** the session now always has a radio. Pilots' calls still
    appear at once in the event log, but in the radio log they're paced by the radio's rules
    (P.21 holds, P.16 drops). The speaker's existing throws (an aircraft type with no weight
    class, an answer naming two callsigns) can now surface without voice; they've run in dev with
    voice since Phase 2. The reading speed is a guess: Q to judge at playtest A.
  - **The player's line is logged in `submit` / `applyHeard`, before the radio hears the answer:**
    on an idle frequency a typed readback goes on the air synchronously, so logging after
    `submit` returned put the readback first (the mutation test shows it).
  - **Ground's frequency only:** a crossing request (T) and tower exit priorities aren't radio
    log lines or `typed` rows; they're to tower, as `voice.ts` already treats them.
  - **`SubmitResult` gained `command`** (not in the plan, only `events` was), so main.ts writes a
    `typed` row only for a frequency transmission without parsing again.
  - **A `typed` row has no readback;** the `line` rows have it, as for spoken transmissions.
  - **Back-to-back typed transmissions stack (YOU₁ YOU₂ RB₁ RB₂) only while a line is on the
    air;** on an idle frequency the first readback airs at once.
  - **Test helper:** `FakeClock` is now in four test files (radio, voice, silent-sink,
    radio-log), copied. A candidate for a shared test module; not done (existing tests would
    change).

- **3A.8** (2026-12-07):
  - **Q's picks** (this cycle's plan): **gridlock never ends the session, in the game, sim tests
    and the soak** ("unconditional", over a sim option that kept the end off the game only); keys
    **T = tow, R = request crossing** (moved from T), C stays continue.
  - **The tow is a key action, not an instruction** (in the approved plan): `TowRequest` beside
    `CrossingRequest`, so no readback, no radio-log line, no interpreter change (PRD §8.7: the
    player doesn't talk to the tug). Like a crossing request, its events go through the radio's
    `transmission`, which drops that flight's queued calls (P.16); nothing is said.
  - **Where to, my reading of PRD §8.7's "nearest point where it can turn around or take another
    route":** the first junction behind the nose with an open taxiway or ramp lane off the line,
    the nose pulled back its half-span plus 20 m short of it (the box `clearOfJunctions` keeps).
    Then the other aircraft can pass through the junction, and the towed one can drive up to it
    and turn. The way back past the track's start takes the straightest open way, never onto a
    runway or past a runway hold line.
  - **Builder values:** `TUG_DELAY_S` 120 (PRD "a few minutes"; at 4× it's 30 s), `MAX_TOW_M`
    600, the pushback's speed and braking. Q to judge at playtest A.
  - **Not in the plan:** calling a tug also drops a pending handoff (`advisories.handoff`), so
    tower can't take an aircraft that's been pulled off its hold; and a fourth refusal reason, "no
    junction behind it before the way back ends (a dead end, or a runway or its hold line)", as
    "no junction within 600 m" was wrong for those.
  - **A tow counts when called** (PRD §4.8 "tows called"); a refused call doesn't.
  - **The countdown is on the card** ("waiting for its tug, here in 1:23"), not the map label as
    the plan said; the data block says TUG or TOW.
  - **The bot doesn't call tugs:** the soak still zaps ground jams the tick before they'd be
    logged, so its behaviour is unchanged (seeds 2 and 9, checked against HEAD).
  - **Tugs work taxiways only** (Q, 2026-12-07, "A"; after a probe showed tows back onto ramp
    lanes colliding with ramp's pushbacks and taxis): an aircraft whose way back is a ramp lane
    is at its terminal exit, and the player tows the other one. The alternative, the tow as a
    reserved movement like a pushback, wasn't needed.
  - **Observed, not changed:** TEST's taxiway C between 9/27 and B is closed, so B/C isn't a
    junction for a tow (a scratch probe's "refusals" there were right).

- **3A.10** (2026-12-07, in progress):
  - **Q's picks:** 3A.8 committed first; **the game always warm-starts** (no switch), and the
    Phase 1 manual test is re-derived warm; **option 1**: a warm flight with no gate free is passed
    over for the next of its terminal's; **best-fit gate choice, everywhere, in 3A.10** (not a
    later task: "we need to sort this before going even further"), sized by the widest type a gate
    takes; **leave room for arrivals**: warm start fills at most half a terminal's usable gates.
  - **The acceptance "the soak's state hashes are unchanged" no longer holds** (best-fit changes
    the soak's traffic): replaced by soak 10 of 10 and a per-seed comparison with 3A.8's record.
  - **The warm mix is length-biased** (widebodies more of what's parked than of what flies, about
    70% at KJFK), and a terminal's parked mix tilts to narrowbodies once its widebody gates fill.
  - **A full terminal is said, not silent:** `warm-start-short` and its log line. Where the plan
    said throw.
  - **Builder values for playtest A:** `WARM_MAX_FILL` 0.5, `WARM_FULL_MISSES` 50.
  - **The merge fault, fixed in 3A.10** (Q, 2026-12-07: "Fix it in 3A.10"; **PLAN's non-goal
    "changing junction yield anywhere other than 3D.1" is lifted for this fix only**). The
    scoring-path gridlocks: a follower holds off a junction by its own half-span + `SPACING_M`,
    so a widebody turning through a sharp junction sweeps into it and stops in the junction, and
    the two lock. HEAD 0 of 10 seeds, best-fit 3 of 10 (KJFK peak, 30 min, no zapping). Evidence:
    `investigations/best-fit-gridlock.md`.
  - **Give-way to Phase 4** (Q): who goes first at a merge stays the pilots' courtesy; Q's note
    that ground should issue give-way is in BACKLOG.md (Sim).
  - **Leave room for arrivals** (Q): warm start fills at most half a terminal's usable gates
    (`WARM_MAX_FILL` 0.5, mine), so TEST opens with 1 of T1's 3.
  - **Speed:** the ramp's and the reservations' geometry caches are shared by every sim of an
    airport (Q OK'd after measurement); a test's many sims and the soak are faster for it.
  - **Soak zaps rose 12 → 15** (above; first written as 17, corrected in 3B.1), not diagnosed;
    **Q: take it into playtest A** (3A.9).
  - **Ideas Q raised, not done:** simplifying ramp restrictions (the ways-out rules refused 4 of 6
    free B77W gates at T8) for playability with realism.

- **3B.1** (2026-12-07):
  - **Taken ahead of 3A.9** (Q): playtest A needs Q at the keyboard. 3B.1's dependencies (3A.3,
    3A.6) were done.
  - **A session time of day** (Q's pick in the plan):
    - the status bar's clock shows it, with the elapsed time beside it;
    - releases are said and shown in it;
    - the event log keeps m:ss.
    - 14:00 (`SESSION_START_MIN`, mine) for now. Because the radio is made before the session,
      both read the constant; when setup can set it, it goes to both.
  - **Equivalence by hash, without the new fields** (Q): the planned "hashes unchanged" couldn't
    hold, because `stateHash` serializes the whole world and throws on undefined.
  - **Destinations are city codes from `CITIES`** (ATL, LHR), not ICAO: ground stops (C12, 3B.5)
    name them that way. 29 hub cities were added so every destination can be said.
  - **No new `clockSpoken`:** `spoken.ts` `timeSpoken` already says "fourteen fifty-two", "oh
    five" and "hundred". It picks between words and digits, as the readback of "release time
    1452" does.
  - **The release RNG is its own** (`RampState.releaseRng`), so drawing releases moves nothing
    else: the hashes show it.
  - **Expected taxi-out:** the shortest open way over taxiways (no ramp lanes) to the nearest
    front hold of any departing line, at the nominal taxi speed, with no waits. An estimate, as an
    EDCT is set from scheduled taxi time.
  - **Builder values, for Q at playtest B:**
    - `RELEASE_SHARE` 0.1 / 0.2 / 0.3 / 0.4 by level;
    - `RELEASE_LATE_S` [0, 15 min];
    - the check-in wordings (the PRD tags them [Unverified]).
  - **Correction to 3A.10's record:** its soak zaps were 15, not 17, by its own per-seed table.

- **3D.1** (2026-12-08):
  - **Taken ahead of 3A.9** (Q's pick). It depends on nothing.
  - **One rule:** a taxiing aircraft skips tower's movers in the converging rule at a node with
    a runway edge.
    - No separate "on a crossing clearance" check is needed: an aircraft goes through a runway's
      node only cleared across it, or already on it.
    - The rules for bodies (occupied node, in line, footprints) stand: a crosser doesn't drive
      into an aircraft that's there. An arrival rolling out still brakes for a crosser on its
      runway, and may not stop in time: that's the stake.
  - **No switch, against PLAN's "dev switch"** (Q, 2026-12-08). Built as `?crossers=obey|yield`,
    default yield, so Q could play both. Q asked what it changes, and the answer was "very
    little":
    - yield protected only against ground movers within 300 m, not an arrival on short final
      or one farther down the runway;
    - when it did, it stopped the crosser inside the runway area.

    So Q picked obey (PRD §4.5) without a switch. The sim option, the URL parameter, the status
    bar's ` · CROSSERS OBEY` and `soak-sweep --crossers` went with it.
  - **The bot clause was already met:** bot.ts holds a crosser whose approval tower cancels, and
    asks again. The soak has no cancellations, so it never comes into play.
  - **The test was set up directly, not played through** (Q, after three probes): the
    approved-then-cancelled path can't produce the case.
  - **Start keeps the URL's other parameters** (`setupSearch`): the switch needed it; kept
    because it fixes `radiofx` and `interp`, which Start used to drop.

### 3A.9 — Playtest A (2026-12-09)

- **Short of PLAN's "to the end report"** (Q). The session jammed at T8 and Q exited before ending
  it, so 3A.5 wasn't seen. Q chose to judge it in playtest B (3B.8) rather than re-run now; 3B.6
  adds delay accounting to the report anyway.
- **Five tasks have no verdict, recorded as "no notes raised"**: 3A.1, 3A.3, 3A.4, 3A.6, 3A.8.
  Q gave no explicit verdict on them, and I didn't infer one.
- **The jam was investigated within the playtest** (Q: "dig in now"). Only read-only probes ran: a
  scratch script outside the repo and the voice log. The fix is its own task, 3A.11 (Q: "A and C,
  new task").
- **Not looked at:** the soak's zaps 12 → 15 from 3A.10, which Q had asked to look at here. Moved
  to 3A.11's carry-in.
- **Task ids:** the playtest's tasks went into Phase 3A as 3A.11–3A.14, after 3A.9. Their order
  after 3A.11, against 3D.4 and 3B.2, is Q's call.

### 3A.11 — Ramp keeps cleared arrivals' entrances open (2026-12-09)

- **A is a preference, not PLAN's refusal** (approved plan). In the playtest, both aircraft were
  at NC. A refusal there leaves the first waiting at NC with the second stuck behind it.
- **The fallback is untested** (Q, option 1). KJFK can't reach it: at T8 only 31C shuts NC, and a
  B738 at NC always has a gate that passes (every NC gate a B789 can reach, a B738 can too). It
  guards other airports' geometry. A comment in `assignGate` says so.
- **`parkedBlocksWay` alone, not the planned `footprintsOverlap` as well.** The way-in spec stays
  (`stays: true`), as for the existing `taxi-in` protection. The parked-footprint-overlap case
  isn't tested on its own.
- **What A doesn't cover:**
  - an arrival whose only gate is the one being given (ordinary competition: it waits);
  - the second-order case where it, parked at its gate, would block the new aircraft's way out
    (`keepsWaysOut`);
  - arrivals cleared to an entrance that doesn't serve the new aircraft's terminal.
- **C covers any closure** (a parked footprint, or the last gate taken), including "no other
  entrance has one" (Q: keep C as is). A full terminal now shows the line while an arrival taxis
  in, then "waiting for a gate" at the entrance.
- **The event carries entrance names,** since the log has no way to name entrances. Events aren't
  hashed.
- **About 12% soak cost accepted** (Q, over making C event-driven).
- **Zaps 12 → 15 (3A.10) still unexplained.** A leaves the count unchanged seed for seed.

### 3A.12 — Click-routing to ramps (2026-12-09)

- **F1 only** (Q, from F1 miss-keeps-route; F2 click a gate to go home; F3 snap to edges; and
  waiting arrivals not taking a click while drawing). Theory 3 is left as is: a click on another
  ground aircraft waiting at an entrance still takes the selection and drops the route.
- **F4 (Option-click on nothing) came with F1:** it's the same miss, so it keeps the route too.
- **The reproduction test stays green:** it pins `nearestNode`'s misses, which F1 leaves alone.
  The red-then-green test is `mapClick`'s.
- **A refactor came first:** `pick`'s decision moved into `map-click.ts`, so it could be tested
  without the DOM. That's a new module, not in PLAN's file list.

### 3A.13 — Default exit order for 31R (2026-12-09)

- **A new field, not a reordered `arrivalExits`.** `arrivalExits` stays a filter, so KLGA and
  TEST are unchanged: with no order, the draw works as before.
- **The order works like the player's list:** the first exit tower can stop for (at most 3.5
  m/s²) whose way out is clear, at any distance. There's no 1.2 m/s² floor; where an exit sits
  in the order decides instead.
- **The orders are mine, from the geometry** (side of the runway, angle, braking, time on the
  runway, where the exit leads). They don't come from JFK's real operations, which I don't
  know. Q adjusts them in `KJFK.overrides.json`.
- **North exits are listed last rather than dropped,** so a crowded south side still has an
  out before the random fallback.
- **The panel's "Tower exits" line still shows only the player's list;** the default isn't
  shown.
- **The manual test lists W** (Q's pick, from: list W / rewrite without the 31R crossing / test
  without the order). It keeps both of the doc's runway crossings and exercises P.19.

### 3D.4 — Open routes (2026-12-09)

- **The set-back is capped at the node before the junction** (the design said "measured back
  along the track" without saying whether it crosses earlier nodes). So the new point is never
  further from the junction than the old one, and can't reach back past an earlier junction, a
  hold line or onto a runway just crossed. A last edge under 50 m stops at the node before, as
  before.
- **A point the nose is past, with the junction still ahead, holds it where it is** (the
  design's "never reverses"). A moving aircraft can't get there: that clearance is refused as
  too close to stop for (`stopProblem`, unchanged).
- **The limit ends the path at the junction; the aircraft stops short of it** (`endStop`). A new
  taxi from there resolves from the junction ahead (`routeStartOf`, unchanged).
- **The limit must be reached on the route's last taxiway**, after at least one edge of it. The
  route meeting it earlier is unable ("the route meets C on A, before B"), as the design said.
- **Corrections:** `neg to <place>` makes a destination taxi, keeping the other hold-shorts;
  `neg hs …` on an open taxi makes its last target the new limit; otherwise the old end stands.
  `Correction.to` can't be a limit (`Place` type). One function (`correctedEnd`) serves the sim
  and the console's "understood" line.
- **"Continue" at the limit:** the pilot says the existing "unable to continue"; the reason "no
  further clearance" is in the log. The radio phrase sees only the instruction, not the reason
  (the design allowed "the closest existing refusal pattern").
- **Voice schema** (deviation from my plan's `{kind, name}`): the destination is an `anyOf` of
  the places' `{kind, name}` and `{kind: 'limit', target}`, the command's own shape. The
  interpreter round-trip test pins that the schema's JSON is the command's; `{kind, name}` broke
  it. A correction's `to` gets the places only.
- **Voice regression cases** (deviation from the design): the regression set is Phase 0's 34
  recordings, pinned by `voice-regression.test.ts`. Limit cases are instead in
  `tools/interp-check/limits.txt`, with the expected answers in comments, for a paid run with
  Q's go-ahead.
- **Drawn hold-short bars now sit where the aircraft will stop** (set back at a junction with no
  hold line), not at the node clicked. Without that the bar would be 150 m from the stop on
  TEST's aTB-aC.
- **The drawn tail is at 0.3 alpha**, the stop a hold-short bar.
- **The harness** doesn't count a limit as "holding at a pad", and doesn't exempt it from
  "unmoved": an aircraft forgotten at a limit is the player's (the bot's) to move.
- **Not done:** the sent path's dashed line ahead still runs to the junction, 50 m past the
  stop. Cosmetic; for Q's play check.

### 3B.2 — Tower launches only inside the window (2026-12-09)

- **Tower judges the window when it lines one up, by its own estimate of the roll** (`lineUp`'s
  `rollStart`). If the estimate is early it holds; if it's past the close, that's a miss.
  - Once lined up, a departure is committed: it isn't retimed, and it rolls.
  - `startRoll` also waits for the window to open. The estimate pads the line-up, and the real
    roll came 3.4 s early in the test. That's a small addition inside the approved approach.
- **A miss is detected wherever the aircraft is** (PRD §4.3: "always detected"): a departure with
  a release, not lined up, past its close.
- **The new time is the first whole minute at least 10 minutes after the miss**
  (`RELEASE_RETIME_S`, [Builder]: the PRD doesn't say how much later). Q tunes it at playtest B.
- **The miss is recorded (`rules.missedReleases`), not yet reported:** PLAN gives the report's row
  and the "yours" count to 3B.6.
- **The radio is silent on a miss.** Telling the pilot the new time is the player's C12.
- **The bot's handoff lead is 60 s.** Its estimate of reaching the runway is the route at its own
  `TAXI_MPS` (8 m/s), not `expectedTaxiOutS`. It's only used to decide whether to defer.
- **The soak stays release-free:** turning releases on for the scored soak is 3B.7. The opt-in
  sweep shows the bot's path at scale, not as a gate.

### 3B.5 — The traffic manager (2026-12-10)

- **Ground stops are hard mode: a setting, off by default, and rare** (Q, on seeing two an hour at
  busy: "not that frequent … closer to 'hard mode'. New release times are okay"). The PRD's §8.5
  (busy and peak, [Proposal]) still holds for new release times. A player who asks for ground stops
  gets them at any level.
- **A stop takes the city of a departure that's out, picked at random.** A city picked any other way
  would usually stop no one: 4–5 are out at once, rarely two to one city.
- **Trapped ones are rare, not exempt** (Q): considered in 1 restriction in 5 (`TRAPPED_CHANCE`).
- **Ramp keeps stopped departures at their gates,** so the player handles only those out already.
- **A new release time is past the present one,** if that's still to come.
- **All the numbers are mine,** for playtest B.
- **No pilots' own problems** (PLAN's open question; its default). Nothing checks that the player
  told the pilot.

### 3B.3 — Out of the departure line (2026-12-10)

- **The open question: a taxi takes it back** (Q), with nothing said to tower first. Anything else
  still goes unheard.
- **A packed line can't use its last exit.** At 31L the third has stopped past J, or is boxed in by
  the second. Held short of J, or still rolling, it can go. The acceptance test holds it short.
- **KJFK's pads are far:** the nearest is about a 10 min round trip. Of seed 5's 23 release
  departures, 6 would wait over 5 min, and 2 could be parked and back in time.

### 3A.15 — Declutter (2026-12-11)

- **The radio log follows the selection** (Q). With nothing selected, all of it. A line about no
  aircraft (a station's, "not understood") is hidden while anything is selected.
- **Help is an overlay,** opaque (the panel colour let map labels through), `?` outside the console
  only. Two lines Q didn't ask for: "Space talks" and that the log follows the selection.
- **The notice names three held departures, then "+n".**
- **OUT counts departures out of their gates and not yet airborne,** against metering's limit.

### 3A.16 — The report says who (2026-12-11)

- **Every count opens,** closed to start (HTML `details`), so the summary stays short.
- **The delay lists aircraft of a minute or more,** biggest first, each with its causes of a minute or
  more; all of them, no cap. The summary row still shows the three biggest causes.
- **Crossings name the runway by the end in use.** Gridlocks list the aircraft in the cycle's order.
- **The bottom-left box hides while a report is up** (mine): it covered the report's buttons.

### 3A.20 — A wingspan from traffic on a nearby lane (2026-12-13)

- **A junction rule, not a general nearby-lane rule** (Q, after the re-check): on main only K/B/J
  reproduced; F's connector didn't (15 of 15 4s sizing runs clean without `avoid`); FA beside 4R is
  tower's runway-clear judgment (`clearOf`), not a pilot rule. KJFK has about 1,000 taxiway edge pairs
  within 60 m that share no node, so a general rule needs its own design; "Not handled" in traffic.ts
  says so. PLAN's literal text ("one rule for every such spot") is not met.
- **Every way on, until out of reach** (`throughSweeps`, `waysOn`): every way at each later node
  (turns to 90°, not runways), until the mover's body is its wingspan plus SPACING_M from the junction in
  the plane, capped at 300 m along. Values mine ([Builder]): K/B/J's contact was 70 m out, nose 94 m on.
- **The occupied-node stop waits clear too** (`clearOfGoingOn`, Q): found by probe after the first fix
  stayed red; the stop jumped forward when the mover's nose passed the junction. Taxiing on only (cleared
  or ramp's, not held); not tower's movements; not two the reservations hold.
- **B/Q's wedge is no longer the player's** (Q accepted, 2026-12-13): the new sweep keeps the waiter out,
  from the taxiways alone, not the other's route (rule 6's objection).
- **Kept:** the bot's `avoid` at F's connector (Q: no test possible by clearance) and FA's `clearOf`.
- **Takeoffs cost:** 31s soak 976 → 954 (−2.3%). Recorded, not chased.
- **The 4s soak's seed 5 collision is 3A.23** (Q), not a 3A.20 blocker: pre-existing, shown in isolation
  on a worktree of main.
- **3A.22 logged** (Q, mid-task): fuselage-only bodies behind a dev switch, to see whether the wing rules
  can go.

### 3A.14 — The 4s at KJFK (2026-12-12)

- **Land 4R, depart 4L and 31L** (Q): first "land 4R, depart 4L"; on Q's ask I checked real use (sources in
  docs/research/airport-data.md §6.1, [Unverified] excerpts): the documented flow adds 31L departures.
  The PRD's "land 4L, depart 4R" corrected.
- **The data** (Q on the map): 4R exits F, FA, E (J too close to plan; H angled for 22L; FB beyond FA);
  order F, FA, E from the rollout model (mine). K is the departure line, K1 and K2 lanes (`line4L`,
  `line4L-K2`), K4 west the way out (K4 east leads onto the runways: no line exit); K3 later (3A.21).
  F, FA, FB and E up to Y are a waiting room for arrivals (Q): no sim change.
- **Hold kind `approach`** (Q: the holds beyond 31R matter only when 31R lands): resolved in
  `indexAirport` for the configuration, so every `runway` check is unchanged; the 31s identical.
- **`RunwayExit.clearOf`** (Q): FA's hold at the FA/FB merge is 40 m from 4R's centreline; an arrival off
  FA is clear only past n5607488399, 148 m out.
- **Crossing approvals** (Q: fixed in 3A.14): never cancelled once the nose is past the hold line while
  the route still runs into the runway's area; dropped (used) once nothing ahead does; not cancelled while
  moving and unable to stop short. Tower holding far-off requests ("not at the hold yet") was built, then
  dropped (Q) on my wrong theory that it broke the bot; it could return if lapsing far approvals matter.
- **The bot** (test-only): caps and the held-crossing rule per end (31R as before; 4L 10, mine); 4L's
  headway 90 s (mine); it avoids F's connector beside F in the 4s (`KJFK_FLOWS.avoid`), the wedge being the
  player's in play (Q, 2026-11-21).
- **Peak 30 / 31 an hour** (Q: sized in the sim): 0.75 of 40/41, where departures still mostly keep up.
- **The soak line names runways by the configuration** (took off by departing end; crossings of each
  runway crossed): the 31s line now also lists 31L's crossings.
- **Collisions where widebody lanes pass within a wingspan** (Q): logged as 3A.20, one rule for every spot,
  not spot fixes; the 4s' full soak waits for it. The 4s smoke runs in `npm run test:smoke`
  (`smoke-4s-0N.smoke.ts`, outside the full soak until then).

### 3B.11 — Gentler missed windows (2026-12-12)

- **Three modes behind `?misses=`** (Q): `strict` (default), `late`, `short`. URL-only, dev builds, like
  `?interp=`; `soak-sweep --misses`; `RunOptions.missedWindows`.
- **`late`'s grace: RELEASE_LATE_GRACE_S 180 s** (the helper's, [Builder]): about a spacing interval and
  a line-up. Only tower's own aircraft, and only a miss not the player's (`missIsPlayers`); one still
  taxiing with ground is re-timed at the close as before. A launch in the grace is `rules.lateLaunches` /
  'release-late', recorded at line-up from tower's roll estimate (the real rolls were within 5 s): not a
  miss, no report row yet.
- **`short`: RELEASE_RETIME_SHORT_S 300 s.** The traffic manager's own new times unchanged in every mode.
- **The soak lets a late launch inside the grace roll after the close** (mine, `rolledOutsideWindow`);
  past the grace it's still a fault.
- **Seed 2's loop** (from 3A.18): `short` breaks it (102), `late` barely (85): its misses there are
  mostly past the grace or the player's.

### 3C.1 — ATIS (2026-12-12)

- **The letter is sim state** (`world.atis`, its own `ATIS_SEED_MIX`, so no other draw moves): a seeded
  first letter, then one on every 40–70 min ([Builder]: real ATIS is hourly plus specials). 3C.2 reads it.
- **A check-in carries `advisories.atis` if C9 set one, else the current letter.**
- **The readout is the web's, from the session seed and the letter** ([Builder]): wind from 20° left to
  30° right of the first arrival runway (31s: 290–340°; a 4s configuration gets its own), 4–16 kt, gusts
  30% of the time; visibility mostly 10; one of six skies; 6–26 °C; altimeter 29.70–30.30; NOTAMs that
  close nothing. The time shown is the letter's.
- **One overlay pattern copied** (`buildAtis`, the help card's classes), not a framework. Esc or `?`
  closes the ATIS first.

### 3D.3 — Interpreter accuracy to 90% (2026-12-12)

- **A refusal is a scored outcome** (Q): lines 21/22's taxiways don't exist at KJFK, so "not
  understood" is right; any command there is wrong on every field.
- **No prompt change** (the helper): the current prompt met the bar. The two run-2 misses suggest
  general rules for later, not made: a correction's route replaces the readback's; never add a
  hold-short not said.

### 3A.18 — Gates for the traffic a terminal gets (2026-12-12)

- **By size, not by terminal** (Q): each terminal's widebody arrivals by the widebody stands it can fill at
  once (`atOnceOf`: parked in the data's order, each where it fits), narrowbodies by the stands beyond
  those; each over that size's mean time at the gate.
- **Turnarounds** (Q): narrowbodies 30–60 min, widebodies 50–90; widebodies towed 1 in 3
  (`TURNAROUND_WIDEBODY_DEPART_SHARE` 2/3). At busy and peak drawn toward the short end (Q: "a normal
  distribution focused on the shorter end"); the curve is mine: centred a quarter in, spread a fifth of
  the span, redrawn outside it. Even at light and moderate. The soak draws short (it runs at peak).
- **`willPushBack` by the arrival's own size's share** (mine, the open note): no change in the game or the
  soak today (both shares above 0, or both 0); right for options that set them apart.
- **The scripted manual test interleaves the two aircraft** (Q, 2026-12-12, option 2 of 3): each
  aircraft's steps in order, the doc saying steps 6 and 7 can come either way round. Re-deriving the order
  alone would leave them 4 s apart, to flip again.
- **Stand use is measured in the soak's harness** (mine): the game has no bot to play the traffic. The soak
  tows every arrival, the game departs 80%; times at the gate are the same draw.
- **Seed 2's drop is 3B.11's** (Q): logged there, re-checked after it.
- **Ramp-safety's T4 alley times out beside the soak's seeds** (60 s alone, 120 s limit; three times by
  2026-12-12): left as is (Q): it may be reported now and then.

### 3A.19 — Neighbours that can't push (2026-12-12)

- **Separate from 3A.18, both fixes** (Q): the deadlock was on main already (2 of 10 seeds).
- **The streams refuse one-way blocks too** (mine): a new departure's own way out must be clear of a
  departure next door, not only the other way round. A deadlock needs both ways; one way still cost in
  the soak (CPA2060 behind ASA599, held at its gate by metering, 39 min). Same-type stand pairs this rules
  out while a departure is at one: B77W 32, A320 62, B738 22 one way; B77W 5, A320 1, B738 1 both ways.
- **Re-pick only when the blocker stays put** (parked, or a gate held): a moving one is waited for, as
  before, so a few seconds' wait doesn't send a departure the long way.
- **`addAircraft` still places anything** a gate can hold: tests and scripts may set up a deadlock (the
  harness test does). Only the streams avoid them.
- **The deadlock is the ramp's** (in `CONTROLLERS`, so jammed fails the soak), 60 s to ride out a blocker
  that's a movement for a moment.

### 3A.17 — Cancel a tug (2026-12-11)

- **The same call again calls it off,** while the tug is still coming: T, or `DAL4 tow`. No new command.
- **A cancelled tug doesn't count** in the report's tows (Q): its `rules.tows` entry is removed.
- **Once towing, refused:** a tug half-way through a pull can't be undone.

### 3B.10 — Staging the 31L line (2026-12-11)

- **JA and JB as lines, not holding pads:** a plane there is in tower's sequence for 31L and takes off
  from the intersection, as Q asked. One plane each.
- **Tower lets a release-held plane step aside** for one on another line. Without it, staging did
  nothing: tower took 31L's planes strictly in the order it accepted them.
- **Zulu: no way back to 31L.** Z meets J too sharply for "via Z J JA", and the wrong-side route is now
  refused (it turned on the spot). Zulu is for 31R or a terminal.
- **Plain `taxi 31L via J` ends at JB,** the first line J reaches. `via J Z` for Z.

### 3B.9 — Handoffs that work (2026-12-11)

- **At a line's front, a limit is the runway** (Q's case), only facing the runway: from the far side
  (Zulu) it's still a limit. The clearance is rewritten to the runway, so strips, cards and
  handoffs read it so.
- **A handoff needs a clearance to where that facility takes over**, else it's unable. A handoff
  given before the taxi in the same message is unable too: say the taxi first.
- **Runways named by the end in use** everywhere routes are drawn, as tower names them.
- **The red ring lasts 30 s** (mine).
- **Automatic handoffs are off by default** until Q has played both (Q decides by playing).

### 3B.8 — Playtest B (2026-12-11)

- **Busy, not peak, with ground stops on, and seed 13** (mine, in the plan): its first new release
  and first ground stop both came due at about 15 min.
- **Zulu: my 3B.3 note was wrong.** A plane there can come back (`taxi 31L via Z`, crossing 31L), but
  arrives head-on to the line's front and turns 180° on the spot to line up. In 3B.10.
- **JA and JB were never a way onto 31L:** Q's own answer in `docs/airports/KJFK-questions.md` (Q1)
  put the line on Z. Q now wants them as staging (3B.10).
- **Automatic handoffs** is Q's idea, maybe a setting "for realism"; in 3B.9 as a choice to play.

### 3B.7 — The soak at full peak (2026-12-11)

- **Not bot work, as I'd told Q it would be.** The gate is sim faults, not zaps, and the last load-1
  sweep already passed. What was in the way was the deadlock.
- **No ground stops in it:** they're hard mode, off by default. `soak-sweep --ground-stops on` has them.
- **The deadlock fix is a preference.** With no gate but one past a waiting arrival, ramp still gives
  that, and they can jam. A refusal could leave two refusing each other for good. None in 10 runs.
- **Nor does it cover** one sent to an entrance after another is already taxiing past it: the player
  can see that (Q's rule).
- **"Stuck" excuses departures only.** Excusing every aircraft that can't go (3B.6's `cantGo`) let an
  arrival with no gate sit at a ramp entrance 19 min; the line behind it shut 31R's exit, and the
  runway jammed (seed 10 of the first run). Q chose to narrow it.
- **The window is judged on the roll,** as tower does. Of 129 in a probe, 3 lifted off 6–15 s after the
  close. 17 were missed after tower took them, with 208 s left at most: hence the 5 min.
- **Still the bot's:** early departures left at the front, and head-ons on P at MD.

### 3B.6 — Delay accounting (2026-12-11)

- **Not PRD §4.4's rule** (actual less unimpeded, less system), for Q's "only stopped time". Measured:
  it charged the bot 40 min at 0.3 of the peak, for flights stopped about 2 in all. The rest was
  turns, speeding up, and one-way routes (up to half as long again as the shortest, for some arrivals).
- **So two of PRD's items aren't charged:** longer routes than needed, and following someone slowly.
- **A long line is the system's** while tower is launching from it normally, even if the player put
  too many in it with the other end empty. In doubt, it isn't charged.
- **After a miss that's the player's, waiting for the new time is theirs too.** Otherwise ten minutes
  they caused would read as the system's.
- **A gate hold is the player's while any departure out has waited 30 s on them by this rule** (3B.4 left
  it open). The label only: who's held is the same. It took the load-1 run's from 71 min to 92.
- **The gate holds may read high.** One plane stuck on the player charges every plane held meanwhile:
  over half the load-1 run's total. Q judges at playtest B.
- **Estimates, mine:** 8 m/s to reach the runway (the bot's median), and a minute from the front to the
  roll.
- **A removed aircraft's delay stays,** for the report.

### The turn-in standoff (2026-12-11; after 3B.5, not a PLAN task)

- **The collision fix's doing** (below): it held traffic off only the part of a turn-in ramp had granted
  so far. One that stopped inside the rest blocked it, and neither moved.
- **Now all of the turn-in** counts, as a pushback does (`traffic.ts` `turnInBodiesOf`). Test red then
  green. A scan of 244 passes of T8 32F: standoffs 10 → 0, no contacts. The full story:
  `investigations/load1-seed5-gate-turn-collision.md`.
- **Seed 10** (busy with ground stops) now runs 180 min with no gridlock.
- **Load 1** (`--releases 0.4 --traffic-manager peak`), before → after: takeoffs 939 → 955, zaps 112 →
  109, no failure. Gridlocks zapped 1 → 3: the two new ones are one head-on, on P at MD (the bot sends
  a 777 west to Quebec, into one coming off MD to the east). None of the four was ever held for a turn-in.

### The load-1 collision (2026-12-10; after 3B.4, not a PLAN task)

- **See-and-avoid counts an aircraft taxiing in to its gate as the ground it holds**
  (`reservations.ts` `heldGround`; `traffic.ts` `turnInBodyOf`): what ramp has granted it, about
  40 m ahead, not its whole way. So no one holds off ground it's still waiting for, perhaps on them.
- **Test:** `traffic.test.ts` +1, the crash staged at T8 32F. Red (they overlap at tick 524, 438
  after ramp takes the B77W; the soak's was 437 after), then green.
- **Sweeps, before (26adc89's code) and after:**

  | | load 1 before | load 1 after | 0.75 before | 0.75 after |
  |---|---|---|---|---|
  | ran 180 min | 8 of 10 | 10 of 10 | 10 of 10 | 10 of 10 |
  | zaps (gridlock ones) | 29 (7) | 29 (7) | 13 (4) | 12 (2) |
  | takeoffs | 999 | 1078 | 846 | 853 |
  | go-arounds | 1 | 1 | 0 | 0 |

  - Load 1's extra takeoffs are seeds 3 and 5 running on; among the eight that ran full length
    before, takeoffs are 864 → 861.
  - The feared standoff (traffic waiting for a turn-in that waits for it) didn't show. The one new
    zap, FIN4231 at 0.75 seed 6, waits for a gate, not for traffic.
- **Taxi-ins only.** A departure taxiing out of the ramp isn't covered.
- **Left:** ramp still grants the turn with traffic too close to stop for it. The sim's tails still
  swing too far (BACKLOG, "A trailing main gear").

### 3B.4 — Ramp metering (2026-12-10)

- **The threshold is a count, not the lines' length** (Q's pick; deviation from my plan): 5
  departures out per departing end (`METER_PER_END`). The takeoff rate limits departures, not
  how many fit in the lines. Q tunes it at playtest B.
- **One count for the airport.** Which line a departure joins isn't known until ground clears it.
- **Metering holds only at the gate, before the push.** One already asking to push, or out, isn't
  pulled back.
- **The cause is a direct test** (the player's while any departure out has waited on the player
  `PLAYER_WAIT_S` 30 s), not a chain through who's behind whom. 3B.6 may refine it; it has the
  records. A hold is split into segments when the cause changes.
- **A held aircraft's card shows the cause.** Nothing else in the UI does.

## Next Up

- **Open from 3C.3, for Q:** does the report's count match what you think you missed, and is 20 s fair?
- **Open from 3A.26, for Q:** play a busy session with `?autospeed=on`. Is Auto worth having, given it will mostly be at
  1×? Do the freezes bother you at 8× (BACKLOG)?
- **Open from 3C.2, for Q:** play by voice on low. Is it noticeable but not annoying? Are the mistakes believable by
  ear? (`?errors=high` to hear more of them.)
- **Open from 3A.25, for Q:**
  - Play with `?log=quiet` and without, and pick the default (full until then).
  - Does the log stay put, and are 8 lines enough? Is one card in view with two selected acceptable?
  - Handed-off flights' "holding short" and "at the ramp entrance" lines: left out of quiet. Right?
- **Q orders the next task.** Eligible by PLAN:
  - 3A.22 (fuselage-only bodies, a dev switch), 3A.23 (the follower turning behind a leader moving off;
    maybe after 3A.22), 3A.21 (K3 for narrowbodies);
  - 3B.12 (the report: why a gate hold, and the delay that wasn't the player's);
  - 3C.4 (the card's instructions, and the map's route: the pilot's or the player's). After it, playtest C (3C.5).
- **Q's verdicts, 2026-12-15 (the 31s session, 39 min):** help screen (3A.15) "great"; end report
  (3A.16) good, but gate holds' causes unclear (BACKLOG); T8's widebodies (3A.18) good; tug cancel
  (3A.17) good; automatic handoffs (3B.9) "wonderful, makes the busy a lot more fun" (still off by
  default: Q's call). The event log still cluttered and drifting up: 3A.25.
- **Q's verdict on the 4s (3A.14), 2026-12-15:** "has gone well, i'm getting a feel for the flow", but the
  Zulu pad was broken there: 3A.24. Its separate checks (4R across 4L, K's lanes, K/B/J) weren't named.
- **Open from 3A.24, for Q:** play it on the 4s (a plane to the pad, then `taxi 31L via Z`).
- **3D.2's pause cap, settled:** 150 ms by default, Q's pick (hosted-voice, Task 9); `?pausecap=off` leaves the pauses.
- **Open from 3A.20, for Q:** the 31s soak's takeoffs 976 → 954 (acceptable?).
- **Open from the batch, for Q:**
  - 3B.11: play `?misses=late` and `?misses=short` and pick the default (strict until then). `late` halves
    the misses after tower took the aircraft (16 → 7); `short` gives seed 2 its takeoffs back.
  - 3C.1: a look at the ATIS readout in play.
  - 3D.3: the two optional prompt rules (Deviations "3D.3"), if a margin is wanted.
- **Open from 3A.18, for Q:**
  - ramp-safety's T4 alley times out inside the soak suite now and then (contention; 60 s alone, 120 s
    limit): Q, 2026-12-12, left as is; a report of it there alone isn't a regression.
  - T7 at peak is the tightest terminal for widebodies (10 arrival-minutes in 3 seeds): watch in play?
  - Not looked at: why the bot didn't park AFR1589 / DLH615 on seed 2 (re-timed 20–26 min out).
- **Carry:**
  - **Q's play checks:** 3B.9 (draw to the front of a line and hand off), 3B.10 (stage on JA/JB with
    release times); 3A.15 (the filtered log, OUT, the notice); 3B.11 (`?misses=`); 3C.1 (the ATIS
    readout); 3A.14 (the 4s: setup, 4R arrivals across 4L, K's lanes); 3A.20 (K/B/J, B/Q); 3A.24
    (the Zulu pad on the 4s); 3A.25 (`?log=quiet`);
    3C.2 (mistakes by ear); 3A.26 (`?autospeed=on`, 8×);
    3C.3 (the count of uncaught mistakes).
  - A paid `interp-check` run of `tools/interp-check/limits.txt`, if Q wants one.
  - The soak's zaps (60 at full peak), still not read one by one.
