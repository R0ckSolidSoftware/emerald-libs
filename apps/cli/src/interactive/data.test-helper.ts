import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { MetaSchema, SnapshotSchema } from '@r0cksolid/emerald-core'
import type { CatalogData } from '@r0cksolid/emerald-core'
import { GreenhouseDataSchema } from '@r0cksolid/emerald-core/greenhouse'
import { LevelsDataSchema } from '@r0cksolid/emerald-core/levels'
import { LootDataSchema } from '@r0cksolid/emerald-core/loot'
import { ShardsDataSchema } from '@r0cksolid/emerald-core/shards'
import { NpcsDataSchema } from '@r0cksolid/emerald-core/npcs'
import { PetsDataSchema } from '@r0cksolid/emerald-core/pets'
import { RecipesDataSchema } from '@r0cksolid/emerald-core/recipes'
import { MobsDataSchema } from '@r0cksolid/emerald-core/mobs'

/** Every data file in a directory, for a test that builds a catalog over changed records. */
export async function readData(directory: string): Promise<CatalogData> {
  const read = (name: string) => readFile(join(directory, name), 'utf8')
  return {
    snapshot: SnapshotSchema.parse(JSON.parse(await read('snapshot.json'))),
    meta: MetaSchema.parse(JSON.parse(await read('snapshot.meta.json'))),
    greenhouse: GreenhouseDataSchema.parse(JSON.parse(await read('greenhouse.json'))),
    levels: LevelsDataSchema.parse(JSON.parse(await read('levels.json'))),
    loot: LootDataSchema.parse(JSON.parse(await read('loot.json'))),
    shards: ShardsDataSchema.parse(JSON.parse(await read('shards.json'))),
    npcs: NpcsDataSchema.parse(JSON.parse(await read('npcs.json'))),
    pets: PetsDataSchema.parse(JSON.parse(await read('pets.json'))),
    recipes: RecipesDataSchema.parse(JSON.parse(await read('recipes.json'))),
    mobs: MobsDataSchema.parse(JSON.parse(await read('mobs.json'))),
  }
}
