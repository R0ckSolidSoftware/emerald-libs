import type { DeepReadonly } from './shared/deep-readonly.ts'
import type { Recipe, StoredRecipe } from './model.ts'
import type { NpcRecipe } from './npcs/schema.ts'
import type { KatRecipe } from './pets/schema.ts'

/**
 * Joins one item's uses into the order pages list them: recipes by output with each Kat upgrade at
 * its output's place, then Anvil and brewing recipes, then NPC offers.
 *
 * @param recipes - The stored recipes that use the item, in the data's order.
 * @param upgrades - The Kat upgrades that use it, in the data's order.
 * @param offers - The NPC offers that use it, in the data's order.
 */
export function joinUses(
  recipes: DeepReadonly<Array<StoredRecipe>>,
  upgrades: DeepReadonly<Array<KatRecipe>>,
  offers: DeepReadonly<Array<NpcRecipe>>,
): DeepReadonly<Array<Recipe>> {
  const merged = upgrades.reduce<DeepReadonly<Array<Recipe>>>((uses, upgrade) => {
    const next = uses.findIndex(({ kind, output }) => kind === 'anvil' || kind === 'brew' || output > upgrade.output)
    return uses.toSpliced(next === -1 ? uses.length : next, 0, upgrade)
  }, recipes)
  return [...merged, ...offers]
}
