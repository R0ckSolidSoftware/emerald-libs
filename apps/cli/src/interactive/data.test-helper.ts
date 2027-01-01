import { readFileSync } from 'node:fs'
import { MetaSchema } from '@r0cksolid/emerald-core'
import type { CatalogData } from '@r0cksolid/emerald-core'
import { GreenhouseDataSchema } from '@r0cksolid/emerald-core/greenhouse'
import { LevelsDataSchema } from '@r0cksolid/emerald-core/levels'
import { LootDataSchema } from '@r0cksolid/emerald-core/loot'
import { ShardsDataSchema } from '@r0cksolid/emerald-core/shards'
import { NpcsDataSchema } from '@r0cksolid/emerald-core/npcs'
import { PetsDataSchema } from '@r0cksolid/emerald-core/pets'
import { RecipesDataSchema } from '@r0cksolid/emerald-core/recipes'
import { MobsDataSchema } from '@r0cksolid/emerald-core/mobs'
import { ItemsDataSchema, LoreDataSchema } from '@r0cksolid/emerald-core/items'

/** Every data file in a directory, each checked against its schema. */
function readData(directory: URL): CatalogData {
  const read = (name: string) => readFileSync(new URL(name, directory), 'utf8')
  return {
    items: ItemsDataSchema.parse(JSON.parse(read('items.json'))),
    lore: LoreDataSchema.parse(JSON.parse(read('lore.json'))),
    meta: MetaSchema.parse(JSON.parse(read('meta.json'))),
    greenhouse: GreenhouseDataSchema.parse(JSON.parse(read('greenhouse.json'))),
    levels: LevelsDataSchema.parse(JSON.parse(read('levels.json'))),
    loot: LootDataSchema.parse(JSON.parse(read('loot.json'))),
    shards: ShardsDataSchema.parse(JSON.parse(read('shards.json'))),
    npcs: NpcsDataSchema.parse(JSON.parse(read('npcs.json'))),
    pets: PetsDataSchema.parse(JSON.parse(read('pets.json'))),
    recipes: RecipesDataSchema.parse(JSON.parse(read('recipes.json'))),
    mobs: MobsDataSchema.parse(JSON.parse(read('mobs.json'))),
  }
}

/** The core's fixture of a few records, for a test that builds a catalog over them, changed or not. */
export const fixtureData = (): CatalogData =>
  readData(new URL('../../../../packages/core/testing/snapshot/', import.meta.url))

/** The data the core ships, for a test that changes some of its records. */
export const committedData = (): CatalogData =>
  readData(new URL('data/', import.meta.resolve('@r0cksolid/emerald-core/package.json')))
