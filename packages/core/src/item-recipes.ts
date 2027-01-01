// An item's recipes, Kat upgrades and NPC offers in one list, whichever module holds them.
import type { ItemCatalog } from './catalog.ts'
import type { ItemRecipe } from './item-recipes-schema.ts'
import type { DeepReadonly } from './shared/deep-readonly.ts'
import type { Cost, FamilyTag } from './shared/schema.ts'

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

/**
 * Finds the earlier tier a recipe upgrades: an item cost in the output's family at a
 * lower order, such as a lower pet rarity, minion tier or book level.
 *
 * @param recipe - A recipe's output and costs.
 * @param familyOf - Looks up an item's family, from its summary.
 * @returns The id of the first such item cost, or none when the output belongs to no
 * family or no cost is an earlier tier of it.
 */
export function earlierTierInputOf(
  recipe: { output: string; costs: ReadonlyArray<Cost> },
  familyOf: (id: string) => FamilyTag | undefined,
): string | undefined {
  const family = familyOf(recipe.output)
  if (family === undefined) {
    return undefined
  }
  return recipe.costs
    .flatMap((cost) => (cost.kind === 'item' ? [cost.id] : []))
    .find((id) => {
      const tag = familyOf(id)
      return tag?.key === family.key && tag.order < family.order
    })
}
