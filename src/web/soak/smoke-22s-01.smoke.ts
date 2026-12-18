// The 22s' smoke run (runway-configs 3.2): KJFK landing 22L and 22R, departing 22R and 31L, one
// seed. Named .smoke.ts, not .soak.ts, so the full soak doesn't run it (4.1 settles that).
import { it } from 'vitest';
import { soak, SOAK_LOAD } from './soak.ts';

it(`smoke, KJFK in the 22s at ${SOAK_LOAD} of the peak, seed 1: no sim fault`, () => soak(1, '22s'));
