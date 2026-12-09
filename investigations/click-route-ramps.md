# Click-routing to ramps (3A.12, playtest A notes #5, #9)

Q, 2026-12-09: "clicking routes can still be super temperamental and frustrating, often end up
deselecting the route, especially for returning to ramps". Q thought they were clicking near a
ramp area when the route was dropped. No recording of the clicks.

## FACTS (verified)

- **A miss deselects, and that drops the route.** `pick()` (`src/web/main.ts:221`): a plain click
  on no aircraft, with a primary on ground's frequency, looks for `nearestNode(index, world,
  SNAP_PX / view.scale)`. On `null` it runs `select(click(selection, null, false))` (`:229-231`),
  and `select()` drops the draft whenever the primary changes (`:182`, `setDraft(null)`).
  Documented as kept in 3A.2 (STATUS: "A click near no node deselects, as before").
- **Only taxiway nodes snap** (`nearestNode`, `src/web/game/route-draw.ts:26`): nodes that touch
  an open taxiway edge. Gates, stands, ramp lanes and the middle of an edge never do. The 15 m
  pull to an entrance (a7c9983) runs only after a node is found.
- **The radius is 12 screen px** (`main.ts:40`), so it depends on zoom: about 70–90 m at KJFK's
  fitted zoom, less zoomed in.
- **KJFK distances to the nearest snappable node:**
  - T8 gates: 73 m (32I) to 349 m (12). Of 39, 33 are beyond 91 m.
  - All KJFK gates: ≥73 m, median 185 m (Explore agent).
  - Midpoints of named taxiway edges: up to 191 m. B's edge on the way home to NC is 151 m.
- **A selected arrival's gates are drawn highlighted** (`draw.ts:140`), and its entrances as
  diamonds. The rings sit inside the ramp, so they're the natural target "returning to ramps".
- **Reproduced** (`route-draw.test.ts`, "finds nothing at two clicks…"): at 91 m, T8 gate 14's
  node and B's midpoint both give `null`, so in `pick` they deselect and drop the route.
- **Also deselecting:**
  - Option-click on nothing: the null check precedes the Option branch.
  - Shift-click on empty map.
  - A click on another ground aircraft's body. That includes arrivals waiting at an entrance,
    which stay ground's until ramp takes them.
  - Any aircraft or data block before the first leg exists (`pickable`, `main.ts:152`).

## THEORIES (for "near a ramp area")

1. **Clicking a highlighted gate or the ramp itself**, meaning "take it home". No node is within
   12 px, so the route is dropped. *Strongest:* it matches "returning to ramps" and "near a ramp
   area".
2. **Clicking along a taxiway between junctions** (B, A near T8). Mid-edge points are up to 151 m
   from a node there.
3. **Clicking an entrance where another arrival is waiting.** The entrance is usable (a7c9983),
   but the waiting aircraft's body is ground's and takes the click, which moves the selection and
   drops the route.
4. **Zoomed in near the ramp:** the radius shrinks with zoom (12 px is ~30 m at 0.4 px/m), so
   clicks that worked zoomed out now miss.
5. **A click that moves ≥4 px becomes a pan** (`CLICK_SLOP_PX`, `map-view.ts:18`). That loses the
   click, but doesn't deselect: inconsistent with the report, unlikely.
6. **Option-click on nothing** while marking a hold-short near the ramp deselects.

Not distinguishable without Q's clicks. 1–4 all come down to "a click that isn't a node throws
the route away". F1 below covers 1, 2, 4 and 6. Theory 3 is separate.

## Fix options (for Q)

- **F1:** while a route is being drawn, a miss keeps it. The log says "no taxiway there (Esc drops
  the route)". With no route, a miss still deselects.
- **F2:** for an arrival, a click on a highlighted gate (or in its ramp) routes to the entrance
  that reaches that gate.
- **F3:** snap to edges. A click near a taxiway edge takes the edge's nearer end.
- **F4:** Option-click on nothing does nothing.
- **(Theory 3)** While drawing, a click on another *waiting* arrival's body at an entrance doesn't
  take the selection.

## OUTCOME

Q picked **F1 only** (2026-12-09). Built in 3A.12. See STATUS.
