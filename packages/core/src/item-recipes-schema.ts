// Every recipe that makes an item, over the modules that hold them.
import { z } from 'zod'
import { NpcRecipeSchema } from './npcs/schema.ts'
import { KatRecipeSchema } from './pets/schema.ts'
import { RecipeSchema } from './recipes/schema.ts'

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
