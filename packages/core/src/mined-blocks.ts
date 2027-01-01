// Mined blocks: the blocks NEU's mining data lists, each with the item breaking it drops.
// Every one is mined, so it is the evidence that its item is gathered in Mining when no
// collection counts the item.
import { z } from 'zod';
import { IdSchema } from './shared/schema.ts';

/** One mined block: its shown name, the item breaking it drops, and the breaking power it needs. */
export const MinedBlockSchema = z.strictObject({
  name: z.string().min(1),
  drop: IdSchema,
  breakingPower: z.int().min(0),
});
export type MinedBlock = z.infer<typeof MinedBlockSchema>;
