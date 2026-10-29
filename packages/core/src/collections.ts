// Collections: the items a player gathers by hand, each counted in one skill's
// collections. Hypixel's collections resource is the evidence that an item is gathered.
import { Type, type Static } from 'typebox';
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

/** One collection: an item gathered by hand, and the skill whose collections count it. */
export const CollectionSchema = Type.Object(
  { item: IdSchema, skill: Type.Enum(SKILLS) },
  { additionalProperties: false },
);
export type Collection = Static<typeof CollectionSchema>;
