import { Type } from 'typebox';
import { SLAYERS } from '@r0cksolid/emerald-core';
import type { Cost, Slayer, SlayerRecord } from '@r0cksolid/emerald-core';
import { readJson } from './checked.ts';

/** Where NEU states each slayer's levels, boss XP, highest tier and boss name. */
const LEVELING_FILE = 'constants/leveling.json';
/** Where NEU states what starting a boss costs, by tier. */
const MISC_FILE = 'constants/misc.json';

const XpListSchema = Type.Array(Type.Integer({ minimum: 1 }));

/** The part of NEU's leveling file the importer reads, each keyed by slayer. */
const LevelingSchema = Type.Object({
  /** The total XP each level needs, level 1 first. */
  slayer_xp: Type.Record(Type.String(), XpListSchema),
  /** The XP a kill gives, tier 1 first, for every slayer `slayer_boss_xp_type` doesn't list. */
  slayer_boss_xp: XpListSchema,
  slayer_boss_xp_type: Type.Record(Type.String(), XpListSchema),
  slayer_to_highest_tier: Type.Record(
    Type.String(),
    Type.Integer({ minimum: 1 }),
  ),
  /** Each boss's shown name, to its slayer. */
  fancy_name_to_slayer: Type.Record(Type.String(), Type.String()),
});

/** The part of NEU's misc file the importer reads: the coins to start a boss, tier 1 first. */
const MiscSchema = Type.Object({ slayer_cost: XpListSchema });

/**
 * Level totals NEU gets wrong, by slayer: the totals NEU gives, and the right ones. A
 * correction applies only while NEU still gives the wrong totals, so a fix upstream
 * retires it.
 *
 * @remarks
 * NEU gives Tarantula Broodfather the Revenant Horror's first two totals, 5 and 15. The
 * community wiki's Spider Slayer page (https://hypixelskyblock.minecraft.wiki/w/Spider_Slayer)
 * gives 10 and 25.
 */
const LEVEL_CORRECTIONS: ReadonlyMap<
  Slayer,
  { readonly wrong: readonly number[]; readonly right: readonly number[] }
> = new Map([
  [
    'spider',
    {
      wrong: [5, 15, 200, 1000, 5000, 20_000, 100_000, 400_000, 1_000_000],
      right: [10, 25, 200, 1000, 5000, 20_000, 100_000, 400_000, 1_000_000],
    },
  ],
]);

/**
 * What starting a boss costs in Motes, tier 1 first, for a slayer whose boss is in the
 * Rift, where coins aren't spent. NEU's costs are coins, so it has none of these. They
 * come from the community wiki's Riftstalker Bloodfiend page
 * (https://hypixelskyblock.minecraft.wiki/w/Riftstalker_Bloodfiend).
 */
const MOTE_COSTS: Partial<Record<Slayer, readonly number[]>> = {
  vampire: [2000, 4000, 5000, 7000, 10_000],
};

const isSlayer = (key: string): key is Slayer =>
  (SLAYERS as readonly string[]).includes(key);

/**
 * Reads every slayer's record from NEU's constants.
 *
 * @remarks
 * A slayer's tiers run from 1 to its highest tier, each with the XP a kill gives, from the
 * slayer's own list when NEU has one and the shared list otherwise, and its cost, in Motes
 * from {@link MOTE_COSTS} or else in coins. Its level totals are NEU's, unless
 * {@link LEVEL_CORRECTIONS} corrects them.
 *
 * @param directory - The NEU checkout.
 * @returns One record per slayer, in `SLAYERS` order.
 * @throws Error when a file is missing or doesn't fit the shape read, when NEU names a
 * slayer `SLAYERS` doesn't list or lacks one it does, when a slayer has no boss name or
 * two, when its level totals don't rise, or when its boss XP or cost list is shorter than
 * its highest tier.
 */
export async function readSlayers(directory: string): Promise<SlayerRecord[]> {
  const leveling = await readJson(directory, LEVELING_FILE, LevelingSchema);
  const { slayer_cost: coinCosts } = await readJson(
    directory,
    MISC_FILE,
    MiscSchema,
  );
  const unknown = Object.keys(leveling.slayer_xp).find((key) => !isSlayer(key));
  if (unknown !== undefined) {
    throw new Error(
      `${LEVELING_FILE} gives slayer ${unknown}, which SLAYERS in packages/core/src/slayer.ts doesn't list.`,
    );
  }
  return SLAYERS.map((slayer): SlayerRecord => {
    const levels = leveling.slayer_xp[slayer];
    const highestTier = leveling.slayer_to_highest_tier[slayer];
    if (levels === undefined || highestTier === undefined) {
      throw new Error(
        `${LEVELING_FILE} gives no levels or highest tier for slayer ${slayer}.`,
      );
    }
    const names = Object.entries(leveling.fancy_name_to_slayer).flatMap(
      ([name, key]) => (key === slayer ? [name] : []),
    );
    const [name] = names;
    if (name === undefined || names.length > 1) {
      throw new Error(
        `${LEVELING_FILE} gives slayer ${slayer} ${names.length} boss names, not one.`,
      );
    }
    // Totals are at least 1, so the first is above the 0 before it.
    if (!levels.every((total, index) => total > (levels[index - 1] ?? 0))) {
      throw new Error(
        `${LEVELING_FILE} gives slayer ${slayer} level totals that don't rise: ${levels.join(', ')}.`,
      );
    }
    const bossXp =
      leveling.slayer_boss_xp_type[slayer] ?? leveling.slayer_boss_xp;
    const motes = MOTE_COSTS[slayer];
    const tiers = bossXp.slice(0, highestTier).flatMap((xp, index) => {
      const amount = (motes ?? coinCosts)[index];
      if (amount === undefined) {
        return [];
      }
      const cost: Cost = motes
        ? { kind: 'item', id: 'SKYBLOCK_MOTE', count: amount }
        : { kind: 'coins', amount };
      return [{ tier: index + 1, xp, cost }];
    });
    if (tiers.length < highestTier) {
      throw new Error(
        `Slayer ${slayer} has ${highestTier} tiers, but boss XP and a cost for only ${tiers.length}.`,
      );
    }
    const correction = LEVEL_CORRECTIONS.get(slayer);
    return {
      id: slayer,
      name,
      levels: [
        ...(correction?.wrong.join() === levels.join()
          ? correction.right
          : levels),
      ],
      tiers,
    };
  });
}
