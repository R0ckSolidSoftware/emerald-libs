import { z } from 'zod'
import { SCHEMA_VERSION } from '../../shared/schema-version.ts'
import { IdSchema, ImmutableArray } from '../../shared/schema.ts'
import { SHARD_CATEGORIES, SHARD_RARITIES, SKILL_TABS } from './attribute-menu.ts'

export const ShardRaritySchema = z.enum(SHARD_RARITIES)
export type ShardRarity = z.infer<typeof ShardRaritySchema>

export const ShardCategorySchema = z.enum(SHARD_CATEGORIES)
export type ShardCategory = z.infer<typeof ShardCategorySchema>

export const SkillTabSchema = z.enum(SKILL_TABS)
export type SkillTab = z.infer<typeof SkillTabSchema>

/** One condition a Special recipe puts on an input shard. */
export const ShardTokenSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('shard'), id: IdSchema }),
  z.strictObject({ kind: z.literal('rarity'), rarity: ShardRaritySchema }),
  z.strictObject({
    kind: z.literal('rarityOrHigher'),
    rarity: ShardRaritySchema,
  }),
  z.strictObject({
    kind: z.literal('category'),
    category: ShardCategorySchema,
  }),
  z.strictObject({ kind: z.literal('family'), family: z.string().min(1) }),
  z.strictObject({ kind: z.literal('skillTab'), skillTab: SkillTabSchema }),
])
export type ShardToken = z.infer<typeof ShardTokenSchema>

/**
 * What one input of a Special recipe must be: every token (`and`) or any token (`or`).
 * A requirement with no tokens accepts any shard.
 */
export const ShardRequirementSchema = z.strictObject({
  join: z.enum(['and', 'or']),
  tokens: z.array(ShardTokenSchema).readonly(),
})
export type ShardRequirement = z.infer<typeof ShardRequirementSchema>

/** A Special recipe: two requirements, one per input, met in either order. */
export const ShardRecipeSchema = z.strictObject({
  inputs: z.tuple([ShardRequirementSchema, ShardRequirementSchema]).readonly(),
  /**
   * SkyShards' `GENERIC_PLUS`: ID fusion can still produce the shard, and this Special
   * sorts after every other.
   */
  genericPlus: z.boolean(),
})
export type ShardRecipe = z.infer<typeof ShardRecipeSchema>

/**
 * An attribute shard's fusion facts and Attribute Menu text.
 *
 * @remarks
 * Only data is held, never fusion results: `createShards` computes those. Rarity and
 * number repeat what the code says. The menu lines are plain text in game order, without
 * the leading "- "; lines starting "Fusing" describe the Special recipe, and every other
 * line is a way to hunt the shard.
 */
export const ShardRecordSchema = z.strictObject({
  id: IdSchema,
  /** The Attribute Menu id, such as `C1`. Hypixel renumbers shards, so key on `id`. */
  code: z.string().regex(/^[CUREL][1-9][0-9]*$/),
  rarity: ShardRaritySchema,
  number: z.int().min(1),
  category: ShardCategorySchema,
  families: z.array(z.string().min(1)).readonly(),
  skillTab: SkillTabSchema,
  /** How many of this shard one fusion consumes. */
  inputAmount: z.int().min(1),
  /**
   * SkyShards' `synthesized` flag. ID fusion produces the shard only if it also has no
   * Special recipe or its recipe is `genericPlus`.
   */
  synthesizable: z.boolean(),
  /** Whether a Chameleon fusion can produce it. */
  chameleonable: z.boolean(),
  recipe: ShardRecipeSchema.exactOptional(),
  huntingLines: z.array(z.string()).readonly(),
  fusingLines: z.array(z.string()).readonly(),
})
export type ShardRecord = z.infer<typeof ShardRecordSchema>

/** What `shards.json` holds. */
export const ShardsDataSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** One record per attribute shard, lowest rarity first, then lower number. */
  shards: ImmutableArray(ShardRecordSchema),
})
export type ShardsData = z.infer<typeof ShardsDataSchema>
