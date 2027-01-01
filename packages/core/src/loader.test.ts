import { spawnSync } from 'node:child_process'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { GreenhouseDataSchema } from './greenhouse/schema.ts'
import { LevelsDataSchema } from './levels/schema.ts'
import { LootDataSchema } from './loot/schema.ts'
import { ShardsDataSchema } from './shards/schema.ts'
import { NpcsDataSchema } from './npcs/schema.ts'
import { PetsDataSchema } from './pets/schema.ts'
import { RecipesDataSchema } from './recipes/schema.ts'
import { MobsDataSchema } from './mobs/schema.ts'
import { committedDataDirectory, loadItemCatalog } from './loader.ts'
import type { Item } from './model.ts'
import { MetaSchema, SnapshotSchema } from './snapshot.ts'
import type { Meta, Snapshot } from './snapshot.ts'
import { SCHEMA_VERSION } from './shared/schema-version.ts'

const fixture = fileURLToPath(new URL('../testing/snapshot/', import.meta.url))

describe('loadItemCatalog', () => {
  it('rejects malformed metadata, naming the file and only the first problem in it', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-invalid-meta-'))
    try {
      await cp(fixture, directory, { recursive: true })
      const path = join(directory, 'snapshot.meta.json')
      const meta = JSON.parse(await readFile(path, 'utf8'))
      meta.counts.items = -1
      meta.counts.shards = -1
      await writeFile(path, JSON.stringify(meta))
      await expect(loadItemCatalog(directory)).rejects.toThrow(
        new Error(
          'Invalid item-catalog records in snapshot.meta.json.\n✖ Too small: expected number to be >=0\n  → at counts.items',
        ),
      )
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  // Zod's records skip this key, so its value would reach the catalog unchecked.
  it('rejects a record with a `__proto__` key', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-proto-key-'))
    try {
      await cp(fixture, directory, { recursive: true })
      const path = join(directory, 'snapshot.json')
      const snapshot = JSON.parse(await readFile(path, 'utf8'))
      // Parsed, because an object literal would set the prototype instead.
      snapshot.stats = JSON.parse('{ "__proto__": 42 }')
      await writeFile(path, JSON.stringify(snapshot))
      await expect(loadItemCatalog(directory)).rejects.toThrow(
        'Invalid item-catalog records in snapshot.json.\n✖ It holds a `__proto__` key',
      )
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('rejects a stat table with an unknown colour code', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-stat-table-'))
    try {
      await cp(fixture, directory, { recursive: true })
      const path = join(directory, 'snapshot.json')
      const snapshot = JSON.parse(await readFile(path, 'utf8'))
      await writeFile(path, JSON.stringify({ ...snapshot, stats: { Strength: { colour: 'g' } } }))
      await expect(loadItemCatalog(directory)).rejects.toThrow(/Invalid/)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('rejects the retired layered-texture snapshot before indexing', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-old-snapshot-'))
    try {
      await cp(fixture, directory, { recursive: true })
      const path = join(directory, 'snapshot.json')
      const snapshot = JSON.parse(await readFile(path, 'utf8'))
      await writeFile(path, JSON.stringify({ ...snapshot, schemaVersion: 2 }))
      await expect(loadItemCatalog(directory)).rejects.toThrow(/schema version/)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('answers meta and items from the fixture snapshot', async () => {
    const data = await loadItemCatalog(fixture)

    expect(data.meta.neuRevision).toBe('f1x7ure0000000000000000000000000000000001')
    expect(data.meta.importedAt).toBe('2026-01-03T00:00:00Z')
    // The annotation is a compile-time check: a contract that reuses the model
    // schemas must accept a lookup result as it is.
    const item: Item | undefined = data.item('REFINED_DIAMOND')
    expect(item).toMatchObject({
      displayName: 'Refined Diamond',
      rarity: 'EPIC',
    })
  })

  it("answers a pet with its placeholders' values at both ends of its level range", async () => {
    const data = await loadItemCatalog(fixture)

    expect(data.pets.get('ARMADILLO;2')?.levels).toEqual({
      min: 1,
      max: 100,
      values: {
        DEFENSE: { atMin: 2, atMax: 200 },
        '0': { atMin: 59.8, atMax: 40 },
      },
    })
    expect(data.pets.get('GOLDEN_DRAGON;4')?.levels).toMatchObject({
      min: 101,
      max: 200,
      values: { STRENGTH: { atMin: 25, atMax: 50 } },
    })
  })

  it.each([
    'snapshot.json',
    'snapshot.meta.json',
    'greenhouse.json',
    'levels.json',
    'loot.json',
    'shards.json',
    'npcs.json',
    'pets.json',
    'recipes.json',
    'mobs.json',
  ])('rejects %s written in an unsupported schema version', async (name) => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-items-'))
    try {
      await cp(fixture, directory, { recursive: true })
      const content: Snapshot | Meta = JSON.parse(await readFile(join(directory, name), 'utf8'))
      await writeFile(
        join(directory, name),
        // The format before this build, such as a snapshot written before a model change.
        JSON.stringify({ ...content, schemaVersion: SCHEMA_VERSION - 1 }),
      )

      await expect(loadItemCatalog(directory)).rejects.toThrow(
        `Unsupported item-catalog schema version ${SCHEMA_VERSION - 1} in ${name}; this build reads version ${SCHEMA_VERSION}.`,
      )
    } finally {
      await rm(directory, { recursive: true })
    }
  })

  it.each([
    'snapshot.json',
    'snapshot.meta.json',
    'greenhouse.json',
    'levels.json',
    'loot.json',
    'shards.json',
    'npcs.json',
    'pets.json',
    'recipes.json',
    'mobs.json',
  ])('names %s when it cannot be parsed', async (name) => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-items-'))
    try {
      await cp(fixture, directory, { recursive: true })
      const content = await readFile(join(directory, name), 'utf8')
      // A file cut short, as an interrupted write or a bad hand edit leaves it.
      await writeFile(join(directory, name), content.slice(0, 20))

      const failure = loadItemCatalog(directory)
      await expect(failure).rejects.toThrow(`Item-catalog file ${name} could not be parsed`)
      await expect(failure).rejects.toHaveProperty('cause', expect.any(SyntaxError))
    } finally {
      await rm(directory, { recursive: true })
    }
  })
})

describe('committed snapshot', () => {
  const committed = fileURLToPath(new URL('../data/', import.meta.url))

  // Only facts that a data refresh keeps: an emerald is crafted from its block and
  // traded for by villagers, whatever else NEU adds. Reading the full snapshot takes seconds,
  // more under a full parallel test run.
  it('loads and answers lookups', async () => {
    const data = await loadItemCatalog(committed)

    expect(data.meta.neuRevision).toMatch(/^[0-9a-f]{40}$/)
    expect(data.meta.counts.items).toBeGreaterThan(0)
    expect(data.item('EMERALD')).toMatchObject({ displayName: 'Emerald' })
    expect(data.recipes.recipesFor('EMERALD').map((recipe) => recipe.kind)).toEqual(
      expect.arrayContaining(['craft', 'trade']),
    )
  }, 20_000)

  // The loader trusts the files, so a model change without a new import fails here.
  it.each([
    ['snapshot.json', SnapshotSchema],
    ['snapshot.meta.json', MetaSchema],
  ])('%s fits the model', async (name, schema) => {
    const content: unknown = JSON.parse(await readFile(join(committed, name), 'utf8'))

    expect(schema.safeParse(content).error?.issues).toBeUndefined()
  })
})

describe('committedDataDirectory', () => {
  it('names the committed data directory', () => {
    expect(committedDataDirectory()).toBe(fileURLToPath(new URL('../data/', import.meta.url)))
  })

  // A bundle that inlines the loader and reads a snapshot of its own may run where
  // `@r0cksolid/emerald-core` isn't installed, so importing the entry must not look the
  // package up.
  it('is not resolved while the loader entry is imported', () => {
    const hook = [
      "import { registerHooks } from 'node:module';",
      'registerHooks({ resolve(specifier, context, next) {',
      "  if (specifier === '@r0cksolid/emerald-core/package.json') throw new Error('resolved @r0cksolid/emerald-core');",
      '  return next(specifier, context);',
      '} });',
    ].join('\n')
    const loader = new URL('./loader.ts', import.meta.url).href
    const result = spawnSync(
      process.execPath,
      [
        '--import',
        `data:text/javascript,${encodeURIComponent(hook)}`,
        '--input-type=module',
        '--eval',
        `await import(${JSON.stringify(loader)});`,
      ],
      { encoding: 'utf8' },
    )

    expect(result.stderr).not.toContain('resolved @r0cksolid/emerald-core')
    expect(result.status).toBe(0)
  })
})

describe('fixture snapshot', () => {
  it.each([
    ['snapshot.json', SnapshotSchema],
    ['snapshot.meta.json', MetaSchema],
    ['greenhouse.json', GreenhouseDataSchema],
    ['levels.json', LevelsDataSchema],
    ['loot.json', LootDataSchema],
    ['shards.json', ShardsDataSchema],
    ['npcs.json', NpcsDataSchema],
    ['pets.json', PetsDataSchema],
    ['recipes.json', RecipesDataSchema],
    ['mobs.json', MobsDataSchema],
  ])('%s validates against its schema', async (name, schema) => {
    const content: unknown = JSON.parse(await readFile(join(fixture, name), 'utf8'))

    expect(schema.safeParse(content).error?.issues).toBeUndefined()
  })
})
