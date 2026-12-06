import { Type } from 'typebox';
import type { Static } from 'typebox';
import {
  ItemCategorySchema,
  MobKindSchema,
  MobTypeSchema,
} from './category.ts';
import { FamilyTagSchema } from './family.ts';
import { ImmutableArray, ItemSchema } from './model.ts';

/** The fields of a summary: those it shares with its item, then what it adds. */
const itemSummaryProperties = {
  id: ItemSchema.properties.id,
  displayName: ItemSchema.properties.displayName,
  rarity: ItemSchema.properties.rarity,
  icon: ItemSchema.properties.icon,
  category: ItemCategorySchema,
  /** What marks the item out among its category: a mayor among NPCs, an ultimate enchantment among books. */
  badge: Type.Optional(Type.Enum(['mayor', 'ultimate'])),
  /** What a mob's name marks it as, such as a Miniboss; the shown name drops that suffix. */
  mobKind: Type.Optional(MobKindSchema),
  /**
   * A mob's types, from its lore's `Mob Type` line: absent when the lore has no such line
   * or the line names only types outside `MOB_TYPES`, empty when it reads `None!`, and
   * otherwise the types it names. `mobTypesOf` in `category.ts` gives the rules.
   */
  mobTypes: Type.Optional(ImmutableArray(MobTypeSchema)),
};
/**
 * What search results and cross-references show for an item: see `summarize` in
 * `category.ts`. `displayName` is the shown name, which may drop a suffix the source
 * name carries.
 */
export const ItemSummarySchema = Type.Object(itemSummaryProperties, {
  additionalProperties: false,
});
export type ItemSummary = Static<typeof ItemSummarySchema>;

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
  };
}

/** A summary with its family, when it belongs to a recognized one. */
export const RelatedItemSchema = Type.Object(
  { ...itemSummaryProperties, family: Type.Optional(FamilyTagSchema) },
  { additionalProperties: false },
);
export type RelatedItem = Static<typeof RelatedItemSchema>;

/** A summary shown inside a family row. */
export const FamilyMemberSchema = Type.Object(
  { ...itemSummaryProperties, family: FamilyTagSchema },
  { additionalProperties: false },
);
export type FamilyMember = Static<typeof FamilyMemberSchema>;
