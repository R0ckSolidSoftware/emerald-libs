import type { PetLevels } from './schema.ts'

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
    return atMax
  }
  const share = (level - min) / (max - min)
  return atMin * (1 - share) + atMax * share
}
