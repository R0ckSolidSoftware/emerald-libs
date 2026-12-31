// What a run of a Catacombs floor gives, from the community wiki.
import { z } from 'zod';
import { XpSchema } from './level-curve.ts';

/**
 * The Catacombs XP one run of a floor gives before any bonus, such as the score's or that of
 * the day's first runs. A floor the wiki states none for has no record.
 */
export const FloorXpSchema = z.strictObject({
  floor: z.int().min(1).max(7),
  masterMode: z.boolean(),
  baseXp: XpSchema,
});
export type FloorXp = z.infer<typeof FloorXpSchema>;
