import { configDefaults, defineConfig } from 'vitest/config';

// The soak (PLAN 1.14): `npm run test:soak`, kept out of `npm test` (vitest.config.ts includes
// only *.test.ts). One seed per file, so vitest runs them in parallel across its workers.
export default defineConfig({
  test: {
    // The soak's seeds, and the unit suite's slow tests with all their seeds (src/sim/test/deep.ts).
    include: ['src/**/*.soak.ts', 'src/sim/{ramp-safety,tower-capacity,tower-safety}.test.ts'],
    provide: { deep: true },
    exclude: [...configDefaults.exclude, 'spikes/**'],
    environment: 'node',
    testTimeout: 900_000,
    // Each seed's soak line is its record, zaps and all, passing or not. vitest 5 drops a passing
    // test's console output unless told otherwise (`silent` defaults to 'passed-only').
    silent: false,
  },
});
