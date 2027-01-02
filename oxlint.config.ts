import cloudflare from '@cloudflare/oxlint-config'
import { defineConfig } from 'oxlint'

/** An app uses the core through its public entries; a path into `packages/` would bypass them. */
const packagePaths = { regex: '(^|/)packages/' }

/** The files of a package that read from disk. */
const fileAccess = { regex: '(^|/)(loader|images)([.]ts)?$' }

/** What a module of the core may not reach: anything above its directory except `shared/`. */
const otherModules = { group: ['../**', '!../../shared/**'] }

/** The core's plan, which is built on the main entry's files, so none of them may reach it. */
const plan = { regex: '/plan(/|$)' }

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
  },
  overrides: [
    // 3. The boundaries between the packages and between the core's modules, which the preset
    // can't know.
    {
      // Browsers and other non-Node callers import the main entry and everything it
      // reaches; file access lives in the loader, which would carry Node imports in with it.
      files: ['packages/core/src/**/*.ts', 'packages/icons/src/**/*.ts'],
      // Node-only: the loaders themselves, the benchmark, and tests.
      excludeFiles: [
        'packages/core/src/loader.ts',
        'packages/icons/src/loader.ts',
        'packages/icons/src/images.ts',
        'packages/core/src/benchmark/**',
        'packages/{core,icons}/src/**/*.test.ts',
      ],
      rules: {
        'import/no-nodejs-modules': 'error',
        'no-restricted-imports': ['error', { patterns: [fileAccess] }],
      },
    },
    {
      // The icons package's lookups take only types from its schemas, as the core's modules do.
      files: ['packages/icons/src/*.ts'],
      excludeFiles: [
        'packages/icons/src/index.ts',
        'packages/icons/src/loader.ts',
        'packages/icons/src/images.ts',
        'packages/icons/src/*.test.ts',
      ],
      rules: {
        'no-restricted-imports': [
          'error',
          { patterns: [{ regex: '/schema[.]ts$', allowTypeImports: true }, fileAccess] },
        ],
      },
    },
    {
      // Nothing in the core imports the plan. The modules have stricter rules, below.
      files: ['packages/core/src/**/*.ts'],
      excludeFiles: ['packages/core/src/benchmark/**', 'packages/core/src/plan/**', 'packages/core/src/**/*.test.ts'],
      rules: { 'no-restricted-imports': ['error', { patterns: [fileAccess, plan] }] },
    },
    {
      // A module imports only its own files and `shared/`, so its entry never brings in
      // another module's code or data, and `shared/` imports only its own. Their lookup code takes
      // only types from a schema file: Zod builds every schema on import, which no lookup needs.
      files: ['packages/core/src/modules/**/*.ts', 'packages/core/src/shared/**/*.ts'],
      excludeFiles: [
        'packages/core/src/modules/*/index.ts',
        'packages/core/src/modules/*/schema.ts',
        'packages/core/src/shared/schema.ts',
        'packages/core/src/**/*.test.ts',
      ],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              // First, because a group's exception ends the matching.
              { regex: '/schema[.]ts$', allowTypeImports: true },
              { regex: '^[^.]' },
              otherModules,
            ],
          },
        ],
      },
    },
    {
      files: [
        'packages/core/src/modules/*/index.ts',
        'packages/core/src/modules/*/schema.ts',
        'packages/core/src/shared/schema.ts',
      ],
      rules: { 'no-restricted-imports': ['error', { patterns: [{ regex: '^@' }, otherModules] }] },
    },
    {
      // The plan reads every module through the catalog and the ways, so it imports what the
      // main entry's files do. Its lookup code takes only types from a schema file as well.
      files: ['packages/core/src/plan/*.ts'],
      excludeFiles: [
        'packages/core/src/plan/index.ts',
        'packages/core/src/plan/schema.ts',
        'packages/core/src/plan/*.test.ts',
      ],
      rules: {
        'no-restricted-imports': [
          'error',
          { patterns: [{ regex: '[/-]schemas?[.]ts$', allowTypeImports: true }, { regex: '^[^.]' }, fileAccess] },
        ],
      },
    },
    {
      files: ['packages/core/src/plan/index.ts', 'packages/core/src/plan/schema.ts'],
      rules: { 'no-restricted-imports': ['error', { patterns: [{ regex: '^@' }, fileAccess] }] },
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
      files: [
        'packages/textures/src/pixels/image-ops.ts',
        'packages/textures/src/pixels/png.ts',
        'packages/textures/src/pixels/raster.ts',
      ],
      rules: { 'typescript/no-non-null-assertion': 'off' },
    },
    {
      // A test's helpers sit beside the cases that use them.
      files: ['**/*.test.ts', '**/*.test-helper.ts'],
      rules: { 'unicorn/consistent-function-scoping': 'off' },
    },
  ],
})
