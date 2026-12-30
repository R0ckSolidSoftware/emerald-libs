import { Type } from 'typebox';
import type { Static } from 'typebox';
import { IdSchema, ImmutableArray } from './model.ts';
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
export const SearchRowSchema = Type.Union([
  Type.Object(
    { kind: Type.Literal('item'), item: ItemSummarySchema },
    { additionalProperties: false },
  ),
  Type.Object(
    {
      kind: Type.Literal('family'),
      key: Type.String({ minLength: 1 }),
      members: Type.Immutable(Type.Array(FamilyMemberSchema, { minItems: 2 })),
      target: Type.Optional(IdSchema),
    },
    { additionalProperties: false },
  ),
]);
export type SearchRow = Static<typeof SearchRowSchema>;

/**
 * One page of search rows. `nextOffset` is the row offset of the next page, or `null`
 * when no further page exists.
 */
export const SearchPageSchema = Type.Object(
  {
    rows: ImmutableArray(SearchRowSchema),
    nextOffset: Type.Union([Type.Integer({ minimum: 0 }), Type.Null()]),
  },
  { additionalProperties: false },
);
export type SearchPage = Static<typeof SearchPageSchema>;
