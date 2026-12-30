import type { Collection } from './collections.ts';
import type { FloorXp } from './floor-xp.ts';
import { createFusion } from './fusion.ts';
import type { Fusion, ShardOrigins } from './fusion.ts';
import { DIGITS, codePointLabel } from './characters.ts';
import type { DigitGlyphs, Glyph } from './glyphs.ts';
import type { MutationRecord, Plant, PlantSite } from './greenhouse.ts';
import { checkLevelCurve, checkSlayers } from './level-checks.ts';
import type { LevelCurve } from './level-curve.ts';
import { DEFAULT_LEVEL_STYLE } from './level-style.ts';
import type { LevelStyle } from './level-style.ts';
import type { ChestLoot } from './chest-loot.ts';
import type { MinedBlock } from './mined-blocks.ts';
import { once, onceEach } from './once.ts';
import type {
  DropSource,
  Item,
  MobVariant,
  NpcRecipe,
  Recipe,
  StoredDropSource,
} from './model.ts';
import type { NpcPlace } from './places.ts';
import {
  searchIndex,
  searchPage,
  searchRecords,
  shownName,
  summaryOf,
} from './search.ts';
import type { SearchFilter, SearchRecord, SummaryStyle } from './search.ts';
import type { SearchPage } from './search-schema.ts';
import type { Meta, Snapshot } from './snapshot.ts';
import type { ShardRecord } from './shard.ts';
import type { SkillAction } from './skill-actions.ts';
import type { SlayerRecord } from './slayer.ts';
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
  /**
   * The XP a run of each Catacombs floor gives before any bonus, by floor, the normal mode before
   * Master Mode. A floor the wiki states none for is missing.
   */
  readonly floorXp: DeepReadonly<FloorXp[]>;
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
   * engine's index, built once on first use; `undefined` for any other item.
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
 * @param entryOf - Gives the key of a record, from it and its position, and the value
 * stored under that key.
 * @returns The values by key.
 * @throws Error naming the kind and the first key two records share.
 */
function indexUnique<Source, Value>(
  kind: string,
  records: readonly Source[],
  entryOf: (record: Source, position: number) => readonly [string, Value],
): Map<string, Value> {
  const index = new Map<string, Value>();
  records.forEach((record, position) => {
    const [key, value] = entryOf(record, position);
    if (index.has(key)) {
      throw new Error(`The ${kind} ${key} has more than one record.`);
    }
    index.set(key, value);
  });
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
 * Indexes the mob variants, so the catalog can join a stored drop row with its variant's
 * record and answer a whole drop source, with the variant's island by id and by name.
 *
 * @param snapshot - A snapshot that has passed its schema check.
 * @param islandName - Names the variant's island.
 * @returns Joins one of the snapshot's drop rows.
 * @throws Error naming the first drop row whose mob variant has no record, or the first
 * mob variant with more than one record.
 */
function dropSourceJoin(
  { mobVariants, dropSources }: Pick<Snapshot, 'mobVariants' | 'dropSources'>,
  islandName: IslandName,
): (row: StoredDropSource) => DropSource {
  const variants = indexUnique('mob variant', mobVariants, (variant) => [
    variant.id,
    variant,
  ]);
  const variantOf = ({ item, mob: id }: StoredDropSource) => {
    const variant = variants.get(id);
    if (!variant) {
      throw new Error(
        `A drop of ${item} names the mob variant ${id}, which has no record.`,
      );
    }
    return variant;
  };
  dropSources.forEach(variantOf);
  return (row) => {
    const { item, mob: id, ...details } = row;
    // The variant's health stays on its own record rather than repeating on every drop.
    const { itemId, displayName, level, islandId, requirements } =
      variantOf(row);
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
  };
}

/** Builds a value at once, so records that break a rule fail the load. */
function now<Value>(build: () => Value): () => Value {
  const value = build();
  return () => value;
}

/** The records a catalog indexes. Reading any of them may be the first time it is parsed. */
export type CatalogRecords = {
  readonly snapshot: Snapshot;
  /** The item at a position in the snapshot's order. */
  readonly itemAt: (position: number) => Item | undefined;
  /** Builds the lookup of recipes by output, each list in the snapshot's order. */
  readonly recipesByOutput: () => (id: string) => readonly Recipe[] | undefined;
  /** Every item's search record, in the snapshot's order. */
  readonly searchRecords: () => readonly SearchRecord[];
};

/** The records of a snapshot parsed whole. */
export function recordsOf(snapshot: Snapshot): CatalogRecords {
  return {
    snapshot,
    itemAt: (position) => snapshot.items[position],
    recipesByOutput: () => {
      const recipes = groupBy(snapshot.recipes, (recipe) => [recipe.output]);
      return (id) => recipes.get(id);
    },
    searchRecords: () => searchRecords(snapshot.items),
  };
}

/**
 * Checks a snapshot in memory and builds its lookups. The importer and package builds
 * use the same integrity checks as the loader. What no check needs, such as recipes and
 * fusion tables, is indexed once on first use.
 *
 * @param snapshot - A snapshot that has passed its schema check. Its records are trusted
 * as they are; only the rules below are checked.
 * @param meta - Its provenance, likewise checked.
 * @param options - What to build it with; see {@link CatalogOptions}.
 * @returns Lookups backed by maps shared across queries.
 * @throws Error naming the first stat whose glyph the glyph table lacks, a glyph whose
 * asset has no size in `glyphSizes`, an item, mob variant, collection, mutation or NPC
 * with more than one record, a family whose members fall in different categories,
 * a drop row whose mob variant has no record, or a Greenhouse mutation with a requirement
 * on a plant that has no plant or mutation record, or on a plant another of its
 * requirements names, a slayer with more than one record or one that breaks a rule
 * `checkSlayers` names, a Catacombs curve whose totals don't rise, or a Catacombs floor
 * with two base XPs for one mode.
 */
export function createItemCatalog(
  snapshot: Snapshot,
  meta: Meta,
  options: CatalogOptions = {},
): ItemCatalog {
  checkStatGlyphs(snapshot);
  checkSlayers(snapshot.slayers);
  checkLevelCurve('Catacombs', snapshot.catacombs);
  // These two are built only for the check that no two records share a key.
  indexUnique('slayer', snapshot.slayers, (slayer) => [slayer.id, slayer]);
  indexUnique('Catacombs floor', snapshot.floorXp, (record) => [
    `${record.masterMode ? 'M' : 'F'}${record.floor}`,
    record,
  ]);
  return indexCatalog(recordsOf(snapshot), meta, options, now);
}

/**
 * Builds the catalog's lookups.
 *
 * @param records - The records to look up.
 * @param meta - Their provenance.
 * @param options - What to build it with; see {@link CatalogOptions}.
 * @param checked - When to build an index whose build also checks its records: at once, or
 * on first use for records that passed every check when the package was built.
 * @throws Error as {@link createItemCatalog} does, for the checks an index makes.
 */
export function indexCatalog(
  { snapshot, itemAt, recipesByOutput, searchRecords }: CatalogRecords,
  meta: Meta,
  { glyphSizes, levels = DEFAULT_LEVEL_STYLE }: CatalogOptions,
  checked: <Value>(build: () => Value) => () => Value,
): ItemCatalog {
  const glyphs = glyphSizes ? sizedGlyphs(snapshot.glyphs, glyphSizes) : {};
  const digits = glyphSizes
    ? sizedDigits(snapshot.digits, glyphSizes)
    : undefined;
  const records = once(searchRecords);
  const positions = checked(() =>
    indexUnique('item', records(), ({ id }, position) => [id, position]),
  );
  /** Looks an item up by id in a list in the snapshot's order. */
  const byId = <Value>(id: string, at: (position: number) => Value) => {
    const position = positions().get(id);
    return position === undefined ? undefined : at(position);
  };
  const item: ItemCatalog['item'] = (id) => byId(id, itemAt);
  const recordOf = (id: string) => byId(id, (position) => records()[position]);
  const recipes = once(() => onceEach(recipesByOutput()));
  // A set, so a recipe holding one item in several grid slots is a single use.
  const uses = once(() =>
    groupBy(snapshot.recipes, (recipe) => {
      const ids = new Set<string>();
      for (const cost of recipe.costs) {
        if (cost.kind === 'item') {
          ids.add(cost.id);
        }
      }
      return ids;
    }),
  );
  const offers = once(() =>
    groupBy(
      snapshot.recipes.filter((recipe) => recipe.kind === 'npc'),
      (offer) => [offer.seller.id],
    ),
  );
  const islands = once(() => new Map(Object.entries(snapshot.islands)));
  const islandName: IslandName = (id) => islands().get(id) ?? id;
  const joinDrop = checked(() => dropSourceJoin(snapshot, islandName));
  const dropSources = once(() =>
    groupBy(snapshot.dropSources, (row) => [row.item]),
  );
  const dropSourcesOf = onceEach((id: string) =>
    dropSources().get(id)?.map(joinDrop()),
  );
  const dropsByMob = once(() =>
    groupBy(snapshot.dropSources.map(joinDrop()), (source) => [
      source.mob.itemId,
    ]),
  );
  const style: SummaryStyle = {
    levels,
    // Every record has its item, so the fallback only satisfies the type.
    iconOf: (id) => byId(id, itemAt)?.icon ?? { kind: 'none' },
  };
  const search = checked(() => searchIndex(records(), style));
  const nameCounts = once(() => {
    const counts = new Map<string, number>();
    for (const record of records()) {
      const name = shownName(record, levels);
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return counts;
  });
  // Ways and plans ask about every item. Only a shard needs the fusion engine.
  const shardIds = once(() => new Set(snapshot.shards.map(({ id }) => id)));
  const fusion = once(() => createFusion(snapshot.shards));
  const collections = checked(() =>
    indexUnique('collection', snapshot.collections, (collection) => [
      collection.item,
      collection,
    ]),
  );
  const chestLoot = once(() =>
    groupBy(snapshot.chestLoot, (row) => [row.item]),
  );
  const minedBlocks = once(() =>
    groupBy(snapshot.minedBlocks, (block) => [block.drop]),
  );
  const skillActions = once(() =>
    groupBy(snapshot.skillActions, (action) => [action.item]),
  );
  const mutations = checked(() =>
    indexUnique('mutation', snapshot.mutations, (mutation) => [
      mutation.id,
      mutation,
    ]),
  );
  const plantOf = checked(() => greenhouseSites(snapshot));
  const npcs = checked(() =>
    indexUnique(
      'NPC',
      snapshot.npcs,
      ({ id, islandId, coordinates }): [string, NpcPlace] => [
        id,
        { island: islandName(islandId), ...(coordinates && { coordinates }) },
      ],
    ),
  );

  return {
    meta,
    levels,
    glyphs,
    digits,
    get stats() {
      return snapshot.stats;
    },
    get catacombs() {
      return snapshot.catacombs;
    },
    get floorXp() {
      return snapshot.floorXp;
    },
    item,
    recipesFor: (id) => recipes()(id) ?? [],
    usesOf: (id) => uses().get(id) ?? [],
    offersBy: (id) => offers().get(id) ?? [],
    dropSourcesFor: (id) => dropSourcesOf(id) ?? [],
    dropsOf: (id) => dropsByMob().get(id) ?? [],
    get mobVariants() {
      return snapshot.mobVariants;
    },
    summaryOf: onceEach((id) => {
      const record = recordOf(id);
      return (
        record && {
          ...summaryOf(record, style),
          ...(record.family && { family: record.family }),
        }
      );
    }),
    sharesName: (id) => {
      const record = recordOf(id);
      return (
        record !== undefined &&
        (nameCounts().get(shownName(record, levels)) ?? 0) > 1
      );
    },
    get shards() {
      return fusion().shards;
    },
    shardOf: (id) => (shardIds().has(id) ? fusion().originsOf(id) : undefined),
    fusionsInto: (id) => (shardIds().has(id) ? fusion().fusionsInto(id) : []),
    collectionOf: (id) => collections().get(id),
    minedBlocksOf: (id) => minedBlocks().get(id) ?? [],
    chestLootFor: (id) => chestLoot().get(id) ?? [],
    skillActionsOf: (id) => skillActions().get(id) ?? [],
    mutationOf: (id) => mutations().get(id),
    npcOf: (id) => npcs().get(id),
    plantOf: (plant) => plantOf()(plant),
    get slayers() {
      return snapshot.slayers;
    },
    search: (query, limit, offset, filter) =>
      searchPage(search(), query, limit, offset, filter),
  };
}
