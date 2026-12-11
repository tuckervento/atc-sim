// How many seeds a slow test runs: a few in the unit suite, so it stays quick (Q, 2026-12-11), and
// all of them in the soak (vitest.soak.config.ts, which sets `deep`).

import { inject } from 'vitest';

declare module 'vitest' {
  interface ProvidedContext {
    deep: boolean;
  }
}

/** Seeds 1 to `all` in the soak, or 1 to `few` in the unit suite. */
export function seeds(all: number, few: number): number[] {
  return Array.from({ length: inject('deep') ? all : few }, (_, i) => i + 1);
}
