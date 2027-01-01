import { z } from 'zod';
import { IdSchema, ImmutableArray } from './shared/schema.ts';
import { FamilyMemberSchema, ItemSummarySchema } from './summary.ts';

/**
 * One search result row: an item, or the matching members of one family.
 *
 * @remarks
 * A family row has at least two members, all with the row's `key`, in variant order:
 * rarity for pets, tier for minions, level for books. `target` is the member the query
 * named, by a variant word, its id, or a name no other member shares; a page shows that
 * family open.
 */
export const SearchRowSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('item'), item: ItemSummarySchema }),
  z.strictObject({
    kind: z.literal('family'),
    key: z.string().min(1),
    members: z.array(FamilyMemberSchema).min(2).readonly(),
    target: IdSchema.exactOptional(),
  }),
]);
export type SearchRow = z.infer<typeof SearchRowSchema>;

/**
 * One page of search rows. `nextOffset` is the row offset of the next page, or `null`
 * when no further page exists.
 */
export const SearchPageSchema = z.strictObject({
  rows: ImmutableArray(SearchRowSchema),
  nextOffset: z.int().min(0).nullable(),
});
export type SearchPage = z.infer<typeof SearchPageSchema>;
