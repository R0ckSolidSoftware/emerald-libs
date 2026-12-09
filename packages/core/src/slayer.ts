// Slayer levels: each slayer's record, and how many bosses of each tier reach a level.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import type { DeepReadonly, ItemCatalog } from './catalog.ts';
import { CostSchema, ImmutableArray } from './model.ts';
import type { Cost } from './model.ts';

/**
 * Every slayer, by the word the game's requirements use for it, such as `Zombie` in
 * "Requires: Zombie Slayer 7", in the order the game unlocks them.
 */
export const SLAYERS = [
  'zombie',
  'spider',
  'wolf',
  'enderman',
  'blaze',
  'vampire',
] as const;
export type Slayer = (typeof SLAYERS)[number];

/** One tier of a slayer's boss: the slayer XP a kill gives, and what starting one costs. */
export const SlayerTierSchema = Type.Object(
  {
    tier: Type.Integer({ minimum: 1 }),
    xp: Type.Integer({ minimum: 1 }),
    cost: CostSchema,
  },
  { additionalProperties: false },
);
export type SlayerTier = Static<typeof SlayerTierSchema>;

/**
 * A slayer: its boss's shown name, the total XP each level needs, level 1 first, and its
 * boss's tiers, tier 1 first. Its highest level is `levels.length`, and its highest tier
 * `tiers.length`.
 */
export const SlayerRecordSchema = Type.Object(
  {
    id: Type.Enum(SLAYERS),
    name: Type.String({ minLength: 1 }),
    levels: ImmutableArray(Type.Integer({ minimum: 1 })),
    tiers: ImmutableArray(SlayerTierSchema),
  },
  { additionalProperties: false },
);
export type SlayerRecord = Static<typeof SlayerRecordSchema>;

/** One tier's share of a goal: the XP a kill gives, the kills that reach it, and their cost. */
export const SlayerGoalTierSchema = Type.Object(
  {
    tier: Type.Integer({ minimum: 1 }),
    xp: Type.Integer({ minimum: 1 }),
    bosses: Type.Integer({ minimum: 1 }),
    cost: CostSchema,
  },
  { additionalProperties: false },
);
export type SlayerGoalTier = DeepReadonly<Static<typeof SlayerGoalTierSchema>>;

/** What it takes to reach a slayer level from some XP, one tier at a time. */
export const SlayerGoalSchema = Type.Object(
  {
    slayer: Type.Enum(SLAYERS),
    xp: Type.Integer({ minimum: 0 }),
    level: Type.Integer({ minimum: 1 }),
    xpNeeded: Type.Integer({ minimum: 0 }),
    tiers: ImmutableArray(SlayerGoalTierSchema),
  },
  { additionalProperties: false },
);
export type SlayerGoal = DeepReadonly<Static<typeof SlayerGoalSchema>>;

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
    // Totals are at least 1, so the first is above the 0 before it.
    const rising =
      levels.length > 0 &&
      levels.every((total, index) => total > (levels[index - 1] ?? 0));
    if (!rising) {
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

/**
 * Finds the level a slayer's XP reaches: the highest level whose total it meets, or 0
 * below level 1.
 *
 * @param record - The slayer's record.
 * @param xp - The slayer XP earned.
 * @returns The level, from 0 to the slayer's highest.
 */
export const slayerLevel = (
  { levels }: Pick<DeepReadonly<SlayerRecord>, 'levels'>,
  xp: number,
): number => levels.filter((total) => total <= xp).length;

/** A cost `times` over: the same coins or item, `times` as much of it. */
const costTimes = (cost: DeepReadonly<Cost>, times: number): Cost =>
  cost.kind === 'coins'
    ? { kind: 'coins', amount: cost.amount * times }
    : { kind: 'item', id: cost.id, count: cost.count * times };

/**
 * Calculates how many bosses of each tier take a slayer from some XP to a level, and what
 * starting them costs.
 *
 * @remarks
 * The XP needed is the level's total less the XP given, or 0 once it is reached. A tier
 * takes that XP over its XP per kill, rounded up, and its cost is that many times the
 * cost of one. Every tier is answered, so a client can compare them; none is left out
 * because the player cannot start it yet. Nothing that raises the XP of a kill or lowers
 * its cost, such as a mayor's perk, is modelled.
 *
 * @param catalog - The catalog whose slayer records to read.
 * @param slayer - The slayer.
 * @param goal - The slayer XP already earned, and the level to reach, from 1 to the
 * slayer's highest.
 * @returns The XP still needed, and for each tier, lowest first, the bosses and their
 * cost; no tiers when no XP is needed.
 * @throws Error when the catalog has no record of the slayer.
 * @throws RangeError for XP that is not a whole number of at least 0, or a level that is
 * not a whole number within the slayer's levels.
 */
export function slayerGoal(
  catalog: ItemCatalog,
  slayer: Slayer,
  { xp, level }: { readonly xp: number; readonly level: number },
): SlayerGoal {
  const record = catalog.slayers.find(({ id }) => id === slayer);
  if (!record) {
    throw new Error(`The snapshot has no ${slayer} slayer.`);
  }
  if (!Number.isInteger(xp) || xp < 0) {
    throw new RangeError(
      `The XP must be a whole number of at least 0, not ${xp}.`,
    );
  }
  const total = record.levels[level - 1];
  if (!Number.isInteger(level) || total === undefined) {
    throw new RangeError(
      `The level must be a whole number from 1 to ${record.levels.length}, not ${level}.`,
    );
  }
  const xpNeeded = Math.max(0, total - xp);
  return {
    slayer,
    xp,
    level,
    xpNeeded,
    tiers:
      xpNeeded === 0
        ? []
        : record.tiers.map((tier) => {
            const bosses = Math.ceil(xpNeeded / tier.xp);
            return {
              tier: tier.tier,
              xp: tier.xp,
              bosses,
              cost: costTimes(tier.cost, bosses),
            };
          }),
  };
}
