import { z } from 'zod'
import { ITEM_CATEGORIES, MOB_KINDS, MOB_TYPES } from './category.ts'
import { LEVEL_STYLES } from './shared/level-style.ts'
import { ItemSchema } from './model.ts'
import { FamilyTagSchema, ImmutableArray } from './shared/schema.ts'

export const ItemCategorySchema = z.enum(ITEM_CATEGORIES)
export const MobKindSchema = z.enum(MOB_KINDS)
export const MobTypeSchema = z.enum(MOB_TYPES)
export const LevelStyleSchema = z.enum(LEVEL_STYLES)

/** The fields of a summary: those it shares with its item, then what it adds. */
const itemSummaryProperties = {
  id: ItemSchema.shape.id,
  displayName: ItemSchema.shape.displayName,
  rarity: ItemSchema.shape.rarity,
  icon: ItemSchema.shape.icon,
  category: ItemCategorySchema,
  /** What marks the item out among its category: a mayor among NPCs, an ultimate enchantment among books. */
  badge: z.enum(['mayor', 'ultimate']).exactOptional(),
  /** What a mob's name marks it as, such as a Miniboss; the shown name drops that suffix. */
  mobKind: MobKindSchema.exactOptional(),
  /**
   * A mob's types, from its lore's `Mob Type` line: absent when the lore has no such line
   * or the line names only types outside `MOB_TYPES`, empty when it reads `None!`, and
   * otherwise the types it names. `mobTypesOf` in `category.ts` gives the rules.
   */
  mobTypes: ImmutableArray(MobTypeSchema).exactOptional(),
}
/**
 * What search results and cross-references show for an item: see `summarize` in
 * `category.ts`. `displayName` is the shown name, which may drop a suffix the source
 * name carries.
 */
export const ItemSummarySchema = z.strictObject(itemSummaryProperties)
export type ItemSummary = z.infer<typeof ItemSummarySchema>

/**
 * Narrows a summary carrying more fields, such as a family, to the summary alone.
 *
 * @param summary - A summary, or anything else carrying its fields.
 * @returns A new summary holding those fields and nothing else.
 */
export function toSummary({
  id,
  displayName,
  rarity,
  icon,
  category,
  badge,
  mobKind,
  mobTypes,
}: ItemSummary): ItemSummary {
  return {
    id,
    displayName,
    rarity,
    icon,
    category,
    ...(badge && { badge }),
    ...(mobKind && { mobKind }),
    ...(mobTypes && { mobTypes }),
  }
}

/** A summary with its family, when it belongs to a recognized one. */
export const RelatedItemSchema = z.strictObject({
  ...itemSummaryProperties,
  family: FamilyTagSchema.exactOptional(),
})
export type RelatedItem = z.infer<typeof RelatedItemSchema>

/** A summary shown inside a family row. */
export const FamilyMemberSchema = z.strictObject({
  ...itemSummaryProperties,
  family: FamilyTagSchema,
})
export type FamilyMember = z.infer<typeof FamilyMemberSchema>
