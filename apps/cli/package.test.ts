// Proves the packed packages work once installed: packs `@r0cksolid/emerald-core`,
// `@r0cksolid/emerald-icons` and `@r0cksolid/emerald-cli` (each `prepack` builds), installs
// them into a fresh directory without the registry, then runs the installed `emerald` and a
// consumer of the installed core and icons, and typechecks that consumer. It covers the build, the `exports` swap, the packed files, the data lookup and
// the declarations, none of which the source-based suite sees. Run with `pnpm test:package`,
// which supplies the pinned pnpm.
import { spawnSync } from 'node:child_process'
import type { SpawnSyncOptions } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { fileURLToPath } from 'node:url'
import { itemWays } from '@r0cksolid/emerald-core'
import { itemPlan } from '@r0cksolid/emerald-core/plan'
import { loadItemCatalog } from '@r0cksolid/emerald-core/loader'

const repository = fileURLToPath(new URL('../../', import.meta.url))
// Only named here: a run that skips every test in this file never calls the hooks that
// create and remove it.
const temporary = join(tmpdir(), `emerald-package-${randomUUID()}`)
const tarballs = join(temporary, 'tarballs')
const consumer = join(temporary, 'consumer')

// Settings live in a directory of the test's own, never the machine's.
const env = { ...process.env, XDG_CONFIG_HOME: join(temporary, 'settings') }

// The pnpm running this test: the repository's pinned release, as an executable. Spawning it
// directly, never through a shell, keeps paths with spaces whole on Windows.
const pnpm = process.env['npm_execpath'] ?? ''

/** Runs a command to completion. */
function run(command: string, args: Array<string>, options: SpawnSyncOptions) {
  return spawnSync(command, args, { encoding: 'utf8', env, ...options })
}

/** Like {@link run}, but fails the test with the command's output when it fails. */
function succeed(command: string, args: Array<string>, cwd: string): string {
  const result = run(command, args, { cwd })
  expect(result.status, `${command} ${args.join(' ')} failed:\n${result.stdout}${result.stderr}`).toBe(0)
  return String(result.stdout)
}

const fromSource = (...args: Array<string>) =>
  run(process.execPath, [join(repository, 'apps/cli/src/main.ts'), ...args], {
    cwd: repository,
  })
const installed = (...args: Array<string>) => run(pnpm, ['exec', 'emerald', ...args], { cwd: consumer })

/**
 * Runs code in the consumer and lists what it loads from the installed packages: the source
 * files their chunks were built from, the packages those inline, and the data files it imports.
 */
function loadedBy(code: string): { sources: Array<string>; inlined: Array<string>; data: Array<string> } {
  const script = join(consumer, 'loaded.mjs')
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
  )
  succeed(process.execPath, [script], consumer)
  const urls: Array<string> = JSON.parse(readFileSync(join(consumer, 'loaded.json'), 'utf8'))
  const files = urls.filter((url) => url.includes('/@r0cksolid/'))
  // The build names each source file in a comment above its code.
  const namedBy = (pattern: RegExp) =>
    files
      .filter((url) => url.endsWith('.mjs'))
      .flatMap((url) => [...readFileSync(fileURLToPath(url), 'utf8').matchAll(pattern)].map(([, name]) => name ?? ''))
  return {
    sources: namedBy(/^\/\/ (?:\.\.\/\.\.\/packages\/core\/)?src\/(\S+\.ts)$/gm),
    inlined: [...new Set(namedBy(/^\/\/ \S*\/node_modules\/((?:@[^/]+\/)?[^/]+)\/\S+$/gm))],
    data: files.flatMap((url) => (url.endsWith('.json') ? [url.slice(url.lastIndexOf('/') + 1)] : [])),
  }
}

/** Packs the package in `directory` into a folder of its own and returns the tarball's path. */
function pack(directory: string, label: string): string {
  const destination = join(tarballs, label)
  succeed(pnpm, ['pack', '--pack-destination', destination], directory)
  const [tarball] = readdirSync(destination)
  expect.assert(tarball, `pnpm pack wrote nothing for ${label}`)
  // Forward slashes keep the path literal inside the YAML and `file:` specifiers below.
  return join(destination, tarball).replaceAll('\\', '/')
}

beforeAll(() => {
  if (!pnpm) {
    throw new Error('Run this test with `pnpm test:package`.')
  }
  mkdirSync(consumer, { recursive: true })
  const core = pack(join(repository, 'packages/core'), 'core')
  const icons = pack(join(repository, 'packages/icons'), 'icons')
  const cli = pack(join(repository, 'apps/cli'), 'cli')
  // Zod comes from its installed copy, so the install never needs the registry.
  const zod = pack(realpathSync(join(repository, 'packages/core/node_modules/zod')), 'zod')

  writeFileSync(join(consumer, 'package.json'), JSON.stringify({ name: 'consumer', private: true, type: 'module' }))
  // A plain `--offline` install fails: pnpm needs registry metadata for `@r0cksolid/emerald-core`
  // and `zod` even when a tarball satisfies them. Overrides point both at the tarballs.
  // The consumer declares no `packageManager`, so pnpm doesn't resolve a version of itself
  // from the registry; the running pnpm is already the pinned one, as asserted below.
  writeFileSync(
    join(consumer, 'pnpm-workspace.yaml'),
    ['overrides:', `  '@r0cksolid/emerald-core': 'file:${core}'`, `  zod: 'file:${zod}'`, ''].join('\n'),
  )
  const { packageManager } = JSON.parse(readFileSync(join(repository, 'package.json'), 'utf8'))
  expect(`pnpm@${succeed(pnpm, ['--version'], consumer).trim()}`).toBe(packageManager)
  succeed(pnpm, ['add', '--offline', cli, core, icons, zod], consumer)
})

afterAll(() => rmSync(temporary, { recursive: true, force: true }))

test('the installed emerald answers as the sources do', () => {
  for (const args of [
    ['ways', 'REFINED_DIAMOND', '--json'],
    ['plan', 'PIGGY_BANK', '--json'],
  ]) {
    const expected = fromSource(...args)
    const actual = installed(...args)
    expect(expected.status, String(expected.stderr)).toBe(0)
    expect(actual.status, String(actual.stderr)).toBe(0)
    expect(actual.stdout).toBe(expected.stdout)
  }
})

test('the installed emerald answers with a saved setting', () => {
  try {
    expect(installed('config', 'levels', 'number').status).toBe(0)
    expect(installed('ways', 'SHARPNESS;7').stdout).toMatch(/^Sharpness 7 /)
  } finally {
    rmSync(env.XDG_CONFIG_HOME, { recursive: true, force: true })
  }
})

// Each file is read when something first needs it, so one that a search has no use for can't
// stop it. The loader the command inlines knows the shipped files by their hashes.
test('the installed emerald searches without the lore, and names a data file that was changed', () => {
  const lore = join(consumer, 'node_modules/@r0cksolid/emerald-core/data/lore.json')
  const shipped = readFileSync(lore, 'utf8')
  // Removed before it is written, since pnpm may link an installed file to its shared store.
  const replace = (text: string) => {
    rmSync(lore, { force: true })
    writeFileSync(lore, text)
  }
  try {
    replace(shipped.replace('"lines":["', '"lines":["Edited. '))
    expect(installed('search', 'hyperion')).toMatchObject({ status: 0, stderr: '' })
    expect(installed('ways', 'hyperion')).toMatchObject({
      status: 1,
      stdout: '',
      stderr: 'emerald ways: The data file lore.json of @r0cksolid/emerald-core is not the one this version ships.\n',
    })
  } finally {
    replace(shipped)
  }
})

test('the installed emerald rejects an unknown command as the sources do', () => {
  const expected = fromSource('bogus')
  const actual = installed('bogus')
  expect(actual.status).toBe(expected.status)
  expect(actual.stderr).toBe(expected.stderr)
})

test('the installed emerald prints the version it was packed at', () => {
  const { version } = JSON.parse(readFileSync(join(repository, 'apps/cli/package.json'), 'utf8'))
  expect(installed('--version').stdout).toBe(`${version}\n`)
})

test('each installed package carries the licences of the code it inlines', () => {
  const noticesOf = (name: string) =>
    readFileSync(join(consumer, 'node_modules', name, 'dist/THIRD-PARTY-NOTICES.txt'), 'utf8')
  for (const name of ['@r0cksolid/emerald-core', '@r0cksolid/emerald-icons']) {
    expect(noticesOf(name)).toMatch(/^zod@\S+ \(MIT\)$[^]*Copyright[^]*Permission is hereby granted/m)
  }
  const notices = noticesOf('@r0cksolid/emerald-cli')
  expect(notices).toMatch(/^zod@\S+ \(MIT\)$/m)
  expect(notices).toMatch(/^@earendil-works\/pi-tui@\S+ \(MIT\)$/m)
  // MIT requires each copyright and permission notice itself, not a mention of the licence.
  expect(notices).toMatch(/Copyright \(c\) 2026 Earendil Inc\./)
  for (const entry of notices.split(/^-{72}$/m)) {
    expect(entry).toMatch(/Copyright/)
    expect(entry).toMatch(/Permission is hereby granted/)
  }
})

// pnpm packs the repository's licence into a package that has no licence file of its own.
// The `data/LICENSE` of the core and the icons is NEU's and counts as one, so each keeps a copy.
test("each installed package carries the repository's licence", () => {
  const licence = readFileSync(join(repository, 'LICENSE'), 'utf8')
  for (const name of ['@r0cksolid/emerald-core', '@r0cksolid/emerald-icons', '@r0cksolid/emerald-cli']) {
    expect(
      readFileSync(join(consumer, 'node_modules', name, 'LICENSE'), 'utf8'),
      `${name} ships no copy of the repository's LICENSE`,
    ).toBe(licence)
  }
})

// The export's tests cover what each notice says; these are the files a consumer receives.
test('each installed package ships its data with the notices of its sources, and nothing else', () => {
  const dataOf = (name: string) => readdirSync(join(consumer, 'node_modules', name, 'data')).sort()
  expect(dataOf('@r0cksolid/emerald-icons')).toEqual([
    'LICENSE',
    'LICENSE.hypixel',
    'LICENSE.minecraft',
    'LICENSE.unifont',
    'icons.json',
  ])
  expect(dataOf('@r0cksolid/emerald-core').filter((file) => file.startsWith('LICENSE'))).toEqual([
    'LICENSE',
    'LICENSE.skyshards',
    'LICENSE.skyshards-greenhouse',
    'LICENSE.wiki',
  ])
})

test("the installed core's JavaScript answers as the sources do", () => {
  writeFileSync(
    join(consumer, 'runtime.mjs'),
    [
      "import { itemWays } from '@r0cksolid/emerald-core';",
      "import { itemPlan } from '@r0cksolid/emerald-core/plan';",
      "import { loadItemCatalog } from '@r0cksolid/emerald-core/loader';",
      'const catalog = loadItemCatalog();',
      "const answers = [itemPlan(catalog, 'REFINED_DIAMOND'), itemWays(catalog, 'PIGGY_BANK')];",
      'console.log(JSON.stringify(answers));',
      '',
    ].join('\n'),
  )
  const catalog = loadItemCatalog()
  const expected = [itemPlan(catalog, 'REFINED_DIAMOND'), itemWays(catalog, 'PIGGY_BANK')]
  const output = succeed(process.execPath, ['runtime.mjs'], consumer)
  expect(output).toBe(`${JSON.stringify(expected)}\n`)
})

// The workspace resolves the sources, so only the package shows an entry its build left out.
test.each(['core', 'icons'])('the installed %s package ships every entry the sources have', (name) => {
  const exportsOf = (directory: string) => {
    const manifest: { exports: Record<string, string | Record<string, string>> } = JSON.parse(
      readFileSync(join(directory, 'package.json'), 'utf8'),
    )
    return manifest.exports
  }
  const directory = join(consumer, `node_modules/@r0cksolid/emerald-${name}`)
  const shipped = exportsOf(directory)
  expect(Object.keys(shipped)).toEqual(Object.keys(exportsOf(join(repository, 'packages', name))))
  const missing = Object.values(shipped)
    .flatMap((target) => (typeof target === 'string' ? [target] : Object.values(target)))
    .filter((target) => !existsSync(join(directory, target)))
  expect(missing).toEqual([])
})

test('an installed module answers alone, from its own code and data', () => {
  const { sources, data } = loadedBy(
    [
      "const { createGreenhouse } = await import('@r0cksolid/emerald-core/greenhouse');",
      "const { default: data } = await import('@r0cksolid/emerald-core/data/greenhouse.json', { with: { type: 'json' } });",
      "if (createGreenhouse(data).layoutFor('CINDERSHADE')?.kind !== 'layout') throw new Error('no layout');",
    ].join('\n'),
  )
  expect(sources).toContain('modules/greenhouse/greenhouse.ts')
  expect(sources.filter((source) => !/^(modules\/greenhouse|shared)\//.test(source))).toEqual([])
  expect(data).toEqual(['greenhouse.json'])
})

// The loader knows the shipped files by their hashes, so no answer needs Zod or a schema, and
// loading them would make up most of a command's start.
test.each([
  ['search', 'hyperion'],
  ['ways', 'hyperion'],
  ['plan', 'hyperion'],
  ['greenhouse', 'duskbloom'],
])('the installed emerald answers %s without Zod or a schema', (...args) => {
  const { sources, inlined } = loadedBy(
    [
      `process.argv.splice(2, Infinity, ...${JSON.stringify(args)});`,
      "await import('./node_modules/@r0cksolid/emerald-cli/dist/main.mjs');",
    ].join('\n'),
  )
  expect(sources).toContain('loader.ts')
  expect(sources.filter((source) => /schemas?\.ts$/.test(source))).toEqual([])
  expect(inlined).not.toContain('zod')
})

// The loader checks its data by hash, so neither Zod nor the schemas have a use there.
test('the installed icons load from their own data alone, without Zod, and refuse a changed file', () => {
  const { sources, inlined } = loadedBy(
    [
      "import assert from 'node:assert/strict';",
      "import { readFileSync, rmSync } from 'node:fs';",
      "const { loadIcons } = await import('@r0cksolid/emerald-icons/loader');",
      "assert.equal((await loadIcons(null)).iconOf('DIAMOND')?.kind, 'generated');",
      "const file = new URL('data/icons.json', import.meta.resolve('@r0cksolid/emerald-icons/package.json'));",
      'const shipped = readFileSync(file);',
      '// Removed before it is written, since pnpm may link an installed file to its shared store.',
      'const replace = (content) => { rmSync(file, { force: true }); writeFileSync(file, content); };',
      'try {',
      '  replace(shipped.toString().replace(\'"native"\', \'"sized"\'));',
      String.raw`  await assert.rejects(loadIcons(null), /icons\.json of @r0cksolid\/emerald-icons/);`,
      '} finally {',
      '  replace(shipped);',
      '}',
    ].join('\n'),
  )
  expect(sources).toContain('loader.ts')
  expect(sources).not.toContain('schema.ts')
  expect(inlined).toEqual([])
})

test("a consumer's Zod composes the schemas the installed core exports", () => {
  writeFileSync(
    join(consumer, 'schemas.mjs'),
    [
      "import assert from 'node:assert/strict';",
      "import { z } from 'zod';",
      "import { ItemSummarySchema } from '@r0cksolid/emerald-core/items';",
      "import { loadItemCatalog } from '@r0cksolid/emerald-core/loader';",
      'const catalog = loadItemCatalog();',
      'const schema = z.object({ item: ItemSummarySchema.partial() });',
      "const { id, rarity, category } = catalog.items.get('HYPERION');",
      'assert.ok(schema.safeParse({ item: { id, rarity, category } }).success);',
      "assert.ok(!schema.safeParse({ item: { id, category: 'nonsense' } }).success);",
    ].join('\n'),
  )
  succeed(process.execPath, ['schemas.mjs'], consumer)
})

test('the installed core loads without Zod or a schema, and refuses each data file that was changed', () => {
  const { sources, inlined } = loadedBy(
    [
      "import assert from 'node:assert/strict';",
      "import { readFileSync, rmSync } from 'node:fs';",
      "const { loadItemCatalog } = await import('@r0cksolid/emerald-core/loader');",
      "const core = import.meta.resolve('@r0cksolid/emerald-core/package.json');",
      'for (const name of Object.keys(loadItemCatalog())) {',
      '  const file = new URL(`data/${name}.json`, core);',
      '  const shipped = readFileSync(file);',
      '  // Removed before it is written, since pnpm may link an installed file to its shared store.',
      '  const replace = (content) => { rmSync(file, { force: true }); writeFileSync(file, content); };',
      '  assert.ok(loadItemCatalog()[name]);',
      '  try {',
      '    replace(`${shipped} `);',
      '    assert.throws(() => loadItemCatalog()[name], { message: `The data file ${name}.json of @r0cksolid/emerald-core is not the one this version ships.` });',
      '  } finally {',
      '    replace(shipped);',
      '  }',
      '}',
    ].join('\n'),
  )
  expect(sources).toContain('loader.ts')
  expect(sources.filter((source) => /schemas?\.ts$/.test(source))).toEqual([])
  expect(inlined).toEqual([])
})

// A bundler can leave out a file nothing is used from, but not a schema that shares one with a query.
test('the installed core keeps the code of the ways and the plan apart from Zod and the schemas', () => {
  const { sources, inlined } = loadedBy(
    "await import(new URL('dist/queries.mjs', import.meta.resolve('@r0cksolid/emerald-core/package.json')));",
  )
  expect(sources).toEqual(expect.arrayContaining(['ways/ways.ts', 'plan/plan.ts']))
  expect(sources.filter((source) => /schemas?\.ts$/.test(source))).toEqual([])
  expect(inlined).toEqual([])
})

test("the installed core's and icons' declarations keep their real types", () => {
  // Each @ts-expect-error is unused, and fails the check, if its type became `any`.
  writeFileSync(
    join(consumer, 'consumer.mts'),
    [
      "import { createItemCatalog, itemWays } from '@r0cksolid/emerald-core';",
      "import { itemPlan } from '@r0cksolid/emerald-core/plan';",
      "import { ItemSummarySchema, createItems, createLore } from '@r0cksolid/emerald-core/items';",
      "import itemsData from '@r0cksolid/emerald-core/data/items.json' with { type: 'json' };",
      "import loreData from '@r0cksolid/emerald-core/data/lore.json' with { type: 'json' };",
      "import { z } from 'zod';",
      "import data from '@r0cksolid/emerald-core/data/greenhouse.json' with { type: 'json' };",
      "import levelsData from '@r0cksolid/emerald-core/data/levels.json' with { type: 'json' };",
      "import lootData from '@r0cksolid/emerald-core/data/loot.json' with { type: 'json' };",
      "import shardsData from '@r0cksolid/emerald-core/data/shards.json' with { type: 'json' };",
      "import npcsData from '@r0cksolid/emerald-core/data/npcs.json' with { type: 'json' };",
      "import petsData from '@r0cksolid/emerald-core/data/pets.json' with { type: 'json' };",
      "import recipesData from '@r0cksolid/emerald-core/data/recipes.json' with { type: 'json' };",
      "import mobsData from '@r0cksolid/emerald-core/data/mobs.json' with { type: 'json' };",
      "import metaData from '@r0cksolid/emerald-core/data/meta.json' with { type: 'json' };",
      "import { createGreenhouse } from '@r0cksolid/emerald-core/greenhouse';",
      "import { createLevels } from '@r0cksolid/emerald-core/levels';",
      "import { createLoot } from '@r0cksolid/emerald-core/loot';",
      "import { createShards } from '@r0cksolid/emerald-core/shards';",
      "import { createNpcs } from '@r0cksolid/emerald-core/npcs';",
      "import { createPets } from '@r0cksolid/emerald-core/pets';",
      "import { createRecipes } from '@r0cksolid/emerald-core/recipes';",
      "import { createMobs } from '@r0cksolid/emerald-core/mobs';",
      "import { createIcons } from '@r0cksolid/emerald-icons';",
      "import iconsData from '@r0cksolid/emerald-icons/data/icons.json' with { type: 'json' };",
      "import { loadIcons } from '@r0cksolid/emerald-icons/loader';",
      "import { loadItemCatalog } from '@r0cksolid/emerald-core/loader';",
      'const catalog = loadItemCatalog();',
      "const plan = itemPlan(catalog, 'REFINED_DIAMOND');",
      "const ways = itemWays(catalog, 'REFINED_DIAMOND');",
      '// @ts-expect-error A plan lists its steps.',
      'const steps: number = plan.steps;',
      '// @ts-expect-error Ways are read-only.',
      'ways[0] = ways[0];',
      "// @ts-expect-error An item's rarity is one of a few words.",
      "const rarity: number | undefined = catalog.items.get('HYPERION')?.rarity;",
      'const answer = z.object({ items: z.array(ItemSummarySchema) }).parse({ items: [] });',
      "// @ts-expect-error A schema composed by the consumer's Zod keeps the core's types.",
      'const composed: number = answer.items[0].id;',
      // Fails if the type became `unknown`, which the line above lets through.
      'const id: string = answer.items[0].id;',
      '// The data file fits its create function only while its declaration names the real types.',
      'const items = createItems(itemsData);',
      'const lore = createLore(loreData);',
      'const greenhouse = createGreenhouse(data);',
      'const levels = createLevels(levelsData);',
      'const loot = createLoot(lootData);',
      'const shards = createShards(shardsData);',
      'const npcs = createNpcs(npcsData);',
      'const pets = createPets(petsData);',
      'const recipes = createRecipes(recipesData);',
      'const mobs = createMobs(mobsData);',
      'const whole = createItemCatalog({ items: itemsData, lore: loreData, greenhouse: data, levels: levelsData, loot: lootData, shards: shardsData, npcs: npcsData, pets: petsData, recipes: recipesData, mobs: mobsData, meta: metaData });',
      'const icons = createIcons(iconsData);',
      "// @ts-expect-error An item's icon is a picture, a head or none.",
      "const icon: number = (await loadIcons(null)).iconOf('DIAMOND');",
      '// The core and the icons agree on the stat table they share.',
      "const glyphs = icons.itemGlyphs({ displayName: '', lore: [] }, { stats: [] }, catalog.lore.statStyles());",
      '// @ts-expect-error A data file keeps the types of its records.',
      'const surface: number = data.plants[0]?.surface;',
      'export { steps, rarity, composed, id, items, lore, greenhouse, levels, loot, shards, npcs, pets, recipes, mobs, whole, icon, glyphs, surface };',
      '',
    ].join('\n'),
  )
  for (const resolution of [{ module: 'nodenext' }, { module: 'preserve', moduleResolution: 'bundler' }]) {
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
    )
    succeed(process.execPath, [join(repository, 'node_modules/typescript/bin/tsc'), '-p', consumer], consumer)
  }
})
