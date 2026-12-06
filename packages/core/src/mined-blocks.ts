// Mined blocks: the blocks NEU's mining data lists, each with the item breaking it drops.
// Every one is mined, so it is the evidence that its item is gathered in Mining when no
// collection counts the item.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import { IdSchema } from './model.ts';

/** One mined block: its shown name, the item breaking it drops, and the breaking power it needs. */
export const MinedBlockSchema = Type.Object(
  {
    name: Type.String({ minLength: 1 }),
    drop: IdSchema,
    breakingPower: Type.Integer({ minimum: 0 }),
  },
  { additionalProperties: false },
);
export type MinedBlock = Static<typeof MinedBlockSchema>;
