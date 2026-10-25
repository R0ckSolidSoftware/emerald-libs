import { Type, type Static } from 'typebox';

// The same as `index.ts`'s `IdSchema`: a value import from `index.ts` would be a cycle,
// because it re-exports this module.
/** A NEU internal name. */
const ShardIdSchema = Type.String({ minLength: 1 });

/** Shard rarities, lowest first. A shard's code starts with the rarity's letter: `C` to `L`. */
export const SHARD_RARITIES = [
  'COMMON',
  'UNCOMMON',
  'RARE',
  'EPIC',
  'LEGENDARY',
] as const;
export const ShardRaritySchema = Type.Enum(SHARD_RARITIES);
export type ShardRarity = Static<typeof ShardRaritySchema>;

export const SHARD_CATEGORIES = ['Forest', 'Water', 'Combat'] as const;
export const ShardCategorySchema = Type.Enum(SHARD_CATEGORIES);
export type ShardCategory = Static<typeof ShardCategorySchema>;

/** The Attribute Menu's tabs. A shard sits in exactly one. */
export const SKILL_TABS = [
  'Global',
  'Combat',
  'Hunting',
  'Fishing',
  'Foraging',
  'Farming',
  'Mining',
  'Taming',
  'Enchanting',
  'Alchemy',
] as const;
export const SkillTabSchema = Type.Enum(SKILL_TABS);
export type SkillTab = Static<typeof SkillTabSchema>;

/** One condition a Special recipe puts on an input shard. */
export const ShardTokenSchema = Type.Union([
  Type.Object(
    { kind: Type.Literal('shard'), id: ShardIdSchema },
    { additionalProperties: false },
  ),
  Type.Object(
    { kind: Type.Literal('rarity'), rarity: ShardRaritySchema },
    { additionalProperties: false },
  ),
  Type.Object(
    { kind: Type.Literal('rarityOrHigher'), rarity: ShardRaritySchema },
    { additionalProperties: false },
  ),
  Type.Object(
    { kind: Type.Literal('category'), category: ShardCategorySchema },
    { additionalProperties: false },
  ),
  Type.Object(
    { kind: Type.Literal('family'), family: Type.String({ minLength: 1 }) },
    { additionalProperties: false },
  ),
  Type.Object(
    { kind: Type.Literal('skillTab'), skillTab: SkillTabSchema },
    { additionalProperties: false },
  ),
]);
export type ShardToken = Static<typeof ShardTokenSchema>;

/**
 * What one input of a Special recipe must be: every token (`and`) or any token (`or`).
 * A requirement with no tokens accepts any shard.
 */
export const ShardRequirementSchema = Type.Object(
  {
    join: Type.Union([Type.Literal('and'), Type.Literal('or')]),
    tokens: Type.Immutable(Type.Array(ShardTokenSchema)),
  },
  { additionalProperties: false },
);
export type ShardRequirement = Static<typeof ShardRequirementSchema>;

/** A Special recipe: two requirements, one per input, met in either order. */
export const ShardRecipeSchema = Type.Object(
  {
    inputs: Type.Immutable(
      Type.Tuple([ShardRequirementSchema, ShardRequirementSchema]),
    ),
    /**
     * SkyShards' `GENERIC_PLUS`: ID fusion can still produce the shard, and this Special
     * sorts after every other.
     */
    genericPlus: Type.Boolean(),
  },
  { additionalProperties: false },
);
export type ShardRecipe = Static<typeof ShardRecipeSchema>;

/**
 * An attribute shard's fusion facts and Attribute Menu text.
 *
 * @remarks
 * Only data is held, never fusion results: `createFusion` computes those. Rarity and
 * number repeat what the code says. The menu lines are plain text in game order, without
 * the leading "- "; lines starting "Fusing" describe the Special recipe, and every other
 * line is a way to hunt the shard.
 */
export const ShardRecordSchema = Type.Object(
  {
    id: ShardIdSchema,
    /** The Attribute Menu id, such as `C1`. Hypixel renumbers shards, so key on `id`. */
    code: Type.String({ pattern: '^[CUREL][1-9][0-9]*$' }),
    rarity: ShardRaritySchema,
    number: Type.Integer({ minimum: 1 }),
    category: ShardCategorySchema,
    families: Type.Immutable(Type.Array(Type.String({ minLength: 1 }))),
    skillTab: SkillTabSchema,
    /** How many of this shard one fusion consumes. */
    inputAmount: Type.Integer({ minimum: 1 }),
    /**
     * SkyShards' `synthesized` flag. ID fusion produces the shard only if it also has no
     * Special recipe or its recipe is `genericPlus`.
     */
    synthesizable: Type.Boolean(),
    /** Whether a Chameleon fusion can produce it. */
    chameleonable: Type.Boolean(),
    recipe: Type.Optional(ShardRecipeSchema),
    huntingLines: Type.Immutable(Type.Array(Type.String())),
    fusingLines: Type.Immutable(Type.Array(Type.String())),
  },
  { additionalProperties: false },
);
export type ShardRecord = Static<typeof ShardRecordSchema>;
