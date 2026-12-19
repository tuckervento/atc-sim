import { configDefaults, defineConfig } from 'vitest/config';

// The check after every task (PLAN, "Checks for each task"; 3B.7): the soak's seeds 1-3, two hours each: long enough for the airport to fill.
export default defineConfig({
  test: {
    // And the 4s' seeds 1-3 (3A.14), not yet in the full soak, and those of the configuration being
    // built (runway-configs: 4s-31L, 3.6), until 4.1 settles the routine set. And the scoring path's
    // long run, an hour whatever `soakMinutes` says (review-fixes 3.1).
    include: ['src/web/soak/scoring-path.soak.ts', 'src/web/soak/soak-0[123].soak.ts', 'src/web/soak/smoke-4s-0[123].smoke.ts', 'src/web/soak/smoke-4s-31L-0[123].smoke.ts'],
    provide: { deep: false, soakMinutes: 120 },
    exclude: [...configDefaults.exclude, 'spikes/**'],
    environment: 'node',
    testTimeout: 900_000,
    silent: false,
  },
});
