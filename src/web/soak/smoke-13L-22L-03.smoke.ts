// 13L-22L's smoke run (runway-configs 3.4): KJFK landing 13L and 22L, departing 13R, one seed. Named
// .smoke.ts, not .soak.ts, so the full soak doesn't run it (4.1 settles that).
import { it } from 'vitest';
import { soak, SOAK_LOAD } from './soak.ts';

it(`smoke, KJFK in 13L-22L at ${SOAK_LOAD} of the peak, seed 3: no sim fault`, () => soak(3, '13L-22L'));
