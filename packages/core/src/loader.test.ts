import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { DATA_SCHEMAS } from './data-schemas.ts'
import { loadItemCatalog } from './loader.ts'

describe('loadItemCatalog', () => {
  // Only facts that a data refresh keeps: an emerald is crafted from its block and
  // traded for by villagers, whatever else NEU adds. Checking the files it reads takes seconds
  // under a full parallel test run.
  it('answers from the committed data', () => {
    const catalog = loadItemCatalog()

    expect(catalog.meta.neuRevision).toMatch(/^[0-9a-f]{40}$/)
    expect(catalog.items.get('EMERALD')).toMatchObject({ displayName: 'Emerald' })
    expect(catalog.recipes.recipesFor('EMERALD').map((recipe) => recipe.kind)).toEqual(
      expect.arrayContaining(['craft', 'trade']),
    )
  }, 20_000)
})

// Tests in every package read this copy of a few records.
describe('fixture data', () => {
  it.each(Object.entries(DATA_SCHEMAS))('%s.json fits its schema', async (name, schema) => {
    const content: unknown = JSON.parse(
      await readFile(new URL(`../testing/snapshot/${name}.json`, import.meta.url), 'utf8'),
    )

    expect(schema.safeParse(content).error?.issues).toBeUndefined()
  })
})
