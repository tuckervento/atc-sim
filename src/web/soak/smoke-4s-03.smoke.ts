// The 4s' smoke run (3A.14, Q: a smoke run now, the full soak later): KJFK landing 4R and departing 4L
// and 31L, one seed. Named .smoke.ts, not .soak.ts, so `npm run test:soak`
// (the 31s) doesn't run it: its long soak is `npm run soak-sweep -- --config` (runway-configs 4.1).
import { it } from 'vitest';
import { soak, SOAK_LOAD } from './soak.ts';

it(`smoke, KJFK in the 4s at ${SOAK_LOAD} of the peak, seed 3: no sim fault`, () => soak(3, '4s'));
