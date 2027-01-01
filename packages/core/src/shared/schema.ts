// The schemas more than one module's records are built from.
import { z } from 'zod'
import { RARITIES } from './rarities.ts'
import { CRAFT_SLOTS } from './recipe.ts'

/**
 * An array schema whose inferred type is `readonly`.
 *
 * @remarks
 * Every array in the model uses it, so a read-only lookup result is assignable to the
 * inferred type of any contract that reuses these schemas.
 *
 * @param items - The schema of one element.
 */
export const ImmutableArray = <Items extends z.ZodType>(items: Items) => z.array(items).readonly()

/** A NEU internal name. Every `id` on an item, cost, seller, mob, or shard is one. */
export const IdSchema = z.string().min(1)
export const CountSchema = z.int().min(1)
export const RaritySchema = z.enum(RARITIES)

/**
 * Which family an item belongs to, and where it sorts within it. Search and uses group
 * pets, minions and enchanted books; anything else stays individual.
 *
 * @remarks
 * `key` is stable across imports (`pet:BEE`, `minion:ACACIA`, `book:AIMING`). `base` is
 * the shared name a label starts with. `order` is the variant: the rarity index (0
 * Common to 5 Mythic) for a pet, the tier for a minion, the level for an enchanted book.
 */
export const FamilyTagSchema = z.strictObject({
  kind: z.enum(['pet', 'minion', 'book']),
  key: z.string().min(1),
  base: z.string().min(1),
  order: z.int().min(0),
})
export type FamilyTag = z.infer<typeof FamilyTagSchema>

/** An island as NEU names it, such as `foraging_3`. */
export const IslandIdSchema = z.string().min(1)

export const ItemCostSchema = z.strictObject({
  kind: z.literal('item'),
  id: IdSchema,
  count: CountSchema,
})
const CoinCostSchema = z.strictObject({
  kind: z.literal('coins'),
  amount: z.number().gt(0),
})
/** Coins are an amount, never an item; no `SKYBLOCK_COIN` item exists. */
export const CostSchema = z.discriminatedUnion('kind', [ItemCostSchema, CoinCostSchema])
export type Cost = z.infer<typeof CostSchema>

/**
 * One cost of a recipe that the snapshot does not represent faithfully.
 *
 * @remarks
 * `invalid-cost` is source text that cannot be a cost of its recipe's kind, kept as
 * written; it is not in `costs`. `missing-cost` is a required cost the source does not
 * give. `unknown-item` is an item cost whose id has no item; it stays in `costs`, so its
 * quantity can still be shown. `slot` places an issue in a crafting grid.
 */
export const RecipeIssueSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('invalid-cost'),
    text: z.string(),
    slot: z.enum(CRAFT_SLOTS).exactOptional(),
  }),
  z.strictObject({ kind: z.literal('missing-cost') }),
  z.strictObject({
    kind: z.literal('unknown-item'),
    id: IdSchema,
    slot: z.enum(CRAFT_SLOTS).exactOptional(),
  }),
])
export type RecipeIssue = z.infer<typeof RecipeIssueSchema>

/**
 * Whether a recipe's supported source fields were all represented.
 *
 * @remarks
 * `complete` says nothing about whether the upstream data matches the game, only that
 * nothing the importer reads was lost or unresolved. An `incomplete` recipe's `costs`
 * are partial, so any sum of them understates the recipe: show them only beside a
 * warning that they are incomplete. Anything that calculates with recipes, such as a
 * cost, a price, or the cheapest choice, must accept only `complete` ones.
 */
export const CompletenessSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('complete') }),
  z.strictObject({
    status: z.literal('incomplete'),
    issues: z.array(RecipeIssueSchema).min(1).readonly(),
  }),
])
export type Completeness = z.infer<typeof CompletenessSchema>

/**
 * Fields every recipe kind shares.
 *
 * @remarks
 * `id` is `<output>:<kind>:<ordinal>`. It is unique and stable within one snapshot only,
 * so it must not be persisted across snapshots. The ordinal counts this output's recipes
 * of this kind in import order: file-name order, then source order within a file, and
 * for NPC offers seller and then cost. `outputCount` is how many of `output` one run of
 * the recipe yields.
 */
export const recipeProperties = {
  id: IdSchema,
  output: IdSchema,
  outputCount: CountSchema,
  unlockText: z.string().exactOptional(),
  completeness: CompletenessSchema,
}
