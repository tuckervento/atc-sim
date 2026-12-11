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
- **Click-routing to the Zulu pad** (Q, playtest B: "the zulu rerouting is very finicky"). Failed
  clicks leave no trace in the session log.

## Voice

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

- **Routing on the north side of 31R** (Q, playtest A, 2026-12-09: "issues with routing on the
  north side of 31R"). Example: `KLM9993 taxi ramp via W C6 R:C V B KG` → "unable (taxi):
  taxiways W and C6 don't meet: C joins them (via W C C6)". That's correct for our data. 3A.13's
  south-side default exits should send fewer arrivals there. If Q thinks the data is wrong around
  W/C/C6, check it against the source chart and make it a task.

- **Tower: a departure can wait out a crossing that's waiting on it** (found in playtest P.18's
  sweep, seed 3, 2026-11-23; Q: "commit and log it").
  - THY2797 was held at the 31L hold on Z for 10 minutes, behind JAL1822's crossing at Z, under
    1.14's turn-taking.
  - The crossing was held for departing traffic, then landing traffic, then "no room beyond the
    runway". That may be THY2797 itself: unverified.
  - **Next:** read `roomBeyond`'s blocker. Then decide whether a departure should skip a
    crossing's turn while that crossing is held for room or crossing traffic, not runway traffic.
  - The replay script is in `investigations/rollout-model.md`, "Open: seed 3's THY2797".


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
