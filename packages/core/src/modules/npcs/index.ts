// The `@r0cksolid/emerald-core/npcs` entry: re-exports only, listing every public name.
export { createNpcs, type Npc, type NpcPlace, type Npcs } from './npcs.ts'
export {
  NpcRecipeSchema,
  NpcRecordSchema,
  NpcsDataSchema,
  type Coordinates,
  type NpcRecipe,
  type NpcRecord,
  type NpcsData,
} from './schema.ts'
export type { Completeness, Cost, RecipeIssue } from '../../shared/schema.ts'
export type { CraftSlot } from '../../shared/recipe.ts'
export type { DeepReadonly } from '../../shared/deep-readonly.ts'
