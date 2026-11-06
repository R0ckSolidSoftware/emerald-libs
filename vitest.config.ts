import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['apps/**/*.test.ts', 'packages/**/*.test.ts'],
    // The texture tool's tests use node:test; `pnpm test:textures` runs them.
    exclude: [
      '**/node_modules/**',
      'packages/textures/**',
      'apps/cli/package.test.ts',
    ],
    environment: 'node',
    // Test files share one module cache per worker. Importing the same module graph again
    // for every file cost half the run (18.5s → 7s on one worker, as CI has). So a module
    // must not keep state between calls, and every stub and spy is undone before each test.
    isolate: false,
    unstubEnvs: true,
    unstubGlobals: true,
    restoreMocks: true,
  },
});
