import { createFusion, type ShardOrigins } from './fusion.ts';
import type { Glyph } from './glyphs.ts';
// Types only: `index.ts` re-exports this module, so a value import would be a cycle.
import type {
  DropSource,
  Item,
  Meta,
  Recipe,
  RelatedItem,
  SearchFilter,
  SearchPage,
  Snapshot,
} from './index.ts';
import { searchIndex, searchPage } from './search.ts';
import type { StatTable } from './stats.ts';

/** Makes every nested property and array of a data type read-only. */
type DeepReadonly<T> = T extends object
  ? { readonly [Key in keyof T]: DeepReadonly<T[Key]> }
  : T;

/**
 * Synchronous lookups over one loaded snapshot.
 *
 * @remarks
 * Unknown ids answer `undefined` or an empty list and never throw. Results are
 * shared with every caller; they are read-only types, not frozen objects.
 */
export type ItemCatalog = {
  /** Provenance and counts of the loaded snapshot. */
  readonly meta: DeepReadonly<Meta>;
  /**
   * The game font's glyphs, by character, each with its PNG's size; see {@link Glyph}
   * and `GlyphTableSchema`. Empty when the catalog was built without generated images.
   */
  readonly glyphs: DeepReadonly<Record<string, Glyph>>;
  /** Each stat's glyph and colour, by name; see `StatTableSchema`. */
  readonly stats: DeepReadonly<StatTable>;
  /** The item with this id. */
  readonly item: (id: string) => DeepReadonly<Item> | undefined;
  /** Every recipe that produces the item, in snapshot order. */
  readonly recipesFor: (id: string) => DeepReadonly<Recipe[]>;
  /** Every recipe whose costs include the item. Drop sources are not uses. */
  readonly usesOf: (id: string) => DeepReadonly<Recipe[]>;
  /** Every mob drop of the item, in snapshot order: the mobs that drop it. */
  readonly dropSourcesFor: (id: string) => DeepReadonly<DropSource[]>;
  /**
   * Every drop of the mob the item is, in snapshot order: what it drops, the other
   * direction from `dropSourcesFor`, by each drop source's `mob.itemId`.
   */
  readonly dropsOf: (id: string) => DeepReadonly<DropSource[]>;
  /** The item's summary, with its family when it has one. */
  readonly summaryOf: (id: string) => RelatedItem | undefined;
  /**
   * The shard record of a shard item and the pairs that fuse into it, from the fusion
   * engine's index, built once when the catalog loads; `undefined` for any other item.
   */
  readonly shardOf: (id: string) => DeepReadonly<ShardOrigins> | undefined;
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
  readonly search: (
    query: string,
    limit: number,
    offset: number,
    filter?: SearchFilter,
  ) => DeepReadonly<SearchPage>;
};

/**
 * Indexes each value under every key it names.
 *
 * @param values - The values to index, in the order each group should keep.
 * @param keysOf - Names the keys one value belongs under. A key yielded twice indexes the value twice.
 * @returns The groups by key, each in input order.
 */
function groupBy<Value>(
  values: readonly Value[],
  keysOf: (value: Value) => Iterable<string>,
): Map<string, Value[]> {
  const groups = new Map<string, Value[]>();
  for (const value of values) {
    for (const key of keysOf(value)) {
      const group = groups.get(key);
      if (group) group.push(value);
      else groups.set(key, [value]);
    }
  }
  return groups;
}

/**
 * Indexes a snapshot once into the catalog's lookups. Reads no files: the loader calls it
 * after reading and checking them, and tests and tools call it on records in memory.
 *
 * @param snapshot - A snapshot that has passed its schema check. It is trusted as is.
 * @param meta - Its provenance, likewise checked.
 * @param glyphs - The glyph table with each glyph's size, or an empty one when there are
 * no generated images.
 * @returns Lookups backed by maps built during this call.
 * @throws Error naming the family when its members fall in different categories.
 */
export function createItemCatalog(
  snapshot: Snapshot,
  meta: Meta,
  glyphs: Record<string, Glyph>,
): ItemCatalog {
  const items = new Map(snapshot.items.map((item) => [item.id, item]));
  const recipes = groupBy(snapshot.recipes, (recipe) => [recipe.output]);
  // A set, so a recipe holding one item in several grid slots is a single use.
  const uses = groupBy(snapshot.recipes, (recipe) => {
    const ids = new Set<string>();
    for (const cost of recipe.costs) if (cost.kind === 'item') ids.add(cost.id);
    return ids;
  });
  const dropSources = groupBy(snapshot.dropSources, (source) => [source.item]);
  const dropsByMob = groupBy(snapshot.dropSources, (source) => [
    source.mob.itemId,
  ]);
  const index = searchIndex(snapshot.items);
  const fusion = createFusion(snapshot.shards);

  return {
    meta,
    glyphs,
    stats: snapshot.stats,
    item: (id) => items.get(id),
    recipesFor: (id) => recipes.get(id) ?? [],
    usesOf: (id) => uses.get(id) ?? [],
    dropSourcesFor: (id) => dropSources.get(id) ?? [],
    dropsOf: (id) => dropsByMob.get(id) ?? [],
    summaryOf: (id) => {
      const summary = index.summaries.get(id);
      if (!summary) return undefined;
      const family = index.families.get(id);
      return family ? { ...summary, family } : summary;
    },
    shardOf: fusion.originsOf,
    search: (query, limit, offset, filter) =>
      searchPage(index, query, limit, offset, filter),
  };
}
