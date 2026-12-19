import { configDefaults, defineConfig } from 'vitest/config';

// The soak (PLAN 1.14): `npm run test:soak`, kept out of `npm test` (vitest.config.ts includes
// only *.test.ts). One seed per file, so vitest runs them in parallel across its workers.
export default defineConfig({
  test: {
    // The soak's seeds, the scoring path's long run, and the unit suite's slow tests with all their seeds (src/sim/test/deep.ts).
    include: ['src/**/*.soak.ts', 'src/sim/{ramp-safety,tower-capacity,tower-safety}.test.ts'],
    provide: { deep: true, soakMinutes: 180 },
    exclude: [...configDefaults.exclude, 'spikes/**'],
    environment: 'node',
    // Only against a hang: at the peak a busy machine can take over 15 min a seed (3B.7).
    testTimeout: 1_800_000,
    // Each seed's soak line is its record, zaps and all, passing or not. vitest 5 drops a passing
    // test's console output unless told otherwise (`silent` defaults to 'passed-only').
    silent: false,
  },
});
