import cloudflare from '@cloudflare/oxlint-config'
import { defineConfig } from 'oxlint'

/** An app uses the core through its public entries; a path into `packages/` would bypass them. */
const packagePaths = { regex: '(^|/)packages/' }

/**
 * Cloudflare's preset, whose rules all apply as published. Only the four kinds of exception
 * below differ from it, and an `oxlint-disable` comment would be another.
 */
export default defineConfig({
  extends: [cloudflare],
  env: cloudflare.env,
  ignorePatterns: [...cloudflare.ignorePatterns, '.ai/**', '**/dist/**'],
  rules: {
    // 1. The preset has no rule against import cycles. A value import cycle fails only when a
    // binding is read during module evaluation, so it can lie dormant. Type-only cycles are
    // erased and harmless.
    'import/no-cycle': ['error', { ignoreTypes: true }],

    // 2. Four-digit hex literals here are code points, which are read whole.
    'unicorn/numeric-separators-style': ['error', { hexadecimal: { minimumDigits: 5, groupLength: 2 } }],

    // Off until the sources meet them, one at a time.
    'typescript/array-type': 'off',
    'typescript/no-misused-spread': 'off',
    'typescript/no-unsafe-type-assertion': 'off',
    'quality/no-array-filter-map': 'off',
    'quality/no-unknown-returns': 'off',
    'quality/no-unsafe-dictionary-type': 'off',
    'typescript/no-unsafe-return': 'off',
    'typescript/no-unsafe-assignment': 'off',
    'typescript/use-unknown-in-catch-callback-variable': 'off',
    'import/no-namespace': 'off',
    'no-regex-spaces': 'off',
    'unicorn/no-array-fill-with-reference-type': 'off',
    'oxc/approx-constant': 'off',
    'typescript/no-unsafe-call': 'off',
    'typescript/no-unsafe-argument': 'off',
    'unicorn/no-hex-escape': 'off',
    'array-callback-return': 'off',
    'unicorn/catch-error-name': 'off',
    'typescript/switch-exhaustiveness-check': 'off',
    'typescript/no-misused-promises': 'off',
    'typescript/require-array-sort-compare': 'off',
    'unicorn/no-magic-array-flat-depth': 'off',
    'no-promise-executor-return': 'off',
    'oxc/no-accumulating-spread': 'off',
    'quality/no-reduce-accumulator-copy': 'off',
    'no-fallthrough': 'off',
    '@nkzw/no-instanceof': 'off',
    'quality/no-conditional-empty-object-spread': 'off',
    'preserve-caught-error': 'off',
    'typescript/no-unsafe-member-access': 'off',
  },
  overrides: [
    // 3. The boundaries between the packages, which the preset can't know.
    {
      // Browsers and other non-Node callers import the main entry and everything it
      // reaches; file access lives in the loader, which would carry Node imports in with it.
      files: ['packages/core/src/**/*.ts'],
      // Node-only: the loader itself, the benchmark, and tests.
      excludeFiles: ['packages/core/src/loader.ts', 'packages/core/src/benchmark/**', 'packages/core/src/**/*.test.ts'],
      rules: {
        'import/no-nodejs-modules': 'error',
        'no-restricted-imports': ['error', { patterns: [{ regex: '(^|/)loader([.]ts)?$' }] }],
      },
    },
    {
      files: ['apps/**/*.ts'],
      rules: {
        'no-restricted-imports': [
          'error',
          // Only the interactive adapter draws on the terminal (docs/adr/0002).
          { patterns: [packagePaths, { regex: '^@earendil-works/pi-tui(/|$)' }] },
        ],
      },
    },
    {
      files: ['apps/cli/src/interactive/terminal.ts', 'apps/cli/src/interactive/terminal.test.ts'],
      rules: { 'no-restricted-imports': ['error', { patterns: [packagePaths] }] },
    },

    // 4. Code whose shape a rule can't judge.
    {
      // Per-pixel loops here index pixel buffers and small fixed tables, and
      // `noUncheckedIndexedAccess` types each read as possibly undefined. Loop bounds, bit
      // masks and the PNG header check keep every index in range, so the reads assert.
      files: ['packages/textures/image-ops.ts', 'packages/textures/png.ts', 'packages/textures/raster.ts'],
      rules: { 'typescript/no-non-null-assertion': 'off' },
    },
    {
      // A test's helpers sit beside the cases that use them.
      files: ['**/*.test.ts', '**/*.test-helper.ts'],
      rules: { 'unicorn/consistent-function-scoping': 'off' },
    },
  ],
})
