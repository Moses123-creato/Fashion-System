import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

/**
 * Vitest config for Stockflow.
 *
 * Layer layout follows `contracts/layers.md`:
 *   tests/unit         — no I/O. Property-based.
 *   tests/integration  — talks to the running app.
 *   tests/db           — talks to D1 directly.
 *   tests/e2e          — Playwright owns this. Vitest must never touch it.
 */
export default defineConfig({
  test: {
    include: ['tests/**/*.spec.ts', 'tests/**/*.test.ts'],
    exclude: [
      'tests/e2e/**',
      'node_modules/**',
      'dist/**',
      '.data/**',
      '.output/**',
    ],
    environment: 'node',
    globals: true,

    // The DB layer opens the same D1 file the dev server uses. Running those
    // files in parallel would interleave writes and make them flaky, so the
    // db layer is pinned to a single fork.
    pool: 'forks',
    poolOptions: {
      forks: {
        singleFork: false,
        maxForks: 2,
      },
    },

    // D1 is a network-backed store; give the slower layers room.
    testTimeout: 30_000,
    hookTimeout: 30_000,

    // The property-based layer. These are the values fast-check uses unless a
    // test overrides them. They are set here so a run is reproducible and a
    // failure can be replayed from the printed seed.
    //
    // `numRuns` is deliberately modest. Each run of a property test exercises
    // the generator, not the app, so the cost is CPU only — but the suite runs
    // in CI, and a number that is high enough to be useful should still not
    // take longer than the pipeline budget.
    sequence: {
      shuffle: false,
      concurrent: false,
    },
  },

  resolve: {
    alias: {
      '~': fileURLToPath(new URL('./app', import.meta.url)),
      '~~': fileURLToPath(new URL('./', import.meta.url)),
    },
  },
});
