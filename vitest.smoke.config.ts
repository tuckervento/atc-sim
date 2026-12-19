import { configDefaults, defineConfig } from 'vitest/config';

// The check after every task (PLAN, "Checks for each task"; 3B.7): the soak's seeds 1-3, two hours each: long enough for the airport to fill.
export default defineConfig({
  test: {
    // The 31s and the 4s at seeds 1-3, and seed 1 of each of the other six configurations (Q, runway-configs 4.1). And the
    // scoring path's long run, an hour whatever `soakMinutes` says (review-fixes 3.1).
    include: [
      'src/web/soak/scoring-path.soak.ts',
      'src/web/soak/soak-0[123].soak.ts',
      'src/web/soak/smoke-4s-0[123].smoke.ts',
      'src/web/soak/smoke-{22L-22R,22s,13s,13L-22L,4s-4L,4s-31L}-01.smoke.ts',
    ],
    provide: { deep: false, soakMinutes: 120 },
    exclude: [...configDefaults.exclude, 'spikes/**'],
    environment: 'node',
    testTimeout: 900_000,
    silent: false,
  },
});
