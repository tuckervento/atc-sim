// The 4s' smoke run (3A.14, Q: a smoke run now, the full soak later): KJFK landing 4R and departing 4L
// and 31L, one seed. Named .smoke.ts, not .soak.ts, so the full soak doesn't run it yet.
import { it } from 'vitest';
import { soak, SOAK_LOAD } from './soak.ts';

it(`smoke, KJFK in the 4s at ${SOAK_LOAD} of the peak, seed 3: no sim fault`, () => soak(3, '4s'));
