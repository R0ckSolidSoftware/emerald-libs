import { z } from 'zod';

/** A whole pet level, from 1. */
const LevelSchema = z.int().min(1);

/**
 * A pet's values across its level range: for each placeholder in its lore, the value at
 * the lowest level and at the highest.
 *
 * @remarks
 * A key is the placeholder's name without braces: `DEFENSE` for `{DEFENSE}`, `0` for `{0}`.
 * The range is 1 to 100, or 101 to 200 for a pet whose values only start at level 101.
 * A value between the ends lies on the straight line between them: see {@link petValueAt}.
 */
export const PetLevelsSchema = z.strictObject({
  min: LevelSchema,
  max: LevelSchema,
  values: z.record(
    z.string().regex(/^[A-Za-z0-9_]+$/),
    z.strictObject({ atMin: z.number(), atMax: z.number() }),
  ),
});
export type PetLevels = z.infer<typeof PetLevelsSchema>;

/**
 * Calculates a pet's value at a level, on the straight line between its two ends.
 *
 * @remarks
 * The line is `atMin + (atMax − atMin) × (level − min) / (max − min)`, as NEU fills pet
 * lore. It is weighted from both ends, so each end returns the data's value exactly. A
 * range of one level has only its top value.
 *
 * @param range - The pet's level range.
 * @param value - One placeholder's values at both ends of that range.
 * @param level - The level, within the range.
 * @returns The value at that level, unrounded.
 */
export function petValueAt(
  { min, max }: Pick<PetLevels, 'min' | 'max'>,
  { atMin, atMax }: PetLevels['values'][string],
  level: number,
): number {
  if (max === min) {
    return atMax;
  }
  const share = (level - min) / (max - min);
  return atMin * (1 - share) + atMax * share;
}
