// An item's recipes, Kat upgrades and NPC offers in one list, whichever module holds them.
import type { ItemCatalog } from './catalog.ts'
import type { ItemRecipe } from './model.ts'
import type { DeepReadonly } from './shared/deep-readonly.ts'

export type RecipeKind = ItemRecipe['kind']
/** Every recipe kind, in the order pages group them. The meta counts are keyed by it. */
export const RECIPE_KINDS = [
  'craft',
  'forge',
  'kat',
  'anvil',
  'brew',
  'npc',
  'trade',
] as const satisfies ReadonlyArray<RecipeKind>

/**
 * Lists everything that makes an item: its recipes in the data's order, then a pet's own Kat
 * upgrade, then NPC offers.
 */
export const itemRecipes = (catalog: ItemCatalog, id: string): DeepReadonly<Array<ItemRecipe>> => [
  ...catalog.recipes.recipesFor(id),
  // A pet's own upgrade is the last of its chain.
  ...catalog.pets
    .katChainTo(id)
    .slice(-1)
    .map(({ recipe }) => recipe),
  ...catalog.npcs.offersFor(id),
]

/**
 * Lists everything that takes an item: every recipe, Kat upgrade and NPC offer whose costs include
 * it, each once. A mob that drops the item is no use of it.
 *
 * @param catalog - The item catalog.
 * @param id - The item.
 * @returns The recipes by output with each Kat upgrade at its output's place, then Anvil and
 * brewing recipes, then NPC offers; empty for an item nothing takes or an unknown id.
 */
export function itemUses(catalog: ItemCatalog, id: string): DeepReadonly<Array<ItemRecipe>> {
  const merged = catalog.pets.katUpgradesUsing(id).reduce<DeepReadonly<Array<ItemRecipe>>>((uses, upgrade) => {
    const next = uses.findIndex(({ kind, output }) => kind === 'anvil' || kind === 'brew' || output > upgrade.output)
    return uses.toSpliced(next === -1 ? uses.length : next, 0, upgrade)
  }, catalog.recipes.recipesUsing(id))
  return [...merged, ...catalog.npcs.offersUsing(id)]
}
