# PRD: ATC Ground Control Simulator — v1 (JFK Ground)

- **Owner:** Q
- **Date:** 2026-11-13. Revised 2026-11-14 after Q's first review. Reconciled with the built game 2026-12-05, after Phases 0–2 and the playtest (`docs/prd/drift-2026-12-05.md`).
- **Status:** Draft, pending Q's approval
- **Purpose of this doc:** source document for one or more implementation plans.

### How to read the decision tags

Every requirement carries a tag saying where it came from:

| Tag | Meaning |
|---|---|
| **[Q]** | Decided by Q. Don't change it without asking. |
| **[Proposal]** | Claude's call, made during design and not objected to. Revisable; flag it if a plan wants to change it. |
| **[Builder]** | Deliberately left to the implementer. |
| **[Unverified]** | A factual belief that hasn't been checked yet. Verify before building on it. |

---

## 1. Summary

A single-player, voice-driven air traffic control game. The player works **JFK Ground**: they key a push-to-talk button and speak natural ATC instructions, and simulated pilots answer with generated voices at the pace of a real busy frequency. The main screen is a 2D top-down map of the airport plus flight strips and a status bar. A session scores how many aircraft the player gets to the runway and to the gate, and counts the mistakes along the way. **[Q]**

## 2. Why this exists

Q enjoys listening to JFK Ground on busy days, with controllers sequencing traffic across runways and taxiways. The game lets Q be that controller. **[Q]**

- **Primary user:** Q, playing alone on their own Mac. **[Q]**
- **Possible later users:** flight sim enthusiasts. This shouldn't drive v1 scope, but v1 shouldn't make sharing impossible either. **[Q]**

## 3. Goals, non-goals, anti-goals

### Goals (v1)
1. Control ground traffic at JFK entirely by voice, using natural real-world phrasing rather than a memorized script. **[Q]**
   - That means every radio transmission. Coordination a real controller does with tower by landline, such as tower's exit priorities (§8.4), is typed. **[Q]** (2026-12-05)
   - Voice needs a voice server, which holds the API keys (§9.2). Locally that is Q's own server, with no password. The hosted build has voice too, from a server on Fly.io behind one shared password, with a spending cap of $10 a day; without the password it is played typed. **[Q]** (2026-12-05; revised 2026-12-13, `docs/plans/hosted-voice/design.md`)
2. Pilots answer in professional "pilot" voices at the speed and cadence of a busy ground frequency. **[Q]**
3. Busy sessions: at high traffic there is almost always someone on frequency. **[Q]**
4. A clear score and an end-of-session report that can be trusted (§4.8, §9.3). **[Q]**
5. **Airports are data from the start.** The next airports are **LGA, then PIT**, so nothing in the engine may assume JFK. An airport is a data file. **[Q]** The engine should also be able to grow into other positions (approach, departure) later without a rewrite. **[Q]**
   - Known gap: the sim, airport, voice and server code are airport-agnostic, but the web layer still names KJFK (the interim traffic rates, the list of airports, the map demo). Phase 3 removes them. **[Q]** (2026-12-05)
6. **The three cloud AI services sit behind interfaces:** speech-to-text, the language model that interprets commands, and the pilot voices. Each interface could also be implemented with a local backend such as Ollama. **[Q]** Only those three are abstracted this way. The rest of the code is written directly. **[Proposal]**
7. **The game recognizes when the player is causing delays.** At minimum, it detects and reports departures that miss their release window (§4.4). **[Q]** Folding delays into the score comes later (§10). **[Q]**

### Stretch goals (v1)
- **A second runway configuration: the 4s.** Land 4R, depart 4L and 31L (JFK's documented 4s flow; Q, 2026-12-12, 3A.14; was "land 4L, depart 4R"), as an alternative to the starting 31L/31R pair, defined in data. **[Q]**
- **Real flight numbers.** Traffic built from a dataset of real JFK flights, so a callsign matches its real route. **[Q]** The data source is still open (O-5).
- **Follow and give-way instructions** (§7, C11). The first thing cut if they're too hard. **[Q]**

### Non-goals (v1)
- Approach, departure or tower positions. **[Q]**
- The player handling pushback or talking in the ramp. Ramp traffic is simulated and drawn, but not controlled by the player. **[Q]**
- Bad connections, dropouts or heavy static. **[Q]** (revised 2026-12-05: a radio sound is in, §6.2)
- **Pilot accents, as a system.** Deferred, but the voice service picked in Phase 0 must be able to do them later (§6.2). **[Q]** One voice already has an accent and stays (§6.2). **[Q]** (2026-12-05)
- Radio calls from tugs, tows, ground crew or vehicles. Deferred to later. **[Q]**
- Multiplayer, live real-world traffic, mobile. **[Proposal]**
- Weather affecting gameplay. ATIS shows weather for flavor only (§5). **[Proposal]**
- Changing the runway configuration mid-session. **[Proposal]**
- Aircraft size limits on taxiways (e.g. where an A380 can go). **[Proposal]** Revisit if the map data supports it cheaply.

### Anti-goals (would make v1 a failure even if it technically works)
These follow from Q's stated goals. **[Proposal]**
- Having to speak in a rigid, memorized syntax for the game to understand.
- Readbacks so slow that the back-and-forth stops feeling like real radio.
- Pilots who sound robotic, repetitive, or noticeably slower than real pilots.
- Losing points to a simulation bug rather than to the player's own decisions.

---

## 4. The player's experience

### 4.1 Session setup
Before a session the player picks: **[Proposal]** unless marked
- **Runway configuration.** Fixed for the whole session and defined in data. v1 ships one: **land 31L and 31R, depart 31L and 31R**, with 31R's arrivals never held for its departures (§8.4). **[Q]** (31L arrivals added 2026-11-14; 31R departures 2026-11-17, to reach the FAA's peak rate.) This is JFK's most-used configuration (verified in task 1.3, `docs/research/airport-data.md` §4.1). A second configuration, the 4s, is a stretch goal (§3).
- **Traffic level: light, moderate, busy or peak.** It sets how fast arrivals and departures appear. **[Q]** for "peak" as the top level.
- **Pilot error rate**, off by default. **[Q]** (2026-12-16; low before)

During a session the player can pause, which stops the simulation and all audio. **[Q]**

The session opens at the first call to ground: the simulation runs ahead to it, and the event log keeps what happened before. **[Q]** (2026-11-23)

### 4.2 Departures
1. The aircraft pushes from its gate and taxis out of the ramp on its own, under the simulated ramp controller. It's drawn on the map the whole way. **[Q]** When departures back up, the simulated ramp holds some at the gate before they call, the way JFK meters departures. The backup can come from heavy traffic or from the player's own congestion (§4.4). **[Q]**
2. When it reaches the edge of the ramp, the pilot calls the player with their position and the ATIS letter, e.g. *"Ground, Delta four, taxiing on Kilo Foxtrot, information Oscar."* **[Q]** If it has a release time, the pilot mentions it ("...we've got a fourteen fifty-two release"). **[Proposal]** **[Unverified]**: check the real wording.
3. The player gives a route to the departure runway, adding "hold short of ___" if the plane can't go straight there. **[Q]**
4. At the departure runway's hold-short line, the player hands the aircraft to tower ("monitor tower"). Tower lines it up and launches it. **Scoring point:** the departure counts when it takes off. **[Q]**
   - The player can hand off early, on the way. It takes effect at the hold-short line, and the pilot doesn't call when they get there (the call stays in the event log). **[Q]** (2026-11-23, 2026-12-05)
5. If the player forgets the handoff, the pilot calls after about 30 seconds of holding short, sounding a little impatient ("Ground, Delta four, *still* holding short three one left"). **[Q]**

### 4.3 Arrivals
1. Tower lands the aircraft. After it leaves the runway, the pilot calls the player, e.g. *"Ground, Emirates two zero two heavy, clear of three one left at Kilo Echo."* **[Q]**
2. The player taxis it to the ramp entrance for its terminal and hands it to ramp ("monitor ramp"). **[Q]** (The ramp entrance as the handoff point is **[Proposal]**.) An early handoff works as for departures: it takes effect at the entrance, with no call there. **[Q]** (2026-11-23)
3. The simulated ramp controller taxis it to its gate, drawn on the map. **Scoring point:** the arrival counts when it reaches its gate. **[Q]**
4. If the ramp lane is jammed, the arrival waits on the player's taxiway until it clears, so ramp congestion spills onto the player. **[Proposal]**
5. **No gate yet.** An arrival's gate may be occupied or not yet assigned, at any traffic level. **[Q]**
   - The player sees it, not hears it. Selecting an arrival highlights the gates that can take it and its terminal's ramp entrances, filled where a gate is open and hollow where none is, and its card says no gate is free. **[Q]** (2026-11-23, replacing the pilot saying so and calling back)
   - The player holds it short of the ramp to wait, or lets it wait at the entrance until ramp gives it a gate. One waiting at the entrance can block it, and that's the player's call (§4.8). **[Q]** (2026-11-21)

### 4.4 Delays and holding

**How it works for real** (quick research, 2026-11-14; sources in §15):
- **Traffic-flow delays come from the FAA's traffic management system, not the local tower.**
  - A flight in a delay program gets an Expect Departure Clearance Time (EDCT). It must take off between 5 minutes before and 5 minutes after it.
  - The crew normally knows its EDCT before taxiing. If a taxi request doesn't fit it, the controller asks the pilot to verify it.
- **ATC can also hold a flight for release:** "hold for release, expect (time) departure delay." This one goes from ATC to the pilot.
- **JFK meters departures.** At busy times, departures are held at the gate or a holding area, then released in time to join a short line at the runway.
- **Planes waiting for a gate** wait in what's informally called the "penalty box." Some controllers call it "the block." That's from pilot forums, not an official source.
- **Pilot-side delays** (paperwork, a maintenance message): the pilot raises these, asking for somewhere to wait or to go back to the gate. **[Unverified]**: realistic, but I found no source.

So both directions happen: ATC tells pilots about traffic-flow delays, and pilots tell ATC about their own problems.

**In the game:** **[Q]** for departure and arrival delays and for tower not launching early; mechanics are **[Proposal]** unless marked.
- **Release times.** Some departures get a release time with a ±5-minute window, shown on their strip. The player parks early planes on a holding pad or in the penalty box, then brings them back in time.
- **Tower only launches inside the window.** A plane that reaches the front of the line too early blocks everyone behind it. A plane that misses its window gets a new, later time. So poor planning costs throughput. **[Q]** for "won't launch early."
- **Delays can hit planes that are already moving.**
  - A new restriction can land on a plane that's taxiing or already in line: a ground stop for its destination, or a new, later release time.
  - The player learns about it from a notice in the status bar and a flag on the strip. They then tell the pilot and move the plane out of the way.
  - Pilots can also report their own problem mid-taxi ("Ground, Delta four, we've got a maintenance message, need somewhere to sit for a few minutes").
- **Every departure line needs a way out.** **[Q]**
  - The map data marks which taxiways form each runway's departure line, and the exits along it.
  - A plane can be pulled out of line at the next available exit and sent to wait, and the planes behind it move up.
  - Planes leave the line by the next exit taxiway, never by taxiing along the runway. **[Q]**
- **Arrival delays:** see §4.3, step 5.
- **The player tells pilots about delays in plain language** ("Delta four, ground stop for Atlanta, taxi to the pad and hold"), and pilots acknowledge (§7, C12).

**Delays the player causes:** **[Q]** for recognizing them; the method is **[Proposal]**.
- The game tracks each aircraft's delay and splits it into:
  - **system delay:** release times, ground stops, a pilot's own problem, an occupied gate, tower's normal launch spacing
  - **ATC delay:** everything else, meaning time lost to how the player handled it
- ATC delay includes:
  - waiting for an answer after calling in
  - sitting at the hold-short line without a handoff
  - waiting on a crossing the player hasn't requested
  - longer routes than needed
  - gridlock
  - sitting in a line the player let back up
  - gate holds the player's congestion triggered
- Simple rule: ATC delay = actual time minus unimpeded time, minus system delay. It's approximate on purpose. The exact accounting is **[Builder]**.
- **Missed release windows are always detected and reported**, along with whether the player caused them. **[Q]**
  - A miss counts as the player's if the plane would have made its window without the ATC delay.
- **v1 reports delays but doesn't take points away for them.** Folding delay into the score comes later. **[Q]**

### 4.5 Runway crossings
- The simulated tower owns the runways the session's configuration uses. A crossing is tower's if its way across passes through one of their areas. **[Q]** (2026-12-18; was "every runway", [Proposal])
  - A runway the configuration doesn't use is ground's: pilots still stop at its hold line and need the player's `cross` (7110.65 ¶3-7-2), but no tower request is needed, and crossing it is never unauthorized. **[Q]** (2026-12-18)
- The game follows the real U.S. rule that a taxiing aircraft stops before every runway on its route unless explicitly told to cross that specific runway. **[Proposal]** **[Unverified]**: I believe this is current FAA practice; confirm the exact rule.
- **To get permission (Q picked option B):**
  - There's one request key, not one per runway. **[Proposal]**
  - The player selects an aircraft with the mouse (its strip or its label on the map) and presses the key. **[Proposal]**
    - With several selected (shift-click), one press asks for all of them. Tower answers them together: all approved or all held, with room beyond the runway counted for all, one behind another. Each pilot still gets its own `cross`. One tower can't give a crossing on its own gets its own "unable" and the rest go on. Several whose crossings are of different runways, or two meeting head-on at one runway node from opposite sides, get "unable" for all. **[Q]** (2026-12-18)
  - The request is for the next runway crossing on that aircraft's route that tower owns. If it has no route yet, it's for the next runway ahead of it. Asked only for crossings that are ground's, tower says no approval is needed. **[Proposal]** (tower-owned: crossings 3, 2026-12-18)
  - After a short pause, tower answers: approved ("cross four left at Juliet approved"), or held, with the reason, and a callback once it's clear. **[Q]** for "tower answers after a beat."
  - The player then passes the crossing clearance to the pilot by voice. **[Q]**
- Tower's answers are text in the event log, not voice: tower isn't on the player's frequency. **[Q]** (revised 2026-11-23 from tower speaking in its own voice)
- An approval lapses if it isn't used within 60 s, or when an arrival commits to landing over it. A crossing on a lapsed approval is unauthorized. **[Q]** (2026-12-05)
- **Tower keeps an approved crossing's room.** It approves a crossing only where the crosser can stop once across with its tail clear of the runway, and from the approval until the crosser is clear, other taxiing aircraft stop short of that room. Without it, traffic closing up beyond the runway left a crosser stopped on it, holding that runway's takeoffs. **[Q]** (2026-12-18)
  - A crossing held only for want of room, or for crossing traffic, doesn't take a turn from the runway's departures: it may be waiting on them. One held for runway traffic still does. **[Q]** (2026-12-18)
- **Unauthorized crossing:** the player tells an aircraft to cross a runway without a current tower approval. It's counted in the stats whether or not anything happens. **[Q]**
- Pilots obey crossing clearances without second-guessing. That's what lets a collision happen, so the stakes are real. **[Q]** (confirmed 2026-12-05)
  - **Not built this way yet.** Today a crosser stops short for tower's traffic, under the junction rule (§4.8). Phase 3 makes crossers obey, behind a dev switch so Q can play both before the default changes. **[Q]** (2026-12-05)

### 4.6 Pilot mistakes and corrections
- Now and then a pilot reads back wrong (wrong taxiway, wrong turn direction, missed hold-short, out-of-date ATIS letter; not a wrong runway: "too high context" **[Q]**, 2026-12-16). The player is expected to catch it and correct it ("negative, hold short Bravo"). **[Q]** (The list of mistake types is **[Proposal]**.)
- If the player doesn't catch it, the pilot does what they read back, not what the player said. That's what makes catching it matter. **[Proposal]**
- An **uncaught pilot mistake** is counted in the stats. **[Q]**
- **When is a mistake "caught"?** (Built in Phase 3's 3C.3.)
  - **In a taxi:** the player gives a new taxi, or corrects the part misheard, before the aircraft acts on it: before it enters the first stretch off the route said, or passes the hold-short it missed. Or within 20 seconds of game time after the taxi, if that's later, as some wrong turns come too soon to catch. **[Q]** (2026-12-16)
  - **An old ATIS letter:** the player gives the current one by the pilot's first taxi, at the latest in the same transmission. **[Q]** (2026-12-16)
  - An instruction the pilot refuses, or a correction to something else, catches nothing. A mistake the pilot never acts on isn't counted. **[Builder]**
- **ATIS comes with pilot mistakes:** with mistakes off, the session has no ATIS (no letter at check-in or in the status bar, and nothing about it in the help). **[Q]** (2026-12-16)
- **ATIS:** the game keeps a current information letter, which changes occasionally during a session. A pilot reporting an old letter is one of the mistakes ("verify you have information Papa"). **[Proposal]**
- **Correcting a refused taxi:** after "unable", a correction that gives only the route ("negative, via Alpha Foxtrot Zulu") keeps the refused taxi's destination and hold-shorts, until the next transmission. **[Q]** (2026-11-23)

### 4.7 Radio discipline
- One shared frequency. Pilots never talk over each other or over the player. They wait for the frequency to be clear, plus a short natural gap. **[Q]**
- After the player gives an instruction, the addressed pilot's readback gets priority over new calls. **[Proposal]**
- **Back-to-back transmissions.** The player may unkey and immediately rekey to address a different pilot. **[Q]** The game must: **[Proposal]**
  - never block capture of the next transmission while the last one is still being processed
  - process each transmission on its own, in order
  - hold pilot replies until the player has been off the mic for a short gap, then play the readbacks in the order the instructions were given
  - The gap length is **[Builder]**. Processing continues during the gap, so it shouldn't add to response time.
- The player can key up at any time. If a pilot is mid-transmission, it plays through, and the player's speech is still captured. Doubled-up transmissions are not simulated in v1. **[Proposal]**
- **Pilots wait out an exchange.** A pilot's own call waits 2.5 s after a readback or after the player unkeys (the player's turn, to correct), and 10 s after another pilot's call the player hasn't answered. Readbacks aren't held. **[Q]** (2026-11-23)
- **Calling a pilot drops that pilot's queued calls.** **[Q]** (2026-11-23)
- **Pause cuts the line on the air;** it replays from its start on resume. **[Proposal]**

### 4.8 Failure, score and session end
- **A collision ends the session immediately.** **[Q]** A collision means two aircraft footprints overlap. The realistic danger is on runways: an aircraft crossing or entering while another lands or takes off. **[Proposal]**
- **On taxiways, pilots stop rather than hit the plane ahead (see-and-avoid).** Airliners can't back up, so the taxiway danger is gridlock, not collision. **[Proposal]**
- **Pilots' traffic rules:** they stop for the plane ahead, a node another aircraft holds, or a footprint in the way; they yield at a converging junction by a fixed right-of-way order (tower's traffic first); they keep a junction's box clear; and they give way to a pushback. They don't know where anyone else is going. **[Q]** (2026-11-16, 2026-11-21)
- **A hazard a player scanning the moving traffic could see coming is the player's**, not the simulation's: for example two aircraft merging into a narrow wedge, an arrival waiting at a ramp entrance with no gate, or something in a landing arrival's way off the runway (the map draws its exit, §5). **[Q]** (2026-11-21)
- **Gridlock:** if two planes end up nose to nose, the player selects one and calls a tug (§8.7). Each tow counts in the stats. **[Q]**
  - If tugs turn out not to be feasible, gridlock ends the session the same way a collision does. **[Q]**
  - The game detects gridlock when two or more aircraft block each other, none can move forward, and the jam lasts a set time. The threshold is **[Builder]**.
  - Q's reasoning: ground collisions are rare but real (Q cites a recent fatal collision at LaGuardia), so a jam the player created should carry real stakes.
- **Otherwise the session runs until the player ends it.** **[Proposal]**
- **Scoring must be trustworthy.** **[Q]**
  - Points only count at takeoff and at the gate.
  - So the simulated ramp and tower must never stop a correctly handed-off plane from getting there.
  - The only acceptable way to lose those points is congestion the player caused, at the ramp or the runway.
  - This needs dedicated tests (§9.3).
- **The end-of-session report shows:** **[Q]** for the stats; the 15-minute peak window is **[Proposal]**.
  - departures and arrivals-at-gate: total, average rate and peak rate, combined and separately
  - unauthorized runway crossings
  - uncaught pilot mistakes
  - tows called
  - missed release windows, and how many the player caused **[Q]**
  - total ATC delay, in minutes **[Proposal]**, and its average over every flight that called ground, delayed or not **[Q]** (2026-12-20)
  - time played, in the game's time and in real time, leaving out pauses **[Q]** (2026-12-20)
  - collision or gridlock (yes/no, and what happened)
- **While paused, the same report so far,** as a pop-up over the map that can be minimized into a button. **[Q]** (2026-12-21)

```
SESSION OVER — 47:12 (12:30 real time)
Departures     38      Arrivals to gate   41
Avg rate   100/hr      Peak rate (15 min) 132/hr
Unauthorized crossings  1   Uncaught pilot mistakes  2   Tows  0
Missed release windows  3 (yours: 1)            ATC delay 42 min (0.5 min a flight)
```

---

## 5. Screen and UI

Q picked layout **C** (map, flight strips, status bar and radio log), with the radio log on a toggle. **[Q]**

```
┌──────────────────────────────────────────────────────────────────────┐
│ ATIS O ▸ │ 14:37Z │ 31L DEP/ARR · 31R ARR │ TWR: cross 4L @ J… │ DEP 12 ARR 15 │
├──────────────────────────────────────────────┬───────────────────────┤
│                                              │ DEPARTURES            │
│        top-down JFK map                      │ ▌DAL4  B739 31L       │
│        - runways (active ones marked)        │ ▌  A KE · HS B        │
│        - taxiways + names                    │ ▌JBU1123 A320 31L     │
│        - terminals, gates, ramp lanes        │ ▌  HOLD SHORT 31L→TWR │
│        - holding pads / penalty box          │ ▌AFR23 A359 REL 1452  │
│        - aircraft with labels                │ ARRIVALS              │
│          (callsign, type, runway/gate)       │ ▌UAE202 A388 → T4 NEW │
│                                              │ ▌AAL100 B77W → T8     │
├──────────────────────────────────────────────┴───────────────────────┤
│ [radio log — toggle]  DAL4: Ground, Delta four, taxiing on KF, info O │
│                       YOU: Delta four, 31L, taxi A, KE, HS B         │
│                       heard: "delta four three one left taxi alpha…" │
└──────────────────────────────────────────────────────────────────────┘
```

**Map** **[Proposal]** unless marked:
- Real JFK layout: runways, taxiways, gates, ramp lanes, holding pads and the penalty box, labeled with their real names. **[Q]** for "real JFK".
- Aircraft are colored by role: departure, arrival, or delayed.
- Each aircraft has a label showing callsign, type, and where it's going.
- Active runways are visibly marked.
- Selected aircraft (Shift+click adds more) each get their own colour, with the path ahead drawn. Every taxiway segment with an aircraft on it is lit. **[Q]** (2026-11-23)
- A landing arrival's exit off the runway is drawn, so the player can keep it clear. **[Q]** (2026-11-21)
- Selecting an arrival highlights the gates that can take it and its ramp entrances (§4.3). **[Q]** (2026-11-16, 2026-11-23)

**Flight strips:** **[Proposal]**
- One strip per aircraft the player is working, grouped into Departures and Arrivals.
- Each strip shows:
  - the route as given and any hold-short
  - release time, and any delay or restriction flag
  - for arrivals, gate status (assigned, occupied, open)
  - crossing-request state
- A strip shows the instruction as the game understood the player, never the pilot's readback. A pilot's mistake is caught by ear, or by seeing that the card or the map's route differs from the strip. A mishearing by the game can show up on the strip, which is fair, since that one is the game's fault.
- **Until strips are built, a panel card per selected aircraft** shows what it's doing, who it's talking to, where it is, its instructions, and what it's waiting on and for how long. **[Q]** (2026-11-23)
  - **The card shows the instructions as the pilot understood them,** and the selected aircraft's route on the map follows them, so both show a pilot's mistake (§4.6). **[Q]** (2026-12-16)

**Status bar:** ATIS letter, game clock, active runway configuration, pending tower requests, traffic-flow notices (e.g. "GROUND STOP ATL"), and the live departure and arrival counts. **[Proposal]**

**ATIS readout:** **[Q]** for showing the letter and the readout; the contents are **[Proposal]**.
- The status bar always shows the current information letter, unless pilot mistakes are off (§4.6).
- Clicking it opens the full current ATIS text, generated to match the session:
  - time, wind, visibility, sky, temperature and altimeter
  - runways in use
  - a NOTAM or two
- The weather is for flavor and doesn't affect gameplay in v1.

**Radio log:** **[Q]** for the log and its toggle. Hidden by default and the toggle key are **[Proposal]**.
- A transcript of the frequency: every pilot line, and every player line paired with what the game heard.
- Hidden by default so the player listens rather than reads. A key toggles it.
- Until it's built, what the game heard is a line in the always-visible event log.

**Controls:** **[Proposal]**
- Hold a key to talk (Space is a placeholder).
- Click a strip or label to select an aircraft.
- One crossing-request key (T is a placeholder; §4.5).
- A tow key (§8.7).
- A radio-log toggle key.
- Pause.
- Speed: 1×, 2×, 4× and 8×, by button or keys 1, 2, 4 and 8 (§8.2). **[Q]** (2026-11-23; 8× 2026-12-16)
- **Auto speed:** a toggle (A) beside the speeds. The game runs at the speed picked, and at 1× while a pilot needs the player: no taxi given yet, a handoff not given, a crossing not requested, or a staged plane once it could go. Not one at a hold-short. Always offered, and off at the start. **[Q]** (2026-12-16; offered to everyone 2026-12-20)
- Enter focuses the command console; Esc leaves it. **[Q]** (2026-11-16)

**Reference material in the game:** **[Q]**
- Airline radio names (e.g. "Speedbird" = British Airways).
- The phonetic alphabet and number pronunciation.
- A cheat sheet of ATC phrases.

The cheat sheet is generated from the same list of commands the game understands, so it never lists something the game can't handle. **[Proposal]**

---

## 6. Voice

### 6.1 Player input
- Push-to-talk. Speech is captured only while the key is held. **[Proposal]**
- **Natural phrasing is the goal.** Loose real-world talk ("go ahead and…", reordered routes, dropped words) should work, as far as the speech services allow. **[Q]**
- **The interpreter uses game context.** **[Q]**
  - When it turns a transcript into a command, it's told which aircraft are on frequency, their current state and instructions, and the airport's taxiway and runway names.
  - That lets it fix mishearings ("Delta for" → DAL4) and resolve short forms.
- **Context in the prompt, or tool calls?** Phase 0 decides whether the context goes straight into the prompt or is fetched with tool calls. **[Builder]**
  - My lean is to put it in the prompt and ask for one structured command back, because each tool call adds another network round trip. **[Proposal]**
  - Built: context in the prompt, and the command comes back as one line of the terse console syntax (§9.2), which code parses. **[Q]** (2026-11-22, over strict JSON: "terse seems a little more consistent")
  - Taxiway names are checked against the airport: a merged name the airport doesn't have is split ("BJ" → B, J), and an unknown one gets "say again". **[Q]** (2026-11-23)
- **One transmission addresses one aircraft**, though the player may send several in quick succession (§4.7). **[Q]**
- **When the game can't understand:**
  - If it can't work out an instruction, the addressed pilot says "say again". If it can't work out who was addressed, the response is something like "station calling Ground, say again". **[Proposal]** A failure anywhere in the pipeline (speech-to-text, interpreter, spend cap) gets "station calling Ground, say again" too. **[Proposal]**
  - If it mishears, the pilot reads back what the game heard. A mishearing works like a pilot mistake: the readback is where the player catches it. **[Proposal]**
  - If it hears an instruction that's impossible (e.g. taxiways that don't connect), the pilot says "unable" or asks to verify the route. **[Q]**
  - The pilot also says "unable" to a clearance whose next stop is closer than they can stop in. **[Q]** (2026-12-05)
- **Session logs:** each session saves, locally, the transcript of what the player said, what the game heard and the command it produced, so recognition accuracy can be measured and tuned. **[Q]**
  - Logs are text only; raw audio isn't saved by default. **[Q]**
  - Built: JSONL per session, with each request and its cost, written by the local voice server. **[Proposal]**

### 6.2 Pilot output
- Professional "pilot" voices at the speed and cadence of a busy frequency. **[Q]**
- A radio sound on every line, so voices from different services sound like one frequency: band-limited (500 Hz–2 kHz), compressed hard, lightly driven, trimmed per voice, with hiss while keyed, a key click and a squelch tail. On by default; `?radiofx=off` turns it off. Tuned by ear on the radio bench (`/radio-bench.html`, dev build). **[Q]** (revised 2026-12-05 from "no radio effects": the providers sounded like they were in different rooms; `docs/plans/radio-fx/`)
- Each flight keeps one voice from first call to handoff, and nearby aircraft get voices that are easy to tell apart. **[Proposal]**
  - Built: six voices, three Cartesia and three ElevenLabs, with Cartesia for about two thirds of flights (Phase 0's pick).
- "Say again" replays the line the pilot last said, the same audio. **[Q]** (2026-11-22)
- Pilot lines follow real radio habits: short, with the callsign at the end of a readback ("Kilo, Alpha, hold short three one left, Delta four"). **[Proposal]**
- **Lots of variety.** **[Q]** for variety; the method is **[Proposal]**.
  - Wording comes from templates, not free-form AI generation, so it stays fast and the phrasing is always correct.
  - Templating is extensive: many phrasings for each type of message, picked at random.
  - Each pilot has a style (terse or chatty) that stays the same for that flight.
- **Accents are deferred.** **[Q]**
  - One voice, Cartesia's Sebastian, has a German accent, on flights of any airline. It stays. **[Q]** (2026-12-05)
  - Phase 0 must pick a voice service that can do accented English later, so adding accents doesn't mean changing providers. **[Q]**
  - When they're added, voices are probably assigned by airline region. **[Proposal]**

### 6.3 Latency target
- **v1 target: median 2.0 s or less** from the player releasing push-to-talk to the pilot starting to answer. **[Q]** (revised 2026-11-14 from Phase 0)
- **Slowest 5%: 3.0 s or less.** **[Q]**
- **1.0 s stays the long-term goal.** **[Q]**
- Why: Phase 0's live test measured a 2.2 s median and 2.7 s p95 (`docs/spikes/voice-loop.md` § Findings). The interpreter alone took about 1.6 s. Q found that "pretty good" in use.
- Budget for 2.0 s **[Proposal]**, from the measured stages:
  - final transcript ≤ 0.3 s (measured 0.1 s)
  - interpretation ≤ 1.5 s (measured 1.6 s with strict JSON; a terse-output interpreter measured about 0.45 s faster)
  - first voice audio ≤ 0.2 s (measured 0.15–0.18 s)
  - browser audio output and scheduling ≤ 0.2 s (measured about 0.18 s of output latency)
- When the player transmits back to back, the clock starts at their last release.
- **What's timed** is the pipeline, not the frequency: from release to the answer's first audio, not counting time the answer waits behind other lines, the pilots' holds (§4.7), or a pause. **[Q]** (2026-12-05)
  - Phase 2's play (2.11, 20 transmissions) measured release to answer with those waits included: median 1.77 s, p95 8.30 s. Three slow answers made the p95, and they weren't investigated. Re-measure in Phase 3 with the waits taken out.

---

## 7. Commands the game must understand (v1)

Natural phrasing for all of these. **[Q]** for natural phrasing; the list is **[Proposal]**, and Q reviewed it.

| # | Instruction | Example | Priority |
|---|---|---|---|
| C1 | Taxi to runway via route, with turn directions and hold-short(s) as needed | "Delta four, three one left, taxi Alpha, right on Kilo Echo, hold short Bravo" | Must |
| C2 | Taxi to ramp/terminal via route | "Emirates two zero two heavy, left on Bravo, Kilo Echo to the ramp" | Must |
| C3 | Hold short of (taxiway or runway) | "...hold short of three one right" | Must |
| C4 | Hold position / continue taxi | "JetBlue eleven twenty three, hold position" | Must |
| C5 | Cross runway (after tower approval) | "Delta four, cross four left at Juliet" | Must |
| C6 | Send to holding pad / penalty box, including out of the departure line | "Air France two three, exit the line at Kilo Delta, hold on the pad" | Must |
| C7 | Handoff | "monitor tower", "contact ramp" | Must |
| C8 | Correction of a readback | "negative, hold short Bravo" | Must |
| C9 | ATIS correction | "information Papa is current" | Must |
| C10 | Player "say again" (ask pilot to repeat) | "Delta four, say again" | Must |
| C11 | Follow / give way to another aircraft | "follow the JetBlue A320", "give way to the Emirates" | **Cut first** **[Q]** |
| C12 | Tell the pilot about a delay or restriction | "Delta four, ground stop for Atlanta, expect about twenty minutes" | Must |
| C13 | Tower's exit priorities for a runway (typed; coordination, not a transmission, §8.4) | `tower exits 31R U2 U3 C5` | Built **[Q]** (2026-11-23) |

If C11 is cut, the player can get the same result with C3, C4 and re-routing. **[Q]**

**What a taxi route means:**
- A route is an ordered list of taxiways ending at the destination. The aircraft follows those taxiways in order. **[Q]** (2026-11-14)
  - The route has to name every taxiway. After the last one, the aircraft only takes the destination's own way in: the departure line to the runway's hold, the entrance stub to the ramp, or the lead-in to a pad or penalty-box spot. **[Q]**
  - If the named taxiways don't get there, the pilot says "unable" and asks for the route. The aircraft never finds its own way, so it never picks up a runway crossing the player didn't plan. **[Q]**
- **Turn directions:** a route can say which way to turn onto a taxiway ("right on Bravo", "left Kilo Echo"), and the aircraft turns that way. **[Q]**
  - If no direction is given, it turns the way that reaches the next taxiway in the route (or the destination's way in). **[Q]**
  - If both ways do, the pilot asks ("left or right on Bravo?"). **[Q]**
  - Except: a way within 10° of straight on that completes the route is taken without asking **[Q]** (2026-12-05), and so is a way at least 3× shorter than every other **[Q]** (2026-11-23).
  - An unnamed connector between taxiways counts as a turn. **[Q]** (2026-11-15)
- A departure's first taxi from the ramp needn't name the entrance stub it's on. **[Q]** (2026-11-23)
- A taxi "to the ramp" uses the terminal's arrival entrances first. **[Q]** (2026-11-16)
- When two named taxiways don't meet, "unable" names the taxiway that joins them. **[Q]** (2026-11-23)
- It stops at every runway hold-short line on the way unless it has a crossing clearance for that runway (§4.5). **[Proposal]**

---

## 8. Simulation

### 8.1 Airport model
- **Real JFK geometry, stored as data.** **[Q]** for real JFK.
  - The data is a network of taxiways, runways, ramp lanes, gates, holding pads, the penalty box and hold-short points, each with its real name.
  - It also marks each runway's departure-line taxiways and the exits along them (§4.4).
  - The leading candidate source is OpenStreetMap's airport features for JFK. I believe they're detailed but haven't checked. The fallback is tracing the FAA airport diagram by hand. **[Proposal]** **[Unverified]**
- **JFK is in the middle of a major terminal rebuild (New Terminal One, Terminal 6), so map data may not match today's airport.** Pick one snapshot and accept the drift. **[Unverified]**: confirm current status.
- **Terminal and gate assignments per airline live in data.** **[Proposal]**
- **Ground also taxis aircraft to parking off the ramp and to hangars.** **[Q]** (2026-11-14)
  - Some JFK parking, e.g. the South Hardstand, is controlled by ground, not ramp.
  - Hangars are taxi destinations too.
  - Both arrive with the JFK import (PLAN 1.5).
- **The format can't assume JFK.** JFK first, then LGA, then PIT. **[Q]**
  - To catch JFK-only assumptions early, Phase 1 also imports LGA's map as a check (the map loads and routes work), without making it playable. **[Proposal]**
  - LGA's two runways cross each other in a tight space, which makes it a good stress test of the format. **[Unverified]**

### 8.2 Aircraft movement
- Aircraft move along the taxi network at realistic taxi speeds: faster on straights, slower through turns. **[Proposal]** The exact speeds are **[Builder]**.
- Aircraft can't reverse. **[Proposal]**
- Aircraft stop for traffic ahead on the same path (see-and-avoid). **[Proposal]**
- **The player can run the game at 1×, 2×, 4× or 8×** (§5). Radio timing stays real time. Tests run the simulation faster still (§9.3). **[Q]** (revised 2026-11-23 from "always real time")
- Pilots' traffic rules: §4.8.
- A fixed simulation tick and a seeded random number generator make sessions reproducible for testing. **[Proposal]**

### 8.3 Simulated ramp controller
**[Q]** for "ramp is automatic but visible". Behavior details are **[Proposal]**.
- Pushes departures from their gates (animated pushback, no tug interaction) and taxis them to the ramp edge, then triggers the pilot's check-in call to the player.
- Holds some departures at the gate to meter them, as JFK does, whenever departures back up, whether from heavy traffic or from the player's congestion. Gate-hold time caused by the player's congestion counts as ATC delay (§4.4). **[Q]**
- Takes arrivals from the ramp entrance to the gate.
- Tracks which gates are occupied, so the player can see an arrival's gate isn't ready (§4.3).
- Doesn't place a departure at a gate it couldn't leave, or give an arrival a gate that a taxiing-in arrival would shut. **[Q]** (2026-11-21)
- A parked arrival later turns around as a new departure under a new callsign, or is towed to a hangar and leaves the game. **[Q]** (2026-11-16) These ramp tows aren't the player's tugs (§8.7).
- Holds aircraft when the ramp lane is busy, without ever blocking itself (§9.3).

### 8.4 Simulated tower
**[Proposal]** unless marked
- Lands arrivals on the arrival runways at a rate set by the traffic level, sends them off at an exit, and has them call the player.
  - The player can give tower an ordered list of preferred exits per runway (C13). Tower takes the first one that's usable and clear. **[Q]** (2026-11-23)
  - The rollout brakes to 100 kt, holds it, then brakes into the exit, so a far exit is usable. **[Q]** (2026-11-23)
  - An arrival goes around if the runway isn't clear 20 s out, or no exit is clear, and rejoins the back of final. Holding up the runway can cost the player arrivals. **[Q]** (2026-12-05)
- On a runway used for both arrivals and departures, interleaves landings and takeoffs. In the 31s that's 31L; 31R's arrivals have priority, and its departures take the gaps. **[Q]** (2026-11-17)
- Takes departures from the hold-short line in order and launches them at realistic spacing.
- Launches a plane only inside its release window, and gives a later time to one that misses it (§4.4). **[Q]** for "won't launch early."
- Approves or holds crossing requests based on runway traffic, and calls back when a held request becomes possible.
- Tower's spacing rules and timing values are **[Builder]**, within "feels like JFK".

### 8.5 Traffic generation
**[Proposal]** unless marked
- A JFK-style airline mix, using real airline radio names (Delta, JetBlue, American, "Speedbird", "Shamrock", etc.).
- Aircraft types fit each airline.
- Terminal and gate fit each airline.
- A share of departures gets release times.
- The traffic level sets how many flights appear and how fast.
- **A simulated traffic manager** issues restrictions during busy and peak sessions: ground stops for a destination, or new release times. Some hit planes already taxiing (§4.4).
- **Real flight numbers (stretch):** **[Q]** for the goal.
  - Traffic is built from a dataset of real JFK flights: callsign, airline, aircraft type, origin or destination, and terminal. A callsign then matches its real route.
  - Possible sources are OpenSky Network's historical data, or commercial flight-data APIs. **[Unverified]**: availability, licensing and cost aren't checked yet (O-5).
  - Made-up flights stay as the fallback, and they fill out traffic levels the dataset can't. **[Proposal]**

### 8.6 Rule checks
**[Q]** for what gets counted. Detection details are **[Proposal]**.
- **Collision:** two aircraft footprints overlap. Ends the session.
- **Unauthorized crossing:** an aircraft enters a runway on the player's instruction without a current tower approval.
- **Uncaught pilot mistake:** see §4.6.
- **Gridlock:** see §4.8.
- **Delay accounting:** system vs. ATC delay per aircraft, and missed release windows (§4.4).

### 8.7 Tugs (for gridlock)
**[Q]** for the tug option. Behavior details are **[Proposal]**.
- The player selects a stuck aircraft and presses the tow key.
- After a delay of a few minutes, a tug appears, hooks up and pulls the aircraft backward to the nearest point where it can turn around or take another route. The tug then leaves.
- The towed aircraft waits for new instructions.
- Each tow counts in the stats.
- The player doesn't talk to the tug. Tug radio calls are a later enhancement (§3).

---

## 9. Technical approach

### 9.1 Approaches considered

| Approach | Upside | Downside | Status |
|---|---|---|---|
| **A. Browser app plus cloud AI services** | Best understanding and voice quality; fastest to build; easy to share later as a web page | Needs internet; depends on three outside services; costs money per session (estimated a few dollars an hour at most, mostly the pilot voices; **[Unverified]**) | **Chosen [Q]** |
| **B. Everything local on Q's Mac** | Free to run, works offline, private | Pilot voices sound noticeably less natural, with fewer of them; small local models handle loose phrasing less well; anyone Q shares with needs a capable machine | Kept possible through the AI service interfaces **[Q]** |
| **C. Game engine (Godot / Unity)** | Strong rendering and game feel | The screen is a map plus text panels, which web tools handle well; speech services are easiest to reach from web code; slower to iterate | Dropped **[Proposal]** |

### 9.2 Architecture (approach A)
- **Client:** a TypeScript web app running on Q's Mac in Chrome. It does the map rendering, UI, audio capture and playback, and runs the simulation. **[Proposal]** Whether the simulation runs in the browser or the local server is **[Builder]**. The rendering technology (Canvas, SVG or a 2D library) is **[Builder]**.
- **Local server:** a small TypeScript server running on the same Mac. It holds API keys and relays calls to the cloud services. **[Proposal]**
- **Voice pipeline:**
  ```
  push-to-talk audio
    → speech-to-text service      streaming, told the airport's vocabulary
    → interpreter (language model + game context) → structured command
                                  (or "unintelligible" / "ambiguous")
    → validate against the sim    (route connects? callsign on frequency?)
    → sim applies the command, maybe injecting a pilot mistake
    → pilot response text         templates
    → voice service               the flight's assigned voice, first audio streamed fast
    → radio channel scheduler     one speaker at a time; handles back-to-back transmissions
  ```
- **AI service interfaces:** **[Q]**
  - Speech-to-text, the interpreter's language model and the pilot voices each sit behind their own interface, with a cloud implementation first.
  - Moving one to a local model means writing another implementation of that interface. Nothing else changes.
  - For the language model, an implementation that speaks the OpenAI-compatible chat format would cover Ollama, LM Studio and similar local servers. **[Proposal]**
  - Local speech-to-text and voices would need other local servers. As far as I know, Ollama only serves language models. **[Unverified]**
- **The specific providers** for each service (which speech-to-text and voice services, which language model) are picked by the Phase 0 test, not by this PRD. **[Proposal]**
- **Typed command console:** a developer-only text box that takes commands in a terse syntax (e.g. `DAL4 taxi 31L via A R:KE hs B`). Code parses them into the same command objects the interpreter produces, skipping speech-to-text and the language model. The simulation can then be built and tested without a microphone or any AI service. **[Q]** (decided 2026-11-14; syntax documented in `docs/terse-syntax.md`)

### 9.3 Testing requirements
**[Q]** for "scoring needs good tests." The approach is **[Proposal]**.
- **Headless simulation:** the simulation runs without the UI or voice, and faster than real time in tests.
- **Scoring-path tests:**
  - Every departure handed to tower at its hold-short line takes off within its release window.
  - Every arrival handed to ramp reaches its gate within a set time.
  - The only exception is a blockage the player caused.
- **Ramp and tower never jam themselves:** the simulated controllers must not block each other or a lane indefinitely.
- **Soak tests:** a scripted "perfect player" runs multi-hour peak sessions, and no plane may get stuck or lost.
  - **As built:** `npm run test:soak` runs 10 seeds × 180 min at full peak, with release times and new ones, and fails on sim faults only (a collision, a gridlock holding tower's or ramp's aircraft, one of theirs stuck, a lost aircraft, an unauthorized crossing, a takeoff roll outside its release window). An aircraft stuck by the bot's own play, or by more traffic than the airport can hold, is removed and logged, not failed. **[Q]** (2026-11-21, 2026-11-22; at 0.75 of peak until Phase 3's 3B.7, 2026-12-11)
  - Capacity jams aren't sim faults. Phase 3's traffic manager, which meters traffic, is what should remove them. **[Q]** (2026-12-05)
- **Rule-check tests:** scripted scenarios check that collisions, gridlock, unauthorized crossings and uncaught mistakes are each detected and counted correctly.
- **Delay-accounting tests:** scripted scenarios check that system delays (release times, ground stops, occupied gates) aren't charged to the player, and that delays the player caused are.
- **Voice regression set:** the recorded instructions from Phase 0 become a test set for speech-to-text and the interpreter. Accuracy is re-measured whenever a provider or prompt changes. (Built: `npm run voice-regression`, paid, run by hand.)
- **Reproducible failures:** seeded randomness (§8.2) means any failure can be replayed.

---

## 10. Suggested phases

**[Proposal]**. Plans may re-cut these, but Phase 0 should stay first.

**Progress (2026-12-05):** Phases 0, 1 and 2 are done, followed by a playtest pass (`docs/plans/playtest/`) and the radio sound (`docs/plans/radio-fx/`). Carried into Phase 3 by the 2026-12-05 reconciliation: crossers obey without second-guessing (§4.5); the web layer's KJFK names (§3, goal 5); re-measuring latency (§6.3) and cost at peak (§11); interpreter accuracy (§11); the card's instructions once pilots make mistakes (§5).

| Phase | What | Done when |
|---|---|---|
| **0. Voice-loop test (throwaway)** | Push-to-talk → speech-to-text → language model → template → voice, with no game. Test 2–3 speech-to-text and 2 voice options on ~30 recorded JFK-style instructions, spoken naturally. Check that each voice option can do accents later. Try context-in-prompt vs. tool calls. | Measured latency (median and slowest), accuracy and cost per hour for each option, against the 1.0 s target and the cost caps (§11); providers picked; targets confirmed or revised |
| **1. Map + simulation, typed commands** | Import JFK data, plus LGA's as a format check; render map; headless simulation; aircraft movement; simulated ramp and tower; hold-shorts, crossings, turn directions, rule checks; scoring-path and soak tests; typed command console | A scripted departure and arrival complete via typed commands; scoring-path tests pass; LGA's map loads and routes |
| **2. Voice in the game** | AI service interfaces with cloud implementations; interpreter with game context; pilot templates and voices; radio channel scheduler including back-to-back transmissions; say-again / unable handling | Q can taxi a departure and an arrival entirely by voice |
| **3. Full session** | Traffic generation and the traffic manager; release times, departure-line exits, holding pads and the penalty box; arrival gate delays; ATIS and its readout; pilot mistakes; scoring and delay accounting; setup and end screens; strips; radio log toggle; tugs; session logs | Q can play a 30+ minute peak session end to end; soak tests pass |
| **4. Reference + polish** | In-game reference (airline names, phonetic alphabet, cheat sheet), template variety, tuning; stretch goals: the 4s configuration, real flight numbers, follow / give-way | — |
| **Later** | Delay folded into the score; accents by airline region; local (Ollama etc.) implementations of the AI services; LGA, then PIT playable; mid-session runway changes; pushback / ramp position; radio calls from tugs, ground crew and vehicles; approach / departure; sharing with enthusiasts | — |

## 11. Success criteria for v1

- Q plays a 30+ minute session at peak traffic and wants to play again. **[Proposal]**
- The pilot starts answering within **2.0 s typically (median)**. **[Q]** (revised 2026-11-14 from Phase 0; 1.0 s stays the long-term goal)
- The slowest 5% of responses take 3.0 s or less, timed as §6.3 says. **[Q]**
- ≥ 90% of instructions in the Phase 0 test set are understood correctly the first time. **[Q]** (kept 2026-12-05; the latest run, Phase 2's 2.15, was 29 of 33, 87.9%)
- **Running cost at peak traffic:**
  - ideally **$5 per hour of play** or less. That's the soft cap; above it, Q starts getting concerned. **[Q]**
  - never over **$10 per hour**. That's the hard cap; above it, we have to find another solution, such as cheaper providers, caching common pilot lines, or local implementations. **[Q]**
  - Not yet measured at peak. Phase 2's play cost $1.29/hr at a traffic level that wasn't recorded; measure in a Phase 3 peak session.
- **Scoring-path and soak tests pass:** no plane is lost to a simulation bug. **[Q]** (The soak's gate as built: §9.3.)
- **No session-ending bugs in the simulation**, such as stuck aircraft the player didn't cause, or phantom collisions. **[Proposal]**

## 12. Risks

| Risk | Why it matters | Mitigation |
|---|---|---|
| Speech-to-text mangles callsigns, taxiway names and runway numbers | Core experience | Vocabulary hints, context-aware interpreter, measured in Phase 0 |
| Speed of the full voice round trip | The radio rhythm is the whole point; 1.0 s over the network is ambitious | Streaming everywhere; measured in Phase 0 before building on it |
| The simulation costs the player points it shouldn't | Undermines the score | Scoring-path, rule-check and soak tests (§9.3) |
| Delay accounting blames the player for delays they didn't cause | Undermines trust in the report | Simple, explainable rule; delay-accounting tests (§9.3) |
| JFK map data incomplete or out of date (terminal rebuild) | Realism, and route checking | Verify OpenStreetMap data in Phase 1; hand-trace fallback; pick one snapshot |
| Map format quietly assumes JFK | Blocks LGA and PIT | Import LGA's map in Phase 1 as a check |
| Running cost | Q's caps: $5/hr soft, $10/hr hard (§11) | Measured in Phase 0; providers picked within the caps; cache repeated pilot lines; local implementations as the escape hatch |
| Real flight data unavailable, restricted or expensive | The stretch goal slips | Made-up flights stay as the fallback |
| Real airline names and branding if ever shared publicly | Possible trademark issues | Fine for personal use; revisit before any public release |

## 13. Open questions

- **O-5.** Which real flight-data source, and what are its availability, licensing and cost? Research item, during Phase 3 or 4.

Resolved:
- **O-3.** Second runway means opening the 4s (land 4R, depart 4L and 31L), as a second configuration (§3).
- **O-4.** Delayed planes leave the departure line at the next exit taxiway, not along the runway (§4.4).
- **O-1.** Gridlock: call a tug. If tugs aren't feasible, gridlock ends the session (§4.8, §8.7).
- **O-2.** Cost: $5/hr soft cap, $10/hr hard cap (§11).

## 14. Decisions log

| Decision | By |
|---|---|
| Ground control at JFK; extensible later to other positions | Q |
| Airports are data from the start; LGA next, then PIT | Q |
| Player is ground only; ramp and tower are simulated | Q (pushback out); Proposal (tower) |
| Planes drawn all the way to and from gates | Q |
| Departure check-in from the ramp lane, with ATIS | Q |
| Start with land 31L and 31R / depart 31L; the 4s (land 4R, depart 4L and 31L; 3A.14) are a stretch goal | Q |
| The game recognizes player-caused delay; missed release windows always reported; delay in the score later | Q |
| Ramp gate holds triggered by backups, including ones the player caused | Q |
| Traffic levels top out at "peak" | Q |
| Pause | Q |
| Crossing approval via request key; tower answers after a beat | Q (option B) |
| Pilot calls back if not handed to tower | Q |
| Score: departures plus arrivals at gate, total, average and peak rate; collision ends session; crossings and uncaught mistakes counted | Q |
| Scoring must be trustworthy, backed by tests | Q |
| Gridlock: call a tug; if tugs aren't feasible, gridlock ends the session | Q |
| Delays on departures and arrivals; tower won't launch early; every departure line has a way out, at the next exit taxiway | Q |
| Pilots don't step on each other; occasional wrong readbacks | Q |
| Back-to-back transmissions to different aircraft | Q |
| Professional voices, real cadence, a light radio sound (revised 2026-12-05 from no radio effects) | Q |
| Accents later, but the voice service must support them | Q |
| Templated pilot wording, with lots of variety | Q |
| Natural phrasing; interpreter uses game context | Q |
| "Unable" / verify for impossible instructions | Q |
| Text-only session logs | Q |
| Turn directions in taxi routes | Q |
| Layout C, radio log on a toggle; ATIS letter and readout in the UI | Q |
| In-game reference material | Q |
| Follow / give-way cut first | Q |
| Real flight numbers as a stretch goal | Q |
| Tug / ground crew radio calls later | Q |
| Approach A (browser plus cloud); AI services behind interfaces with possible Ollama implementations | Q |
| Latency target: median 1.0 s, adjusted after Phase 0 | Q |
| Latency target revised after Phase 0: v1 median ≤ 2.0 s, p95 ≤ 3.0 s; 1.0 s long-term (2026-11-14) | Q |
| Phase 0 picks: Nova-3, gpt-6-luna with prompt context, Cartesia and ElevenLabs voices leaning Cartesia (2026-11-14) | Q |
| Running cost: $5/hr soft cap, $10/hr hard cap | Q |
| Taxi routes spelled out in full; no direction given → toward the next taxiway, both ways → pilot asks (2026-11-14) | Q |
| Hardstand parking and hangars as taxi destinations (2026-11-14) | Q |
| 31s: depart 31L and 31R too; 31R arrivals have priority (2026-11-17) | Q |
| Pilots' traffic rules; a hazard a scanning player could see is the player's (2026-11-16, 2026-11-21) | Q |
| Soak gate: sim faults only, at 0.75 of peak, then full peak from 3B.7; capacity jams are Phase 3's traffic manager's (2026-11-21, 2026-12-05, 2026-12-11) | Q |
| Ramp: turnarounds and hangar tows; no gate a departure can't leave or a taxi-in would shut (2026-11-16, 2026-11-21) | Q |
| Route refinements: connectors are turns, straight on within 10° and 3× shorter ways taken without asking, ramp stubs, arrival entrances, refusals name the joining taxiway (2026-11-15 to 2026-12-05) | Q |
| Interpreter answers in terse syntax, not strict JSON (2026-11-22) | Q |
| Say-again replays the same audio (2026-11-22) | Q |
| Speed 8×, and an Auto speed, off at the start (2026-12-16, 2026-12-20) | Q |
| Session opens at the first call; speed 1×/2×/4×; panel cards, multi-select, paths, exit cue, gate and entrance highlights (2026-11-16 to 2026-11-23) | Q |
| "No gate yet" shown on the map and card, not said (2026-11-23) | Q |
| Tower's answers are text only; tower exit priorities (typed) and the 100 kt rollout (2026-11-23) | Q |
| Pilots wait out an exchange (2.5 s / 10 s); calling a pilot drops their queued calls; no arrival call after an early handoff (2026-11-23) | Q |
| "Negative, via …" keeps a refused taxi's destination (2026-11-23) | Q |
| Reconciliation (2026-12-05): crossers obey without second-guessing (built in Phase 3, behind a dev switch); approvals lapse after 60 s; go-arounds; "unable" when too close to stop; early handoffs; voice only with the local server; every transmission by voice, tower coordination typed; one accented voice stays; latency times the pipeline, not the frequency; 90% accuracy kept | Q |
| Hosted voice: the GitHub Pages build gets voice from a Fly.io server behind one shared password, with a $10/day spending cap and 3 concurrent sessions; hosted session logs are kept; replaces "the hosted build has no voice" (2026-12-13) | Q |
| Everything else tagged [Proposal] | Claude |

## 15. Sources

Research done 2026-11-13 and 2026-11-14. Secondary sources are marked as such.

- Ramp control handles pushback: [AOPA — Ramp control](https://www.aopa.org/news-and-media/all-news/2022/may/flight-training-magazine/ramp-control)
- JFK "contact ramp control prior to pushback" during metering: [FAA Chart Supplement NE 228 (JFK)](https://airportdocs.iflightplanner.com/AFD/241226/ne_228.pdf)
- Ramp vs. ground coordination at JFK, anecdotal: [PPRuNe — Danger of JFK ramp and ground ops](https://www.pprune.org/accidents-close-calls/657324-danger-jfk-ramp-ground-ops.html?nojs=1)
- Release times and hold for release: [FAA JO 7110.65, Chapter 4 Section 3](https://www.faa.gov/air_traffic/publications/atpubs/ATC_html/chap4_section_3.html), [SKYbrary — Hold for Release](https://skybrary.aero/articles/hold-release)
- EDCT ±5 min window and verifying the EDCT, via AIM excerpts: [faraim.org AIM text](https://faraim.org/faa/aim/356/pdf.txt), [Boldmethod — ATC delays](https://www.boldmethod.com/learn-to-fly/regulations/what-every-pilot-should-know-about-atc-delays/)
- JFK departure metering (Ground Management Program): [Stroiney et al., MIT, DASC 2013](https://www.mit.edu/~hamsa/pubs/StroineyLevyKhadilkarBalakrishnanDASC2013.pdf)
- "Penalty box," forum-level: [Airline Pilot Central — Penalty box](https://www.airlinepilotforums.com/technical/33438-penalty-box-print.html)
