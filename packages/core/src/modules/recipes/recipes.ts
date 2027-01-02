import type { DeepReadonly } from '../../shared/deep-readonly.ts'
import { groupBy } from '../../shared/group-by.ts'
import { once } from '../../shared/once.ts'
import { costItems } from '../../shared/recipe.ts'
import type { Recipe, RecipesData } from './schema.ts'

/**
 * Lookups over the crafting, Forge, Anvil and brewing recipes and the trades. Results are shared
 * with every caller; they are read-only types, not frozen objects.
 */
export type Recipes = {
  /** Every recipe, in the data's order. */
  readonly all: () => DeepReadonly<Array<Recipe>>
  /** Every recipe that makes the item, in the data's order. */
  readonly recipesFor: (itemId: string) => DeepReadonly<Array<Recipe>>
  /** Every recipe whose costs include the item, each once, in the data's order. */
  readonly recipesUsing: (itemId: string) => DeepReadonly<Array<Recipe>>
}

/**
 * Builds the recipes' lookups, each index on first use.
 *
 * @param records - The content of `recipes.json`, which the importer checked. The lookups trust
 * it, so other records must pass `RecipesDataSchema`.
 */
export function createRecipes({ recipes }: Omit<RecipesData, 'schemaVersion'>): Recipes {
  const byOutput = once(() => groupBy(recipes, ({ output }) => [output]))
  const byCost = once(() => groupBy(recipes, costItems))
  return {
    all: () => recipes,
    recipesFor: (itemId) => byOutput().get(itemId) ?? [],
    recipesUsing: (itemId) => byCost().get(itemId) ?? [],
  }
}
