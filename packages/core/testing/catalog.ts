import { readFileSync } from 'node:fs'
import { MetaSchema, SCHEMA_VERSION, createItemCatalog, toRoman } from '../src/index.ts'
import type { CatalogData, CatalogOptions, ItemCatalog, ItemRecipe, Meta } from '../src/index.ts'
import type { FamilyTag, ItemRecord, LoreRecord, Rarity } from '../src/items/index.ts'
import type { DropSource, MobsData, MobVariantRecord, StoredDropSource } from '../src/mobs/index.ts'

/**
 * Provenance for catalogs built in tests: the fixture's meta, so a schema change edits that one
 * file. Nothing checks it against the records a test names.
 */
function readFixtureMeta(): Meta {
  const meta: unknown = JSON.parse(readFileSync(new URL('snapshot/meta.json', import.meta.url), 'utf8'))
  return MetaSchema.parse(meta)
}
const FIXTURE_META = readFixtureMeta()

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

/** An item as a test names it: its record in `items.json`, with what `lore.json` says of it. */
export type TestItem = ItemRecord & Partial<Pick<LoreRecord, 'wikiLinks'>> & { readonly lore?: LoreRecord['lines'] }

/**
 * Builds a catalog in memory from the records a test names; every other list is empty.
 * Drop sources and recipes are named as the catalog answers them, and stored as the data
 * files hold them: an item's lore as a record of `lore.json`, an NPC's offer, one of the
 * recipes, as one of `npcs.json`, and a Kat upgrade as one of `pets.json`, which also holds
 * each item of category `pet` unless the test gives its own pets.
 *
 * @param records - The records to index. Those of `levels.json`, `loot.json` and `shards.json`
 * are under `levels`, `loot` and `shards`.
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
    stats = {},
    collections = [],
    minedBlocks = [],
  }: Partial<
    Pick<CatalogData['items'], 'collections' | 'minedBlocks'> & {
      items: ReadonlyArray<TestItem>
      stats: CatalogData['lore']['stats']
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
  return createItemCatalog(
    {
      meta: FIXTURE_META,
      items: {
        schemaVersion: SCHEMA_VERSION,
        items: items.map(({ lore: _lore, wikiLinks: _wikiLinks, ...record }) => record),
        collections,
        minedBlocks,
      },
      lore: {
        schemaVersion: SCHEMA_VERSION,
        lore: items.map(({ id, category, lore = [], wikiLinks = [] }) => ({
          id,
          lines: lore,
          wikiLinks,
          ...(category === 'pet' && { pet: true }),
        })),
        stats,
      },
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
          items.flatMap(({ id, category, family, lore = [] }) =>
            category === 'pet' ? [{ id, ...(family && { family }), lore }] : [],
          ),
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

/** An ordinary item, in no family and without lore. */
export const testItem = (id: string, displayName: string, rarity: Rarity = 'RARE'): TestItem => ({
  id,
  displayName,
  rarity,
  category: 'item',
})

/** The tag of a family member whose id is the family's, a separator, then the member's order. */
function familyOf(kind: FamilyTag['kind'], id: string, base: string): FamilyTag {
  const [, family, order] = /^(.+?)(?:;|_GENERATOR_)([0-9]+)$/.exec(id) ?? []
  return { kind, key: `${kind}:${family}`, base, order: Number(order) }
}

/** A pet, such as `testPet('BEE;4', 'Bee', 'LEGENDARY')`. */
export const testPet = (id: string, name: string, rarity?: Rarity): TestItem => ({
  ...testItem(id, name, rarity),
  category: 'pet',
  family: familyOf('pet', id, name),
})

/** A minion, such as `testMinion('ACACIA_GENERATOR_2', 'Acacia Minion')`, named with its tier. */
export function testMinion(id: string, base: string, rarity?: Rarity): TestItem {
  const family = familyOf('minion', id, base)
  return { ...testItem(id, `${base} ${toRoman(family.order)}`, rarity), category: 'minion', family }
}

/**
 * An enchanted book, such as `testBook('SMITE;7', 'Smite')`, its name with its level in its lore.
 *
 * @param effect - The lore after the name.
 */
export function testBook(id: string, base: string, rarity?: Rarity, effect: ReadonlyArray<string> = []): TestItem {
  const family = familyOf('book', id, base)
  const shownName = `${base} ${toRoman(family.order)}`
  return {
    ...testItem(id, 'Enchanted Book', rarity),
    shownName,
    category: 'enchantedBook',
    family,
    lore: ['Combinable in Anvil', '', shownName, ...effect],
  }
}
