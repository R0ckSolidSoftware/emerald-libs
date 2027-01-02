// The `@r0cksolid/emerald-core/recipes` entry: re-exports only, listing every public name.
export { createRecipes, type Recipes } from './recipes.ts'
export {
  AnvilRecipeSchema,
  BrewRecipeSchema,
  CraftCostSchema,
  CraftRecipeSchema,
  ForgeRecipeSchema,
  RecipeSchema,
  RecipesDataSchema,
  TradeCostSchema,
  TradeRecipeSchema,
  type AnvilRecipe,
  type BrewRecipe,
  type CraftCost,
  type CraftRecipe,
  type ForgeRecipe,
  type Recipe,
  type RecipesData,
  type TradeCost,
  type TradeRecipe,
} from './schema.ts'
export type { Completeness, Cost, RecipeIssue } from '../../shared/schema.ts'
export type { CraftSlot } from '../../shared/recipe.ts'
export type { DeepReadonly } from '../../shared/deep-readonly.ts'
