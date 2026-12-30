import type { Collection } from './collections.ts';
import { createFusion } from './fusion.ts';
import type { Fusion, ShardOrigins } from './fusion.ts';
import { DIGITS } from './glyphs.ts';
import type { DigitGlyphs, Glyph } from './glyphs.ts';
import type { MutationRecord, Plant, PlantSite } from './greenhouse.ts';
import { checkLevelCurve } from './level-curve.ts';
import type { LevelCurve } from './level-curve.ts';
import { DEFAULT_LEVEL_STYLE } from './level-style.ts';
import type { LevelStyle } from './level-style.ts';
import type { ChestLoot } from './chest-loot.ts';
import type { MinedBlock } from './mined-blocks.ts';
import type {
  DropSource,
  Item,
  MobVariant,
  NpcRecipe,
  Recipe,
} from './model.ts';
import type { NpcPlace } from './places.ts';
import { searchIndex, searchPage, searchPlaces } from './search.ts';
import type { SearchFilter, SearchPage } from './search.ts';
import type { Meta, Snapshot } from './snapshot.ts';
import type { ShardRecord } from './shard.ts';
import type { SkillAction } from './skill-actions.ts';
import { checkSlayers } from './slayer.ts';
import type { SlayerRecord } from './slayer.ts';
import { codePointLabel } from './stats.ts';
import type { StatTable } from './stats.ts';
import type { RelatedItem } from './summary.ts';

/** A glyph PNG's width and height in pixels, as read from its header. */
export type GlyphSize = Pick<Glyph, 'width' | 'height'>;

/** Makes every nested property and array of a data type read-only. */
export type DeepReadonly<T> = T extends object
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
  /** How this catalog's shown names write a level; pass it to `familyVariants`. */
  readonly levels: LevelStyle;
  /**
   * The game font's glyphs, by character, each with its PNG's size; see {@link Glyph}
   * and `GlyphTableSchema`. Empty when the catalog was built without generated images.
   */
  readonly glyphs: DeepReadonly<Record<string, Glyph>>;
  /**
   * The game font's digits, each with its PNG's size, for drawing a stack count as the game
   * does; see {@link DigitGlyphs}. All ten, or `undefined` when the catalog was built
   * without generated images.
   */
  readonly digits: DeepReadonly<DigitGlyphs> | undefined;
  /** Each stat's glyph and colour, by name; see `StatTableSchema`. */
  readonly stats: DeepReadonly<StatTable>;
  /** The Catacombs level curve, for `xpForLevel`, `levelForXp` and `levelGoal`. */
  readonly catacombs: LevelCurve;
  /** The item with this id. */
  readonly item: (id: string) => DeepReadonly<Item> | undefined;
  /** Every recipe that produces the item, in snapshot order. */
  readonly recipesFor: (id: string) => DeepReadonly<Recipe[]>;
  /** Every recipe whose costs include the item. Drop sources are not uses. */
  readonly usesOf: (id: string) => DeepReadonly<Recipe[]>;
  /** Every offer the NPC with this id sells, in snapshot order. */
  readonly offersBy: (id: string) => DeepReadonly<NpcRecipe[]>;
  /** Every mob drop of the item, in snapshot order: the mobs that drop it. */
  readonly dropSourcesFor: (id: string) => DeepReadonly<DropSource[]>;
  /**
   * Every drop of the mob the item is, in snapshot order: what it drops, the other
   * direction from `dropSourcesFor`, by each drop source's `mob.itemId`.
   */
  readonly dropsOf: (id: string) => DeepReadonly<DropSource[]>;
  /**
   * Every mob variant's record, in snapshot order: its name, such as `Exalted Sphinx`, can
   * differ from the name of the item its mob is.
   */
  readonly mobVariants: DeepReadonly<MobVariant[]>;
  /** The item's summary, with its family when it has one. */
  readonly summaryOf: (id: string) => RelatedItem | undefined;
  /**
   * Whether another item has the same shown name, its summary's `displayName` in this
   * catalog's level style, such as each tier of a pet, or `ADAPTIVE_BELT` and
   * `STARRED_ADAPTIVE_BELT`. Text that names items by their shown names needs something
   * more for these, such as the id. An unknown id answers false.
   */
  readonly sharesName: (id: string) => boolean;
  /** Every shard record, lowest rarity first, then lower number. */
  readonly shards: DeepReadonly<ShardRecord[]>;
  /**
   * The shard record of a shard item and the pairs that fuse into it, from the fusion
   * engine's index, built once when the catalog loads; `undefined` for any other item.
   */
  readonly shardOf: (id: string) => DeepReadonly<ShardOrigins> | undefined;
  /**
   * Every pair the Fusion Machine offers a shard for, with the output's kind and count;
   * empty for a shard nothing fuses into and for any other item. Unlike `shardOf`, it
   * lists every pair, Specials included. The first call builds the table by fusing every
   * pair of shards and keeps it; docs/SHARDS.md says what that costs.
   */
  readonly fusionsInto: (id: string) => DeepReadonly<Fusion[]>;
  /** An item's collection, naming its skill; `undefined` for an item no collection counts. */
  readonly collectionOf: (id: string) => DeepReadonly<Collection> | undefined;
  /** Every mined block that drops the item, in snapshot order. */
  readonly minedBlocksOf: (id: string) => DeepReadonly<MinedBlock[]>;
  /** Every row of a reward chest's loot table that holds the item, in snapshot order. */
  readonly chestLootFor: (id: string) => DeepReadonly<ChestLoot[]>;
  /** Every skill action the item earns XP for, in snapshot order. */
  readonly skillActionsOf: (id: string) => DeepReadonly<SkillAction[]>;
  /** The Greenhouse mutation with this id; `undefined` for any other item. */
  readonly mutationOf: (id: string) => DeepReadonly<MutationRecord> | undefined;
  /**
   * Where the NPC with this id stands; `undefined` for any other id, or an NPC NEU places on
   * no island.
   */
  readonly npcOf: (id: string) => DeepReadonly<NpcPlace> | undefined;
  /**
   * Where a Greenhouse plant can stand, from its mutation or plant record. It takes a
   * plant rather than an id, so it can answer for Fire. Every plant a requirement names
   * has an answer; anything else answers `undefined`.
   */
  readonly plantOf: (
    plant: DeepReadonly<Plant>,
  ) => DeepReadonly<PlantSite> | undefined;
  /** Every slayer's record, in `SLAYERS` order; `slayerGoal` answers what a level takes. */
  readonly slayers: DeepReadonly<SlayerRecord[]>;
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
  /**
   * Finds where things that are not items, such as an app's own pages, would stand among
   * the rows {@link ItemCatalog.search} answers for a query without a filter, ranked by
   * their names exactly as items are by theirs. It scores every item, as a search does.
   *
   * @param query - What the user typed.
   * @param things - The names each thing is found by, its shown name first.
   * @returns For each thing, how many of the rows rank above it, or undefined when the query
   * doesn't find it.
   */
  readonly searchPlaces: (
    query: string,
    things: readonly (readonly [shown: string, ...others: string[]])[],
  ) => readonly (number | undefined)[];
};

/** The choices a catalog is built with. */
export type CatalogOptions = {
  /**
   * Each glyph PNG's size, by asset id, digits included. Without it, as when there are no
   * generated images, the catalog's glyph table is empty and it has no digits.
   */
  readonly glyphSizes?: ReadonlyMap<string, GlyphSize>;
  /**
   * How the shown names of runes, enchanted books and minions write a level. Defaults to
   * `roman`, the game's own. Every other name, item records and lore keep the game's text
   * in either style.
   */
  readonly levels?: LevelStyle | undefined;
};

/**
 * Indexes each value under every key it names.
 *
 * @param values - The values to index, in the order each group should keep.
 * @param keysOf - Names the keys one value belongs under. A key yielded twice indexes the value twice.
 * @returns The groups by key, each in input order and never empty.
 */
export function groupBy<Value>(
  values: readonly Value[],
  keysOf: (value: Value) => Iterable<string>,
): Map<string, [Value, ...Value[]]> {
  const groups = new Map<string, [Value, ...Value[]]>();
  for (const value of values) {
    for (const key of keysOf(value)) {
      const group = groups.get(key);
      if (group) {
        group.push(value);
      } else {
        groups.set(key, [value]);
      }
    }
  }
  return groups;
}

/**
 * Indexes records by a key no two of them may share, as `new Map(records.map(entryOf))`
 * would, but without letting a later record silently replace an earlier one.
 *
 * @param kind - What the records are, as the error names them.
 * @param records - The records to index.
 * @param entryOf - Gives one record's key and the value stored under it.
 * @returns The values by key.
 * @throws Error naming the kind and the first key two records share.
 */
function indexUnique<Source, Value>(
  kind: string,
  records: readonly Source[],
  entryOf: (record: Source) => readonly [string, Value],
): Map<string, Value> {
  const index = new Map<string, Value>();
  for (const record of records) {
    const [key, value] = entryOf(record);
    if (index.has(key)) {
      throw new Error(`The ${kind} ${key} has more than one record.`);
    }
    index.set(key, value);
  }
  return index;
}

/**
 * Checks that every stat glyph has an entry in the snapshot's glyph table, so a page can
 * draw it as the game does. {@link createItemCatalog} runs it; the loader also runs it
 * before reading any image, so bad records fail before file access.
 *
 * @param snapshot - A snapshot that has passed its schema check.
 * @throws Error naming the first stat whose glyph the glyph table lacks, and the glyph's
 * code point.
 */
export function checkStatGlyphs({
  stats,
  glyphs,
}: Pick<Snapshot, 'stats' | 'glyphs'>): void {
  for (const [name, { glyph }] of Object.entries(stats)) {
    if (glyph !== undefined && !Object.hasOwn(glyphs, glyph)) {
      throw new Error(
        `The stat ${name} has glyph ${codePointLabel(glyph)}, which the glyph table lacks.`,
      );
    }
  }
}

/**
 * Gives one glyph its PNG's size.
 *
 * @param char - The glyph's character.
 * @param assetId - Its asset id.
 * @param sizes - Each glyph PNG's size, by asset id.
 * @returns The glyph, with its size.
 * @throws Error naming the glyph's code point and asset when the asset has no size.
 */
function sizedGlyph(
  char: string,
  assetId: string,
  sizes: ReadonlyMap<string, GlyphSize>,
): Glyph {
  const size = sizes.get(assetId);
  if (!size) {
    throw new Error(
      `The glyph ${codePointLabel(char)} has asset ${assetId}, which has no size.`,
    );
  }
  return { assetId, ...size };
}

/**
 * Gives each glyph of the snapshot's table its PNG's size.
 *
 * @param table - The snapshot's glyph table: each character's asset id.
 * @param sizes - Each glyph PNG's size, by asset id.
 * @returns The glyphs by character, with their sizes.
 * @throws Error naming the first glyph whose asset has no size, and its code point.
 */
function sizedGlyphs(
  table: Snapshot['glyphs'],
  sizes: ReadonlyMap<string, GlyphSize>,
): Record<string, Glyph> {
  return Object.fromEntries(
    Object.entries(table).map(([char, assetId]) => [
      char,
      sizedGlyph(char, assetId, sizes),
    ]),
  );
}

/**
 * Gives each digit of the snapshot's digit table its PNG's size.
 *
 * @param table - The snapshot's digit table: each digit's asset id.
 * @param sizes - Each glyph PNG's size, by asset id.
 * @returns Every digit, with its size.
 * @throws Error naming the first digit whose asset has no size, and its code point.
 */
function sizedDigits(
  table: Snapshot['digits'],
  sizes: ReadonlyMap<string, GlyphSize>,
): DigitGlyphs {
  // `Object.fromEntries` loses the key types; the map covers every digit.
  return Object.fromEntries(
    DIGITS.map((digit) => [digit, sizedGlyph(digit, table[digit], sizes)]),
  ) as DigitGlyphs;
}

/** A plant or mutation record's site, without its other fields. */
const siteOf = ({ size, surface }: PlantSite): PlantSite => ({ size, surface });

/** A plant as an error message names it. */
const plantName = (plant: DeepReadonly<Plant>) =>
  plant.kind === 'fire' ? 'Fire' : plant.id;

/** A plant's identity, which no item id can share with Fire. */
const plantKey = (plant: DeepReadonly<Plant>) =>
  plant.kind === 'fire' ? 'fire' : `item:${plant.id}`;

/**
 * Indexes where every Greenhouse plant can stand, mutations and plant records alike, and
 * checks that every requirement names one of them, and a different one from the
 * mutation's other requirements.
 *
 * @param snapshot - A snapshot that has passed its schema check.
 * @returns The catalog's `plantOf` lookup.
 * @throws Error naming the first mutation with a requirement on a plant that has no
 * record, or on a plant another of its requirements names.
 */
function greenhouseSites({
  mutations,
  plants,
}: Pick<Snapshot, 'mutations' | 'plants'>): ItemCatalog['plantOf'] {
  const items = new Map<string, PlantSite>();
  let fire: PlantSite | undefined;
  for (const record of plants) {
    if (record.plant.kind === 'fire') {
      fire = siteOf(record);
    } else {
      items.set(record.plant.id, siteOf(record));
    }
  }
  for (const mutation of mutations) {
    items.set(mutation.id, siteOf(mutation));
  }

  const plantOf = (plant: DeepReadonly<Plant>) =>
    plant.kind === 'fire' ? fire : items.get(plant.id);
  for (const mutation of mutations) {
    if (!('requirements' in mutation)) {
      continue;
    }
    const keys = mutation.requirements.map(({ plant }) => plantKey(plant));
    const missing = mutation.requirements.find(
      (requirement) => !plantOf(requirement.plant),
    )?.plant;
    if (missing) {
      throw new Error(
        `The mutation ${mutation.id} requires ${plantName(missing)}, which has no plant or mutation record.`,
      );
    }
    const twice = mutation.requirements.find(
      ({ plant }, index) => keys.indexOf(plantKey(plant)) !== index,
    )?.plant;
    if (twice) {
      throw new Error(
        `The mutation ${mutation.id} requires ${plantName(twice)} twice.`,
      );
    }
  }
  return plantOf;
}

/** An island's shown name, or its id when the snapshot's `islands` has no name for it. */
type IslandName = (id: string) => string;

/**
 * Joins each stored drop row with its mob variant's record, so the catalog answers whole
 * drop sources, with the variant's island by id and by name.
 *
 * @param snapshot - A snapshot that has passed its schema check.
 * @param islandName - Names the variant's island.
 * @returns The drop sources, in the order of their rows.
 * @throws Error naming the first drop row whose mob variant has no record, or the first
 * mob variant with more than one record.
 */
function joinDropSources(
  { mobVariants, dropSources }: Pick<Snapshot, 'mobVariants' | 'dropSources'>,
  islandName: IslandName,
): DropSource[] {
  const variants = indexUnique('mob variant', mobVariants, (variant) => [
    variant.id,
    variant,
  ]);
  return dropSources.map(({ item, mob: id, ...details }) => {
    const variant = variants.get(id);
    if (!variant) {
      throw new Error(
        `A drop of ${item} names the mob variant ${id}, which has no record.`,
      );
    }
    // The variant's health stays on its own record rather than repeating on every drop.
    const { itemId, displayName, level, islandId, requirements } = variant;
    return {
      item,
      mob: {
        id,
        itemId,
        displayName,
        ...(level !== undefined && { level }),
        ...(islandId !== undefined && {
          island: islandName(islandId),
          islandId,
        }),
      },
      ...details,
      mobRequirements: requirements,
    };
  });
}

/**
 * Indexes a snapshot once into the catalog's lookups. Reads no files: the loader calls it
 * after reading and checking them, and tests and tools call it on records in memory. It is
 * the one home of the records' integrity rules, unique keys and resolving cross-references,
 * since the importer's write gate also runs it in memory before writing a snapshot.
 *
 * @param snapshot - A snapshot that has passed its schema check. Its records are trusted
 * as they are; only the rules below are checked.
 * @param meta - Its provenance, likewise checked.
 * @param options - What to build it with; see {@link CatalogOptions}.
 * @returns Lookups backed by maps built during this call.
 * @throws Error naming the first stat whose glyph the glyph table lacks, a glyph whose
 * asset has no size in `glyphSizes`, an item, mob variant, collection, mutation or NPC
 * with more than one record, a family whose members fall in different categories,
 * a drop row whose mob variant has no record, or a Greenhouse mutation with a requirement
 * on a plant that has no plant or mutation record, or on a plant another of its
 * requirements names, a slayer with more than one record or one that breaks a rule
 * `checkSlayers` names, or a Catacombs curve whose totals don't rise.
 */
export function createItemCatalog(
  snapshot: Snapshot,
  meta: Meta,
  { glyphSizes, levels = DEFAULT_LEVEL_STYLE }: CatalogOptions = {},
): ItemCatalog {
  checkStatGlyphs(snapshot);
  checkSlayers(snapshot.slayers);
  checkLevelCurve('Catacombs', snapshot.catacombs);
  // Built only for its check that no slayer has two records.
  indexUnique('slayer', snapshot.slayers, (slayer) => [slayer.id, slayer]);
  const glyphs = glyphSizes ? sizedGlyphs(snapshot.glyphs, glyphSizes) : {};
  const digits = glyphSizes
    ? sizedDigits(snapshot.digits, glyphSizes)
    : undefined;
  const items = indexUnique('item', snapshot.items, (item) => [item.id, item]);
  const recipes = groupBy(snapshot.recipes, (recipe) => [recipe.output]);
  // A set, so a recipe holding one item in several grid slots is a single use.
  const uses = groupBy(snapshot.recipes, (recipe) => {
    const ids = new Set<string>();
    for (const cost of recipe.costs) {
      if (cost.kind === 'item') {
        ids.add(cost.id);
      }
    }
    return ids;
  });
  const offers = groupBy(
    snapshot.recipes.filter((recipe) => recipe.kind === 'npc'),
    (offer) => [offer.seller.id],
  );
  const islands = new Map(Object.entries(snapshot.islands));
  const islandName: IslandName = (id) => islands.get(id) ?? id;
  const drops = joinDropSources(snapshot, islandName);
  const dropSources = groupBy(drops, (source) => [source.item]);
  const dropsByMob = groupBy(drops, (source) => [source.mob.itemId]);
  const index = searchIndex(snapshot.items, levels);
  const nameCounts = new Map<string, number>();
  for (const { displayName } of index.summaries.values()) {
    nameCounts.set(displayName, (nameCounts.get(displayName) ?? 0) + 1);
  }
  const fusion = createFusion(snapshot.shards);
  const collections = indexUnique(
    'collection',
    snapshot.collections,
    (collection) => [collection.item, collection],
  );
  const chestLoot = groupBy(snapshot.chestLoot, (row) => [row.item]);
  const minedBlocks = groupBy(snapshot.minedBlocks, (block) => [block.drop]);
  const skillActions = groupBy(snapshot.skillActions, (action) => [
    action.item,
  ]);
  const mutations = indexUnique('mutation', snapshot.mutations, (mutation) => [
    mutation.id,
    mutation,
  ]);
  const plantOf = greenhouseSites(snapshot);
  const npcs = indexUnique(
    'NPC',
    snapshot.npcs,
    ({ id, islandId, coordinates }): [string, NpcPlace] => [
      id,
      { island: islandName(islandId), ...(coordinates && { coordinates }) },
    ],
  );

  return {
    meta,
    levels,
    glyphs,
    digits,
    stats: snapshot.stats,
    catacombs: snapshot.catacombs,
    item: (id) => items.get(id),
    recipesFor: (id) => recipes.get(id) ?? [],
    usesOf: (id) => uses.get(id) ?? [],
    offersBy: (id) => offers.get(id) ?? [],
    dropSourcesFor: (id) => dropSources.get(id) ?? [],
    dropsOf: (id) => dropsByMob.get(id) ?? [],
    mobVariants: snapshot.mobVariants,
    summaryOf: (id) => {
      const summary = index.summaries.get(id);
      if (!summary) {
        return undefined;
      }
      const family = index.families.get(id);
      return family ? { ...summary, family } : summary;
    },
    sharesName: (id) => {
      const summary = index.summaries.get(id);
      return (
        summary !== undefined && (nameCounts.get(summary.displayName) ?? 0) > 1
      );
    },
    shards: fusion.shards,
    shardOf: fusion.originsOf,
    fusionsInto: fusion.fusionsInto,
    collectionOf: (id) => collections.get(id),
    minedBlocksOf: (id) => minedBlocks.get(id) ?? [],
    chestLootFor: (id) => chestLoot.get(id) ?? [],
    skillActionsOf: (id) => skillActions.get(id) ?? [],
    mutationOf: (id) => mutations.get(id),
    npcOf: (id) => npcs.get(id),
    plantOf,
    slayers: snapshot.slayers,
    search: (query, limit, offset, filter) =>
      searchPage(index, query, limit, offset, filter),
    searchPlaces: (query, things) => searchPlaces(index, query, things),
  };
}
