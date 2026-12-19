# Backlog

Enhancements Q wants captured, not yet scheduled in PLAN.md. Each is a candidate task: pull it
into the plan (draft-plan / iterate-plan) when it's picked up.

## UI

- **Show the paths moving aircraft are taking** (Q, 2026-11-21: "a real player should be regularly
  scanning the moving planes to see if anyone is headed into danger. we will add some visual
  indication of the path that planes are taking"). It backs Q's rule for sorting failures: a hazard
  a scanning player can see coming is the player's to prevent, not the sim's (the narrow wedge, the
  exit cue, seed 5's arrival left at an entrance with no gate). Notes for whoever picks it up:
  - Ground-cleared aircraft already carry what's needed: `AircraftView.clearance` (`src/sim/sim.ts`)
    has the cleared `path` and `distanceM`, the nose's progress along it. The path ahead is the
    path past that point.
  - Ramp's and tower's own movements (pushbacks, taxi-in, rollouts, line-ups) have no clearance.
    They'd need a sim query for their track ahead, as `committedExits` serves the exit cue.
  - Drawing: the exit cue (`src/web/map/draw.ts`, dashed in the arrival colour) is the pattern to
    follow. Whether to show every aircraft's path or only the selected one's, and how far ahead, is
    Q's call.

- **Done in 1.13c (9c3665c).** **Enter focuses the console** (Q, 2026-11-16: "pressing enter should switch to the text box if
  it doesn't have focus"). Today Enter does nothing outside the console; only the console's own
  keydown handles it (`src/web/game/ui.ts`). Likely a new hotkey in `src/web/game/hotkeys.ts`
  (`hotkeyFor` already skips presses inside a text field), wired to `input.focus()` in ui.ts.
  Update the hint line in ui.ts ("Esc leaves the console") to say how to get back.

- **Done in 1.13c (9c3665c, on `gatesFor`).** **Selecting an arrival highlights the gates that can take it** (Q, 2026-11-16: "selecting an
  arriving aircraft should highlight the gates that can accept the aircraft at its target
  terminal"). Notes for whoever picks it up:
  - The highlight should use the ramp's own test, so it can't disagree with what the ramp does:
    `assignGate`'s filters in `src/sim/ramp.ts` (its terminal, free, fits, can leave again,
    reachable over ramp lanes, parked footprint clear). That needs a sim query the web layer can
    call (`listAircraft`-style, in `src/sim/sim.ts`), not a copy of the filters in the UI.
  - Reachability depends on the entrance: at KJFK T8, from entrance S only 2 of 32 usable gates
    are reachable (`investigations/ramp-stuck-arrivals-seed666.md`). **Q decided (2026-11-16):
    highlight the gates reachable from any entrance serving the terminal** ("any entrance
    serving the terminal is fine"), not only the one its clearance ends at.
  - The same investigation's fix 1 (a gate counts only if its way in can get past the aircraft
    parked along it) and the ramp-tolerance change both change which gates count. Build this
    after them, or on the same query so it follows them.
  - Map drawing: `src/web/map/` (scene.ts, draw.ts); selection is in ui.ts.

- **In PLAN as 3A.15 (2026-12-11).** **`?` opens a help popup** (Q, playtest A, 2026-12-09: "the help text under the text entry is
  too hard, need to create a popup help menu"). The paragraph under the console (`ui.ts`: "Enter
  applies · ↑/↓ history · Esc leaves the console … L shows the radio log.") is cramped, and you
  have to read all of it to find anything. Q: `?` is the key. Most likely a short grouped list
  (console, map, route drawing, hotkeys), with the paragraph cut down or removed.

- **In PLAN as 3A.15 (2026-12-11).** **The radio log follows the selection** (Q, playtest A, 2026-12-09: "the radio log is too hard
  to read. maybe we want to only show what's relevant to the selected aircraft if one is
  selected?"). With an aircraft selected, the log (3A.7, `radio-log.ts`, `event-log.ts`) shows
  only its lines, and everything again with nothing selected. Open: whether ramp/tower lines
  about it count, and whether the filter is shown.

- **In PLAN as 3A.16 (2026-12-11).** **The end report says who** (Q, playtest B, 2026-12-11: "maybe it could say which aircraft were
  responsible for the unauth, tows, gridlock, missed release, etc. even a breakdown of the ATC
  delays. that would get cluttered though, so maybe expandable sections?"): each count's aircraft,
  and the ATC delay by aircraft and cause, in sections that open.
- **In PLAN as 3A.17 (2026-12-11).** **Cancel a tug before it arrives** (Q, playtest B: "can i cancel tug requests?"). Today a tug, once
  called, takes 2 min and the aircraft refuses everything till the tow is done.
- **In PLAN 3A.15 (2026-12-11).** **The ground-stop notice says whom it holds** (Q, playtest B: "does the ground stop only affect
  some aircraft?"): the city's departures, often one or two. Could go with 3A.15.
- **In PLAN 3A.15 (2026-12-11).** **Gate holds you can see coming** (Q, playtest B: "the gate holds were hard to anticipate"): e.g.
  departures out against the metering limit (10 at the 31s).
- **In PLAN 3B.9 (2026-12-11).** **Unauthorized crossings you notice** (Q, playtest B: 7 in the report, "didn't even notice them,
  they may have been me jumping the gun before the request was actually granted").
- **In PLAN as 3A.25 (2026-12-16).** **The event log: pinned to the bottom, and less of it** (Q, 2026-12-15, after the 31s session:
  "still seeing too much clutter on the main message log, there's only a few lines visible under the
  plane info and it's always drifting up. i at least need to pin it to the bottom or something").
  Notes:
  - It follows new lines only while it's already at the bottom (`src/web/game/ui.ts` ~217,
    `atBottom`, within 4 px). Unverified theory for the drift: the plane cards above it change height,
    the log's box shrinks, it's no longer "at the bottom", and from then on new lines pile up below
    the view.
  - The clutter: 3A.15 moved help and the map key out; the log itself wasn't thinned. What's in it
    that Q doesn't need is Q's call.
- **In PLAN as 3B.12 (2026-12-16).** **Why a gate hold** (Q, 2026-12-15, on the end report: "it's hard for me to understand what's
  causing the gate holds"). The report's ATC delay names causes (3B.6: a gate hold for the player's
  congestion is theirs); what made ramp hold a departure at its gate isn't said.
  Q, 2026-12-16, added: the report should also show the delay that wasn't the player's, to see how
  efficient they stayed despite it (3B.12).
- **Done in 3C.2 (2026-12-16): ATIS is on only with pilot mistakes (Q).** **ATIS as an option** (Q, 2026-12-14: "i think the ATIS will need to be a toggleable option as
  well"). ATIS is 3C.1: a seeded letter, check-ins carry it, `ATIS V ▸` in the status bar opens the
  readout. Open for Q: where it's set (the setup screen, like Assists, or a dev switch), and what
  "off" means (no letter on check-ins, no status-bar item, or both).
- **Click-routing to the Zulu pad** (Q, playtest B: "the zulu rerouting is very finicky"). Failed
  clicks leave no trace in the session log.
- **Freezes when ramp chooses gates** (found in 3A.26, 2026-12-16; Q: build 8×, log these). At full peak a few
  ticks take far longer than the rest: 13 (the 4s) to 19 (the 31s) an hour of sim time over 50 ms, the worst
  484 ms (seed 1, 90 min, the sim alone). The rest are fast: 0.3 ms at the median (31s), 6.4 at the 99th percentile.
  - The game stops drawing for that long, at any speed; at 8× they come twice as often as at 4×.
  - Where (a CPU profile): mostly `acceptableGate` → `gatesFor` → `pairTable` (`src/sim/ramp.ts` and what it
    calls), on ticks where ramp accepts an arrival (`ramp-accepted`). Not looked into further.
- **In PLAN as 3A.26 (2026-12-16).** **An 8× speed** (Q, 2026-12-11: "i've been thinking we need a faster speed option, maybe 8x"). Today
  `SPEEDS = [1, 2, 4]` (`src/web/game/ui.ts`), keys 1, 2 and 4 (`src/web/game/hotkeys.ts`). Notes:
  - 8× is 80 ticks a second at 10 Hz, about 1.3 a frame at 60 fps; `MAX_TICKS_PER_FRAME` 8
    (`src/web/game/session.ts`) already allows it.
  - Measure the game's own cost per tick at peak first. The soak averaged roughly 4–9 ms of wall time a tick
    (2026-12-11), but that includes the bot, the harness and a scan's sampling, five runs sharing
    8 cores: an upper bound, not the game's figure. At peak, a slow tick could drop frames.
  - Which key: 8 is the obvious one.
- **In PLAN as 3A.26 (2026-12-16).** **Speed that drops to 1× when a pilot needs you** (Q, 2026-12-11: "it jumps to 1x when a pilot is
  waiting on an instruction, and back to the selected speed when all pilots are occupied (including
  hold short)"). A mode, alongside the speeds: the player's chosen speed while nothing waits on them,
  1× while something does. Notes:
  - The sim already says what each stopped aircraft waits on: `waitingOf` (`src/sim/waiting.ts`,
    `WaitReason`), and delay accounting's causes (`DelayCause` in `src/sim/world.ts`: `'answer'` is
    "waiting for instructions"). Which reasons count as "waiting on an instruction" should be one
    sim query, so the mode and the delay accounting can't disagree.
  - **Q decided (2026-12-11): an aircraft stopped at a hold-short counts as occupied**, not waiting.
    Still open: a crossing not yet requested, a handoff not yet given, an arrival at an entrance
    with no gate.
  - Whether to drop back to 1× or to the next speed down, and how the player sees why the speed
    changed (the speed buttons, a cue), is Q's call. Q decides by playing: a dev switch first.

## Voice

- **Taken up in 3D.2 (2026-12-13):** the pauses are the voices' own (a probe of 60 lines; not late
  audio, not only commas); a pause cap behind `?pausecap=<ms>` for Q to play. See Phase 3 STATUS, 3D.2.
  The note as it was:
- **Pauses in the middle of a line** (Q, playtest A, 2026-12-09: "odd spacing in voices … in the
  middle of the callsign numbers, or in between taxiways in the readback"). Unverified theory for
  the taxiways: the readback text puts a comma after each one ("Charlie, Charlie one, Uniform one,
  Uniform, right Bravo, left on November Charlie"), and the speech engine pauses at each comma.
  The callsign pauses aren't explained yet ("ninety-five oh six", "ten sixty-seven"). **Next:**
  take an affected line from `voice-logs/session-2026-12-09T12-55-28.940Z.jsonl`, have the voice
  server say it with and without the commas, and listen.

- **Say-again replays the audio already heard** (Q, 2026-11-22: "say again definitely makes
  sense"). Today a say-again reply is a new clip, so `radio-audio.ts`'s `load` asks the voice
  server for the same line again: paid twice, and ~150-200 ms to first byte. When the reply is
  the repeat alone, the text and voice match the line that last aired (`voice.ts`, `lastLine` /
  `lastCall`; pinned by `voice.test.ts` "repeats the pilot's last aired line word for word").
  Notes for whoever picks it up:
  - The sink already keeps a clip's PCM chunks until `release` (and replays a cut clip from
    them). Keeping each callsign's last aired audio past release, keyed by voice + text, and
    serving `load` from it on an exact match is the likely shape. A readback that only *ends*
    with the repeat (say-again plus other instructions) won't match and fetches as today.
  - Memory: one line per callsign on frequency, 24 kHz PCM16, ~150 KB for a 3 s line.
  - **Q decided (2026-11-22): its own task, after 2.6 lands** (not folded into 2.6, which edits
    `voice-client.ts` in the main checkout). **In the plan as 2.12** (`docs/plans/phase2/PLAN.md`).

- **Superseded by playtest P.12 (2026-11-23): tower's crossing answers are now log text only, never
  spoken, so there's nothing to splice.** Was: **Deferred: splice tower's crossing approvals** (Q, 2026-11-22: "probably only makes sense if
  this game starts being scaled to real user traffic"). Tower is always Daniel (ElevenLabs), so
  everything after the callsign in `crossing-approved` (`lines.ts`: "cross {runways}[ at
  {taxiway}], approved." and its variants; callbacks add a fixed "Ground, Tower,") could be
  cached per airport crossing point and joined to a freshly generated callsign. Estimated saving
  ~35 of ~60 characters, about $0.0014 an approval; no latency gain. The risk is an audible seam
  (each ElevenLabs generation differs in level and pitch), so the first step is a listening test:
  whole-line vs spliced, played to Q, before any building.

- **Future: pre-rendered pilot clips, for a shared, cheap-to-host game** (Q, 2026-12-05: "thinking
  about a future where i want to make this available to more people, and trying to make sure it
  scales and could be cheap to host"). Not in Phase 3. Whole lines (fixed calls such as "monitor
  tower") and pieces woven into templated lines (callsigns, numbers, taxiway and runway names),
  rendered once per voice (six voices) and shipped as static files. Notes for whoever picks it up:
  - Cost isn't the pressure today: Q's 2.11 session was $1.29/hr against the $5 soft cap, and
    Phase 0 put voices at about $1.20–2.05/hr at peak. Phase 3's 3E.1 measures cost at peak.
  - What clips would buy: no per-line generation cost at any player count; instant first audio;
    and pilot voices on the hosted build with no API keys. Player input (speech-to-text and the
    interpreter) would still need a hosted server; typed and mouse input need none.
  - The risk is seams between pieces (level, pitch and prosody differ per generation). The radio
    sound (radio-fx, on by default) may mask much of it, unverified. First step: a listening
    spike, stitched against whole lines through the radio chain, behind a dev switch for Q.
  - It works because pilot wording is templated from fixed pieces (PRD §6.2). Phase 3 keeps it
    that way (its Context).
  - Builds on: say-again's stored audio (2.12), and the splice note above.

## Sim

- **31L departures from the Zulu pad** (Q, 2026-12-14: "31L needs to be able to takeoff from the
  opposite side after a plane is sent to the zulu pad"). **Chesterton's fence:** 3B.10 removed this
  on purpose. Z meets J too sharply for "via Z J JA", and the wrong-side route turned on the spot, so
  it's refused now: "Zulu is for 31R or a terminal" (STATUS, Deviations "3B.10"). Open for Q: whether
  "the opposite side" means entering 31L from the pad's own side (a new way onto the runway, in the
  data) or turning back the way it came (the turn 3B.10 refused, done properly).
  - **Broken on the 4s** (Q, 2026-12-15: "i can route an aircraft onto it, but it can't loop back to
    takeoff"). Checked with the resolver, a plane put on the pad by `taxi pad ZULU via Z`: no route
    to 31L on either configuration; 31R 2.7 km (`Z Y R:YA`), but the 4s don't depart 31R; 4L only
    the long way round, 11.3 km (`Z L:G L:Y R:J B K K1`). On the 31s it worked through 31R.
  - The pad is across 31L from the J line, and Z meets 31L 16–53 m from its end node: a line on
    Z's side would be a full-length 31L departure. The turn from Z onto 31L isn't measured yet.

- **Done 2026-12-16 (runway-configs 1.4: C6 is named on toward W, so `W C6 R:C V B KG` goes).**
  **Routing on the north side of 31R** (Q, playtest A, 2026-12-09: "issues with routing on the
  north side of 31R"). Example: `KLM9993 taxi ramp via W C6 R:C V B KG` → "unable (taxi):
  taxiways W and C6 don't meet: C joins them (via W C C6)". That's correct for our data. 3A.13's
  south-side default exits should send fewer arrivals there. If Q thinks the data is wrong around
  W/C/C6, check it against the source chart and make it a task.

- **Done in crossings task 2 (2026-12-18; Q: a crossing held for room or crossing traffic doesn't take a turn).**
  **Tower: a departure can wait out a crossing that's waiting on it** (found in playtest P.18's
  sweep, seed 3, 2026-11-23; Q: "commit and log it").
  - THY2797 was held at the 31L hold on Z for 10 minutes, behind JAL1822's crossing at Z, under
    1.14's turn-taking.
  - The crossing was held for departing traffic, then landing traffic, then "no room beyond the
    runway". That may be THY2797 itself: unverified.
  - **Next:** read `roomBeyond`'s blocker. Then decide whether a departure should skip a
    crossing's turn while that crossing is held for room or crossing traffic, not runway traffic.
  - The replay script is in `investigations/rollout-model.md`, "Open: seed 3's THY2797".

- **A tail over A at KJFK's K/J/A triangle: a known smoke collision** (crossings task 2, 2026-12-18; Q: accept it as
  known and log it, as 3A.23's in the 22s). 4s-4L smoke seed 2 ends at t58275 (97 min): ANA2888 (B77W) comes down J
  from B/J and turns south onto K at J/K (n1743802426), its body trailing back up J; WJA6295 (B738) on A at 10.6 m/s,
  by A/K (n1743802427, 116.5 m up K), sees it only at t58250 and hits it braking from 9.1 m/s. Origin player, but a
  pilot drove into a plane it could see. It's traffic.ts's unhandled "lanes within a wingspan, no shared junction";
  no crossing room was in play (the run first differs from HEAD at a crossing decision, 12.5 min in). Evidence and the
  probes' method: `investigations/crossing-room.md`, "The smoke after the fix". A fix is a see-and-avoid rule (or a bot
  flow keeping A traffic clear of a turn off J), planned on its own.

- **Soak zaps that aren't the crossing rules: the bot's and capacity** (read in crossings task 2, 2026-12-18; Q: "log
  the rest"). Each was replayed and checked for a crossing room or the turn-taking in it: none had either. Evidence:
  `investigations/crossing-room.md`, "The soak's new zaps".
  - **T1 short of gates** (31s soak seed 2, SWR8403 at 140.2 min, and THY7916 at 142.9 min, the same tick on HEAD
    81172eb): `gatesFor` empty for T1 at every check from t66000 to t84000; each waits out the 60 min clear-to-gate
    bound at a pad. SWR8403 had a T1 gate at t53745, then lost it while tower held it 4.7 min at 31L/K for runway
    traffic. Capacity, or the bot's choice to send it on before it has a gate.
  - **No way back from a closed ramp entrance** (31s seed 5, JAL5514 at 178.6 min): ramp closed T8's NB 16 ticks
    before it got there; T8's free gates (5–7) were all by TA. The bot re-routes only while REROUTE_MIN_M is left
    (`rerouteArrivals`), and at the entrance it has no route out. The bot's. The same in the 4s smoke seed 2: ASA2399
    (80.9 min, T8's NB closed 24 s before it got there) and ANA1427 (40 min, T7's VA, 5 s; on HEAD too).
  - **The Zulu pad traps a waiting arrival in the 31s** (31s seed 9, ANA5762 at 145.9 min; HEAD's THY7916 in seed 2):
    sent to ZULU for want of a gate, it can't leave once one frees, because every way out goes back along Z against
    the 31L departures standing there (opposed by the old meeting distance too, not only crossings 2's rule). The
    bot's choice of pad.
  - **The 4L line crawls in the 4s** (4s smoke seed 2, JBU2888 at 73.4 min, "same blocker"; HEAD's BAW5322 in the
    same run is the same kind): in line on K behind EIN5647, behind ETD129, which stood 6 min behind the line's front.
    Queue capacity at the peak.
  - Also seen: an arrival with a gate but every route to it opposed waits where it is; the bot doesn't try a holding
    area, even when those routes are free (4s seed 1, EIN3547 off 4R on F, 2026-12-18). Again in crossings task 4's
    4s smoke seed 2 (JBU8567, off 4R at FA at 44.5 min, zapped at 54.5): every T5 route starts north on F, and a
    stream of departures south on F to cross 4L (JBU6134, CPA1752, EIN5647) opposed each in turn. No group request or
    room in that chain; the run first differs from HEAD at 27.0 min (a group request).

- **Bot: add one to a crossing already asked for and held** (crossings task 4, 2026-12-18; not done). The bot asks for
  those coming up behind (within GROUP_REACH_M) only when the one at the hold asks. One that arrives behind a held
  request waits until the one ahead has crossed, then asks alone. Asking again for both would group them, but resets
  tower's answer (and `answerTick`, which the departures' turn-taking reads).

- **Watch: soak seed 9's takeoffs** (Q, 2026-12-18: "seed 9 stands, log … because i'm curious how it changes in the
  future"). Crossings task 2 took seed 9 from 106 takeoffs to 91 (the soak's other seeds: −4 to +8; 993 in all
  against 998). It first differs from HEAD 81172eb at t21216 (35.4 min): ANA2195, held at 31L/K for departing
  traffic with no room beyond, no longer takes a turn from 31L's departures (PRD §4.5, Q). The loss after is at the
  gates: 101 pushbacks (116), metering gate holds 1,518 min (556), 18 missed release windows (10). Crossing holds
  were fewer than HEAD's. Not explained past the first difference: `investigations/crossing-room.md`, "The soak's new
  zaps", item 6. Each soak from here: note seed 9's count against 91 and 106.

- **Who goes first at a merge: ground's give-way, not the pilots' courtesy** (Q, 2026-12-07,
  during 3A.10's merge fix: "in real life … ground control telling one of those two aircraft to
  give way to the other").
  - Today the sim sequences merges itself: traffic.ts's converging rule decides who goes first,
    and the one that yields stops clear of the other (3A.10 made that stop clear of a turner's
    sweep; `investigations/best-fit-gridlock.md`).
  - The idea: the player issues give-way (PRD C11, "follow / give-way", PLAN Phase 4). The sim
    might then expect it, rather than sequencing by itself. Where the giving-way aircraft stops
    stays pilot judgement either way.
- **A trailing main gear** (from the load-1 collision, 2026-12-10;
  `investigations/load1-seed5-gate-turn-collision.md`). The sim puts the main gear on the nose's
  path (`footprint.ts` `bodyAxisOf`); a real one trails it and cuts the corner, so the sim's tails
  swing too far on tight turns.
  - At KJFK, turning in to a gate, up to 9 gates' tails swing out into a widebody passing on A or B
    as the sim has it, and 2 with a trailing gear.
  - It changes every footprint in a turn, how the map draws one, and every soak result.
