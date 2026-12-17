# STATUS

_Last updated: 2026-12-16 (1.2)_

## Snapshot

2 of 18 tasks done. All 67 junction failures have Q's verdict, and a test holds them. Next is 1.3, the first
of four fixes.

## Completed

- [x] 1.1 — Audit every junction and trip — done 2026-12-16 — verified:
  - **The tool:** `npm run audit-routes` exits 0 in about 12 s with 0 unclassified; two runs gave identical
    output. 1,196 turns: 853 work plainly, 1 needs a side, 14 go the long way round, 17 ask which way, 45
    are refused, 266 aren't real turns. Both configurations' trips are covered (1,340).
  - **The list:** 67 numbered failures (62 turns, 5 trip groups), each with its command and answer, in
    `investigations/junction-audit.md` and on `dist/maps/KJFK-audit.html`.
  - **The three known cases** are tests in `src/sim/test/route-audit.test.ts` (7 tests): W/C6 refused;
    `via B Z` refused naming F; B to G at B/G refused coming down B.
  - **Against the sim:** 7 failures across every turn class, sent through `applyCommand`, got the answer
    the audit gives.
  - **The sheet,** in headless Chrome: 67 badges and 67 entries match the printed table, clicking one
    selects and zooms, and no console errors. `render-airport` came out byte-identical after its page code
    moved to `tools/airport-import/sheet.ts`, before the marks layer was added; the plain sheet still opens
    with no marks.
  - typecheck exit 0; `npm test` **1445 of 1445**; smoke **6 of 6** (took off: 31s 72, 52, 60; 4s 52, 50, 56).
  - **Not run:** the long soak; no sim code or airport data changed.

- [x] 1.2 — Triage with Q, and lock the result — done 2026-12-16 — verified:
  - **Q's verdicts:** 47 to fix, 20 accepted, in `src/sim/test/kjfk-route-verdicts.ts` (77 turn keys; the 114
    failing trips by place). By cause, with what each fix was tried on, in `investigations/junction-audit.md`.
  - **The lock** (`route-audit.test.ts`, 9 tests): fails on a failure with no verdict, one that fails another
    way, or an entry that works now. Deleting #14's entry from the real file made `npm test`'s check fail and
    name it; the file was then restored, byte-identical.
  - `npm run audit-routes` exits 0 and shows a verdict on all 67, also on the map sheet (headless Chrome: 67
    entries match the table, no console errors).
  - **Zulu, flown for Q's question** ("can 31L take off from Z?"): an A320 and a B77W, in the 31s and the 4s,
    from NA to the pad, then `taxi 31L via Z`: each took off on 31L from the pad's side.
  - typecheck exit 0; `npm test` **1447 of 1447**; smoke **6 of 6**, takeoffs as at 1.1.
  - **Not run:** the long soak; no sim code or airport data changed.

## In Progress

## Blocked

## Deviations & Decisions

- **PLAN.md's junction figures are wrong** (1.1, 2026-12-16). The scratch probe behind them (1,196 turns, 81
  with no wording) never applied its angle limit, so it counted hairpins, and it started every turn at the
  junction, which hides failures like B to G. Use `investigations/junction-audit.md` instead.
- **A sixth class, "asks which way, and no side settles it"** (1.1; in the plan Q approved): 17 turns fit
  none of PLAN.md's five.
- **A turn is real up to a 120° bend** (1.1; in the plan Q approved), tower's own limit for a turn off a
  runway.
- **Taxiways joined by a third** (158 pairs, like B–Z by F) are listed, not numbered (1.1; in the plan Q
  approved): Q settled that rule in P.6.
- **Trips are numbered by where they start, or the line they can't reach** (1.1), not one by one: 114
  failing trips are 5 items.
- **PLAN.md 1.3 and 1.4 may need splitting** (1.1): the failures have at least five separate causes. Decide
  after 1.2, as PLAN.md says. → Split in 1.2.
- **1.3 and 1.4 rewritten, 1.5 and 1.6 added** (1.2, in the plan Q approved), one per cause; 4.1 now waits for
  all four.
- **HB, C5 and C6 get their links named, not a looser limit** (1.2, Q: "can we just *also* call it hb?"). Then
  plain `via A B` at HB is refused, and it's `A HB B`. Q accepted that; keeping both would need the map
  format to change.
- **Look-ahead: a narrower rule, or back to Q** (1.2). 100 m clears the 11 but breaks trips to T1's NA.
- **Quebec: the way through is `Q Q1 Q2` or `Q Q2 Q1`** (1.2, Q: enough). It uses the nearest stand lane; with
  a plane parked there, no other can be picked.
- **Accepted trips hold for every configuration** (1.2): matched by place, so `line31L-Z` and the C5, U2311 and
  U3 exits need no new verdict in Phase 3.

## Next Up

- 1.3 — A sharp turn after a fork
