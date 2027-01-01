import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { loadItemCatalog } from './loader.ts'
import type { Snapshot } from './snapshot.ts'

const committed = fileURLToPath(new URL('../data/', import.meta.url))

// Whether a shown name is shared depends on which names the real data repeats, so it is
// checked against the committed snapshot. When a refresh fails here, find out whether the
// data renamed one of these items before changing the assertion.
it('says whether another item shares an item’s shown name', async () => {
  const catalog = await loadItemCatalog(committed, null)

  // The Starred Adaptive Belt and the other Bat pets and the Bat mob share these names.
  expect(catalog.sharesName('ADAPTIVE_BELT')).toBe(true)
  expect(catalog.sharesName('BAT;4')).toBe(true)
  // A book is shown by its enchantment and level, not as "Enchanted Book".
  expect(catalog.sharesName('HYPERION')).toBe(false)
  expect(catalog.sharesName('SHARPNESS;7')).toBe(false)
})

// Island names come from a NEU file of their own, so a refresh that brings an island id
// islands.json does not name fails here.
it('names the island of every committed mob variant that has one', async () => {
  const { islands, mobVariants }: Snapshot = JSON.parse(await readFile(`${committed}snapshot.json`, 'utf8'))

  expect(
    mobVariants.flatMap(({ id, islandId }) =>
      islandId === undefined || Object.hasOwn(islands, islandId) ? [] : [`${id}: ${islandId}`],
    ),
  ).toEqual([])
})
