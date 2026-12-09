// Level curves: how much XP each level takes, and the level a total XP reaches.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import type { DeepReadonly } from './catalog.ts';

/** A positive whole amount of XP. */
const XpSchema = Type.Integer({ minimum: 1 });

/** A whole level, from 0. */
const LevelSchema = Type.Integer({ minimum: 0 });

/**
 * A level curve: the total XP to reach each level up to its cap, then the XP each level
 * past the cap takes.
 *
 * @remarks
 * `totalXp[n − 1]` is the total to reach level n from 0 XP, so the cap is its length and
 * level 0 needs nothing. The totals strictly ascend, which the schema can't state: the
 * importer builds them by adding up positive steps. Past the cap, every level takes
 * `overflowXp` more, up to the largest total a number holds exactly.
 */
export const LevelCurveSchema = Type.Object(
  {
    totalXp: Type.Immutable(Type.Array(XpSchema, { minItems: 1 })),
    overflowXp: XpSchema,
  },
  { additionalProperties: false },
);
export type LevelCurve = DeepReadonly<Static<typeof LevelCurveSchema>>;

/** Where a total XP stands on a curve: its level, and its progress towards the next. */
export const LevelProgressSchema = Type.Object(
  {
    level: LevelSchema,
    /** The XP past the total that `level` takes. */
    xpIntoLevel: Type.Number({ minimum: 0 }),
    /** The XP the next level takes, from the start of `level`. */
    xpForNextLevel: XpSchema,
  },
  { additionalProperties: false },
);
export type LevelProgress = DeepReadonly<Static<typeof LevelProgressSchema>>;

/** What a total XP still needs for a level: where it stands, the level, and the XP. */
export const XpToLevelSchema = Type.Object(
  {
    from: LevelProgressSchema,
    to: LevelSchema,
    /** The XP still needed, 0 once `to` is reached. */
    xp: Type.Number({ minimum: 0 }),
  },
  { additionalProperties: false },
);
export type XpToLevel = DeepReadonly<Static<typeof XpToLevelSchema>>;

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
    throw new RangeError(
      `A level must be a whole number from 0, not ${level}.`,
    );
  }
  const { totalXp, overflowXp } = curve;
  const cap = totalXp.length;
  if (level <= cap) {
    // Level 0 reads index −1, which holds nothing.
    return totalXp[level - 1] ?? 0;
  }
  const total = xpForLevel(curve, cap) + (level - cap) * overflowXp;
  if (!Number.isSafeInteger(total)) {
    throw new RangeError(
      `Level ${level} takes more XP than can be counted exactly.`,
    );
  }
  return total;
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

/**
 * Calculates what a total XP still needs to reach a level: the XP from one level to
 * another when the total is a level's own, from {@link xpForLevel}.
 *
 * @param curve - The curve both are on.
 * @param xp - The total XP from 0, as {@link levelForXp} takes it.
 * @param to - The level to reach, as {@link xpForLevel} takes it; by default the level
 * after the one the total reaches.
 * @returns Where the total stands, the level, and the XP still needed, never negative.
 * @throws RangeError as {@link levelForXp} and {@link xpForLevel} throw.
 */
export function xpToLevel(
  curve: LevelCurve,
  xp: number,
  to?: number,
): XpToLevel {
  const from = levelForXp(curve, xp);
  const level = to ?? from.level + 1;
  return {
    from,
    to: level,
    xp: Math.max(0, xpForLevel(curve, level) - xp),
  };
}
