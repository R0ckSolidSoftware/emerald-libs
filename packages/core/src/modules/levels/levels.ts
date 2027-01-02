import type { DeepReadonly } from '../../shared/deep-readonly.ts'
import { groupBy } from '../../shared/group-by.ts'
import { once } from '../../shared/once.ts'
import { levelGoal } from './curve.ts'
import type { FloorXp, LevelCurve, LevelGoal, LevelsData, SkillAction, SlayerGoal, SlayerRecord } from './schema.ts'
import { slayerGoalOf } from './slayer.ts'
import type { Slayer } from './slayer.ts'

/**
 * Lookups over what levels, and what gives XP. Results are shared with every caller; they are
 * read-only types, not frozen objects.
 */
export type Levels = {
  /** Every slayer's record, in `SLAYERS` order. */
  readonly slayers: () => DeepReadonly<Array<SlayerRecord>>
  /**
   * How many bosses of each tier take a slayer from some XP to a level, and what starting
   * them costs.
   *
   * @remarks
   * The XP needed is the level's total less the XP given, or 0 once it is reached. A tier
   * takes that XP over its XP per kill, rounded up, and its cost is that many times the cost
   * of one. Every tier is answered, so a client can compare them; none is left out because
   * the player cannot start it yet. Nothing that raises the XP of a kill or lowers its cost,
   * such as a mayor's perk, is modelled.
   *
   * @param slayer - The slayer.
   * @param goal - The slayer XP already earned, and the level to reach, from 1 to the
   * slayer's highest.
   * @returns The XP still needed, and for each tier, lowest first, the bosses and their
   * cost; no tiers when no XP is needed.
   * @throws Error when no record is the slayer's.
   * @throws RangeError for XP that is not a whole number from 0 to
   * `Number.MAX_SAFE_INTEGER`, or a level that is not a whole number within the slayer's levels.
   */
  readonly slayerGoal: (slayer: Slayer, goal: { readonly xp: number; readonly level: number }) => SlayerGoal
  /** The Catacombs level curve, which the dungeon classes level on too, for `xpForLevel` and `levelForXp`. */
  readonly catacombs: () => LevelCurve
  /**
   * What it takes to reach a level of the Catacombs curve from some XP: the XP from one level
   * to another when the XP is a level's own total, from `xpForLevel`.
   *
   * @param goal - The XP already earned, as `levelForXp` takes it, and the level to reach, as
   * `xpForLevel` takes it; by default the level after the one the XP reaches.
   * @returns The XP and level, the XP still needed, never negative, and where the XP stands.
   * @throws RangeError as `levelForXp` and `xpForLevel` throw.
   */
  readonly catacombsGoal: (goal: { readonly xp: number; readonly level?: number | undefined }) => LevelGoal
  /**
   * The XP a run of each Catacombs floor gives before any bonus, by floor, the normal mode
   * before Master Mode. A floor the wiki states none for is missing.
   */
  readonly floorXp: () => DeepReadonly<Array<FloorXp>>
  /** The skill XP the item gives, one record per skill and action; empty for an item that gives none. */
  readonly skillXpFromItem: (itemId: string) => DeepReadonly<Array<SkillAction>>
}

/**
 * Builds the levels' lookups, each index on first use.
 *
 * @param records - The content of `levels.json`, which the importer checked. The lookups trust
 * it, so other records must pass `LevelsDataSchema`, give each slayer one record and each
 * Catacombs floor and mode at most one, give a slayer at least one level and at least one tier,
 * its tiers numbered from 1 in order, and have level totals that rise.
 */
export function createLevels({ slayers, catacombs, floorXp, skillActions }: Omit<LevelsData, 'schemaVersion'>): Levels {
  const actionsByItem = once(() => groupBy(skillActions, ({ item }) => [item]))
  return {
    slayers: () => slayers,
    slayerGoal: (slayer, goal) => {
      const record = slayers.find(({ id }) => id === slayer)
      if (!record) {
        throw new Error(`The snapshot has no ${slayer} slayer.`)
      }
      return slayerGoalOf(record, goal)
    },
    catacombs: () => catacombs,
    catacombsGoal: (goal) => levelGoal(catacombs, goal),
    floorXp: () => floorXp,
    skillXpFromItem: (itemId) => actionsByItem().get(itemId) ?? [],
  }
}
