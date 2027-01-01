// The schema of each data file, by the name of the property a catalog reads it as. The file is
// named the same, as in `items.json`.
import type { z } from 'zod'
import type { CatalogData } from './catalog.ts'
import { ItemsDataSchema, LoreDataSchema } from './items/schema.ts'
import { GreenhouseDataSchema } from './greenhouse/schema.ts'
import { LevelsDataSchema } from './levels/schema.ts'
import { LootDataSchema } from './loot/schema.ts'
import { ShardsDataSchema } from './shards/schema.ts'
import { NpcsDataSchema } from './npcs/schema.ts'
import { PetsDataSchema } from './pets/schema.ts'
import { RecipesDataSchema } from './recipes/schema.ts'
import { MobsDataSchema } from './mobs/schema.ts'
import { MetaSchema } from './meta.ts'

export const DATA_SCHEMAS = {
  meta: MetaSchema,
  items: ItemsDataSchema,
  lore: LoreDataSchema,
  greenhouse: GreenhouseDataSchema,
  levels: LevelsDataSchema,
  loot: LootDataSchema,
  shards: ShardsDataSchema,
  npcs: NpcsDataSchema,
  pets: PetsDataSchema,
  recipes: RecipesDataSchema,
  mobs: MobsDataSchema,
} satisfies { readonly [Name in keyof CatalogData]: z.ZodType<CatalogData[Name]> }
