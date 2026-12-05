// The recipes one step back from an item's own, so a page plans a forge's or a Kat
// upgrade's earlier steps from one answer.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import type { DeepReadonly, ItemCatalog } from './catalog.ts';
import { petInputOf } from './family.ts';
import {
  IdSchema,
  ImmutableArray,
  KatRecipeSchema,
  NpcRecipeSchema,
} from './model.ts';
import type { ForgeRecipe, KatRecipe, NpcRecipe, Recipe } from './model.ts';

type Recipes = readonly DeepReadonly<Recipe>[];

/**
 * Finds the forge recipes of a forge's item inputs, one level deep, so a page can plan a
 * forge's earlier steps.
 *
 * @param catalog - The item catalog.
 * @param recipes - The item's recipes, of any kind; only its forges are read.
 * @returns Every forge recipe of an item cost of those forges, each input once, in the
 * order the inputs first appear.
 */
export function forgedInputsOf(
  catalog: ItemCatalog,
  recipes: Recipes,
): DeepReadonly<ForgeRecipe>[] {
  const inputs = new Set(
    recipes.flatMap((recipe) =>
      recipe.kind === 'forge'
        ? recipe.costs.flatMap((cost) =>
            cost.kind === 'item' ? [cost.id] : [],
          )
        : [],
    ),
  );
  return [...inputs].flatMap((id) =>
    catalog.recipesFor(id).filter((recipe) => recipe.kind === 'forge'),
  );
}

/** One upgrade of a Kat chain: the recipe and the pet it upgrades, its pet input. */
export const KatChainStepSchema = Type.Object(
  { recipe: KatRecipeSchema, petInput: IdSchema },
  { additionalProperties: false },
);
export type KatChainStep = DeepReadonly<Static<typeof KatChainStepSchema>>;

/**
 * A pet's Kat chain and how to buy the chain's lowest pet, so a page plans the whole
 * upgrade from one answer.
 *
 * @remarks
 * `steps` holds the upgrades, lowest first, ending with the recipe the walk started
 * from; `offers` holds every NPC offer for the lowest step's pet input. Both are empty
 * when there is no Kat recipe, or it has no pet input.
 */
export const KatChainSchema = Type.Object(
  {
    steps: ImmutableArray(KatChainStepSchema),
    offers: ImmutableArray(NpcRecipeSchema),
  },
  { additionalProperties: false },
);
export type KatChain = DeepReadonly<Static<typeof KatChainSchema>>;

/** The Kat recipe a chain walk follows: the item's first. */
const firstKatRecipe = (recipes: Recipes) =>
  recipes.find((recipe) => recipe.kind === 'kat');

/**
 * Walks a pet's Kat chain down from one of its Kat recipes.
 *
 * @remarks
 * Each step's pet input is its item cost in the output's pet family at a lower rarity;
 * the walk continues from that pet's first Kat recipe. A lower recipe without a pet input
 * ends the chain above it.
 *
 * @param catalog - The item catalog.
 * @param recipe - The item's own Kat recipe, or none.
 * @returns The upgrades up to and including `recipe`, lowest first, and the NPC offers
 * for the lowest one's pet input.
 */
export function katChainOf(
  catalog: ItemCatalog,
  recipe: DeepReadonly<KatRecipe> | undefined,
): KatChain {
  const petInput =
    recipe && petInputOf(recipe, (id) => catalog.summaryOf(id)?.family);
  if (recipe === undefined || petInput === undefined) {
    return { steps: [], offers: [] };
  }
  const step = { recipe, petInput };
  const recipes = catalog.recipesFor(petInput);
  const lower = katChainOf(catalog, firstKatRecipe(recipes));
  if (lower.steps.length > 0) {
    return { steps: [...lower.steps, step], offers: lower.offers };
  }
  return {
    steps: [step],
    offers: recipes.filter(
      (each): each is DeepReadonly<NpcRecipe> => each.kind === 'npc',
    ),
  };
}
