import { it } from 'vitest';
import { soak, SOAK_LOAD } from './soak.ts';

it(`soak, KJFK at ${SOAK_LOAD} of the peak, seed 8: no sim fault`, () => soak(8));
