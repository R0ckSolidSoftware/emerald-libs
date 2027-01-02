// The recipes an item is made by, apart from Kat's upgrades of pets and the NPCs' offers.
import { z } from 'zod'
import { CRAFT_SLOTS } from '../../shared/recipe.ts'
import { SCHEMA_VERSION } from '../../shared/schema-version.ts'
import { CostSchema, CountSchema, ImmutableArray, ItemCostSchema, recipeProperties } from '../../shared/schema.ts'

/** A craft ingredient is an item cost placed in one grid slot. */
export const CraftCostSchema = z.strictObject({
  ...ItemCostSchema.shape,
  slot: z.enum(CRAFT_SLOTS),
})
export type CraftCost = z.infer<typeof CraftCostSchema>
/** A ranged trade costs between `count` and `maxCount` of its item. */
export const TradeCostSchema = z.strictObject({
  ...ItemCostSchema.shape,
  maxCount: CountSchema.exactOptional(),
})
export type TradeCost = z.infer<typeof TradeCostSchema>

// One schema per recipe kind, so a contract can nest a single kind.

/** A crafting-grid recipe: each cost sits in one slot. */
export const CraftRecipeSchema = z.strictObject({
  kind: z.literal('craft'),
  ...recipeProperties,
  costs: ImmutableArray(CraftCostSchema),
})
export type CraftRecipe = z.infer<typeof CraftRecipeSchema>

/** A Forge recipe, with its duration and the HotM tier it may require. */
export const ForgeRecipeSchema = z.strictObject({
  kind: z.literal('forge'),
  ...recipeProperties,
  costs: ImmutableArray(CostSchema),
  durationSeconds: z.int().min(0),
  hotmTier: z.int().min(1).exactOptional(),
})
export type ForgeRecipe = z.infer<typeof ForgeRecipeSchema>

/** A trade, which has no seller. */
export const TradeRecipeSchema = z.strictObject({
  kind: z.literal('trade'),
  ...recipeProperties,
  costs: ImmutableArray(TradeCostSchema),
})
export type TradeRecipe = z.infer<typeof TradeRecipeSchema>

/** Two enchanted books of one level combined in an Anvil into one of the next level. */
export const AnvilRecipeSchema = z.strictObject({
  kind: z.literal('anvil'),
  ...recipeProperties,
  costs: ImmutableArray(ItemCostSchema),
})
export type AnvilRecipe = z.infer<typeof AnvilRecipeSchema>

/** Base potions and one ingredient, brewed into a full Brewing Stand of potions. */
export const BrewRecipeSchema = z.strictObject({
  kind: z.literal('brew'),
  ...recipeProperties,
  costs: ImmutableArray(ItemCostSchema),
})
export type BrewRecipe = z.infer<typeof BrewRecipeSchema>

/** A recipe of any kind `recipes.json` holds. */
export const RecipeSchema = z.discriminatedUnion('kind', [
  CraftRecipeSchema,
  ForgeRecipeSchema,
  AnvilRecipeSchema,
  BrewRecipeSchema,
  TradeRecipeSchema,
])
export type Recipe = z.infer<typeof RecipeSchema>

/** What `recipes.json` holds. */
export const RecipesDataSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Crafts, Forge recipes and trades by the name of the file that lists them, then the Anvil's, then the brews. */
  recipes: ImmutableArray(RecipeSchema),
})
export type RecipesData = z.infer<typeof RecipesDataSchema>
