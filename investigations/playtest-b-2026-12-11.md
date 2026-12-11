# Playtest B (3B.8) — 2026-12-11

Build: HEAD 640fdd3 (3B.1–3B.7). KJFK, seed 13, busy, ground stops on (Hard mode).
`http://localhost:5173/?airport=KJFK&seed=13&level=busy&groundstops=on`

Seed 13's first new release time and first ground stop are both due at about 15 min.

## Notes (Q's words, in order)

| # | Time | Note | Bears on | Route (PLAN / BACKLOG / none) |
|---|------|------|----------|-------------------------------|
| 1 | early | "i feel like i shoould be able to use JA/JB as holding spots, and then takeoff from 31L - but apparently only J can be used as the leadup?  is the Zulu pad really usable?" | 3B.3 / data (31L's line, Zulu) | PLAN 3B.10 |
| 2 | during a stop | "does the ground stop only affect some aircraft?" (the notice doesn't make it clear) | 3B.5 / UI | PLAN 3A.15 |
| 3 | | "can i cancel tug requests?" | 3A.8 / UI | PLAN 3A.17 |
| 4 | | "sometimes when i'm click-routing, it gets stuck at a holdshort just short of the runway, then when the aircraft gets there and i tell them to switch to tower they just wait.  i then vocally direct them to taxi to the runway via the taxiway they are on, and contact tower, and they immediately are handed off.  i feel like the hold short at that distance should recognize what's happening" | 3D.4 / 3A.12 (drawn routes that end at a limit) | PLAN 3B.9 |
| 5 | | "i can't get an aircraft back after giving it to tower, even if it's held for some reason, so now my line is all backed up" | 3B.3 | none (FIN7809, #6) |
| 6 | ~19:46 wall | "i can'nt figure out what is happening with fin 7809" | 3B.2, 3B.3, #4 | PLAN 3B.9, 3B.10, 3B.11 |
| 7 | | "the zulu rerouting is very finicky." | 3B.3 / data (Zulu) | BACKLOG (click-routing to Zulu) |
| 8 | | "i'm starting to feel like the 'contact ramp' and 'contact tower' is just an annoyance, and it should happen automatically when things are in the right place.  or maybe that's another toggleable setting for realism.." | handoffs (PRD §4.2) / setup | PLAN 3B.9 |
| 9 | | "the 'missed its window and got a new one' is kind of brutal, and can end up holding up a big line when the aircraft was next in line.  maybe that's good but it hurts right now" | 3B.2 (RELEASE_RETIME_S 600; held at the front) | PLAN 3B.11 |

### The end report (Q's paste)

```
Session over at 1:26:10 — You ended it.
Played 1:22:23
Departures 31 (22.6/h, peak 15 min 44.0/h); arrivals at gate 37 (26.9/h, 40.0/h); total 68 (49.5/h, 76.0/h)
Unauthorized crossings 7; gridlocks 1; tows 7
Missed release windows 4 (yours: 4)
ATC delay 242 min (waiting for you 128, stuck in line 37, gate holds 21)
```
- Voice log: 208 commands; 40 were `cross` (mostly `cross 4L`). Tower's own lines aren't in the log, so
  it can't say which 7 had no approval.

## Verdicts

| Task | Verdict |
|------|---------|
| 3A.5 End of session and the report (not seen in playtest A) | "reads well"; wants who caused each count, and the delay broken down, perhaps expandable (#12). |
| 3B.1 Release times on some check-ins | No notes raised beyond 3B.2's. |
| 3B.2 Tower launches only inside the window | A miss at the front "is kind of brutal": the new time holds the line behind it (#9). |
| 3B.3 Out of the departure line | Hard in practice: JA/JB not usable to hold, Zulu "very finicky" (#1, #7); #5 likely FIN7809 held at the front (#6). |
| 3B.4 Ramp metering | "the gate holds were hard to anticipate, but yeah i had some backed up sections". |
| 3B.5 The traffic manager: new release times, ground stops | "felt like a lot, right on the edge of manageable"; the hard part was new times for planes already in line (#13). Who a stop hits wasn't clear (#2). |
| 3B.6 Delay accounting, and magenta | Magenta: "definitely noticed it". Delay: no objection; gate holds "yeah" (backed up). |
| 3B.7 The soak at full peak (T4's ramp) | "looking good" (with 3A.12, 3A.13). |

Carried: 3A.12 (click-routing to ramps), 3A.13 (31R's exits): "those are looking good". 3D.4: no notes raised.

Also: unauthorized crossings, 7: "didn't even notice them, they may have been me jumping the gun before the request was actually granted". Tows and the gridlock: none the game's fault; "a lot were because i didn't realize the aircraft was waiting at the ramp for me to hand it off and then another plane would approach the same exit".
| 10 | after | "the UI is starting to get cluttered. we probably want a help screen to put the command information into, as well as the bottom left pane information" | UI (3A.6) | PLAN 3A.15 |
| 11 | after | "it's very hard to read the log with all the aircraft bars, we need a better organization" | UI (3A.7) | PLAN 3A.15 |
| 12 | after (on the report) | "maybe it could say which aircraft were responsible for the unauth, tows, gridlock, missed release, etc. even a breakdown of the ATC delays. that would get cluttered though, so maybe expandable sections?" | 3A.5, 3B.6 | PLAN 3A.16 |
| 13 | after (on staging) | "the main difficulty was new delays in the takeoff line and how to manage those. maybe i need to get better at staging my line before they have turnoffs, having everyone hold short of the last turn?" | 3B.3, 3B.5, #1 | PLAN 3B.10 |

### Read-only findings
- **#1, JA/JB:** both are in the map, with hold lines on 31L (about 100 and 200 m up the runway from Z's),
  but `line31L`'s one front is Z's hold, so tower takes no one there: "taxiway JA doesn't lead to
  runway 31L's departure line". Q's own answer to KJFK-questions Q1 set Z as the line.
- **#1, Zulu:** it can come back: `taxi 31L via Z`, crossing 31L (tried: off the ground 2 min 50 s
  later). **My 3B.3 note that there's no way back was wrong:** that's the bot's route finder.
  Two faults: it ends at the front hold facing the line, head-on to anyone in it; and it turns 180°
  on the spot to line up (a sim bug: `lineUp` builds its track back the way it came).

- **#4:** confirmed in the voice log (`session-2026-12-11T18-00-53.767Z.jsonl`). A route drawn to the
  end of Z went out as `AIC2941 taxi via G Z hs 13R` (18:09:55; again EIN5537, 18:25:28): a taxi that
  stops short of the runway, not one to 31L. Tower only takes a departure whose taxi is to its
  runway, so `contact tower` was accepted and did nothing, with no word why. It also says 13R, the
  end not in use. (`EIN5537 taxi via J JA hs 13R`, 18:07:57, is #1's JA, the same silence.)
- **#6, FIN7809, from the voice log:** checked in with a release time of 15:01. Drawn
  `taxi via NB L:A J Y H Z hs 13R` (#4's form), `contact tower` (did nothing), then
  `taxi 31l via z`: tower took it at 31L's front. `taxi 4R via Z, hs 4R` was refused, with
  "still with tower: it can't follow the taxi" for the hold-short, though the cause was 4R (no
  departures there). Most likely held at the front for its release window (or a new one after a
  miss); the log doesn't show which. #5 is probably this one.

**Routing: OK'd by Q as proposed, 2026-12-11.**
Then, at Q's word: the ground-stop notice and gate holds into 3A.15, unauthorized crossings into 3B.9, the report and cancelling a tug as 3A.16 and 3A.17. Only click-routing to Zulu stays in BACKLOG.

### After playtest B (Q, playing on)
- seed 12345: "a miserable T8 experience - there are so many gates, but none of these wide bodies can fit. how should we fix this? some backup is fine, that's part of the game, but i have a line of 5 aircraft just sitting waiting for a gate"
