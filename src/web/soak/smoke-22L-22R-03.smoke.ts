// 22L-22R's smoke run (runway-configs 3.1): KJFK landing 22L and departing 22R, one seed. Named
// .smoke.ts, not .soak.ts, so `npm run test:soak`
// (the 31s) doesn't run it: its long soak is `npm run soak-sweep -- --config` (runway-configs 4.1).
import { it } from 'vitest';
import { soak, SOAK_LOAD } from './soak.ts';

it(`smoke, KJFK in 22L-22R at ${SOAK_LOAD} of the peak, seed 3: no sim fault`, () => soak(3, '22L-22R'));
