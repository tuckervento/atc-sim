// 4s-31L's smoke run (runway-configs 3.6): KJFK landing 4R and 4L, departing 4L and 31L, one seed. Named
// .smoke.ts, not .soak.ts, so the full soak doesn't run it (4.1 settles that).
import { it } from 'vitest';
import { soak, SOAK_LOAD } from './soak.ts';

it(`smoke, KJFK in 4s-31L at ${SOAK_LOAD} of the peak, seed 1: no sim fault`, () => soak(1, '4s-31L'));
