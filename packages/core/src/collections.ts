// Collections: the items a player collects in bulk, each counted in one skill's
// collections. Combat's come from killing mobs; every other skill's are gathered by hand.
// Hypixel's collections resource is the evidence that an item is collected.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import { IdSchema } from './model.ts';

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
export const CollectionSchema = Type.Object(
  { item: IdSchema, skill: Type.Enum(SKILLS) },
  { additionalProperties: false },
);
export type Collection = Static<typeof CollectionSchema>;
