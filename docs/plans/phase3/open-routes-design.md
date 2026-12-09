# Open routes: taxi to a clearance limit — design

Status: approved by Q 2026-12-09; planned as PLAN.md 3D.4. Approach chosen by Q: A (a limit is a destination
kind). Q's other decisions: a drawn route pulls back to its last junction; at a taxiway junction
with no hold line in the data, a hold-short stops a small fixed distance before the junction, not
at the previous node (runway hold-shorts and the data's own hold lines are unchanged).

## Why

Playtest feedback (Q, 2026-12-07): as ground, "I should be able to send a plane anywhere, even if
it's not directly to their ramp. It feels limiting that my route always needs to end in their
final terminal." Today every taxi clearance — typed, spoken or drawn — must name a destination
(runway, ramp, pad, penalty box, hardstand, hangar).

What Q wants it for, in Q's words: a mix of **staging out of the way** and **giving the route in
pieces as the picture develops** — e.g. an arrival off 31R with a long trip to T4: get it onto the
main ring road first, give the final path to the gate later.

Real ground phraseology already has this: "taxi via A, B, hold short of C" is a complete
clearance. The hold-short is the clearance limit; the pilot stops there and waits.

## Goals

- A taxi clearance may end at a **limit** instead of a destination: "taxi via A, B, hold short of
  C". The aircraft taxis the vias, stops where a "hold short of C" stops it today, reports, and
  waits for its next instruction.
- Works the same for arrivals and departures, and for typed, spoken and drawn routes (one command
  underneath).
- A limit can be a taxiway or a runway ("taxi via B, hold short of 4L").
- A drawn route no longer has to end on a destination: it ends at the last junction it reaches,
  pulled back (below).

## Non-goals

- Stopping mid-taxiway where there's no junction. Phraseology can't name it; the drawn route
  pulls back instead.
- A reminder call from an aircraft left at a limit. Q's rule: a hazard the player can see is the
  player's ([[player-owns-visible-hazards]]); a forgotten plane on the ring road is theirs.
- The bot/soak using limits. The bot keeps routing to destinations; limits are covered by tests.
- Any scoring for time spent at a limit. 3B.6 (delay accounting) decides how staged time counts;
  this design only has to make "at a limit" visible to it (status + wait reason, below).

## Anti-goals (a failure even if it works)

- The aircraft goes **further** than the player cleared it. Nothing past the limit is implied,
  planned or resolved.
- A drawn route is sent as something other than what's drawn on the map. say-route's rule stands:
  the sim's resolver must reproduce exactly the drawn edges, or it isn't sent.
- "No destination" leaking through the code as null/undefined. Every taxi still has a `to`.

## Approaches considered

- **A. A limit is a new destination kind (chosen).** `to: { kind: 'limit', target }`. Every taxi
  keeps a destination, so TypeScript's exhaustiveness checks find every consumer that switches on
  the kind; ramp/tower/still-holding logic, which only acts on `runway`/`ramp`, ignores it. Matches
  the phraseology (the hold-short *is* the clearance limit). Builds on the existing pad/penalty-box
  end state ("arrived, awaiting instructions").
- **B. `to` becomes optional.** Same behaviour, but ~15 sites read `to.kind` / `destination.kind`
  without a check (readback lines.ts:119, card.ts:42, answer.ts:278, voice schema/context, tower.ts,
  ramp.ts, still-holding.ts, waiting.ts, route.ts:1211). Each needs a hand-written null guard, and
  a missed one fails at run time rather than compile time. Rejected for churn and silent-failure
  risk.
- **C. Drawing only: send a full taxi to the aircraft's ramp with a hold-short where drawing
  stopped.** Rejected: clears the aircraft past where the player meant (anti-goal 1), "continue"
  would follow a route the game chose, and it can't be typed or spoken. The resolver also can't
  build it, since a partial path's vias don't lead to the ramp.

## The design

### Command model (src/sim/commands.ts)

- `Destination` gains `| { kind: 'limit'; target: HoldShortTarget }`.
- In an open taxi the limit is **not** also in `Taxi.holdShort`; `holdShort` keeps only the
  ordinary hold-shorts given with the clearance.
- `copyTaxi` (apply.ts:414) and corrections (apply.ts:249, understood.ts:89) carry the new kind
  through. A correction "neg to <destination>" can replace a limit with a destination, and the
  reverse ("neg hs C" on an open taxi) is the builder's call. Either way it must not silently
  keep the old kind.

### Resolving (src/sim/route.ts)

- Today the destination is the walk's only end condition (`resolveWayIn` :969, `tryWayIn` :707).
  A limit adds a second: on the **last via item**, walk until the first node J that touches the
  target, and **end the path at J**. The aircraft stops short of J by the hold-short stop distance
  (next section). Builder constraint: "taxi via A B hs C" (limit) and "taxi … via A B … hs C" (an
  ordinary hold-short on a longer route) must stop the aircraft at the **same point**. Share the
  rule; don't re-derive it.
- The route meets the target before its last via (e.g. "via A B hs C" where A already meets C):
  unable, "hold short of C: the route meets C on A, before B". (My call. Stopping early would
  leave "via B" never flown, and say-route's exactness rule would reject it anyway.)
- Runway limit: the walk ends at the first runway hold line for that runway that the last via
  reaches, facing the runway (the same hold line a runway hold-short uses today).
- The last via doesn't reach the target: unable, with a reason in the existing style ("hold short
  of C: taxiway B never meets taxiway C").
- A turn with no direction "turns toward its destination" (commands.ts:29). With a limit, toward
  the target. If both ways along the last via reach the target, that's ambiguous, as it would be
  for a destination, and needs a turn.
- `RoutePath.destination` / the `done` outcome carry the limit. `buildPath`'s runway-front branch
  (:1211) is runway-only and stays so.

### Where a taxiway hold-short stops: a fixed distance before the junction (Q, 2026-12-08)

- Today a taxiway hold-short (`buildPath`, route.ts:1222–1228; `stopsAhead`, stops.ts:93) stops
  the aircraft at the **graph node before** the junction. At KJFK that node is far from the
  junction: across 568 approaches into a named-taxiway junction, the last edge measures median 88 m,
  75th percentile 162 m, 90th 271 m, max 686 m, and 106 exceed 200 m. Q: "the node prior is too
  variable".
- New rule, matching how a hold line in the data works today (Q: "match how a natural hold short
  occurs"):
  - **The airport has a hold line before J** (`airport.holdShorts`, a non-runway line at the node
    before J facing it): stop on that line, **as today**. These are rare: 12 of 568 approaches at
    KJFK, 15 of 307 at KLGA, sitting 26–147 m before J (medians 58 m and 46 m).
  - **It doesn't** (about 98% of approaches): stop a **small fixed distance before J**, measured
    back along the track, as if the data had a hold line there. The builder states the constant in
    one place. Start around 50 m, in line with the data's own lines. Q tunes it by playing.
- If that point lies behind where the aircraft is when the clearance is given, it stops where it
  is, and never reverses.
- **Unchanged:** runway hold-shorts and every runway crossing (they stop on the data's runway hold
  lines: 82 at KJFK, 44 at KLGA), taxiway hold lines already in the data, a runway limit (it stops
  at its hold line), and destination ends.
- Only taxiway hold-shorts at junctions without a hold line change: from "the previous graph node"
  (median 88 m short, up to 686 m) to the fixed distance. The soak and every test that asserts such
  a stop position must be re-run and re-baselined deliberately, not just made to pass. Occupancy and
  reservations (reservations.ts, `occupiedSegments`) must handle an aircraft stopped mid-edge.
  Verify that rather than assume it.
- No dev switch: Q chose the fixed distance outright.

### At the limit (movement, events, radio)

- Reaching the end of an open taxi works like reaching a pad: status `arrived`, wait reason
  `instructions` (waiting.ts:78), card "awaiting instructions".
- The pilot reports on arrival: "Ground, DAL4, holding short of C" (or "… of 4L"). Reuse the
  `holding-short` wording (lines.ts:325–333) on the `arrived` event for a limit. The event log
  gets the matching line (event-log.ts, next to :169–182).
- **"Continue" at a limit is refused** by the pilot: "unable, no further clearance" (or the
  closest existing refusal pattern). "Continue" means "go on with what you have", and nothing lies
  beyond the limit. Ordinary hold-shorts along an open taxi still release with "continue", as
  today.
- From the limit, a new taxi resolves from where the aircraft is (`routeStartOf`), as from a pad.
  A runway limit followed by "cross 4L, taxi via …" crosses as today (a taxi keeps its crossings,
  apply.ts).
- Ramp, tower and still-holding ignore limits: they act only on `runway`/`ramp`
  (tower.ts:537,569; ramp.ts:990,1016,1301; still-holding.ts:41; waiting.ts:91).

### Typed syntax (src/sim/terse.ts, docs/terse-syntax.md)

- `taxi via <route> hs <target> { target }`, with no destination. In this form `hs` is required.
  The **last** target is the limit and any earlier ones are ordinary hold-shorts.
  (My call, so typed matches the spoken order: "…hold short of D, hold short of C"; the last one
  said is where it stops.)
- `taxi <destination> via …` is unchanged.
- The printer (`toTerse`, answer.ts:278–290) prints a limit back in the same form, so a sent
  drawn route round-trips through the console text.

### Spoken (src/voice/)

- Schema (schema.ts:56–65), answer check (answer.ts:122), prompt (prompt.ts:88,128) and context
  (context.ts:81) learn the limit kind. Pilot readback (lines.ts:119–128): "taxi via A, B, hold
  short of C".
- The voice regression set gains limit cases. Builder: the prompt's "exactly one destination"
  wording becomes "a destination, or a hold-short limit".
- Done means the cases are written and the offline checks pass. Live LLM runs cost money (tracked
  in spikes/voice-loop/results/live/spend-log.jsonl), so each needs Q's go-ahead and isn't a gate
  on finishing. (My call.)

### Drawn routes (src/sim/say-route.ts, src/web/game/route-draw.ts, main.ts)

- **Pull back to the last junction (Q, 2026-12-08).** If the drawn path ends at a destination, it's
  said as today. Otherwise, from the drawn end (inclusive) back toward the aircraft, find the last
  junction node J where a named taxiway or a runway can be said as the limit, i.e. where `sayRoute`
  with that limit resolves to exactly the drawn path up to J. The route is sent up to J. If J has
  several named taxiways, try each; any that resolves exactly will do. A drawn end exactly on a
  junction sends the whole drawn route.
- **The player sees the stop before sending.** The draft is kept as drawn, so further clicks extend
  it naturally. The map draws any part beyond J faded, with a hold-short mark at the stop point.
  (My call. The alternative, trimming the draft, would change what the next click extends from.)
- A junction counts only if a **named** taxiway or a runway meets it, other than the one the path
  arrives on. Unnamed connectors leading in are fine. (My call: a limit has to be said by name.)
  None on the path: not sent, "no named taxiway to hold short of on this route".
- The ramp-entrance snap pull (committed a7c9983) stays: it only biases toward destinations
  within 15 m.

### Cards and strips

- Card header (card.ts:42–55) shows "hold short C" for a limit.
- The strip's destination (destination.ts:23) keeps showing the aircraft's real goal (its ramp or
  runway), not the limit. The strip is the flight's plan; the card is the current clearance.
  (My call.)

## Constraints

- Every taxi keeps a `to`; no nullable destination anywhere.
- say-route's exactness rule is kept.
- Ordering: this touches route.ts, apply.ts, movement/events and voice. Another agent is mid-task
  on phase 3 sim work (traffic.ts, params.ts, main.ts and others uncommitted as of 2026-12-08).
  Schedule it after that task's commit; start from up-to-date main.

## Left to the builder

- Exact refusal wording for "continue" at a limit, and the event-log line text.
- How the faded tail and stop mark are drawn (style.ts conventions).
- Correction semantics between a limit and a destination (above), within "never silently keep the
  old kind".
- Test layout. At minimum: resolver (taxiway limit, runway limit, unable, ambiguous, and stopping
  at the same point as an ordinary hold-short), terse round-trip, voice regression cases,
  say-route pull-back (end mid-straight, end on a junction, multi-taxiway junction, no junction),
  the new stop distance (a long last edge stops near J, not at the previous node; a stop point
  behind the aircraft), and a session test that stages an arrival on the ring road and then routes
  it on to the ramp.
- The stop-distance constant's value, within "small" (see above).
