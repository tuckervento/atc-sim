// The 22s' smoke run (runway-configs 3.2): KJFK landing 22L and 22R, departing 22R and 31L, one
// seed. Named .smoke.ts, not .soak.ts, so the full soak doesn't run it (4.1 settles that).
// Known to end on a collision at T8 at 113 min (Q, 3.2): QTR1822 turns from A onto SA behind CPA2309
// swinging into the ramp at S, Phase 3's 3A.23 (investigations/3a20-kjfk-collisions.md). When that's
// fixed, this seed runs clean and this test fails: drop the known fault then.
import { it } from 'vitest';
import { soak, SOAK_LOAD } from './soak.ts';

it(`smoke, KJFK in the 22s at ${SOAK_LOAD} of the peak, seed 3: only its known collision (3A.23)`, () => soak(3, '22s', ['session ended at tick 68128', 'ran 113.5 of 120 min']));
