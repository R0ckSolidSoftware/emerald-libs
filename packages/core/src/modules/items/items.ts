import type { DeepReadonly } from '../../shared/deep-readonly.ts'
import { groupBy } from '../../shared/group-by.ts'
import { DEFAULT_LEVEL_STYLE } from '../../shared/level-style.ts'
import type { LevelStyle } from '../../shared/level-style.ts'
import { once, onceEach } from '../../shared/once.ts'
import type { Collection, ItemRecord, ItemsData, MinedBlock, RelatedItem, SearchPage } from './schema.ts'
import { searchIndex, searchPage, shownNameOf, summaryOf } from './search.ts'
import type { SearchFilter } from './search.ts'

/**
 * Lookups over the items' names, categories and families, and how each is gathered. Results are
 * shared with every caller; they are read-only types, not frozen objects.
 */
export type Items = {
  /** Every item's summary, as {@link Items.get} answers it, in the data's order. */
  readonly all: () => DeepReadonly<Array<RelatedItem>>
  /** One item's summary, with its family when it has one, or `undefined` for an id that is no item. */
  readonly get: (itemId: string) => DeepReadonly<RelatedItem> | undefined
  /**
   * An item's name as the game writes it, without formatting codes: with any game glyph, which
   * only a page that draws glyphs can show, and `Enchanted Book` for every enchanted book.
   * `undefined` for an id that is no item. To name an item anywhere else, use the `displayName`
   * {@link Items.get} answers.
   */
  readonly gameNameOf: (itemId: string) => string | undefined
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
  /**
   * Whether another item has the same shown name, its summary's `displayName` in these
   * lookups' level style, such as each tier of a pet, or `ADAPTIVE_BELT` and
   * `STARRED_ADAPTIVE_BELT`. Text that names items by their shown names needs something
   * more for these, such as the id. An unknown id answers false.
   */
  readonly sharesName: (itemId: string) => boolean
  /** An item's collection, naming its skill; `undefined` for an item no collection counts. */
  readonly collectionOf: (itemId: string) => DeepReadonly<Collection> | undefined
  /** Every mined block that drops the item, in the data's order. */
  readonly minedBlocksFor: (itemId: string) => DeepReadonly<Array<MinedBlock>>
  /** How the shown names write a level; pass it to `familyVariants`. */
  readonly levelStyle: () => LevelStyle
}

/** The choices the items' lookups are built with. */
export type ItemsOptions = {
  /**
   * How the shown names of runes, enchanted books and minions write a level. Defaults to
   * `roman`, the game's own. Every other name, and lore, keep the game's text in either style.
   */
  readonly levels?: LevelStyle | undefined
}

/**
 * Builds the items' lookups, each index on first use.
 *
 * @param records - The content of `items.json`, which the importer checked. The lookups trust
 * it, so other records must pass `ItemsDataSchema`, no two items may share an id, no two
 * collections an item, and the members of a family must share their category.
 * @param options - What to build them with; see {@link ItemsOptions}.
 */
export function createItems(
  { items, collections, minedBlocks }: Omit<ItemsData, 'schemaVersion'>,
  { levels = DEFAULT_LEVEL_STYLE }: ItemsOptions = {},
): Items {
  const byId = once(() => new Map(items.map((record) => [record.id, record])))
  const search = once(() => searchIndex(items, levels))
  const byName = once(() => groupBy(items, (record) => [shownNameOf(record, levels)]))
  const byCollected = once(() => new Map(collections.map((collection) => [collection.item, collection])))
  const byDrop = once(() => groupBy(minedBlocks, ({ drop }) => [drop]))
  const related = (record: ItemRecord): RelatedItem => ({
    ...summaryOf(record, levels),
    ...(record.family && { family: record.family }),
  })
  return {
    all: once(() => items.map(related)),
    get: onceEach((itemId) => {
      const record = byId().get(itemId)
      return record && related(record)
    }),
    gameNameOf: (itemId) => byId().get(itemId)?.displayName,
    search: (query, limit, offset, filter) => searchPage(search(), query, limit, offset, filter),
    sharesName: (itemId) => {
      const record = byId().get(itemId)
      return record !== undefined && (byName().get(shownNameOf(record, levels))?.length ?? 0) > 1
    },
    collectionOf: (itemId) => byCollected().get(itemId),
    minedBlocksFor: (itemId) => byDrop().get(itemId) ?? [],
    levelStyle: () => levels,
  }
}
