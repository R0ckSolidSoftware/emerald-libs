// What a run of a Catacombs floor gives, from the community wiki.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import { XpSchema } from './level-curve.ts';

/**
 * The Catacombs XP one run of a floor gives before any bonus, such as the score's or that of
 * the day's first runs. A floor the wiki states none for has no record.
 */
export const FloorXpSchema = Type.Object(
  {
    floor: Type.Integer({ minimum: 1, maximum: 7 }),
    masterMode: Type.Boolean(),
    baseXp: XpSchema,
  },
  { additionalProperties: false },
);
export type FloorXp = Static<typeof FloorXpSchema>;
