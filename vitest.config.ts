import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['apps/**/*.test.ts', 'packages/**/*.test.ts'],
    // The texture tool's tests use node:test and its own native dependencies.
    exclude: [
      '**/node_modules/**',
      'packages/textures/**',
      'apps/cli/package.test.ts',
    ],
    environment: 'node',
  },
});
