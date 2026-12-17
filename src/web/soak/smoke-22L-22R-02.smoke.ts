// 22L-22R's smoke run (runway-configs 3.1): KJFK landing 22L and departing 22R, one seed. Named
// .smoke.ts, not .soak.ts, so the full soak doesn't run it (4.1 settles that).
import { it } from 'vitest';
import { soak, SOAK_LOAD } from './soak.ts';

it(`smoke, KJFK in 22L-22R at ${SOAK_LOAD} of the peak, seed 2: no sim fault`, () => soak(2, '22L-22R'));
