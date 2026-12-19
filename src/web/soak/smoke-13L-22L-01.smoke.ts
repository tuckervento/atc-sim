// 13L-22L's smoke run (runway-configs 3.4): KJFK landing 13L and 22L, departing 13R, one seed. Named
// .smoke.ts, not .soak.ts, so `npm run test:soak`
// (the 31s) doesn't run it: its long soak is `npm run soak-sweep -- --config` (runway-configs 4.1).
import { it } from 'vitest';
import { soak, SOAK_LOAD } from './soak.ts';

it(`smoke, KJFK in 13L-22L at ${SOAK_LOAD} of the peak, seed 1: no sim fault`, () => soak(1, '13L-22L'));
