// Proves the packed packages work once installed: packs `@r0cksolid/emerald-core` and `@r0cksolid/emerald-cli`
// (each `prepack` builds), installs them into a fresh directory without the registry, then
// runs the installed `emerald` and a consumer of the installed core, and typechecks that
// consumer. It covers the build, the `exports` swap, the packed files, the data lookup and
// the declarations, none of which the source-based suite sees. Run with `pnpm test:package`,
// which supplies the pinned pnpm.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import type { SpawnSyncOptions } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { itemPlan, itemWays } from '@r0cksolid/emerald-core';
import {
  committedDataDirectory,
  loadItemCatalog,
} from '@r0cksolid/emerald-core/loader';

const repository = fileURLToPath(new URL('../../', import.meta.url));
const temporary = mkdtempSync(join(tmpdir(), 'emerald-package-'));
const tarballs = join(temporary, 'tarballs');
const consumer = join(temporary, 'consumer');

// Settings live in a directory of the test's own, never the machine's.
const env = { ...process.env, XDG_CONFIG_HOME: join(temporary, 'settings') };

// The pnpm running this test: the repository's pinned release, as an executable. Spawning it
// directly, never through a shell, keeps paths with spaces whole on Windows.
const pnpm =
  process.env['npm_execpath'] ??
  assert.fail('Run this test with `pnpm test:package`.');

/** Runs a command to completion. */
function run(command: string, args: string[], options: SpawnSyncOptions) {
  return spawnSync(command, args, { encoding: 'utf8', env, ...options });
}

/** Like {@link run}, but fails the test with the command's output when it fails. */
function succeed(command: string, args: string[], cwd: string): string {
  const result = run(command, args, { cwd });
  assert.equal(
    result.status,
    0,
    `${command} ${args.join(' ')} failed:\n${result.stdout}${result.stderr}`,
  );
  return String(result.stdout);
}

const fromSource = (...args: string[]) =>
  run(process.execPath, [join(repository, 'apps/cli/src/main.ts'), ...args], {
    cwd: repository,
  });
const installed = (...args: string[]) =>
  run(pnpm, ['exec', 'emerald', ...args], { cwd: consumer });

/**
 * Runs code in the consumer and lists what it loads from the installed packages: the core's
 * source files its chunks were built from, and the data files it imports.
 */
function loadedBy(code: string): { sources: string[]; data: string[] } {
  const script = join(consumer, 'loaded.mjs');
  writeFileSync(
    script,
    [
      "import { writeFileSync } from 'node:fs';",
      "import { registerHooks } from 'node:module';",
      'const urls = [];',
      'registerHooks({ load(url, context, next) { urls.push(url); return next(url, context); } });',
      "process.on('exit', () => writeFileSync('loaded.json', JSON.stringify(urls)));",
      code,
    ].join('\n'),
  );
  succeed(process.execPath, [script], consumer);
  const urls: string[] = JSON.parse(
    readFileSync(join(consumer, 'loaded.json'), 'utf8'),
  );
  const files = urls.filter((url) => url.includes('/@r0cksolid/'));
  return {
    // The build names each source file in a comment above its code.
    sources: files
      .filter((url) => url.endsWith('.mjs'))
      .flatMap((url) => [
        ...readFileSync(fileURLToPath(url), 'utf8').matchAll(
          /^\/\/ (?:\.\.\/\.\.\/packages\/core\/)?src\/(\S+\.ts)$/gm,
        ),
      ])
      .map(([, source]) => source ?? ''),
    data: files
      .filter((url) => url.endsWith('.json'))
      .map((url) => url.slice(url.lastIndexOf('/') + 1)),
  };
}

/** Packs the package in `directory` into a folder of its own and returns the tarball's path. */
function pack(directory: string, label: string): string {
  const destination = join(tarballs, label);
  succeed(pnpm, ['pack', '--pack-destination', destination], directory);
  const [tarball] = readdirSync(destination);
  assert.ok(tarball, `pnpm pack wrote nothing for ${label}`);
  // Forward slashes keep the path literal inside the YAML and `file:` specifiers below.
  return join(destination, tarball).replaceAll('\\', '/');
}

before(() => {
  mkdirSync(consumer);
  const core = pack(join(repository, 'packages/core'), 'core');
  const cli = pack(join(repository, 'apps/cli'), 'cli');
  // Zod comes from its installed copy, so the install never needs the registry.
  const zod = pack(
    realpathSync(join(repository, 'packages/core/node_modules/zod')),
    'zod',
  );

  writeFileSync(
    join(consumer, 'package.json'),
    JSON.stringify({ name: 'consumer', private: true, type: 'module' }),
  );
  // A plain `--offline` install fails: pnpm needs registry metadata for `@r0cksolid/emerald-core`
  // and `zod` even when a tarball satisfies them. Overrides point both at the tarballs.
  // The consumer declares no `packageManager`, so pnpm doesn't resolve a version of itself
  // from the registry; the running pnpm is already the pinned one, as asserted below.
  writeFileSync(
    join(consumer, 'pnpm-workspace.yaml'),
    [
      'overrides:',
      `  '@r0cksolid/emerald-core': 'file:${core}'`,
      `  zod: 'file:${zod}'`,
      '',
    ].join('\n'),
  );
  const { packageManager } = JSON.parse(
    readFileSync(join(repository, 'package.json'), 'utf8'),
  );
  assert.equal(
    `pnpm@${succeed(pnpm, ['--version'], consumer).trim()}`,
    packageManager,
  );
  succeed(pnpm, ['add', '--offline', cli, core, zod], consumer);
});

after(() => rmSync(temporary, { recursive: true, force: true }));

test('the installed emerald answers as the sources do', () => {
  for (const args of [
    ['ways', 'REFINED_DIAMOND', '--json'],
    ['plan', 'PIGGY_BANK', '--json'],
  ]) {
    const expected = fromSource(...args);
    const actual = installed(...args);
    assert.equal(expected.status, 0, String(expected.stderr));
    assert.equal(actual.status, 0, String(actual.stderr));
    assert.equal(actual.stdout, expected.stdout);
  }
});

test('the installed emerald answers with a saved setting and an edited snapshot', () => {
  const snapshot = join(
    consumer,
    'node_modules/@r0cksolid/emerald-core/data/snapshot.json',
  );
  const shipped = readFileSync(snapshot, 'utf8');
  // Removed before it is written, since pnpm may link an installed file to its shared store.
  const replace = (text: string) => {
    rmSync(snapshot, { force: true });
    writeFileSync(snapshot, text);
  };
  const answer = (...args: string[]) => {
    const { status, stdout, stderr } = installed(...args);
    assert.equal(status, 0, String(stderr));
    return String(stdout);
  };
  try {
    answer('config', 'levels', 'number');
    assert.match(answer('ways', 'SHARPNESS;7'), /^Sharpness 7 /);
    // A changed snapshot is validated, which loads a chunk no other command here does.
    replace(
      shipped.replace(
        '"displayName":"Refined Diamond"',
        '"displayName":"Edited Diamond"',
      ),
    );
    assert.match(answer('ways', 'REFINED_DIAMOND'), /^Edited Diamond /);
  } finally {
    replace(shipped);
    rmSync(env.XDG_CONFIG_HOME, { recursive: true, force: true });
  }
});

test('the installed emerald rejects an unknown command as the sources do', () => {
  const expected = fromSource('bogus');
  const actual = installed('bogus');
  assert.equal(actual.status, expected.status);
  assert.equal(actual.stderr, expected.stderr);
});

test('the installed emerald prints the version it was packed at', () => {
  const { version } = JSON.parse(
    readFileSync(join(repository, 'apps/cli/package.json'), 'utf8'),
  );
  assert.equal(installed('--version').stdout, `${version}\n`);
});

test('each installed package carries the licences of the code it inlines', () => {
  const noticesOf = (name: string) =>
    readFileSync(
      join(consumer, 'node_modules', name, 'dist/THIRD-PARTY-NOTICES.txt'),
      'utf8',
    );
  assert.match(
    noticesOf('@r0cksolid/emerald-core'),
    /^zod@\S+ \(MIT\)$[^]*Copyright[^]*Permission is hereby granted/m,
  );
  const notices = noticesOf('@r0cksolid/emerald-cli');
  assert.match(notices, /^zod@\S+ \(MIT\)$/m);
  assert.match(notices, /^@earendil-works\/pi-tui@\S+ \(MIT\)$/m);
  // MIT requires each copyright and permission notice itself, not a mention of the licence.
  assert.match(notices, /Copyright \(c\) 2026 Earendil Inc\./);
  for (const entry of notices.split(/^-{72}$/m)) {
    assert.match(entry, /Copyright/);
    assert.match(entry, /Permission is hereby granted/);
  }
});

// pnpm packs the repository's licence into a package that has no licence file of its own.
// The core's `data/LICENSE` is NEU's and counts as one, so the core keeps a copy.
test("each installed package carries the repository's licence", () => {
  const licence = readFileSync(join(repository, 'LICENSE'), 'utf8');
  for (const name of ['@r0cksolid/emerald-core', '@r0cksolid/emerald-cli']) {
    assert.equal(
      readFileSync(join(consumer, 'node_modules', name, 'LICENSE'), 'utf8'),
      licence,
      `${name} ships no copy of the repository's LICENSE`,
    );
  }
});

test("the installed core's JavaScript answers as the sources do", async () => {
  writeFileSync(
    join(consumer, 'runtime.mjs'),
    [
      "import { itemPlan, itemWays } from '@r0cksolid/emerald-core';",
      "import { committedDataDirectory, loadItemCatalog } from '@r0cksolid/emerald-core/loader';",
      'const catalog = await loadItemCatalog(committedDataDirectory(), null);',
      "const answers = [itemPlan(catalog, 'REFINED_DIAMOND'), itemWays(catalog, 'PIGGY_BANK')];",
      'console.log(JSON.stringify(answers));',
      '',
    ].join('\n'),
  );
  const catalog = await loadItemCatalog(committedDataDirectory(), null);
  const expected = [
    itemPlan(catalog, 'REFINED_DIAMOND'),
    itemWays(catalog, 'PIGGY_BANK'),
  ];
  const output = succeed(process.execPath, ['runtime.mjs'], consumer);
  // oxlint-disable-next-line unicorn/prefer-structured-clone -- the round trip drops undefined fields, as the consumer's JSON output does.
  assert.deepEqual(JSON.parse(output), JSON.parse(JSON.stringify(expected)));
});

// The workspace resolves the sources, so only the package shows an entry its build left out.
test('the installed core ships every entry the sources have', () => {
  const exportsOf = (
    directory: string,
  ): Record<string, string | Record<string, string>> =>
    JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8')).exports;
  const core = join(consumer, 'node_modules/@r0cksolid/emerald-core');
  const shipped = exportsOf(core);
  assert.deepEqual(
    Object.keys(shipped),
    Object.keys(exportsOf(join(repository, 'packages/core'))),
  );
  const missing = Object.values(shipped)
    .flatMap((target) =>
      typeof target === 'string' ? [target] : Object.values(target),
    )
    .filter((target) => !existsSync(join(core, target)));
  assert.deepEqual(missing, []);
});

test('an installed module answers alone, from its own code and data', () => {
  const { sources, data } = loadedBy(
    [
      "const { createGreenhouse } = await import('@r0cksolid/emerald-core/greenhouse');",
      "const { default: data } = await import('@r0cksolid/emerald-core/data/greenhouse.json', { with: { type: 'json' } });",
      "if (createGreenhouse(data).layoutFor('CINDERSHADE')?.kind !== 'layout') throw new Error('no layout');",
    ].join('\n'),
  );
  assert.ok(sources.includes('greenhouse/greenhouse.ts'), String(sources));
  assert.deepEqual(
    sources.filter((source) => !/^(greenhouse|shared)\//.test(source)),
    [],
  );
  assert.deepEqual(data, ['greenhouse.json']);
});

// No command checks a module's data, and building its schemas would slow each one's start.
test("the installed emerald starts without the modules' schemas", () => {
  const { sources } = loadedBy(
    [
      "process.argv.splice(2, Infinity, 'greenhouse', 'duskbloom');",
      "await import('./node_modules/@r0cksolid/emerald-cli/dist/main.mjs');",
    ].join('\n'),
  );
  assert.ok(sources.includes('greenhouse/greenhouse.ts'), String(sources));
  assert.deepEqual(
    sources.filter((source) => /^(?!shared\/)[^/]+\/schema\.ts$/.test(source)),
    [],
  );
});

test("a consumer's Zod composes the schemas the installed core exports", () => {
  writeFileSync(
    join(consumer, 'schemas.mjs'),
    [
      "import assert from 'node:assert/strict';",
      "import { z } from 'zod';",
      "import { ItemSummarySchema } from '@r0cksolid/emerald-core';",
      "import { committedDataDirectory, loadItemCatalog } from '@r0cksolid/emerald-core/loader';",
      'const catalog = await loadItemCatalog(committedDataDirectory(), null);',
      'const schema = z.object({ item: ItemSummarySchema.partial() });',
      "const { id, icon, category } = catalog.summaryOf('HYPERION');",
      'assert.ok(schema.safeParse({ item: { id, icon, category } }).success);',
      "assert.ok(!schema.safeParse({ item: { id, category: 'nonsense' } }).success);",
    ].join('\n'),
  );
  succeed(process.execPath, ['schemas.mjs'], consumer);
});

test('the installed loader validates only a snapshot that changed', () => {
  writeFileSync(
    join(consumer, 'validation.mjs'),
    [
      "import assert from 'node:assert/strict';",
      "import { readFile, rm, writeFile } from 'node:fs/promises';",
      "import { join } from 'node:path';",
      "import { registerHooks } from 'node:module';",
      'const hooks = registerHooks({ resolve(name, context, next) {',
      "  assert.ok(!name.includes('validate'), 'loaded the validators for prevalidated data');",
      '  return next(name, context);',
      '} });',
      "const { committedDataDirectory, loadItemCatalog } = await import('@r0cksolid/emerald-core/loader');",
      'const load = () => loadItemCatalog(committedDataDirectory(), null);',
      "const answersOf = (catalog) => [catalog.search('sharpness 7', 5, 0), catalog.recipesFor('REFINED_DIAMOND')];",
      'const answers = answersOf(await load());',
      '// What the build derived is only a shortcut: damaged or missing, the snapshot it checked still answers.',
      "const prepared = join(committedDataDirectory(), '../dist/prepared.json');",
      'const derived = await readFile(prepared);',
      '// Removed before it is written, since pnpm may link an installed file to its shared store.',
      'await rm(prepared);',
      "await writeFile(prepared, derived.toString().replace('Sharpness', 'Bluntness'));",
      'assert.deepEqual(answersOf(await load()), answers);',
      'await rm(prepared);',
      'assert.deepEqual(answersOf(await load()), answers);',
      'await writeFile(prepared, derived);',
      'hooks.deregister();',
      "const firstFields = { 'snapshot.json': 'items', 'snapshot.meta.json': 'neuRevision' };",
      'const names = Object.keys(firstFields);',
      'for (const name of names) {',
      '  const original = await readFile(join(committedDataDirectory(), name));',
      '  await writeFile(name, original);',
      '}',
      'for (const name of names) {',
      '  const original = await readFile(name);',
      '  const { schemaVersion } = JSON.parse(original);',
      '  await writeFile(name, JSON.stringify({ schemaVersion }));',
      "  await assert.rejects(loadItemCatalog('.', null), (error) => {",
      "    assert.ok(error.message.startsWith('Invalid item-catalog records in ' + name + '.'));",
      '    assert.ok(error.message.endsWith(firstFields[name]));',
      '    return true;',
      '  });',
      '  await writeFile(name, original);',
      '}',
    ].join('\n'),
  );
  succeed(process.execPath, ['validation.mjs'], consumer);
});

test("the installed core's declarations keep their real types", () => {
  // Each @ts-expect-error is unused, and fails the check, if its type became `any`.
  writeFileSync(
    join(consumer, 'consumer.mts'),
    [
      "import { ItemSummarySchema, itemPlan, itemWays, type ItemCatalog } from '@r0cksolid/emerald-core';",
      "import { z } from 'zod';",
      "import data from '@r0cksolid/emerald-core/data/greenhouse.json' with { type: 'json' };",
      "import { createGreenhouse } from '@r0cksolid/emerald-core/greenhouse';",
      "import { committedDataDirectory, loadItemCatalog } from '@r0cksolid/emerald-core/loader';",
      'const catalog = await loadItemCatalog(committedDataDirectory(), null);',
      "const plan = itemPlan(catalog, 'REFINED_DIAMOND');",
      "const ways = itemWays(catalog, 'REFINED_DIAMOND');",
      '// @ts-expect-error A plan lists its steps.',
      'const steps: number = plan.steps;',
      '// @ts-expect-error Ways are read-only.',
      'ways[0] = ways[0];',
      '// @ts-expect-error The data directory is a path.',
      'const directory: number = committedDataDirectory();',
      '// @ts-expect-error Loading is asynchronous.',
      'const loaded: ItemCatalog = loadItemCatalog(committedDataDirectory(), null);',
      'const answer = z.object({ items: z.array(ItemSummarySchema) }).parse({ items: [] });',
      "// @ts-expect-error A schema composed by the consumer's Zod keeps the core's types.",
      'const composed: number = answer.items[0].id;',
      // Fails if the type became `unknown`, which the line above lets through.
      'const id: string = answer.items[0].id;',
      '// The data file fits its create function only while its declaration names the real types.',
      'const greenhouse = createGreenhouse(data);',
      '// @ts-expect-error A data file keeps the types of its records.',
      'const surface: number = data.plants[0]?.surface;',
      'export { steps, directory, loaded, composed, id, greenhouse, surface };',
      '',
    ].join('\n'),
  );
  for (const resolution of [
    { module: 'nodenext' },
    { module: 'preserve', moduleResolution: 'bundler' },
  ]) {
    writeFileSync(
      join(consumer, 'tsconfig.json'),
      JSON.stringify({
        compilerOptions: {
          ...resolution,
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          types: [],
        },
        files: ['consumer.mts'],
      }),
    );
    succeed(
      process.execPath,
      [join(repository, 'node_modules/typescript/bin/tsc'), '-p', consumer],
      consumer,
    );
  }
});
