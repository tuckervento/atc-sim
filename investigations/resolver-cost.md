# What the resolver's second look costs (review-fixes 5.1)

2026-12-19, at 66c72f5. `resolveVia` (`src/sim/route.ts`) searches for a route twice: looking 60 m past a first junction
(`LOOK_AHEAD_M`), then 200 m (`LOOK_AHEAD_FAR_M`). The far look's result is used only where the near look is refused or goes 3 times too
far, but it's searched every time unless the near look is ambiguous (review item 43).

**Outcome: the code stays as it is (Q, 2026-12-19).** It costs about 0.1 ms a resolve.

## Facts

Timed in Node on Q's laptop, nothing else heavy running. Two runs agreed to within about 0.5 ms at the worst.

| | Cases | Median | 99th percentile | Worst | PLAN's threshold |
|---|---|---|---|---|---|
| One resolve | 4,308 | 0.19 ms | 0.68 ms | 1.8 ms | 2 ms at the median |
| One click-route, drawn whole | 4,308 | 1.4 ms | 10.4 ms | 17.2 ms | 16 ms |
| One click-route, drawn part way | 3,222 | 0.3 ms | 3.3 ms | 6.0 ms | 16 ms |

- **The cases** are every trip `auditTrips` finds a route for, in all eight configurations. The part-way ones are a quarter, half and three
  quarters of every fourth trip: what `sayRoute` is given after a click that isn't the last.
- **Resolver calls for one click-route** (every fourth trip): median 6, at most 12. Drawn part way: median 4, at most 25, as it's
  pulled back to a place it can hold short of.
- **The far look's share:** 53% of the search time over the trips, 52% over the click-routes.
- **When the game pays it:** `sayRoute` runs once per click and once on send (`main.ts`, `draftShape` and `sendText`), not per frame.
- **Over 16 ms: 7 of the 4,308,** from 16.5 to 17.2 ms. All are in the 31s, and they're two routes:
  - to T8's S, `P L:N L:B R:NB L:A R:SA R:S`, from exits MD (A320, B77W) and PA (A320)
  - to T5's D, `C6 L:C R:W L:B R:A4 L:A R:D`, from exits U1787 and W (A320, B77W)

## Why not skip it

PLAN's rule was to skip the far look where the near path is already under 3 times a lower bound on any route. **That can change
an answer.** `clearlyShorter` drops the stretch both paths end with before it compares them. Say the near path is 1,000 m, the far one
930 m, and they share the last 900 m. It compares 100 m with 30 m and the far path wins, though 1,000 m is nowhere near 3 times 930 m.

No such case turned up at KJFK. Over the trips, the far path never beat a near one. Over the 31s' audited turns it did 8 times, and
each time the near path was at least 3 times the shortest way. Nothing rules it out for other data or other phrases.

**Not measured:** a safe rule. It would need the shortest way to each possible end on every resolve, which probably costs much of the
0.1 ms it would save.

## What would reopen this

- Resolving a drawn route on every mouse move, or every frame, instead of on a click.
- An airport with much larger taxiway loops than KJFK's, or players reporting that clicks lag.
- Hold-short marks weren't timed. Each one adds at least one resolver call.

## How to measure it again

Time `resolveRoute` on each `auditTrips` trip's `command` from its `start` (`taxiOf`), and `sayRoute` on its `edges`, taking the median
of 3 to 5 runs each. For the shares and counts, add counters around the two `search` calls in a copy of `src/`, outside the repo.
