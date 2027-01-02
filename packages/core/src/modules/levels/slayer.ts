// Slayer levels: the level some XP reaches, and how many bosses of each tier reach a level.
import type { DeepReadonly } from '../../shared/deep-readonly.ts'
import type { Cost } from '../../shared/schema.ts'
import type { SlayerGoal, SlayerRecord } from './schema.ts'

/**
 * Every slayer, by the word the game's requirements use for it, such as `Zombie` in
 * "Requires: Zombie Slayer 7", in the order the game unlocks them.
 */
export const SLAYERS = ['zombie', 'spider', 'wolf', 'enderman', 'blaze', 'vampire'] as const
export type Slayer = (typeof SLAYERS)[number]

/**
 * Finds the level a slayer's XP reaches: the highest level whose total it meets, or 0
 * below level 1.
 *
 * @param record - The slayer's record.
 * @param xp - The slayer XP earned.
 * @returns The level, from 0 to the slayer's highest.
 */
export const slayerLevel = ({ levels }: Pick<DeepReadonly<SlayerRecord>, 'levels'>, xp: number): number =>
  levels.filter((total) => total <= xp).length

/** A cost `times` over: the same coins or item, `times` as much of it. */
const costTimes = (cost: DeepReadonly<Cost>, times: number): Cost =>
  cost.kind === 'coins'
    ? { kind: 'coins', amount: cost.amount * times }
    : { kind: 'item', id: cost.id, count: cost.count * times }

/** Answers `Levels.slayerGoal` for one slayer's record. */
export function slayerGoalOf(
  record: DeepReadonly<SlayerRecord>,
  { xp, level }: { readonly xp: number; readonly level: number },
): SlayerGoal {
  if (!Number.isSafeInteger(xp) || xp < 0) {
    throw new RangeError(`The XP must be a whole number from 0 to ${Number.MAX_SAFE_INTEGER}, not ${xp}.`)
  }
  const total = record.levels[level - 1]
  if (!Number.isInteger(level) || total === undefined) {
    throw new RangeError(`The level must be a whole number from 1 to ${record.levels.length}, not ${level}.`)
  }
  const xpNeeded = Math.max(0, total - xp)
  return {
    slayer: record.id,
    xp,
    level,
    xpNeeded,
    tiers:
      xpNeeded === 0
        ? []
        : record.tiers.map((tier) => {
            const bosses = Math.ceil(xpNeeded / tier.xp)
            return {
              tier: tier.tier,
              xp: tier.xp,
              bosses,
              cost: costTimes(tier.cost, bosses),
            }
          }),
  }
}
