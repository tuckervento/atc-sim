# STATUS

_Last updated: 2026-12-16 (1.1)_

## Snapshot

1 of 16 tasks done. Next is 1.2: Q marks the audit's 67 numbered failures fix or accept.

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
  after 1.2, as PLAN.md says.

## Next Up

- 1.2 — Triage with Q, and lock the result
