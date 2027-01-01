import { z } from 'zod'
import type { CatalogData } from './catalog.ts'
import { GreenhouseDataSchema } from './greenhouse/schema.ts'
import { LevelsDataSchema } from './levels/schema.ts'
import { LootDataSchema } from './loot/schema.ts'
import { ShardsDataSchema } from './shards/schema.ts'
import { NpcsDataSchema } from './npcs/schema.ts'
import { PetsDataSchema } from './pets/schema.ts'
import { RecipesDataSchema } from './recipes/schema.ts'
import { MobsDataSchema } from './mobs/schema.ts'
import { MetaSchema, SnapshotSchema } from './snapshot.ts'

/**
 * Whether parsed JSON holds a `__proto__` key at any depth. Zod's records skip that key
 * without checking its value, so content kept after a check must not hold one. The
 * importer's `checked.ts` has the same rule, since the core's entries don't export it.
 */
const holdsProtoKey = (content: unknown): boolean =>
  typeof content === 'object' &&
  content !== null &&
  (Object.hasOwn(content, '__proto__') || Object.values(content).some(holdsProtoKey))

/**
 * Checks a parsed file against its schema, throwing an error that names the file and the
 * first thing wrong with it: a broken snapshot can hold thousands.
 */
function check<Schema extends z.ZodType>(
  schema: Schema,
  content: unknown,
  name: string,
): asserts content is z.infer<Schema> {
  const { error } = schema.safeParse(content)
  const problem = error
    ? z.prettifyError({ issues: error.issues.slice(0, 1) })
    : holdsProtoKey(content) && '✖ It holds a `__proto__` key'
  if (problem) {
    throw new Error(`Invalid item-catalog records in ${name}.\n${problem}`)
  }
}

/**
 * Checks each parsed data file against its schema.
 *
 * @returns The files' own content, not Zod's copy of it, whose keys follow the schema's
 * order rather than the file's and whose arrays are frozen.
 * @throws Error naming the first invalid file, and the first problem in it.
 */
export function checkRecords({
  snapshot,
  meta,
  greenhouse,
  levels,
  loot,
  shards,
  npcs,
  pets,
  recipes,
  mobs,
}: {
  snapshot: unknown
  meta: unknown
  greenhouse: unknown
  levels: unknown
  loot: unknown
  shards: unknown
  npcs: unknown
  pets: unknown
  recipes: unknown
  mobs: unknown
}): CatalogData {
  check(SnapshotSchema, snapshot, 'snapshot.json')
  check(MetaSchema, meta, 'snapshot.meta.json')
  check(GreenhouseDataSchema, greenhouse, 'greenhouse.json')
  check(LevelsDataSchema, levels, 'levels.json')
  check(LootDataSchema, loot, 'loot.json')
  check(ShardsDataSchema, shards, 'shards.json')
  check(NpcsDataSchema, npcs, 'npcs.json')
  check(PetsDataSchema, pets, 'pets.json')
  check(RecipesDataSchema, recipes, 'recipes.json')
  check(MobsDataSchema, mobs, 'mobs.json')
  return { snapshot, meta, greenhouse, levels, loot, shards, npcs, pets, recipes, mobs }
}
