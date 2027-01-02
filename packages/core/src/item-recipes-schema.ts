// Every recipe that makes an item, over the modules that hold them.
import { z } from 'zod'
import { NpcRecipeSchema } from './modules/npcs/schema.ts'
import { KatRecipeSchema } from './modules/pets/schema.ts'
import { RecipeSchema } from './modules/recipes/schema.ts'

/**
 * Every recipe that makes an item, whichever module holds it: the recipes of `/recipes`, Kat's
 * upgrades and the NPCs' offers. Every kind has `costs`, so callers iterate one field; only the
 * entry shape differs.
 */
export const ItemRecipeSchema = z.discriminatedUnion('kind', [
  ...RecipeSchema.options,
  KatRecipeSchema,
  NpcRecipeSchema,
])
export type ItemRecipe = z.infer<typeof ItemRecipeSchema>
