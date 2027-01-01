import type { DeepReadonly } from './shared/deep-readonly.ts';
import type { LevelCurve } from './level-curve.ts';
import type { SlayerRecord } from './slayer.ts';

/**
 * Whether level totals rise from at least 1, as a curve's and a slayer's must for their
 * queries to read them.
 */
const levelsRise = (levels: readonly number[]): boolean =>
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
 * Checks the rules slayer records must keep for their queries to read them, which their
 * schema can't state: at least one level, level totals that rise, and at least one tier,
 * numbered from 1 in order.
 *
 * @param records - The snapshot's slayer records.
 * @throws Error naming the first slayer that breaks a rule, and its totals or tiers.
 */
export function checkSlayers(
  records: readonly DeepReadonly<SlayerRecord>[],
): void {
  for (const { id, levels, tiers } of records) {
    if (!levelsRise(levels)) {
      throw new Error(
        `The ${id} slayer's level totals must rise from at least 1, not: ${levels.join(', ')}.`,
      );
    }
    if (
      tiers.length === 0 ||
      !tiers.every(({ tier }, index) => tier === index + 1)
    ) {
      throw new Error(
        `The ${id} slayer's tiers must be numbered from 1 in order, not: ${tiers.map(({ tier }) => tier).join(', ')}.`,
      );
    }
  }
}
