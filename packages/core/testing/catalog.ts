import { readFileSync } from 'node:fs'
import { MetaSchema, SCHEMA_VERSION, createItemCatalog, familyTags } from '../src/index.ts'
import type {
  CatalogData,
  CatalogOptions,
  DigitTable,
  Item,
  ItemCatalog,
  ItemRecipe,
  Meta,
  Snapshot,
} from '../src/index.ts'
import type { DropSource, MobsData, MobVariantRecord, StoredDropSource } from '../src/mobs/index.ts'

/**
 * Provenance for catalogs built in tests: the snapshot fixture's meta, so a schema change
 * edits that one file. It is checked strictly, as the loader checks a meta, so a stale
 * fixture fails rather than being converted. Nothing checks it against the records a test
 * names.
 */
function readFixtureMeta(): Meta {
  const meta: unknown = JSON.parse(readFileSync(new URL('snapshot/snapshot.meta.json', import.meta.url), 'utf8'))
  return MetaSchema.parse(meta)
}
const FIXTURE_META = readFixtureMeta()

/** The made-up asset every digit of a test catalog names. */
export const TEST_DIGIT_ASSET = 'b'.repeat(64)

/** The digit table of catalogs built in tests. */
const DIGIT_TABLE: DigitTable = {
  '0': TEST_DIGIT_ASSET,
  '1': TEST_DIGIT_ASSET,
  '2': TEST_DIGIT_ASSET,
  '3': TEST_DIGIT_ASSET,
  '4': TEST_DIGIT_ASSET,
  '5': TEST_DIGIT_ASSET,
  '6': TEST_DIGIT_ASSET,
  '7': TEST_DIGIT_ASSET,
  '8': TEST_DIGIT_ASSET,
  '9': TEST_DIGIT_ASSET,
}

/**
 * Splits drop sources as the catalog answers them into the mob variants and drops that
 * `mobs.json` stores.
 *
 * @param dropSources - The drop sources, any number of them per mob variant.
 * @returns One variant per mob id, and a drop per drop source.
 * @throws Error when two drop sources give one mob id different variants.
 */
function storedDrops(dropSources: ReadonlyArray<DropSource>): Pick<MobsData, 'variants' | 'drops'> {
  const variants = new Map<string, MobVariantRecord>()
  const drops = dropSources.map(({ item, mob, mobRequirements, ...details }): StoredDropSource => {
    const variant = { ...mob, requirements: mobRequirements }
    const known = variants.get(mob.id)
    if (known && JSON.stringify(known) !== JSON.stringify(variant)) {
      throw new Error(`The test gives mob ${mob.id} two different variants.`)
    }
    variants.set(mob.id, variant)
    return { item, mob: mob.id, ...details }
  })
  return { variants: [...variants.values()], drops }
}

/**
 * Builds a catalog in memory from the records a test names; every other list is empty.
 * Drop sources and recipes are named as the catalog answers them, and stored as the data
 * files hold them: an NPC's offer, one of the recipes, as a record of `npcs.json`, and a Kat
 * upgrade as one of `pets.json`, which also holds each item with a `petType`
 * unless the test gives its own pets.
 *
 * @param records - The snapshot records to index, and the records of `levels.json`,
 * `loot.json` and `shards.json` under `levels`, `loot` and `shards`.
 * @param options - What to build the catalog with, as `createItemCatalog` takes it.
 */
export function testCatalog(
  {
    dropSources = [],
    items = [],
    levels,
    loot,
    pets,
    recipes = [],
    shards = [],
    ...records
  }: Partial<
    Omit<Snapshot, 'schemaVersion'> & {
      dropSources: ReadonlyArray<DropSource>
      recipes: ReadonlyArray<ItemRecipe>
      levels: Partial<CatalogData['levels']>
      loot: Pick<CatalogData['loot'], 'rows'>
      pets: CatalogData['pets']['pets']
      shards: CatalogData['shards']['shards']
    }
  > = {},
  options?: CatalogOptions,
): ItemCatalog {
  const families = familyTags(items)
  const snapshot: Snapshot = {
    schemaVersion: SCHEMA_VERSION,
    items,
    collections: [],
    minedBlocks: [],
    glyphs: {},
    digits: DIGIT_TABLE,
    stats: {},
    ...records,
  }
  return createItemCatalog(
    {
      snapshot,
      meta: FIXTURE_META,
      greenhouse: { schemaVersion: SCHEMA_VERSION, mutations: [], plants: [] },
      levels: {
        schemaVersion: SCHEMA_VERSION,
        slayers: [],
        catacombs: { levels: [50], overflowXp: 75 },
        floorXp: [],
        skillActions: [],
        ...levels,
      },
      loot: { schemaVersion: SCHEMA_VERSION, rows: [], ...loot },
      shards: { schemaVersion: SCHEMA_VERSION, shards },
      npcs: {
        schemaVersion: SCHEMA_VERSION,
        places: [],
        offers: recipes.filter((recipe) => recipe.kind === 'npc'),
      },
      pets: {
        schemaVersion: SCHEMA_VERSION,
        pets:
          pets ??
          items.flatMap(({ id, petType, lore }) => {
            const family = families.get(id)
            return petType === undefined ? [] : [{ id, ...(family && { family }), lore }]
          }),
        upgrades: recipes.filter((recipe) => recipe.kind === 'kat'),
      },
      recipes: {
        schemaVersion: SCHEMA_VERSION,
        recipes: recipes.filter((recipe) => recipe.kind !== 'kat' && recipe.kind !== 'npc'),
      },
      mobs: { schemaVersion: SCHEMA_VERSION, ...storedDrops(dropSources) },
    },
    options,
  )
}

/** An item with one line of lore, no wiki links and no icon. */
export const testItem = (id: string, displayName: string, rarity: Item['rarity'] = 'RARE'): Item => ({
  id,
  displayName,
  rarity,
  lore: ['A line of lore.'],
  wikiLinks: [],
  icon: { kind: 'none' },
})
