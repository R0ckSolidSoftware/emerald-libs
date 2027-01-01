// The records a snapshot holds. An incompatible change here needs a `SCHEMA_VERSION` bump
// in `shared/schema-version.ts`.
import { z } from 'zod'
import { NpcRecipeSchema } from './npcs/schema.ts'
import { KatRecipeSchema } from './pets/schema.ts'
import { RecipeSchema } from './recipes/schema.ts'
import { IdSchema, ImmutableArray, RaritySchema } from './shared/schema.ts'

/** Display name and lore are stored as plain text without formatting codes. */
export const ItemSchema = z.strictObject({
  id: IdSchema,
  displayName: z.string(),
  rarity: RaritySchema,
  lore: ImmutableArray(z.string()),
  /** Web addresses only, because a browser shows them as links. */
  wikiLinks: ImmutableArray(z.string().regex(/^https?:\/\//)),
  /**
   * The source's pet type, such as `BEE`, present only when the record is a pet by
   * both its level-placeholder name and its NBT. It is evidence, not a verdict:
   * `familyTags` still checks it against the id and rarity.
   */
  petType: IdSchema.exactOptional(),
})
export type Item = z.infer<typeof ItemSchema>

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
