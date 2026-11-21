import { configDefaults, defineConfig } from 'vitest/config';

// The soak (PLAN 1.14): `npm run test:soak`, kept out of `npm test` (vitest.config.ts includes
// only *.test.ts). One seed per file, so vitest runs them in parallel across its workers.
export default defineConfig({
  test: {
    include: ['src/**/*.soak.ts'],
    exclude: [...configDefaults.exclude, 'spikes/**'],
    environment: 'node',
    testTimeout: 900_000,
  },
});
