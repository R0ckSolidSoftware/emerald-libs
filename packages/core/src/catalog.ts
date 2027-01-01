import type { Collection } from './collections.ts'
import { createGreenhouse } from './greenhouse/greenhouse.ts'
import type { Greenhouse } from './greenhouse/greenhouse.ts'
import type { GreenhouseData } from './greenhouse/schema.ts'
import { createLevels } from './levels/levels.ts'
import type { Levels } from './levels/levels.ts'
import type { LevelsData } from './levels/schema.ts'
import { createLoot } from './loot/loot.ts'
import type { Loot } from './loot/loot.ts'
import type { LootData } from './loot/schema.ts'
import { createShards } from './shards/shards.ts'
import type { Shards } from './shards/shards.ts'
import type { ShardsData } from './shards/schema.ts'
import { createNpcs } from './npcs/npcs.ts'
import type { Npcs } from './npcs/npcs.ts'
import type { NpcsData } from './npcs/schema.ts'
import { createPets } from './pets/pets.ts'
import type { Pets } from './pets/pets.ts'
import type { PetsData } from './pets/schema.ts'
import { createRecipes } from './recipes/recipes.ts'
import type { Recipes } from './recipes/recipes.ts'
import type { RecipesData } from './recipes/schema.ts'
import { createMobs } from './mobs/mobs.ts'
import type { Mobs } from './mobs/mobs.ts'
import type { MobsData } from './mobs/schema.ts'
import { DEFAULT_LEVEL_STYLE } from './shared/level-style.ts'
import type { LevelStyle } from './shared/level-style.ts'
import type { MinedBlock } from './mined-blocks.ts'
import type { DeepReadonly } from './shared/deep-readonly.ts'
import { groupBy } from './shared/group-by.ts'
import { once, onceEach } from './shared/once.ts'
import type { Item } from './model.ts'
import { searchIndex, searchPage, searchRecords, shownName, summaryOf } from './search.ts'
import type { SearchFilter, SearchRecord } from './search.ts'
import type { SearchPage } from './search-schema.ts'
import type { Meta, Snapshot } from './snapshot.ts'
import type { StatTable } from './stats.ts'
import type { RelatedItem } from './summary.ts'

/**
 * Synchronous lookups over one loaded snapshot.
 *
 * @remarks
 * Unknown ids answer `undefined` or an empty list and never throw. Results are
 * shared with every caller; they are read-only types, not frozen objects.
 */
export type ItemCatalog = {
  /** Provenance and counts of the loaded snapshot. */
  readonly meta: DeepReadonly<Meta>
  /** How this catalog's shown names write a level; pass it to `familyVariants`. */
  readonly levelStyle: () => LevelStyle
  /** Each stat's glyph and colour, by name; see `StatTableSchema`. */
  readonly stats: DeepReadonly<StatTable>
  /** The item with this id. */
  readonly item: (id: string) => DeepReadonly<Item> | undefined
  /** The item's summary, with its family when it has one. */
  readonly summaryOf: (id: string) => RelatedItem | undefined
  /**
   * Whether another item has the same shown name, its summary's `displayName` in this
   * catalog's level style, such as each tier of a pet, or `ADAPTIVE_BELT` and
   * `STARRED_ADAPTIVE_BELT`. Text that names items by their shown names needs something
   * more for these, such as the id. An unknown id answers false.
   */
  readonly sharesName: (id: string) => boolean
  /** An item's collection, naming its skill; `undefined` for an item no collection counts. */
  readonly collectionOf: (id: string) => DeepReadonly<Collection> | undefined
  /** Every mined block that drops the item, in snapshot order. */
  readonly minedBlocksOf: (id: string) => DeepReadonly<Array<MinedBlock>>
  /** The Greenhouse's mutations and plants. */
  readonly greenhouse: Greenhouse
  /** The slayers, the Catacombs level curve, and what gives XP. */
  readonly levels: Levels
  /** The Catacombs' and Kuudra's reward chests, and what they hold. */
  readonly loot: Loot
  /** The attribute shards, and what the Fusion Machine makes of them. */
  readonly shards: Shards
  /** The NPCs: where they stand, and what they sell. */
  readonly npcs: Npcs
  /** The pets: their lore at any level, and the upgrades Kat makes between them. */
  readonly pets: Pets
  /** The crafting, Forge, Anvil and brewing recipes, and the trades. */
  readonly recipes: Recipes
  /** The mobs: their variants, and what each drops. */
  readonly mobs: Mobs
  /**
   * One page of rows for the items whose display name or id best matches the query:
   * at most `limit` rows, best first, after skipping the best `offset` rows. Matching
   * members of one family share a row when there are at least two of them. Every item
   * is scored on each call. A query of nothing but whitespace, underscores and hyphens,
   * or a `limit` of zero or less, answers no rows; a negative `offset` skips nothing.
   *
   * @remarks
   * Equal matches order by display name and then id. Many items share a display name,
   * so only the id tells two results apart. The filter narrows the items before
   * ranking and paging, so pages stay full; a family row holds only the members it
   * keeps. Narrowing the results after the call would leave fewer than `limit`.
   *
   * @param query - What the user typed. Case and apostrophes are ignored, and each run
   * of whitespace, underscores and hyphens reads as one space, none at either end.
   * @param limit - The most rows to return.
   * @param offset - How many of the best rows to skip.
   * @param filter - The categories and rarities to keep; see {@link SearchFilter}.
   * Without it, every item is searchable.
   * @returns The page, with the offset of the next page.
   */
  readonly search: (query: string, limit: number, offset: number, filter?: SearchFilter) => DeepReadonly<SearchPage>
}

/** The choices a catalog is built with. */
export type CatalogOptions = {
  /**
   * How the shown names of runes, enchanted books and minions write a level. Defaults to
   * `roman`, the game's own. Every other name, item records and lore keep the game's text
   * in either style.
   */
  readonly levels?: LevelStyle | undefined
}

/**
 * Indexes records by a key no two of them may share, as `new Map(records.map(entryOf))`
 * would, but without letting a later record silently replace an earlier one.
 *
 * @param kind - What the records are, as the error names them.
 * @param records - The records to index.
 * @param entryOf - Gives the key of a record, from it and its position, and the value
 * stored under that key.
 * @returns The values by key.
 * @throws Error naming the kind and the first key two records share.
 */
function indexUnique<Source, Value>(
  kind: string,
  records: ReadonlyArray<Source>,
  entryOf: (record: Source, position: number) => readonly [string, Value],
): Map<string, Value> {
  const index = new Map<string, Value>()
  records.forEach((record, position) => {
    const [key, value] = entryOf(record, position)
    if (index.has(key)) {
      throw new Error(`The ${kind} ${key} has more than one record.`)
    }
    index.set(key, value)
  })
  return index
}

/** Builds a value at once, so records that break a rule fail the load. */
function now<Value>(build: () => Value): () => Value {
  const value = build()
  return () => value
}

/** The records a catalog indexes. Reading any of them may be the first time it is parsed. */
export type CatalogRecords = {
  readonly snapshot: Snapshot
  /** The item at a position in the snapshot's order. */
  readonly itemAt: (position: number) => Item | undefined
  /** Every item's search record, in the snapshot's order. */
  readonly searchRecords: () => ReadonlyArray<SearchRecord>
}

/** The records of a snapshot parsed whole. */
export function recordsOf(snapshot: Snapshot): CatalogRecords {
  return {
    snapshot,
    itemAt: (position) => snapshot.items[position],
    searchRecords: () => searchRecords(snapshot.items),
  }
}

/**
 * The records a catalog looks up, each property one data file's content. A module's is read
 * once, when its group of lookups is first used, so a getter can parse it then.
 */
export type CatalogData = {
  readonly snapshot: Snapshot
  /** Where the records came from. */
  readonly meta: Meta
  readonly greenhouse: GreenhouseData
  readonly levels: LevelsData
  readonly loot: LootData
  readonly shards: ShardsData
  readonly npcs: NpcsData
  readonly pets: PetsData
  readonly recipes: RecipesData
  readonly mobs: MobsData
}

/**
 * Checks a snapshot in memory and builds its lookups. The importer and package builds
 * use the same integrity checks as the loader. What no check needs, such as recipes and
 * fusion tables, is indexed once on first use.
 *
 * @param data - The records, each file's content having passed its schema check. They are
 * trusted as they are; only the rules below are checked.
 * @param options - What to build it with; see {@link CatalogOptions}.
 * @returns Lookups backed by maps shared across queries.
 * @throws Error naming the first item or collection with more than one record, or a family
 * whose members fall in different categories.
 */
export function createItemCatalog(data: CatalogData, options: CatalogOptions = {}): ItemCatalog {
  const { snapshot } = data
  return indexCatalog(recordsOf(snapshot), data, options, now)
}

/**
 * Builds the catalog's lookups.
 *
 * @param records - The snapshot's records to look up.
 * @param data - Every other file's content.
 * @param options - What to build it with; see {@link CatalogOptions}.
 * @param checked - When to build an index whose build also checks its records: at once, or
 * on first use for records that passed every check when the package was built.
 * @throws Error as {@link createItemCatalog} does, for the checks an index makes.
 */
export function indexCatalog(
  { snapshot, itemAt, searchRecords }: CatalogRecords,
  data: Omit<CatalogData, 'snapshot'>,
  { levels = DEFAULT_LEVEL_STYLE }: CatalogOptions,
  checked: <Value>(build: () => Value) => () => Value,
): ItemCatalog {
  const records = once(searchRecords)
  const positions = checked(() => indexUnique('item', records(), ({ id }, position) => [id, position]))
  /** Looks an item up by id in a list in the snapshot's order. */
  const byId = <Value>(id: string, at: (position: number) => Value) => {
    const position = positions().get(id)
    return position === undefined ? undefined : at(position)
  }
  const item: ItemCatalog['item'] = (id) => byId(id, itemAt)
  const recordOf = (id: string) => byId(id, (position) => records()[position])
  const search = checked(() => searchIndex(records(), levels))
  const nameCounts = once(() => {
    const counts = new Map<string, number>()
    for (const record of records()) {
      const name = shownName(record, levels)
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    return counts
  })
  const collections = checked(() =>
    indexUnique('collection', snapshot.collections, (collection) => [collection.item, collection]),
  )
  const minedBlocks = once(() => groupBy(snapshot.minedBlocks, (block) => [block.drop]))
  const greenhouse = once(() => createGreenhouse(data.greenhouse))
  const levelsGroup = once(() => createLevels(data.levels))
  const loot = once(() => createLoot(data.loot))
  const shards = once(() => createShards(data.shards))
  const npcs = once(() => createNpcs(data.npcs))
  const pets = once(() => createPets(data.pets))
  const recipes = once(() => createRecipes(data.recipes))
  const mobs = once(() => createMobs(data.mobs))

  return {
    meta: data.meta,
    levelStyle: () => levels,
    get stats() {
      return snapshot.stats
    },
    item,
    summaryOf: onceEach((id) => {
      const record = recordOf(id)
      return (
        record && {
          ...summaryOf(record, levels),
          ...(record.family && { family: record.family }),
        }
      )
    }),
    sharesName: (id) => {
      const record = recordOf(id)
      return record !== undefined && (nameCounts().get(shownName(record, levels)) ?? 0) > 1
    },
    collectionOf: (id) => collections().get(id),
    minedBlocksOf: (id) => minedBlocks().get(id) ?? [],
    get greenhouse() {
      return greenhouse()
    },
    get levels() {
      return levelsGroup()
    },
    get loot() {
      return loot()
    },
    get shards() {
      return shards()
    },
    get npcs() {
      return npcs()
    },
    get pets() {
      return pets()
    },
    get recipes() {
      return recipes()
    },
    get mobs() {
      return mobs()
    },
    search: (query, limit, offset, filter) => searchPage(search(), query, limit, offset, filter),
  }
}
