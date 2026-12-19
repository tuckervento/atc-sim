# STATUS

_Last updated: 2026-12-18 (1.1)_

## Snapshot

1 of 21 tasks done: 1.1 (an arrival ramp has given a gate but not yet taken in waits on ramp, the system's, not the
player's). 3.2–3.4 and 4.1 wait for runway-configs 4.1. Next: 1.2.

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

## Next Up

- 1.2 — A gate hold is the player's only if it wouldn't exist without them
