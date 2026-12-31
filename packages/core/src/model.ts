// The records a snapshot holds. An incompatible change here needs a `SCHEMA_VERSION` bump
// in `snapshot-file.ts`.
import { Type } from 'typebox';
import type { Static, TSchema } from 'typebox';
import { PetLevelsSchema } from './pet.ts';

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
  'ULTIMATE',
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

/** A NEU internal name. Every `id` on an item, cost, seller, mob, or shard is one. */
export const IdSchema = Type.String({ minLength: 1 });
const CountSchema = Type.Integer({ minimum: 1 });
/** An island as NEU names it, such as `foraging_3`: a key of the snapshot's `islands`. */
export const IslandIdSchema = Type.String({ minLength: 1 });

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

/** Display name and lore are stored as plain text without formatting codes. */
export const ItemSchema = Type.Object(
  {
    id: IdSchema,
    displayName: Type.String(),
    rarity: RaritySchema,
    icon: IconSchema,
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

// One schema per recipe kind, so a contract can nest a single kind.

/** A crafting-grid recipe: each cost sits in one slot. */
export const CraftRecipeSchema = Type.Object(
  {
    kind: Type.Literal('craft'),
    ...recipeProperties,
    costs: ImmutableArray(CraftCostSchema),
  },
  { additionalProperties: false },
);
export type CraftRecipe = Static<typeof CraftRecipeSchema>;

/** A Forge recipe, with its duration and the HotM tier it may require. */
export const ForgeRecipeSchema = Type.Object(
  {
    kind: Type.Literal('forge'),
    ...recipeProperties,
    costs: ImmutableArray(CostSchema),
    durationSeconds: Type.Integer({ minimum: 0 }),
    hotmTier: Type.Optional(Type.Integer({ minimum: 1 })),
  },
  { additionalProperties: false },
);
export type ForgeRecipe = Static<typeof ForgeRecipeSchema>;

/** A Kat upgrade of a pet. */
export const KatRecipeSchema = Type.Object(
  {
    kind: Type.Literal('kat'),
    ...recipeProperties,
    costs: ImmutableArray(CostSchema),
    durationSeconds: Type.Integer({ minimum: 0 }),
  },
  { additionalProperties: false },
);
export type KatRecipe = Static<typeof KatRecipeSchema>;

/** An NPC's offer. */
export const NpcRecipeSchema = Type.Object(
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
);
export type NpcRecipe = Static<typeof NpcRecipeSchema>;

/** A trade, which has no seller. */
export const TradeRecipeSchema = Type.Object(
  {
    kind: Type.Literal('trade'),
    ...recipeProperties,
    costs: ImmutableArray(TradeCostSchema),
  },
  { additionalProperties: false },
);
export type TradeRecipe = Static<typeof TradeRecipeSchema>;

/** Two enchanted books of one level combined in an Anvil into one of the next level. */
export const AnvilRecipeSchema = Type.Object(
  {
    kind: Type.Literal('anvil'),
    ...recipeProperties,
    costs: ImmutableArray(ItemCostSchema),
  },
  { additionalProperties: false },
);
export type AnvilRecipe = Static<typeof AnvilRecipeSchema>;

/** Base potions and one ingredient, brewed into a full Brewing Stand of potions. */
export const BrewRecipeSchema = Type.Object(
  {
    kind: Type.Literal('brew'),
    ...recipeProperties,
    costs: ImmutableArray(ItemCostSchema),
  },
  { additionalProperties: false },
);
export type BrewRecipe = Static<typeof BrewRecipeSchema>;

/** Every kind has `costs`, so callers iterate one field; only the entry shape differs. */
export const RecipeSchema = Type.Union([
  CraftRecipeSchema,
  ForgeRecipeSchema,
  KatRecipeSchema,
  AnvilRecipeSchema,
  BrewRecipeSchema,
  NpcRecipeSchema,
  TradeRecipeSchema,
]);
export type Recipe = Static<typeof RecipeSchema>;
export type RecipeKind = Recipe['kind'];
/** Every recipe kind, in the order pages group them. The meta counts are keyed by it. */
export const RECIPE_KINDS = [
  'craft',
  'forge',
  'kat',
  'anvil',
  'brew',
  'npc',
  'trade',
] as const satisfies readonly RecipeKind[];

/** A mob variant's names and level. A mob is not an item, so its names live here. */
const mobProperties = {
  /** The mob's drop table: see `mobId` in `drops.ts`. */
  id: IdSchema,
  /** The item the mob is, which may have no item record. */
  itemId: IdSchema,
  displayName: Type.String(),
  level: Type.Optional(Type.Integer({ minimum: 0 })),
};

/** What one drop row says about its own drop, apart from the item and the mob. */
const dropProperties = {
  /** Zero when a kill can drop none, as NEU's "Drop Count: x0-2" says. */
  minCount: Type.Integer({ minimum: 0 }),
  maxCount: CountSchema,
  /**
   * `parsed` is a percentage, `raw` keeps the source text of a chance the importer could
   * not parse, and `unknown` is a drop the source gives no chance for.
   */
  chance: Type.Union([
    Type.Object(
      {
        kind: Type.Literal('parsed'),
        percent: Type.Number({ exclusiveMinimum: 0 }),
      },
      { additionalProperties: false },
    ),
    Type.Object(
      { kind: Type.Literal('raw'), text: Type.String({ minLength: 1 }) },
      { additionalProperties: false },
    ),
    Type.Object(
      { kind: Type.Literal('unknown') },
      { additionalProperties: false },
    ),
  ]),
  /** Condition attached to the chance, such as a required slayer level. */
  qualifier: Type.Optional(Type.String()),
  /** Plain lines attached to this drop. */
  notes: ImmutableArray(Type.String()),
};

/**
 * One mob dropping one item, as the catalog answers it: a stored drop row joined with its
 * mob variant's record.
 */
export const DropSourceSchema = Type.Object(
  {
    item: IdSchema,
    mob: Type.Object(
      {
        ...mobProperties,
        /**
         * The shown name of an island NEU shows the mob on, or the island's id when the
         * snapshot's `islands` has no name for it. For a mob found in many places, such as a
         * sea creature, it is one of them; `docs/ITEMS.md` explains why.
         */
        island: Type.Optional(Type.String()),
        /** The id of that island, present exactly when `island` is. */
        islandId: Type.Optional(IslandIdSchema),
      },
      { additionalProperties: false },
    ),
    ...dropProperties,
    /** Plain lines attached to the mob, applying to all of its drops. */
    mobRequirements: ImmutableArray(Type.String()),
  },
  { additionalProperties: false },
);
export type DropSource = Static<typeof DropSourceSchema>;

/**
 * A health of a mob, by the community wiki: `min` and `max` are equal unless it states a
 * range, or the mob is met at several levels on one floor.
 */
export const MobHealthSchema = Type.Object(
  {
    min: Type.Integer({ minimum: 0 }),
    max: Type.Integer({ minimum: 0 }),
    /** Present when it counts the hits the mob takes, however hard they are. */
    hits: Type.Optional(Type.Literal(true)),
    /** The floor of the Catacombs a dungeon mob has it on, zero for the Entrance. */
    floor: Type.Optional(Type.Integer({ minimum: 0, maximum: 7 })),
    /** Present when that floor is one of Master Mode. */
    masterMode: Type.Optional(Type.Literal(true)),
  },
  { additionalProperties: false },
);
export type MobHealth = Static<typeof MobHealthSchema>;

/**
 * One mob variant, a mob's drop table, which the snapshot stores once for all of its drop
 * rows.
 */
export const MobVariantSchema = Type.Object(
  {
    ...mobProperties,
    /**
     * An island NEU shows the mob on, from its drops entry's `panorama`: for a mob found in
     * many places, such as a sea creature, one of them.
     */
    islandId: Type.Optional(IslandIdSchema),
    /**
     * One entry, or one per floor for a dungeon mob, each mode's floors in order. Absent
     * when the wiki's could not be told; `meta.skipped` then says why.
     */
    health: Type.Optional(ImmutableArray(MobHealthSchema)),
    /** Plain lines attached to the mob, applying to all of its drops. */
    requirements: ImmutableArray(Type.String()),
  },
  { additionalProperties: false },
);
export type MobVariant = Static<typeof MobVariantSchema>;

/** A drop source as the snapshot stores it, naming its mob variant by id. */
export const StoredDropSourceSchema = Type.Object(
  {
    item: IdSchema,
    /** The `id` of its {@link MobVariantSchema} record. */
    mob: IdSchema,
    ...dropProperties,
  },
  { additionalProperties: false },
);
export type StoredDropSource = Static<typeof StoredDropSourceSchema>;
