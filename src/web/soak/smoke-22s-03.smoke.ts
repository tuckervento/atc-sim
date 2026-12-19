// The 22s' smoke run (runway-configs 3.2): KJFK landing 22L and 22R, departing 22R and 31L, one
// seed. Named .smoke.ts, not .soak.ts, so `npm run test:soak`
// (the 31s) doesn't run it: its long soak is `npm run soak-sweep -- --config` (runway-configs 4.1).
// It ended on a collision at T8 at 113 min until 4.1 (Q, 2026-12-19): 3A.23's kind, not fixed, but the timings
// have moved and this seed no longer meets it (investigations/3a20-kjfk-collisions.md).
import { it } from 'vitest';
import { soak, SOAK_LOAD } from './soak.ts';

it(`smoke, KJFK in the 22s at ${SOAK_LOAD} of the peak, seed 3: no sim fault`, () => soak(3, '22s'));
