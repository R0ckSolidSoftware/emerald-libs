// Collections: the items a player collects in bulk, each counted in one skill's
// collections. Combat's come from killing mobs; every other skill's are gathered by hand.
// Hypixel's collections resource is the evidence that an item is collected.
import { z } from 'zod';
import { IdSchema } from './shared/schema.ts';

/** The skills Hypixel groups collections under, in the order its resource lists them. */
export const SKILLS = [
  'FARMING',
  'MINING',
  'COMBAT',
  'FORAGING',
  'FISHING',
  'RIFT',
] as const;
export type Skill = (typeof SKILLS)[number];

/** One collection: an item, and the skill whose collections count it. */
export const CollectionSchema = z.strictObject({
  item: IdSchema,
  skill: z.enum(SKILLS),
});
export type Collection = z.infer<typeof CollectionSchema>;
