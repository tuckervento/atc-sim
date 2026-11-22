import { it } from 'vitest';
import { soak, SOAK_LOAD, SOAK_MINUTES } from './soak.ts';

it(`soak, KJFK at ${SOAK_LOAD} of the peak for ${SOAK_MINUTES} min, seed 9: no sim fault`, () => soak(9));
