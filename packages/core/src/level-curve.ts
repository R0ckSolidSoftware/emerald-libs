// Level curves: how much XP each level takes, and the level a total XP reaches. The
// Catacombs curve is the only one in the snapshot; the five dungeon classes level on it.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import type { DeepReadonly } from './catalog.ts';

/** An amount of XP a level takes, which is always some. */
const StepSchema = Type.Integer({ minimum: 1 });

/**
 * A level curve: the total XP to reach each level up to its cap, then the XP each level
 * past the cap takes.
 *
 * @remarks
 * `totalXp[n − 1]` is the total to reach level n from 0 XP, so the cap is its length and
 * level 0 needs nothing. Past the cap, every level takes `overflowXp` more, without limit.
 */
export const LevelCurveSchema = Type.Object(
  {
    totalXp: Type.Immutable(Type.Array(StepSchema, { minItems: 1 })),
    overflowXp: StepSchema,
  },
  { additionalProperties: false },
);
export type LevelCurve = DeepReadonly<Static<typeof LevelCurveSchema>>;

/** Where a total XP stands on a curve: its level, and its progress towards the next. */
export type LevelProgress = {
  readonly level: number;
  /** The XP past the total that `level` takes. */
  readonly xpIntoLevel: number;
  /** The XP the next level takes, from the start of `level`. */
  readonly xpForNextLevel: number;
};

/**
 * Calculates the total XP to reach a level from 0 XP. The XP from one level to another is
 * the difference of their totals.
 *
 * @param curve - The curve the level is on.
 * @param level - A whole number from 0, past the cap too.
 * @returns The total XP.
 * @throws RangeError when `level` is negative or not a whole number.
 */
export function xpForLevel(curve: LevelCurve, level: number): number {
  if (!Number.isInteger(level) || level < 0) {
    throw new RangeError(
      `A level must be a whole number from 0, not ${level}.`,
    );
  }
  const { totalXp, overflowXp } = curve;
  const cap = totalXp.length;
  if (level > cap) {
    return xpForLevel(curve, cap) + (level - cap) * overflowXp;
  }
  // Level 0 reads index −1, which holds nothing.
  return totalXp[level - 1] ?? 0;
}

/**
 * Finds the level a total XP reaches. A total exactly on a level's threshold reaches that
 * level, with no XP into it.
 *
 * @param curve - The curve to place the XP on.
 * @param xp - The total XP from 0, which need not be whole.
 * @returns The level and the progress towards the next.
 * @throws RangeError when `xp` is negative or not finite.
 */
export function levelForXp(curve: LevelCurve, xp: number): LevelProgress {
  if (!Number.isFinite(xp) || xp < 0) {
    throw new RangeError(`XP must be a finite number from 0, not ${xp}.`);
  }
  const { totalXp, overflowXp } = curve;
  const cap = totalXp.length;
  // The first level the XP falls short of is the next one, so its index is the level reached.
  const below = totalXp.findIndex((total) => total > xp);
  const level =
    below === -1
      ? cap + Math.floor((xp - xpForLevel(curve, cap)) / overflowXp)
      : below;
  const reached = xpForLevel(curve, level);
  return {
    level,
    xpIntoLevel: xp - reached,
    xpForNextLevel: xpForLevel(curve, level + 1) - reached,
  };
}
