// Level curves: how much XP each level takes, and the level a total XP reaches.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import type { DeepReadonly } from './catalog.ts';

/** A positive whole amount of XP, small enough to count exactly. */
export const XpSchema = Type.Integer({
  minimum: 1,
  maximum: Number.MAX_SAFE_INTEGER,
});

/** A whole level, from 0. */
const LevelSchema = Type.Integer({ minimum: 0 });

/**
 * A level curve: the total XP each level needs up to its cap, level 1 first, as a slayer
 * record's `levels` holds them, then the XP each level past the cap takes.
 *
 * @remarks
 * `levels[n − 1]` is the total to reach level n from 0 XP, so the cap is its length and
 * level 0 needs nothing. The totals rise, which the schema can't state and
 * {@link checkLevelCurve} checks. Past the cap, every level takes `overflowXp` more, up to
 * the largest total a number holds exactly.
 */
export const LevelCurveSchema = Type.Object(
  {
    levels: Type.Immutable(Type.Array(XpSchema, { minItems: 1 })),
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

/**
 * What it takes to reach a level from some XP, shaped as a slayer goal is: the XP given,
 * the level, the XP still needed, and where the XP given stands.
 */
export const LevelGoalSchema = Type.Object(
  {
    xp: Type.Number({ minimum: 0 }),
    level: LevelSchema,
    /** The XP still needed, 0 once `level` is reached. */
    xpNeeded: Type.Number({ minimum: 0 }),
    start: LevelProgressSchema,
  },
  { additionalProperties: false },
);
export type LevelGoal = DeepReadonly<Static<typeof LevelGoalSchema>>;

/**
 * Whether level totals rise from at least 1, as a curve's and a slayer's must for their
 * queries to read them.
 */
export const levelsRise = (levels: readonly number[]): boolean =>
  levels.length > 0 &&
  levels.every((total, index) => total > (levels[index - 1] ?? 0));

/**
 * Checks the rules a level curve must keep for its queries to answer exactly: totals that
 * rise, which its schema can't state, and that stay at most `Number.MAX_SAFE_INTEGER`,
 * which a curve built in memory never had checked against its schema.
 *
 * @param name - Names the curve in the error, such as `Catacombs`.
 * @param curve - The curve.
 * @throws Error naming the curve and its totals when they break a rule.
 */
export function checkLevelCurve(name: string, { levels }: LevelCurve): void {
  if (!levelsRise(levels)) {
    throw new Error(
      `The ${name} curve's level totals must rise from at least 1, not: ${levels.join(', ')}.`,
    );
  }
  // Rising totals are all below the last.
  if (!Number.isSafeInteger(levels.at(-1))) {
    throw new Error(
      `The ${name} curve's level totals must be at most ${Number.MAX_SAFE_INTEGER}, not: ${levels.join(', ')}.`,
    );
  }
}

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
  const { levels, overflowXp } = curve;
  const cap = levels.length;
  if (level <= cap) {
    // Level 0 reads index −1, which holds nothing.
    return levels[level - 1] ?? 0;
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
  const { levels, overflowXp } = curve;
  const cap = levels.length;
  // The first level the XP falls short of is the next one, so its index is the level reached.
  const below = levels.findIndex((total) => total > xp);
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
 * Calculates what it takes to reach a level from some XP, as `slayerGoal` does for a
 * slayer: the XP from one level to another when the XP is a level's own total, from
 * {@link xpForLevel}.
 *
 * @param curve - The curve both are on.
 * @param goal - The XP already earned, as {@link levelForXp} takes it, and the level to
 * reach, as {@link xpForLevel} takes it; by default the level after the one the XP reaches.
 * @returns The XP and level, the XP still needed, never negative, and where the XP stands.
 * @throws RangeError as {@link levelForXp} and {@link xpForLevel} throw.
 */
export function levelGoal(
  curve: LevelCurve,
  goal: { readonly xp: number; readonly level?: number | undefined },
): LevelGoal {
  const start = levelForXp(curve, goal.xp);
  const level = goal.level ?? start.level + 1;
  return {
    xp: goal.xp,
    level,
    xpNeeded: Math.max(0, xpForLevel(curve, level) - goal.xp),
    start,
  };
}
