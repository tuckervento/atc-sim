# Seed-987654321 jam: an arrival and a departure nose to nose in T5's DA stub

Reported (Q, 2026-11-17, from a manual run): JBU620 and JBU1756 "jammed at an entrance to T5". Is
it pathfinding that can't adjust, or the bodies not being able to pass? KJFK, the app's traffic,
`seed: 987654321`. JBU1756 never appears in the player's log. The session didn't end.

Working tree: HEAD 8fb03ea plus the uncommitted changes in git status at the start of the session.
Nothing in the repo was changed for this investigation.

## Answer

The bodies. JBU620 (arrival, ground's) and JBU1756 (departure, ramp's) are nose to nose on DA, a
single ramp-lane stub, both aimed at its end node. Neither can reverse, and each one's
reservation is refused for the other. The route did what it was told: Q named DA, and DA is a
**departures** entrance, which the router accepts for arrivals (Q, 2026-11-16: every entrance
accessible by all). The jam is permanent, but it isn't a gridlock by the rules' definition, so
the session runs on with nothing said.

## FACTS (verified)

F1. **Reproduced headless.** Scratch driver (not in the repo): `createSession(loadAirport(KJFK
base, overrides), { seed: 987654321, counters: scoreCounters() })`, speed 1, `advance(session,
1/40)` per step, each command `submit`ted once sim time reaches its logged second
(`request-crossing` as text). Commands, from Q's log (the `›` lines):

| sim time | command |
|---|---|
| 3:32 | `ETD9384 request-crossing`, `ETD9384 taxi 31l via l:a j z`, `ETD9384 cross 31l` |
| 4:14 | `ETD9384 request-crossing` |
| 4:26 | `ETD9384 cross 4l` |
| 4:49 | `SWR6625 taxi 31l via n l:a j z` |
| 5:02 | `JBU2243 request-crossing` |
| 5:08 | `JBU2243 taxi 31r via f l:y ya` |
| 5:30 | `JBU2243 cross 4l` |
| 5:31 | `ANA5002 taxi 31r via l:a f y ya`, `ANA5002 taxi 31r via a1 r:a f y ya`, `AAL7761 taxi 31r via t r:a f y ya` |
| 5:38 | `EIN1107 taxi ramp via n l:a a1, contact ramp` |
| 6:29 | `ETD9384 monitor tower`, `JBU2243 monitor tower` |
| 7:00 | `AFR3866 taxi ramp via b l:n, contact ramp` |
| 7:41 | `SWR6625 request-crossing` |
| 7:52 | `SWR6625 cross 4l` |
| 8:04 | `ANA5002 request-crossing` |
| 8:15 | `ANA5002 cross 4l` |
| 8:44 | `SWR6625 monitor tower` |
| 9:09 | `ANA5002 monitor tower` |
| 9:35 | `AAL7761 request-crossing` |
| 10:01 | `AAL7761 cross 4l` |
| 10:34 | `AAL7761 monitor tower` |
| 14:51 | `JBU620 taxi ramp via mb r:a f, contact ramp` (unable) |
| 15:17 | `JBU620 taxi ramp via mb r:a l:f, contact ramp` (unable) |
| 17:11 | `JBU620 taxi ramp via mb r:a da, contact ramp` |
| 17:47 | `JBU3379 taxi ramp via d, contact ramp` |
| 21:05 | `CCA6138 taxi 31l via l:a j z` |
| 22:56 | `CCA6138 request-crossing` |
| 23:10 | `CCA6138 cross 4l, monitor tower` |
| 23:36 | `EIN4515 taxi 31r via a1 r:a va r:b ya` |
| 25:54 | `JBU620 contact ramp` |

The log matched Q's line for line, up to one-second offsets (`EIN4515 holding short of 4L at YA`
at 26:55, Q's 26:56). Run to 32:00: session state still `running`.

F2. **DA is a departures entrance.** `KJFK.overrides.json` line 147: `{"id": "rhDA", "name": "DA",
"node": "n45368785", "use": "departures", "terminals": ["T5"]}`. T5's others: A4 arrivals, D
departures, F both. The router prefers non-departure entrances and falls back to any serving
the terminal (`route.ts`, `resolveRoute`, the comment citing Q 2026-11-16). Q's route named DA,
so it resolved to DA.

F3. **Timeline.**

| sim time | JBU620 (A320) | JBU1756 (A320) |
|---|---|---|
| 17:11 | cleared `taxi ramp via mb r:a da, contact ramp` | — |
| 21:23 | taxiing on A | appears parked at a T5 gate |
| 21:58 | | starts pushing back |
| 23:29 | stops at DA (`at the T5 ramp entrance DA`), status `arrived`; ramp assigns gate g1011115467 (phase `called`, since tick 14092) | still pushing (ends about 23:20) |
| 23:49 | | taxi-out starts (phase `taxi-out`, since tick 14297), toward DA |
| 24:10 | | `blockedBy JBU620`, braking |
| 24:30 → 32:00 | `arrived`, ground's, v 0, s 3581.9, `blockedBy null` | `stopped-for-traffic`, v 0, s 178.9, `blockedBy JBU620` |
| 25:54 | `contact ramp`: no change (already handed to ramp, `advisories.handoff` facility ramp) | |

JBU1756 started pushing 4m47s after JBU620 was cleared to DA, and 1m31s before JBU620 got there.

F4. **Where they are at 25:00.**
- JBU620: nose on the DA node n45368785, the end of its clearance; its track's last edge is DA
  (`w5786814-n45368785-n45368787`, taxiway, from A/DA at s 3525.8 to the node at 3581.9). So its
  37.6 m body lies along the 56 m DA stub, back toward A.
- JBU1756: on T5 ramp lanes; its taxi-out ends at the same node n45368785 (s 216.8), the last
  edge DA's ramp-lane stub `w5786814-n12535504195-n45368785` (from 216.5). Its nose stopped at
  178.9, 37.9 m short of the end.

F5. **Each one's reservation is refused for the other.**
- JBU1756's movement holds segments 23 to 26 of 27 and is refused the next: `waitingFor
  JBU620`. Its traffic stop is `{"at": 178.93, "behind": "JBU620"}`.
- JBU620's taxi-in: rebuilt as `startTaxiIn` builds it (its trail up to DA, then `arrivalWay` to
  g1011115467: 13 nodes, 440.3 m, nose at 56.1, `atLeast` 37.6), its gate hold dropped, and
  `admit` called: it returns **`JBU1756`**. (Done with a scratch copy of ramp.ts that only
  exports `arrivalWay` and `taxiLookahead`, run on the live sim; `startTaxiIn` itself discards
  the blocker.)

F6. **No way out.** Aircraft don't reverse and there are no tugs (rules.ts header). JBU620 can
only go forward, into the ramp, which needs the admission F5 refuses. Once JBU1756 is admitted,
its movement can't change its path (reservations.ts, "Not handled"). The reservations' header
says the one thing that can hold up a reserved movement is "the player's aircraft in the way,
which the player can move". Here the player can't move it.

F7. **Not a gridlock to the rules.** Gridlock (rules.ts line 30) is a cycle of aircraft each
stopped up against the next. JBU620 is `arrived` with `blockedBy null` (waiting for the ramp, not
for traffic), so there's no cycle. The session was still `running` at 32:00, with no log line.

## THEORIES

T1. **Verified (F2–F5): an inbound the ramp can't see.** While JBU620 is ground's, the
reservations count it only as a body where it is now, never as one cleared to DA. So the ramp
admitted JBU1756's push and taxi-out toward DA with JBU620 already cleared there. When JBU620
arrived, each one blocked the other.

T2. **The player's job.** Q chose DA, a departures entrance. A real ground controller would
check with ramp before sending an arrival in by the outbound side. Against: nothing told Q DA was
departures-only, or that a departure was coming out (JBU1756 isn't in the log), and once they met
nothing could undo it (F6). The router accepts arrivals at any entrance by Q's own decision.

T3. **The departure's exit choice.** `departurePlansFor` sends departures out the
departure-marked exits first, so JBU1756's plan going out by DA is by design. Unverified: whether
a plan out through D or F exists for its gate, and whether re-planning at taxi-out start would
have avoided DA.

T4. **Not specific to DA.** Unverified: any entrance used both ways, or an arrival sent in at a
departures one, can do this. The "No gate free" note in ramp.ts's header already describes an
arrival at a two-way handoff blocking departures, but there the player can move it. Here, in a
stub with its nose at the end, it can't. KJFK has single-lane stubs at other entrances, not
counted.

T5. **The admission rule may make it worse.** JBU620 is taken in only when it's granted its
whole body's length at once (PRD §4.3). That rule isn't the cause here, though: JBU1756 holds the
lane ahead whatever JBU620 asks for.

T6. **"contact ramp" gives no feedback.** Q's 25:54 `contact ramp` did nothing visible. The
handoff was already recorded, and the ramp says nothing while an arrival waits for an admission
(the `ramp-waiting` event is only for "no gate"). Q couldn't tell from the log why JBU620 sat
there.

## Candidate fixes (not implemented; for Q)

1. **The ramp knows about inbounds.** Don't admit a departure's taxi-out (or push) whose way
   ends at, or crosses, an entrance that a ground aircraft is cleared to with a ramp handoff.
   That's the closest to T1. Questions: which clearances count (only those with the handoff, or
   any ending at the entrance); whether it should be a reservation (a ground "record" for the
   cleared inbound) or a `yieldTo`-style admission check; starvation if the inbound never comes.
2. **The router refuses or warns** for an arrival routed into a departures-only entrance.
   Partly reverses Q's 2026-11-16 decision.
3. **Gridlock sees it.** An arrival waiting at an entrance counts as `blockedBy` whoever refuses
   its admission, so a jam like this forms a cycle and ends the session with a named cause after
   GRIDLOCK_S, instead of stalling silently. Worth doing with either 1 or 2. It needs
   `startTaxiIn` to keep `admit`'s blocker, which it discards now.

Test first: a failing test with an arrival cleared to a single-stub entrance while a departure is
about to taxi out by it (TEST airport if it has one, else KJFK T5/DA). Then the session check.

## Open for Q

1. Which fix, or which mix (1+3, 2+3)?
2. Should arrivals waiting at an entrance get a log line (T6), saying what they wait for?
3. Worth a KJFK sweep for this shape (an arrival and a departure at the same entrance) before or
   after the fix (T4)?
