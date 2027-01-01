import { configDefaults, defineConfig } from 'vitest/config';

const packageTest = 'apps/cli/package.test.ts';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'sources',
          include: ['apps/**/*.test.ts', 'packages/**/*.test.ts'],
          exclude: [...configDefaults.exclude, packageTest],
          environment: 'node',
          // Test files share one module cache per worker. Importing the same module graph
          // again for every file cost half the run (18.5s → 7s on one worker, as CI has). So
          // a module must not keep state between calls, and every stub and spy is undone
          // before each test.
          isolate: false,
          unstubEnvs: true,
          unstubGlobals: true,
          restoreMocks: true,
        },
      },
      {
        // Builds, packs and installs the published packages, and needs the pnpm that
        // `pnpm test:package` runs on, so it stays out of `pnpm test`.
        test: {
          name: 'package',
          include: [packageTest],
          environment: 'node',
          testTimeout: 60_000,
          hookTimeout: 180_000,
        },
      },
    ],
  },
});
