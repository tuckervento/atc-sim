import { it } from 'vitest';
import { soak, SOAK_LOAD } from './soak.ts';

it(`soak, KJFK at ${SOAK_LOAD} of the peak, seed 9: no sim fault`, () => soak(9));
