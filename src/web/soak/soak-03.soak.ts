import { it } from 'vitest';
import { soak, SOAK_MINUTES } from './soak.ts';

it(`soak, KJFK at the peak for ${SOAK_MINUTES} min, seed 3: nothing lost or stuck, no collision or gridlock`, () => soak(3));
