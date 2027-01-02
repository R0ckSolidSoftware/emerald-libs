// Level curves: how much XP each level takes, and the level a total XP reaches.
import type { LevelCurve, LevelGoal, LevelProgress } from './schema.ts'

/**
 * Calculates the total XP to reach a level from 0 XP.
 *
 * @param curve - The curve the level is on.
 * @param level - A whole number from 0, past the cap too.
 * @returns The total XP.
 * @throws RangeError when `level` is negative or not a whole number, or when its total is
 * too large to count exactly (above `Number.MAX_SAFE_INTEGER`).
 */
export function xpForLevel(curve: LevelCurve, level: number): number {
  if (!Number.isInteger(level) || level < 0) {
    throw new RangeError(`A level must be a whole number from 0, not ${level}.`)
  }
  const { levels, overflowXp } = curve
  const cap = levels.length
  if (level <= cap) {
    // Level 0 reads index −1, which holds nothing.
    return levels[level - 1] ?? 0
  }
  const total = xpForLevel(curve, cap) + (level - cap) * overflowXp
  if (!Number.isSafeInteger(total)) {
    throw new RangeError(`Level ${level} takes more XP than can be counted exactly.`)
  }
  return total
}

/**
 * Finds the level a total XP reaches. A total exactly on a level's threshold reaches that
 * level, with no XP into it.
 *
 * @param curve - The curve to place the XP on.
 * @param xp - The total XP from 0. It need not be whole, as a profile's XP often isn't,
 * so `xpIntoLevel` may carry a fraction for the caller to round.
 * @returns The level and the progress towards the next.
 * @throws RangeError when `xp` is negative or not finite, or when the level after it is
 * past exact counting, as {@link xpForLevel} throws.
 */
export function levelForXp(curve: LevelCurve, xp: number): LevelProgress {
  if (!Number.isFinite(xp) || xp < 0) {
    throw new RangeError(`XP must be a finite number from 0, not ${xp}.`)
  }
  const { levels, overflowXp } = curve
  const cap = levels.length
  // The first level the XP falls short of is the next one, so its index is the level reached.
  const below = levels.findIndex((total) => total > xp)
  const level = below === -1 ? cap + Math.floor((xp - xpForLevel(curve, cap)) / overflowXp) : below
  const reached = xpForLevel(curve, level)
  return {
    level,
    xpIntoLevel: xp - reached,
    xpForNextLevel: xpForLevel(curve, level + 1) - reached,
  }
}

/** Answers `Levels.catacombsGoal` on a curve. */
export function levelGoal(
  curve: LevelCurve,
  goal: { readonly xp: number; readonly level?: number | undefined },
): LevelGoal {
  const start = levelForXp(curve, goal.xp)
  const level = goal.level ?? start.level + 1
  return {
    xp: goal.xp,
    level,
    xpNeeded: Math.max(0, xpForLevel(curve, level) - goal.xp),
    start,
  }
}
