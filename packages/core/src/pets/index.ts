// The `@r0cksolid/emerald-core/pets` entry: re-exports only, listing every public name.
export { petValueAt } from './pet-value.ts'
export { createPets, type Pets } from './pets.ts'
export {
  KatChainStepSchema,
  KatRecipeSchema,
  PetLevelsSchema,
  PetRecordSchema,
  PetsDataSchema,
  type KatChainStep,
  type KatRecipe,
  type PetLevels,
  type PetRecord,
  type PetsData,
} from './schema.ts'
export type { Completeness, Cost, FamilyTag, RecipeIssue } from '../shared/schema.ts'
export type { CraftSlot } from '../shared/recipe.ts'
export type { DeepReadonly } from '../shared/deep-readonly.ts'
