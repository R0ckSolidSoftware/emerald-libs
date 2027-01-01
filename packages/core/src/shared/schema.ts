// The schemas more than one module's records are built from.
import { z } from 'zod';
import { RARITIES } from './rarities.ts';

/**
 * An array schema whose inferred type is `readonly`.
 *
 * @remarks
 * Every array in the model uses it, so a read-only lookup result is assignable to the
 * inferred type of any contract that reuses these schemas.
 *
 * @param items - The schema of one element.
 */
export const ImmutableArray = <Items extends z.ZodType>(items: Items) =>
  z.array(items).readonly();

/** A NEU internal name. Every `id` on an item, cost, seller, mob, or shard is one. */
export const IdSchema = z.string().min(1);
export const CountSchema = z.int().min(1);
export const RaritySchema = z.enum(RARITIES);

export const ItemCostSchema = z.strictObject({
  kind: z.literal('item'),
  id: IdSchema,
  count: CountSchema,
});
const CoinCostSchema = z.strictObject({
  kind: z.literal('coins'),
  amount: z.number().gt(0),
});
/** Coins are an amount, never an item; no `SKYBLOCK_COIN` item exists. */
export const CostSchema = z.discriminatedUnion('kind', [
  ItemCostSchema,
  CoinCostSchema,
]);
export type Cost = z.infer<typeof CostSchema>;
