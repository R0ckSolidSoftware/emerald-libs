// The `@r0cksolid/emerald-core/shards` entry: re-exports only, listing every public name.
export { createShards, type Shards } from './shards.ts'
export { SHARD_CATEGORIES, SHARD_RARITIES, SKILL_TABS } from './attribute-menu.ts'
export type { Fusion, FusionKind, FusionOutput, FusionPair, ShardOrigins } from './fusion.ts'
export {
  ShardCategorySchema,
  ShardRaritySchema,
  ShardRecipeSchema,
  ShardRecordSchema,
  ShardRequirementSchema,
  ShardTokenSchema,
  ShardsDataSchema,
  SkillTabSchema,
  type ShardCategory,
  type ShardRarity,
  type ShardRecipe,
  type ShardRecord,
  type ShardRequirement,
  type ShardToken,
  type ShardsData,
  type SkillTab,
} from './schema.ts'
export type { DeepReadonly } from '../../shared/deep-readonly.ts'
