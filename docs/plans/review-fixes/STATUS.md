# STATUS

_Last updated: 2026-12-19 (5.1)_

## Snapshot

15 of 21 tasks done. Phase 1: 1.1 (an arrival ramp has given a gate but not yet taken in waits on ramp, the system's, not the
player's), 1.2 (each gate hold has its own cause: the player's only if it wouldn't exist without the departures
waiting on them), 1.3 (a strip whose aircraft needs the player is highlighted, says what it needs, and times it), 1.4
(the status bar shows the speed run when it falls behind the speed picked, "8× (5.2×)", and a hidden tab pauses the game
and the radio until the player resumes), 1.5 (a missed window is judged by tower's own estimate of the roll, where
that's later than the fixed guess), 1.6 (a frame measured at peak; the strips no longer take 30 ms twice a second, and
a paused game doesn't redraw) and 1.7 (closed, not built: the map draws in half the time that would have called for it).
Phase 2, the voice loop: 2.1 (a spoken taxi with no destination or hold-short gets the pilot asking for one, not "say
again"), 2.2 (the interpreter gets one real request when voice connects, so the player's first transmission isn't the slow
first one; the saving isn't measured yet), 2.3 (a pilot's call is fetched when it's next to air, so one dropped before then
costs nothing), 2.4 (the browser gives up on a transcript, an interpreter answer or a line's audio that doesn't come, so a
stalled request no longer holds the frequency), 2.5 (a page whose prompt or hints aren't the hosted server's turns voice off
and says to reload, instead of "say again" to every transmission) and 2.6 (a silent key press gets "station calling Ground, say
again" without asking the interpreter, about a second sooner). Phases 1 and 2 are finished. Phase 3: 3.1 (the scoring path's
30-minute bounds are checked on an hour's run, which fails if it judges no handoffs). Phase 5: 5.1 (the resolver's second search costs about 0.1 ms, so it stays). 3.2–3.4 and 4.1 wait
for runway-configs 4.1. Next: 5.2.

## Completed

- [x] 1.1 — A wait on ramp isn't a wait on the player — done 2026-12-18 — verified:
  - **The new reason:** `{ kind: 'taxi-in', gate }` (`waiting.ts`) for a ground arrival whose ramp record is `called`;
    `ownCharge` gives it to the system; the card reads "handed to ramp, gate <gate>: waiting for ramp to take it in".
  - **New test** in `waiting.test.ts` (KJFK, two A320s to T4 via KG, the second `called` behind the first's taxi-in), seen
    failing first: `waitingOf` was `{ kind: 'instructions', sinceTick: 287 }`. Now `taxi-in` with its gate g1009800799,
    `chargeOf` the system's, and `needsPlayer` without it. A new row in `card.test.ts`'s per-kind table.
  - typecheck exit 0; `npm test` **1534 of 1534**; no existing test's expectation changed.
  - Smoke **9 of 9**, collisions 0, gridlocks 0; takeoffs as runway-configs 3.7 seed for seed: 31s 69, 61, 61; 4s 55,
    55, 56; 4s-31L 54, 55, 57.
  - **Not run:** the long soak (nothing moves differently).
- [x] 1.2 — A gate hold is the player's only if it wouldn't exist without them — done 2026-12-18 — verified:
  - **The rule** (`metering.ts`): `waitingOnPlayer` lists the departures out that have waited `PLAYER_WAIT_S` on the
    player (`backupCause`'s old test, as a list); `playersHolds(capacity, out, onPlayer, held)` is how many held
    departures, oldest first, would have had room without them. Those holds are `player`, the rest `traffic`.
    `ramp.metering` is `player` while any hold is. Release order is untouched. Header and doc comment rewritten.
  - **New tests** in `metering.test.ts`: `playersHolds` at capacity 10 with the acceptance's (a) 10/0/2 → 0,
    (b) 10/2/3 → 2, (c) 10/1/3 → 1, plus 12 out → 0, 9 out → 2, capped at held. And through ramp's real path on TEST
    (capacity 5): 2 waiting 35 s, 3 fresh, DAL1–3 held → `player`, `player`, `traffic`, one `metering` event
    (`player`); WAIT1 cleared to taxi → DAL2's record closed and a `traffic` one opened, DAL1's and DAL3's kept
    (4 records), no `metering` event. Seen failing first on the old code: DAL3 was `player`.
  - **Changed test:** "the player's while one waits on them…" now checks `waitingOnPlayer` lists `['DAL1']` / `[]`
    (was `backupCause` `'player'` / `'traffic'`), retitled to match.
  - typecheck exit 0; `npm test` **1536 of 1536** (1534 + 2).
  - Smoke **9 of 9**, collisions 0, gridlocks 0; takeoffs as 1.1 seed for seed: 31s 69, 61, 61; 4s 55, 55, 56;
    4s-31L 54, 55, 57. ATC delay now: 31s 106, 155, 80 min; 4s 62, 73, 104; 4s-31L 7, 46, 18 (1.1's weren't
    recorded, so no before-figure).
  - **Not run:** the long soak (nothing moves differently).

- [x] 1.3 — Strips mark and time who needs the player — done 2026-12-19 — verified:
  - **The query:** `needsOf` (`delay.ts`) gives each aircraft that needs the player, its reason and since when;
    `needsPlayer` (the Auto speed's) is its callsigns, so the two can't disagree. `Strip.need` is its words and tick.
    Strip order is untouched.
  - **New state:** `waitingOf`'s crossing can be `approved` (with `approvedTick`). It read `not-requested` before, as
    approving drops the request, so the card told the player to ask tower again; it now says to say "cross".
  - **New tests, 10**, each seen failing, or shown to by breaking the code: `waiting.test.ts` 1, `delay.test.ts` 3,
    `card.test.ts` 1 row, `strips.test.ts` 5 (a taxi since its call; a handoff; a crossing through asked, approved and
    told; nothing at a taxiway hold-short; order).
  - **Changed test:** `strips.test.ts`'s whole-strip `toEqual` gains `need: { text: 'needs a taxi', sinceTick: 1 }`.
  - typecheck exit 0; `npm test` **1546 of 1546** (1536 + 10).
  - Smoke **9 of 9**, collisions 0, gridlocks 0; takeoffs and ATC delay as 1.2 seed for seed: 31s 69, 61, 61 (106, 155,
    80 min); 4s 55, 55, 56 (62, 73, 104); 4s-31L 54, 55, 57 (7, 46, 18). 5 zaps, none new: 4s seed 2's ANA1427 and
    JBU8567 (crossings 4), and 31s seed 3's AFR7503, TAP5555 and ITY4258, whose whole line is the same on 1.2's commit.
  - By eye, KJFK peak, seed 1, in Chrome: new calls highlighted and counting; a click on a lit strip selects it, with
    both cues; in 6 s of running clocks the bay wasn't redrawn and its scroll held; a taxi given while paused cleared its
    strip at once. One real click was made, not a run of them. The handoff and crossing words were seen in tests only.
  - **Not run:** the long soak (nothing moves differently).

- [x] 1.4 — The speed shown is the speed run, and a hidden tab pauses — done 2026-12-19 — verified:
  - **The speed:** `advanceClock` returns the ticks it `dropped`; `Session.pace` (clock.ts `notePace`, `achievedRate`) keeps
    the last second's; `speedText` (status-bar.ts) shows "8× (5.2×)" while more than a tenth under, with the Auto cue when
    both apply. `MAX_TICKS_PER_FRAME`'s comment corrected; the cap is unchanged.
  - **The pause:** `visibilitychange` to hidden pauses the session and the radio (main.ts `setPaused`, P's own path); it stays
    paused until the player resumes. Also for a page loaded hidden. Nothing once the session is over.
  - **New tests, 8**, each seen failing first: `clock.test.ts` 4, `session.test.ts` 1 (ten 500 ms frames at 8×: 80 ticks,
    1.6×), `status-bar.test.ts` 3. No existing test's expectation changed.
  - typecheck exit 0; `npm test` **1554 of 1554** (1546 + 8). Smoke **9 of 9**, collisions 0, gridlocks 0; takeoffs as 1.3
    seed for seed: 31s 69, 61, 61; 4s 55, 55, 56; 4s-31L 54, 55, 57.
  - By eye, KJFK peak, seed 1, in Chrome: 8× kept up (120 s of game time in 15 s, no cue), even with the CPU throttled 20×
    (43 ms a frame, the worst 134). So the slow stretch was forced, each frame blocked 250 ms: "8× (3.2×)" against 3.1×
    measured, gone 1.3 s after, and the bar didn't jump.
  - The hidden tab was checked with a **faked** `document.hidden`: the test browser reports every tab as visible. PAUSED,
    with the time and the radio log still for 20 s and on return; P resumed; already paused stayed paused.
  - **Not checked, for Q:** a real tab switch, and by voice, that a line on the air cuts off and replays on resume.
  - **Not run:** the long soak (nothing in `src/sim/` changed).

- [x] 1.5 — A missed window is judged by tower's own estimate — done 2026-12-19 — verified:
  - **The rule:** `missIsPlayers` (`delay.ts`) takes `rollStart`, tower's estimate from `lineUp`, or null where it has none
    (a window that closed with no line-up), and judges by the later of it and the old guess (way there + `FRONT_S`).
    `retimeRelease` and `mayLaunchLate` pass it on. `TAXI_AVERAGE_MPS`'s comment corrected (20 kt, 10.3 m/s).
  - **New tests, 3**, in `delay.test.ts`: through tower on TEST, a roll 30 s past the close for spacing, the miss called
    over 60 s before it: 20 s of player delay isn't the player's (seen failing first: `yours: true`), 90 s is (shown to
    fail by breaking the code); and an estimate one tick past the close with 1 s of player delay isn't (shown to fail
    with the estimate alone). No existing test's expectation changed; one direct call gained a `null`.
  - typecheck exit 0; `npm test` **1557 of 1557** (1554 + 3).
  - Smoke **9 of 9**, collisions 0, gridlocks 0; takeoffs as 1.4 and ATC delay as 1.3, seed for seed: 31s 69, 61, 61
    (106, 155, 80 min); 4s 55, 55, 56 (62, 73, 104); 4s-31L 54, 55, 57 (7, 46, 18). The same 5 zaps. Missed windows
    (the bot's): 31s 3 (3), 8 (6), 11 (1); 4s 2 (1), 2 (2), 6 (4); 4s-31L 3 (0), 2 (2), 3 (0). The 31s and 4s counts are
    as measured before the change.
  - **Not run:** the long soak (nothing moves differently in `strict`, which it plays).

- [x] 1.6 — A frame at peak, measured, and nothing recomputed between ticks — done 2026-12-19 — verified:
  - **Measured** (`investigations/frame-times.md`; `frame-times.vite.mjs` beside it repeats it): KJFK 31s at peak, seed 1,
    60 s from the same tick, before and after, at 1× and 8×. `drawMap` is 1.1 ms at the median. The flight strips took
    29 ms twice a second, 373 at worst at 8×.
  - **Strips** (Q, 2026-12-19: fix it in 1.6): they ask the sim's `gateOpenFor` (was `noGateFor`; stops at the first gate)
    instead of listing every gate. Worst frame, old and new in the same state: 1× 69.1 → 11.4 ms, 8× 488.7 → 84.9.
  - **Nothing redone** (`frame.ts` `frameWork`, `Session.changes`): the exits, segments, paths and status bar only when the
    sim or the selection changed; no redraw when nothing did. Paused 5 s: `drawMap` 149 times → 0. A one-tick frame takes
    one snapshot.
  - **New tests, 10:** `session.test.ts` 2, `frame.test.ts` 6, `ramp.test.ts` 2, each seen failing first, or shown to by
    breaking the code (the first-frame one only against an unwritten function). No existing test's expectation changed.
  - typecheck exit 0; `npm test` **1567 of 1567** (1557 + 10).
  - Smoke **9 of 9**, collisions 0, gridlocks 0; takeoffs and ATC delay as 1.5 seed for seed: 31s 69, 61, 61 (106, 155,
    80 min); 4s 55, 55, 56 (62, 73, 104); 4s-31L 54, 55, 57 (7, 46, 18). 5 zaps, as before. Run before `draw.ts`'s
    two-line move, which smoke doesn't load.
  - By eye, KJFK peak, seed 1, in Chrome: while paused, a selection, a taxi's path ahead, a crossing request in the TWR
    text, zoom, Fit and a resize each showed at once; 8× ran its full 400 ticks in 5 s; End stopped the drawing.
  - **Not checked:** panning while paused; a redraw after the browser loses the canvas; frame times with an arrival
    selected, or of the new code at 60 frames a second (the laptop's battery had the page at 30).
  - **Not run:** the long soak (`gateOpenFor` answers as `noGateFor` did; nothing moves differently).

- [x] 1.7 — The airport drawn once per view — closed 2026-12-19, not built: 1.6's figures don't call for it
  - PLAN does it only if `drawMap` is over 6 ms at the median at peak. Measured (`investigations/frame-times.md`; KJFK
    31s, seed 1): 1.1 ms at 1× and 1.0 at 8× at 60 frames a second (the code before 1.6); 2.9 and 1.8 at 30, on a low
    battery (the code after), and 3.0 at most. The map code hasn't changed since 1.6's commit.
  - **What the figure doesn't cover:** other laptops, configurations and seeds, and a map bigger than 1200 × 667 px at 2×
    density. A full-screen map on a large display has more to fill. Reopen this if the map feels slow there.
  - **Not run:** typecheck, `npm test`, smoke or the long soak (no code changed).

- [x] 2.1 — The pilot says what's missing from a taxi with no limit — done 2026-12-19 — verified:
  - **The rule:** `parseTerse`'s error has a `kind`, `no-taxi-limit`, for a taxi whose route ends with no destination and no
    `hs` anywhere after it; `readTerse` carries it as `missing: 'taxi-limit'` (`NotUnderstood`, answer.ts); the addressed
    pilot says `missingLimitLine` (lines.ts), three wordings: "That route needs a destination or a hold short, Delta four."
    Both logs: "not understood: the taxi has no destination or hold-short" (`notUnderstoodText`, radio-log.ts).
  - **New tests, 5**, each seen failing first, or shown to by breaking the code (the radio log's): `terse.test.ts`,
    `answer.test.ts`, `lines.test.ts`, `transmit.test.ts` (key-up to the line on the air through a fake server, the sim's
    hash unchanged) and `radio-log.test.ts`. No existing test's expectation changed.
  - The 5 failures in the 2026-12-11 voice log, each answer rebuilt from its transcript (the model's text isn't logged): all 5
    give the logged error word for word, and now `taxi-limit`.
  - typecheck exit 0; `npm test` **1572 of 1572** (1567 + 5). Smoke **9 of 9**, collisions 0, gridlocks 0; takeoffs as 1.6 seed
    for seed: 31s 69, 61, 61; 4s 55, 55, 56; 4s-31L 54, 55, 57. The same 5 zaps.
  - **Not checked, for Q:** how the line sounds, in the next voice session (no paid run was made).
  - **Not run:** the long soak (nothing moves differently).

- [x] 2.2 — The first transmission finds the prompt already cached — done 2026-12-19 — verified:
  - **The request:** `Transmitter.prime` (transmit.ts), called once by `attach` (voice-setup.ts): an `interpret` with the session's
    prompt, no flights and an empty transcript, its answer dropped. A failure is one line in the event log. No server,
    protocol or prompt change. About $0.0004 each time voice connects.
  - **Measured first, from the logs there were** (`investigations/first-transmission.md`; 418 requests, 18 sessions): the first
    request of a session takes 1334 ms at the median with the prompt not cached and 1256 with it cached, against 900 to 1020
    for later ones. So it's mostly being the first request in a while, not the cache; this request covers both. Expected:
    about 0.3 s off the first transmission.
  - **New tests, 3**, each seen failing first, or shown to by breaking the code: `transmit.test.ts` 2 (one request, before any
    key press; a real command in its answer does nothing, and the next transmission is still row 1; a failure),
    `server.test.ts` 1 (the hosted limits answer KJFK's). No existing test's expectation changed.
  - typecheck exit 0; `npm test` **1575 of 1575** (1572 + 3). Smoke **9 of 9**, collisions 0, gridlocks 0; takeoffs as 2.1 and
    ATC delay as 1.6, seed for seed: 31s 69, 61, 61 (106, 155, 80 min); 4s 55, 55, 56 (62, 73, 104); 4s-31L 54, 55, 57 (7, 46,
    18). 5 zaps, as before.
  - In Chrome, KJFK, seed 1, against the real voice server with fake providers and the real hosted limits (no spend): one
    `interpret` as voice connected, transcript empty, no flights; nothing from it in the event log or on the air.
  - **Not checked, for Q:** the saving. After the next voice sessions, compare the first transmission's interpreter time with the
    note's table; the note says how.
  - **Not run:** the long soak (nothing in `src/sim/` changed).

- [x] 2.3 — A pilot's call is fetched when it is next to air — done 2026-12-19 — verified:
  - **The rule** (`radio.ts`): `say` queues a call unloaded; it loads at the head of the calls once nothing is playing, the mic is up,
    no reply is due and the game isn't paused, which is when its hold starts. A readback still loads as it's answered.
    `dropQueued` releases only what was loaded. No server, protocol or prompt change.
  - **Expected saving, estimated from the saved voice logs** (10 sessions, about 1,900 speak requests; their timings replayed under each
    rule): speech characters paid for and never aired go from 14.2% to 4.1%.
  - **Start times are unchanged:** the old and new `radio.ts` driven by the same 5,000 random sequences of calls, drops, keys,
    replies and pauses (555,582 starts, ends and cuts): no difference, and no clip loaded twice, or played or released unloaded.
  - **New tests, 3**, each seen failing first, or against the old `radio.ts`: `radio.test.ts` 2 (three calls, one load at a time; a
    loaded call dropped in its hold), `voice.test.ts` 1 (a typed command to a flight whose call waits: no request for that call).
  - **Changed tests, 2**, both in `radio.test.ts` and retitled: "loads every line the moment it is queued" now has the waiting call load
    when the readback ends (was 0); "drops a speaker's queued calls (P.16)" now has the dropped calls never loaded or released
    (were released at 0).
  - typecheck exit 0; `npm test` **1578 of 1578** (1575 + 3). Smoke **9 of 9**, collisions 0, gridlocks 0; takeoffs as 2.2 seed
    for seed: 31s 69, 61, 61; 4s 55, 55, 56; 4s-31L 54, 55, 57. The same 5 zaps.
  - **Not checked, for Q:** the real saving, and that calls sound the same. From the next voice session's log: the `chars` of its `speak`
    requests, less the text of its `line` rows (each clip once, `replayed` ones left out), over the same `chars`.
  - **Not run:** the long soak (nothing in `src/sim/` changed); a browser or paid voice run.

- [x] 2.4 — The browser gives up on a request that doesn't answer — done 2026-12-19 — verified:
  - **The deadlines:** a transcript 6 s after the release and an `interpret` 16 s after it's sent (`voice-client.ts`); a fetched line
    5 s without audio, from its request or its last chunk (`AUDIO_TIMEOUT_MS`, radio-audio.ts). The first two get "Station calling
    Ground, say again"; the line is skipped and logged. What comes after a deadline is ignored.
  - **A throw while applying** (`apply`, transmit.ts): its slot closes with no reply, the event log says "Voice: applying the
    transmission failed: …", its session-log row has the error, and the transmissions behind it are applied.
  - **Measured first, from the saved voice logs** (412 transmissions, 2,133 lines, no failures): at worst 0.63 s for a transcript,
    3.5 s for the interpreter, 3.8 s for a line's first audio.
  - **New tests, 7**, each seen failing first, or shown to by breaking the code: `voice-client.test.ts` 2, `transmit.test.ts` 3 (two
    with the real client on a silent socket, one throw), `radio-audio.test.ts` 2. No existing test's expectation changed.
  - typecheck exit 0; `npm test` **1585 of 1585** (1578 + 7). Smoke **9 of 9**, collisions 0, gridlocks 0; takeoffs as 2.3 seed for
    seed: 31s 69, 61, 61; 4s 55, 55, 56; 4s-31L 54, 55, 57. The same 5 zaps.
  - In Chrome, KJFK, seed 1, against the real voice server with fake providers (no spend): with the interpreter stalled, "say again"
    aired 16.0 s after the release; with the voice stalled, the readback was skipped 5.0 s after its request, the next pilot's call
    aired and the next transmission was read back. Both reasons were in the event log.
  - **Not checked:** a connection that is itself dead (in tests only), a stalled transcript in Chrome, or a paid voice run.
  - **Not run:** the long soak (nothing in `src/sim/` changed).

- [x] 2.5 — Page and server know when they disagree — done 2026-12-19 — verified:
  - **The hash:** `requestsHash` (`src/voice/requests.ts`, new) of an airport's prompt and hint list, built by both sides. The hosted
    server's `hello` carries one for each airport it allows; a local server's carries null. `PROTOCOL_VERSION` is 2.
  - **The page** (`connectVoice`) compares its own before it sends anything but the password. If it differs, or the server doesn't list the
    airport: "Voice off: this page and the voice server are from different versions of the game. Reload the page." The password is kept.
  - **New tests, 6**, each seen failing first, or shown to by breaking the code: `airports.test.ts` 2 (a renamed taxiway changes its
    airport's hash alone; the same hash in every runway configuration), `server.test.ts` 1, `voice-client.test.ts` 2,
    `voice-setup.test.ts` 1. No existing test's expectation changed.
  - typecheck exit 0; `npm test` **1591 of 1591** (1585 + 6). Smoke **9 of 9**, collisions 0, gridlocks 0; takeoffs as 2.4 seed for
    seed: 31s 69, 61, 61; 4s 55, 55, 56; 4s-31L 54, 55, 57. The same 5 zaps.
  - In Chrome, KJFK, seed 1, production builds against public-mode servers with fake providers and the real hosted limits (no spend):
    with the same data voice came on, the priming request was answered and a call aired; with the server's KE renamed, the message
    above, no request at the server, and a typed hold read back in the radio log.
  - **Not checked:** the live page and server (nothing is pushed), or a paid voice run.
  - **Not run:** the long soak (nothing in `src/sim/` changed).

- [x] 2.6 — An empty transcript doesn't reach the interpreter — done 2026-12-19 — verified:
  - **The rule** (`keyUp`, transmit.ts): a transcript that is empty after trimming is settled at once as not understood, no flight named,
    with the reason "the transcript is empty", no interpreter times and no error. The rest is the path it took before, so "Station calling
    Ground, say again" airs in its turn. 2.2's priming request doesn't go this way, and its test still passes.
  - **Measured first, from the saved voice logs** (412 transmissions): 15 were empty, and the interpreter took 0.60 to 1.34 s on each, 0.88 at
    the median. All 12 since P.10 got "Station calling Ground, say again", so for those the answer is the same.
  - **New test, 2 cases** (empty, only spaces), in `transmit.test.ts`, seen failing first (one `interpret` was sent): none is sent, the line
    airs as the mic's gap ends, no "the transmission failed", and the row has the empty `heard`. No existing test's expectation changed.
  - typecheck exit 0; `npm test` **1593 of 1593** (1591 + 2). Smoke **9 of 9**, collisions 0, gridlocks 0; takeoffs as 2.5 seed for
    seed: 31s 69, 61, 61; 4s 55, 55, 56; 4s-31L 54, 55, 57.
  - **Not run:** the long soak (nothing in `src/sim/` changed); a browser or paid voice run.

- [x] 3.1 — Scoring-path checks that can fail — done 2026-12-19 — verified:
  - **The long run** (`src/web/soak/scoring-path.soak.ts`, new): KJFK's 31s at peak, seed 1, 60 min, nothing zapped. It judges **18**
    handoffs to tower and **17** to ramp, none late; slowest 12.1 min to takeoff and 9.6 to the gate, against bounds of 30. Judging none
    fails it. The 30-minute run in `scoring-path.test.ts` judged 0 of each.
  - **Seen failing, two temporary edits, both undone:** one handoff left unscored fails it as late (JBU2577); the run cut to 30 minutes
    fails it on 0 judged.
  - **The rule** (`judgeHandoffs`, run.ts) is the old `late()`, also returning what it judged. New test in `run.test.ts`, seen failing first:
    scored at the bound, a tick over, never scored, a tick too recent, the other facility.
  - **Existing expectations changed, as the approved plan named:** the 30-minute KJFK case loses its two `late` checks, which judged
    nothing, and its title no longer claims the bounds. Its other checks stand.
  - typecheck exit 0; `npm test` **1594 of 1594** (1593 + 1), 73 s. Smoke **10 of 10** (9 + 1), collisions 0, gridlocks 0; takeoffs as
    2.6 seed for seed: 31s 69, 61, 61; 4s 55, 55, 56; 4s-31L 54, 55, 57. Smoke took 461 s with the new run and 451 s without (one run each).
  - **Not run:** the full soak (nothing in `src/sim/` changed). The new file was run by name under its config.

- [x] 5.1 — The resolver's second search, measured — done 2026-12-19 — verified:
  - **Measured** (`investigations/resolver-cost.md`) on the audit's 4,308 routed trips, all eight configurations: a resolve takes 0.19 ms
    at the median, against a threshold of 2. A click-route takes 1.4 ms at the median and makes 6 resolver calls; 7 of the 4,308 are over
    the 16 ms threshold, the worst 17.2. The second search is about half of the resolver's time.
  - **No code changed** (Q). Three comments in `route.ts` now say both searches run and only the second's result is limited: the one PLAN
    names, the one on `LOOK_AHEAD_FAR_M` and a line in the header. The diff has no other lines.
  - typecheck exit 0; `npm test` **1594 of 1594**.
  - **Not run** (in the plan Q approved): smoke, the soak and `audit-routes`, as only comments changed.

## In Progress

## Blocked

- 3.2, 3.3, 3.4, 4.1 — wait until runway-configs 4.1 (the full soak of all eight configurations,
  `docs/plans/runway-configs/STATUS.md`) is done, so that plan's seed-for-seed comparisons stay valid
  (Q, 2026-12-17, in PLAN.md's decisions). Raised 2026-12-18; runway-configs 4.1 is its Next Up, not started.

## Deviations & Decisions

- **1.1's test is on KJFK, not TEST** (2026-12-18; the fallback in the plan Q approved). On TEST T2 a second arrival via TC
  is taken in at once, so it is never left `called`; the KJFK recipe is `remove-aircraft.test.ts`'s.
- **A line behind a `taxi-in` arrival is still the player's `line`** (1.1; in the plan Q approved): `behind()` in
  `delay.ts` treats it as it treated `instructions`, and as it treats `gate` (PRD §4.8). So metering's cause and the
  soak are unchanged. Making it the system's would be a separate call for Q.
- **1.2's capacity-10 cases are arithmetic; the records are tested at capacity 5** (2026-12-18; in the plan Q
  approved). TEST departs from one end, so its capacity is 5. The acceptance's (a)–(c) are exact on `playersHolds`;
  the one-record-split claim is tested through ramp on TEST with 5 out and 3 held, rather than a KJFK scene of 10.
- **1.3 adds `needsOf` beside `needsPlayer`** (2026-12-18; in the plan Q approved), where PLAN says to extend
  `needsPlayer`: one query, and its existing tests stand.
- **The strip's clock runs from when the aircraft began to need the player** (1.3; in the plan Q approved): its stop, or
  later, when its release window let it go or tower approved its crossing. An arrival whose gate came free while it waited
  counts from its stop: the sim doesn't keep when a gate came free.
- **An answer given between ticks counts at once, for strips and the Auto speed only** (1.3). A status is the last tick's,
  so a taxi or handoff given while paused still read as waiting until resumed, and a handoff said early read as "needs a
  taxi" for the tick it stopped. Fixed in `needsOf`, not `waitingOf`, which metering reads mid-tick. So the selected card
  still says "awaiting instructions" or "awaiting handoff" until the game resumes, as it did before. Not scheduled.
- **1.4 works the achieved rate out from ticks dropped, not ticks run** (2026-12-19; in the plan Q approved): at 1× a second
  holds 9 to 11 ticks by where its frames fall, which would read as running slow. One decimal, as "2× (2×)" would hide 1.7.
- **The speed cue's room in the status bar is always kept** (1.4; in the plan Q approved): 9 characters, 13em with Auto on.
  It took none with Auto off before.
- **1.5 keeps the fixed guess as a floor under tower's estimate** (2026-12-19; in the plan Q approved), where PLAN says to
  judge by the estimate alone. Measured first, KJFK at peak, 31s and 4s, seeds 1–3, 120 min: 32 misses, 12 called from the
  estimate. Alone, it is harsher on the player than the guess in 11 of the 12: while tower holds one for arrivals the
  estimate creeps, so the miss is called as it passes the close and reads a tick late (4 of the 12), and 31s seed 2's
  AAL5160 (1 s of player delay) would have become the player's. Only 4s seed 3's ICE4258 showed the bug (0.1 s late by
  the guess, 29.5 s by the estimate). With the floor none of the 32 verdicts changes.
- **1.5's case (a) waits on spacing, where PLAN says an arrival** (in the plan Q approved): the old code erred only for a
  roll over 60 s away, and the two arrival-caused misses measured were about 51 s away.
- **1.5 can change who `?misses=late` launches** (a dev switch; not tested): a miss that now reads as tower's can go in the
  grace, where it was re-timed before.
- **1.6 goes by ticks and commands, where PLAN says the tick** (2026-12-19; in the plan Q approved): a command given while
  paused changes the path ahead and the TWR text with no tick.
- **1.6 fixed the strips' cost, which PLAN doesn't name** (Q, 2026-12-19, asked mid-task). The three queries PLAN does name
  took 0.05 ms a frame between them.
- **`drawMap` sets its line style first** (1.6; a supporting edit the plan missed): the redraw after a resize drew
  buildings' corners in the canvas's default style until the next one, which while paused no longer comes.
- **After a collision the map goes on redrawing** (1.6; in the plan Q approved), as the sim runs on (review item 21).
- **Chrome also calls a window wholly covered by another one hidden** (1.4; in the plan Q approved), so that pauses too.
- **2.1: the player gives the whole taxi again** (2026-12-19; in the plan Q approved). "Hold short of Charlie" alone isn't joined
  to the route before it: it's a hold-short on the clearance the aircraft has, or unable with none. So each wording names
  the route. Joining them would be a new feature. Not scheduled.
- **2.1: a hold-short after a stray comma still gets "say again"** (in the plan Q approved): `taxi via A B, hs C` has a limit,
  misplaced, so asking for one would be wrong.
- **PRD §6.1 doesn't have 2.1's answer** (2026-12-19): it says a pilot who can't work out an instruction says "say again"
  (`[Proposal]`). Bringing the PRD up to date is a non-goal here (review item 46).
- **2.1 corrected a row of `docs/terse-syntax.md`'s error table** (in the plan Q approved): `DAL4 taxi via A` still had its
  message from before open taxis (3D.4).
- **2.2 stays in scope though its premise was only partly right** (2026-12-19; in the plan Q approved, with the figures): PLAN puts
  the slow first transmission down to the cold prompt cache, which looks to be about 80 ms of it.
- **PLAN's [Unverified] on the cache is answered** (2.2): the prompt is still cached after a 24-minute gap and gone after 57.
- **Quiet spells over 4 minutes are slow too, and stay so** (2.2): 14 of the 400 later requests, about 1.4 s, 13 of them with the
  prompt cached. PLAN leaves out priming again after one. Not scheduled.
- **2.2's hosted-limits test is in `server.test.ts`** (in the plan Q approved): PLAN names `connection.test.ts`, which doesn't exist.
  2.5's acceptance names it too.
- **`npm run voice-report` counts the priming request** (2.2; in the plan Q approved): one more in the interpreter line's count and
  in the spend than there are transmissions.
- **2.3: a drop loads the next call at once** (2026-12-19; in the plan Q approved; PLAN doesn't mention the case): without it, the call
  behind a dropped one loaded only as its hold ended.
- **2.3: a call can be heard about 0.2 s later than before** (in the plan Q approved), when it reaches the head with its hold already
  over, such as behind a slow transmission that got no answer: it's then loaded and played together.
- **2.3 leaves about 4% still paid for and not aired** (in the plan Q approved): calls dropped during their own hold. Loading 1.5 to 2.5 s
  before airing would leave 2.1 to 2.5%, for a second timer and less room for a slow voice. Not scheduled.
- **Clip numbers in a voice log no longer count requests** (2.3): a call dropped before it loads uses a number and has no `speak` request.
- **2.4: a line's audio gets 5 s, not just over the server's 15** (Q, 2026-12-19, asked while planning): at 16 s a stalled voice would
  have held the frequency as long as before.
- **2.4's audio deadline also covers a line that stalls partway** (2026-12-19; in the plan Q approved), where PLAN names the first
  audio: a connection that dies mid-line held the frequency too.
- **2.4's 6 s for a transcript can end before the server's own wait** (in the plan Q approved): the server also waits up to 10 s from
  key-down for its speech-to-text connection to open. The slowest logged took 2.2 s.
- **2.4: a pilot stays silent after a fault in applying** (in the plan Q approved): the command may have taken effect, so "say again"
  could be wrong. The sim's own log lines for that command are lost with it.
- **2.4: on a dead connection the player reads the failure but hears nothing** (in the plan Q approved): "say again" needs the voice
  server too. Typed commands still work, and their readbacks are skipped in turn.
- **2.5: a reload may not help for a short while after a push** (2026-12-19; in the plan Q approved): CI deploys the server before Pages,
  so until Pages is published a reload gets the same old page.
- **2.5's version raise turns voice off for a page loaded before it's pushed**, on its next connection, even if its prompts match (in the
  plan Q approved; PLAN asks for the raise). It gets the older "speaks protocol" message, which also says to reload.
- **2.5: TEST on the hosted page says to reload, which won't help** (in the plan Q approved): the server leaves TEST out on purpose. It got
  "say again" every time before.
- **2.5 covers prompts and hint lists only** (as PLAN scopes it): a page and server that differ in the text length limits still find out by a
  refused request.
- **2.5's tests named for `connection.test.ts` are in `server.test.ts`** (in the plan Q approved; see 2.2).
- **2.6 rules out one answer an empty transcript used to get** (2026-12-19; in the plan Q approved): 3 of the 15 logged, all before P.10,
  were read as `? say-again`, and the last caller repeated its call. The prompt since P.10 hasn't done that.
- **3.1's long run is in smoke as well as the soak** (2026-12-19; in the plan Q approved), where PLAN says the soak config: there alone
  it would run only for tasks that change how aircraft behave.
- **3.1's long run can fail on the bot's play** (in the plan Q approved): nothing is zapped, so a later change that gets the bot stuck in
  that hour fails it with no sim fault. The 30-minute run is as strict. Seeds 1–5 all ran the hour clean.
- **3.1 checks one seed, in the 31s only.** Of seeds 1–5, none had a late handoff; the slowest takeoff was seed 5's, 28.0 min after its
  handoff, near the bound of 30.
- **5.1 took its 16 ms threshold as met with 7 click-routes of 4,308 over it** (2026-12-19; in the plan Q approved): PLAN doesn't say
  whether one is enough. They're two long routes in the 31s, over by about 1 ms, once per click.
- **5.1: PLAN's rule for skipping the second search isn't safe** (in the plan Q approved): the two paths are compared without the stretch
  they share at the end, so one that's "short enough" overall can still lose. No such case turned up at KJFK. Don't add the rule as PLAN has it.

## Next Up

- 5.2 — README and BACKLOG say where things stand: `README.md`'s plan link points at a new index, `docs/plans/README.md`, with one line per
  plan folder; `BACKLOG.md`'s picked-up entries move, whole, under a "Picked up" heading at the end. Docs only: checked by a read-through
  and the word count, not the test suite. `BACKLOG.md` already has uncommitted changes that aren't this plan's; settle those with Q first.
  Depends on nothing. 5.3 is also unblocked; 3.2–3.4 and 4.1 are still blocked.
