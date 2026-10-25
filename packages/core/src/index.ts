import { Type, type Static, type TSchema } from 'typebox';
import {
  ItemCategorySchema,
  MobKindSchema,
  type ItemCategory,
} from './category.ts';
import { FamilyTagSchema } from './family.ts';
import type { ShardOrigins } from './fusion.ts';
import { GlyphTableSchema, type Glyph } from './glyphs.ts';
import { PetLevelsSchema } from './pet.ts';
import { ShardRecordSchema } from './shard.ts';
import { StatTableSchema, type StatTable } from './stats.ts';

export * from './category.ts';
export * from './details.ts';
export * from './family.ts';
export * from './glyphs.ts';
export * from './pet.ts';
export * from './shard.ts';
export * from './stats.ts';

/** Snapshot format this build reads and writes. Bump it on any incompatible model change. */
export const SCHEMA_VERSION = 8;

export const RARITIES = [
  'COMMON',
  'UNCOMMON',
  'RARE',
  'EPIC',
  'LEGENDARY',
  'MYTHIC',
  'DIVINE',
  'SPECIAL',
  'VERY_SPECIAL',
  'ADMIN',
  'UNKNOWN',
] as const;
export const RaritySchema = Type.Enum(RARITIES);
export type Rarity = Static<typeof RaritySchema>;

/** Crafting grid positions, row letter then column number. */
export const CRAFT_SLOTS = [
  'A1',
  'A2',
  'A3',
  'B1',
  'B2',
  'B3',
  'C1',
  'C2',
  'C3',
] as const;

export type CraftSlot = (typeof CRAFT_SLOTS)[number];

/**
 * An array schema whose inferred type is `readonly`.
 *
 * @remarks
 * Every array in the model uses it, so a read-only lookup result is assignable to the
 * inferred type of any contract that reuses these schemas.
 *
 * @param items - The schema of one element.
 */
export const ImmutableArray = <Items extends TSchema>(items: Items) =>
  Type.Immutable(Type.Array(items));

/** A NEU internal name. Every `id` on an item, cost, seller, or mob is one. */
export const IdSchema = Type.String({ minLength: 1 });
const CountSchema = Type.Integer({ minimum: 1 });

/** Finished local PNG, fixed-host remote head, or an explicit rarity glyph. */
export const IconSchema = Type.Union([
  Type.Object(
    {
      kind: Type.Literal('generated'),
      assetId: Type.String({ pattern: '^[0-9a-f]{64}$' }),
      variant: Type.Union([Type.Literal('native'), Type.Literal('sized')]),
    },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Literal('head'),
      skin: Type.String({ pattern: '^[0-9a-f]{1,64}$' }),
    },
    { additionalProperties: false },
  ),
  Type.Object({ kind: Type.Literal('none') }, { additionalProperties: false }),
]);
export type Icon = Static<typeof IconSchema>;

/** The fields an item and its summary share. */
const identityProperties = {
  id: IdSchema,
  displayName: Type.String(),
  rarity: RaritySchema,
  icon: IconSchema,
};
const itemSummaryProperties = {
  ...identityProperties,
  category: ItemCategorySchema,
  /** What marks the item out among its category: a mayor among NPCs, an ultimate enchantment among books. */
  badge: Type.Optional(Type.Enum(['mayor', 'ultimate'])),
  /** What a mob's name marks it as, such as a Miniboss; the shown name drops that suffix. */
  mobKind: Type.Optional(MobKindSchema),
};
/**
 * What search results and cross-references show for an item: see {@link summarize}.
 * `displayName` is the shown name, which may drop a suffix the source name carries.
 */
export const ItemSummarySchema = Type.Object(itemSummaryProperties, {
  additionalProperties: false,
});
export type ItemSummary = Static<typeof ItemSummarySchema>;

/**
 * Narrows a summary carrying more fields, such as a family, to the summary alone.
 *
 * @param summary - A summary, or anything else carrying its fields.
 * @returns A new summary holding those fields and nothing else.
 */
export function toSummary({
  id,
  displayName,
  rarity,
  icon,
  category,
  badge,
  mobKind,
}: ItemSummary): ItemSummary {
  return {
    id,
    displayName,
    rarity,
    icon,
    category,
    ...(badge && { badge }),
    ...(mobKind && { mobKind }),
  };
}

/** Display name and lore are stored as plain text without formatting codes. */
export const ItemSchema = Type.Object(
  {
    ...identityProperties,
    lore: ImmutableArray(Type.String()),
    /** Web addresses only, because a browser shows them as links. */
    wikiLinks: ImmutableArray(Type.String({ pattern: '^https?://' })),
    /**
     * The source's pet type, such as `BEE`, present only when the record is a pet by
     * both its level-placeholder name and its NBT. It is evidence, not a verdict:
     * `familyTags` still checks it against the id and rarity.
     */
    petType: Type.Optional(IdSchema),
    /**
     * A pet's values for the placeholders in its lore, such as `{DEFENSE}`, at both ends
     * of its level range. Only a pet whose lore holds such placeholders has them; the
     * lore keeps the placeholders as written.
     */
    petLevels: Type.Optional(PetLevelsSchema),
  },
  { additionalProperties: false },
);
export type Item = Static<typeof ItemSchema>;

/** A summary with its family, when it belongs to a recognized one. */
export const RelatedItemSchema = Type.Object(
  { ...itemSummaryProperties, family: Type.Optional(FamilyTagSchema) },
  { additionalProperties: false },
);
export type RelatedItem = Static<typeof RelatedItemSchema>;

/** A summary shown inside a family row. */
export const FamilyMemberSchema = Type.Object(
  { ...itemSummaryProperties, family: FamilyTagSchema },
  { additionalProperties: false },
);
export type FamilyMember = Static<typeof FamilyMemberSchema>;

/**
 * One search result row: an item, or the matching members of one family.
 *
 * @remarks
 * A family row has at least two members, all with the row's `key`, in variant order:
 * rarity for pets, tier for minions, level for books. `target` is the member the query
 * named, by a variant word, its id, or a name no other member shares; a page shows that
 * family open.
 */
export const SearchRowSchema = Type.Union([
  Type.Object(
    { kind: Type.Literal('item'), item: ItemSummarySchema },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Literal('family'),
      key: Type.String({ minLength: 1 }),
      members: Type.Immutable(Type.Array(FamilyMemberSchema, { minItems: 2 })),
      target: Type.Optional(IdSchema),
    },
    { additionalProperties: false },
  ),
]);
export type SearchRow = Static<typeof SearchRowSchema>;

/**
 * One page of search rows. `nextOffset` is the row offset of the next page, or `null`
 * when no further page exists.
 */
export const SearchPageSchema = Type.Object(
  {
    rows: ImmutableArray(SearchRowSchema),
    nextOffset: Type.Union([Type.Integer({ minimum: 0 }), Type.Null()]),
  },
  { additionalProperties: false },
);
export type SearchPage = Static<typeof SearchPageSchema>;

/**
 * What a search keeps, before ranking and paging. Each list keeps an item matching any
 * of its values; an item must pass both lists. A list left out, or empty, keeps every
 * item.
 */
export type SearchFilter = {
  /** The categories to keep. */
  readonly categories?: readonly ItemCategory[];
  /** The rarities to keep. */
  readonly rarities?: readonly Rarity[];
};

const itemCostProperties = {
  kind: Type.Literal('item'),
  id: IdSchema,
  count: CountSchema,
};
const ItemCostSchema = Type.Object(itemCostProperties, {
  additionalProperties: false,
});
const CoinCostSchema = Type.Object(
  { kind: Type.Literal('coins'), amount: Type.Number({ exclusiveMinimum: 0 }) },
  { additionalProperties: false },
);
/** Coins are an amount, never an item; no `SKYBLOCK_COIN` item exists. */
export const CostSchema = Type.Union([ItemCostSchema, CoinCostSchema]);
export type Cost = Static<typeof CostSchema>;

/** A craft ingredient is an item cost placed in one grid slot. */
export const CraftCostSchema = Type.Object(
  { ...itemCostProperties, slot: Type.Enum(CRAFT_SLOTS) },
  { additionalProperties: false },
);
export type CraftCost = Static<typeof CraftCostSchema>;
/** A ranged trade costs between `count` and `maxCount` of its item. */
export const TradeCostSchema = Type.Object(
  { ...itemCostProperties, maxCount: Type.Optional(CountSchema) },
  { additionalProperties: false },
);
export type TradeCost = Static<typeof TradeCostSchema>;

/**
 * One cost of a recipe that the snapshot does not represent faithfully.
 *
 * @remarks
 * `invalid-cost` is source text that cannot be a cost of its recipe's kind, kept as
 * written; it is not in `costs`. `missing-cost` is a required cost the source does not
 * give. `unknown-item` is an item cost whose id has no item; it stays in `costs`, so its
 * quantity can still be shown. `slot` places an issue in a crafting grid.
 */
export const RecipeIssueSchema = Type.Union([
  Type.Object(
    {
      kind: Type.Literal('invalid-cost'),
      text: Type.String(),
      slot: Type.Optional(Type.Enum(CRAFT_SLOTS)),
    },
    { additionalProperties: false },
  ),
  Type.Object(
    { kind: Type.Literal('missing-cost') },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Literal('unknown-item'),
      id: IdSchema,
      slot: Type.Optional(Type.Enum(CRAFT_SLOTS)),
    },
    { additionalProperties: false },
  ),
]);
export type RecipeIssue = Static<typeof RecipeIssueSchema>;

/**
 * Whether a recipe's supported source fields were all represented.
 *
 * @remarks
 * `complete` says nothing about whether the upstream data matches the game, only that
 * nothing the importer reads was lost or unresolved. An `incomplete` recipe's `costs`
 * are partial, so any sum of them understates the recipe: show them only beside a
 * warning that they are incomplete. Anything that calculates with recipes, such as a
 * cost, a price, or the cheapest choice, must accept only `complete` ones.
 */
export const CompletenessSchema = Type.Union([
  Type.Object(
    { status: Type.Literal('complete') },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      status: Type.Literal('incomplete'),
      issues: Type.Immutable(Type.Array(RecipeIssueSchema, { minItems: 1 })),
    },
    { additionalProperties: false },
  ),
]);
export type Completeness = Static<typeof CompletenessSchema>;

/**
 * States a recipe's completeness from its issues.
 *
 * @param issues - Everything about the recipe that is not represented faithfully.
 * @returns `complete` when there are none, else `incomplete` with all of them.
 */
export function completenessOf(issues: readonly RecipeIssue[]): Completeness {
  return issues.length > 0
    ? { status: 'incomplete', issues: [...issues] }
    : { status: 'complete' };
}

/**
 * Fields every recipe kind shares.
 *
 * @remarks
 * `id` is `<output>:<kind>:<ordinal>`. It is unique and stable within one snapshot only,
 * so it must not be persisted across snapshots. The ordinal counts this output's recipes
 * of this kind in import order: file-name order, then source order within a file, and
 * for NPC offers seller and then cost. `outputCount` is how many of `output` one run of
 * the recipe yields.
 */
const recipeProperties = {
  id: IdSchema,
  output: IdSchema,
  outputCount: CountSchema,
  unlockText: Type.Optional(Type.String()),
  completeness: CompletenessSchema,
};

/** Every kind has `costs`, so callers iterate one field; only the entry shape differs. */
export const RecipeSchema = Type.Union([
  Type.Object(
    {
      kind: Type.Literal('craft'),
      ...recipeProperties,
      costs: ImmutableArray(CraftCostSchema),
    },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Literal('forge'),
      ...recipeProperties,
      costs: ImmutableArray(CostSchema),
      durationSeconds: Type.Integer({ minimum: 0 }),
      hotmTier: Type.Optional(Type.Integer({ minimum: 1 })),
    },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Literal('kat'),
      ...recipeProperties,
      costs: ImmutableArray(CostSchema),
      durationSeconds: Type.Integer({ minimum: 0 }),
    },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Literal('npc'),
      ...recipeProperties,
      costs: ImmutableArray(CostSchema),
      seller: Type.Object(
        { id: IdSchema, displayName: Type.String() },
        { additionalProperties: false },
      ),
    },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Literal('trade'),
      ...recipeProperties,
      costs: ImmutableArray(TradeCostSchema),
    },
    { additionalProperties: false },
  ),
]);
export type Recipe = Static<typeof RecipeSchema>;
export type RecipeKind = Recipe['kind'];
/** Every recipe kind, in the order pages group them. The meta counts are keyed by it. */
export const RECIPE_KINDS = [
  'craft',
  'forge',
  'kat',
  'npc',
  'trade',
] as const satisfies readonly RecipeKind[];

/** One mob dropping one item. A mob is not an item, so its names live here. */
export const DropSourceSchema = Type.Object(
  {
    item: IdSchema,
    mob: Type.Object(
      {
        /** The mob's drop table: see {@link mobId}. */
        id: IdSchema,
        /** The item the mob is, which may have no item record. */
        itemId: IdSchema,
        displayName: Type.String(),
        level: Type.Optional(Type.Integer({ minimum: 0 })),
      },
      { additionalProperties: false },
    ),
    /** Zero when a kill can drop none, as NEU's "Drop Count: x0-2" says. */
    minCount: Type.Integer({ minimum: 0 }),
    maxCount: CountSchema,
    /** `raw` keeps the source text of a chance the importer could not parse. */
    chance: Type.Union([
      Type.Object(
        {
          kind: Type.Literal('parsed'),
          percent: Type.Number({ exclusiveMinimum: 0 }),
        },
        { additionalProperties: false },
      ),
      Type.Object(
        { kind: Type.Literal('raw'), text: Type.String() },
        { additionalProperties: false },
      ),
    ]),
    /** Condition attached to the chance, such as a required slayer level. */
    qualifier: Type.Optional(Type.String()),
    /** Plain lines attached to this drop. */
    notes: ImmutableArray(Type.String()),
    /** Plain lines attached to the mob, applying to all of its drops. */
    mobRequirements: ImmutableArray(Type.String()),
  },
  { additionalProperties: false },
);
export type DropSource = Static<typeof DropSourceSchema>;

/**
 * Names one of a mob's drop tables, for a drop source's `mob.id`: the mob's item id and the
 * table's tier, which tells a mob's tables apart.
 *
 * @param itemId - The mob's item id, such as `MAGE_OUTLAW_MINIBOSS`.
 * @param tier - The drop table's position among the mob's tables, from 0.
 * @returns The mob id, such as `MAGE_OUTLAW_MINIBOSS__0`.
 */
export function mobId(itemId: string, tier: number): string {
  return `${itemId}__${tier}`;
}

/**
 * How a drop's odds can be read, best first, which both orders drops and words them:
 *
 * - `plain`: a percentage per kill.
 * - `qualified`: a percentage under a condition, such as "per hit".
 * - `unknown`: odds the data doesn't give: a chance the importer could not read, or a
 *   count that can be zero, whose percentage is the roll's, not the odds of getting any.
 */
export type DropOddsKind = 'plain' | 'qualified' | 'unknown';

/**
 * Tells how a drop's odds can be read.
 *
 * @param source - The drop's chance, qualifier and lowest count.
 * @returns Its {@link DropOddsKind}.
 */
export function dropOddsKind({
  chance,
  qualifier,
  minCount,
}: Pick<DropSource, 'chance' | 'qualifier' | 'minCount'>): DropOddsKind {
  if (chance.kind === 'raw' || minCount === 0) return 'unknown';
  return qualifier === undefined ? 'plain' : 'qualified';
}

export const SnapshotSchema = Type.Object(
  {
    schemaVersion: Type.Literal(SCHEMA_VERSION),
    items: ImmutableArray(ItemSchema),
    recipes: ImmutableArray(RecipeSchema),
    dropSources: ImmutableArray(DropSourceSchema),
    /** One record per attribute shard, lowest rarity first, then lower number. */
    shards: ImmutableArray(ShardRecordSchema),
    glyphs: GlyphTableSchema,
    stats: StatTableSchema,
  },
  { additionalProperties: false },
);
export type Snapshot = Static<typeof SnapshotSchema>;

/**
 * One thing the importer left out, so nothing is dropped silently.
 *
 * @remarks
 * `kind` names what was left out: `file` is a whole item file, `recipe` a recipe other
 * than an NPC offer, `offer` one line of an NPC's shop, `ingredient` one cost of a recipe
 * that was kept without it, `drop` one line of a mob's drop table, `link` one wiki
 * link of an item, and `stat` one stat line whose colour the stat table overrules, or a
 * fortune stat left without a glyph.
 */
export const CoverageEntrySchema = Type.Object(
  {
    kind: Type.Union([
      Type.Literal('file'),
      Type.Literal('recipe'),
      Type.Literal('link'),
      Type.Literal('ingredient'),
      Type.Literal('offer'),
      Type.Literal('drop'),
      Type.Literal('stat'),
    ]),
    file: Type.String(),
    reason: Type.String(),
  },
  { additionalProperties: false },
);
export type CoverageEntry = Static<typeof CoverageEntrySchema>;

/** The official SkyBlock pack selected during a deliberate source refresh. */
export const HypixelReleaseSchema = Type.Object(
  {
    deployId: Type.String({
      pattern: '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$',
    }),
    packFormat: Type.Integer({ minimum: 1 }),
    url: Type.String({
      pattern:
        '^https://resourcepacks\\.hypixel\\.net/SkyBlock/[0-9a-f-]+/[0-9]+\\.zip$',
    }),
    sha1: Type.String({ pattern: '^[0-9a-f]{40}$' }),
  },
  { additionalProperties: false },
);
export type HypixelRelease = Static<typeof HypixelReleaseSchema>;

/** Provenance written next to the snapshot by the same import run. */
export const MetaSchema = Type.Object(
  {
    schemaVersion: Type.Literal(SCHEMA_VERSION),
    neuRevision: Type.String({ minLength: 1 }),
    neuCommitDate: Type.String(),
    /** The SkyShards commit the shard records were read from. */
    skyshardsRevision: Type.String({ minLength: 1 }),
    skyshardsCommitDate: Type.String(),
    importedAt: Type.String(),
    /** Official resource pack pinned alongside the Minecraft release. */
    hypixel: HypixelReleaseSchema,
    /**
     * The Minecraft release whose client jar supplies build resources. The jar is
     * downloaded from Mojang and checked against `jarSha1` before resources are read.
     */
    minecraft: Type.Object(
      {
        version: Type.String({ minLength: 1 }),
        jarUrl: Type.String({
          pattern: '^https://piston-data\\.mojang\\.com/',
        }),
        jarSha1: Type.String({ pattern: '^[0-9a-f]{40}$' }),
      },
      { additionalProperties: false },
    ),
    /**
     * GNU Unifont, the game's fallback font, as the Minecraft release ships it: the
     * `minecraft/font/unifont.zip` object of the release's asset index. The index and the
     * zip are each checked against their SHA-1 before the font is read.
     */
    unifont: Type.Object(
      {
        /** The asset index's id, such as `34`. */
        assetIndexId: Type.String({ pattern: '^[0-9A-Za-z._-]+$' }),
        assetIndexSha1: Type.String({ pattern: '^[0-9a-f]{40}$' }),
        /** The zip's object hash, which also names its download. */
        sha1: Type.String({ pattern: '^[0-9a-f]{40}$' }),
      },
      { additionalProperties: false },
    ),
    counts: Type.Object(
      {
        items: Type.Integer({ minimum: 0 }),
        dropSources: Type.Integer({ minimum: 0 }),
        shards: Type.Integer({ minimum: 0 }),
        recipes: Type.Record(
          Type.Enum(RECIPE_KINDS),
          Type.Integer({ minimum: 0 }),
          { additionalProperties: false },
        ),
        /** Recipes of any kind whose completeness is `incomplete`. */
        incompleteRecipes: Type.Integer({ minimum: 0 }),
        /** Items by icon kind: the coverage of pictures. */
        icons: Type.Object(
          {
            generated: Type.Integer({ minimum: 0 }),
            head: Type.Integer({ minimum: 0 }),
            none: Type.Integer({ minimum: 0 }),
          },
          { additionalProperties: false },
        ),
      },
      { additionalProperties: false },
    ),
    skipped: ImmutableArray(CoverageEntrySchema),
  },
  { additionalProperties: false },
);
export type Meta = Static<typeof MetaSchema>;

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
   * The game font's glyphs, by character, each with its PNG's size; see
   * {@link GlyphTableSchema} and {@link GlyphSchema}.
   */
  readonly glyphs: DeepReadonly<Record<string, Glyph>>;
  /** Each stat's glyph and colour, by name; see {@link StatTableSchema}. */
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
   * @param query - What the user typed. Case is ignored, and each run of whitespace,
   * underscores and hyphens reads as one space, none at either end.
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

export {
  GENERATED_ICON_PATH_PREFIX,
  generatedGlyphFile,
  generatedIconFile,
  generatedIconPath,
  isGeneratedIconFile,
} from './icon-path.ts';
