// The 13s' smoke run (runway-configs 3.3): KJFK landing 13L, departing 13R, one seed. Named
// .smoke.ts, not .soak.ts, so the full soak doesn't run it (4.1 settles that).
import { it } from 'vitest';
import { soak, SOAK_LOAD } from './soak.ts';

it(`smoke, KJFK in the 13s at ${SOAK_LOAD} of the peak, seed 3: no sim fault`, () => soak(3, '13s'));
