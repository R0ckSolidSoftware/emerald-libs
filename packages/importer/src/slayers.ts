import { Type } from 'typebox';
import { SLAYERS } from '@r0cksolid/emerald-core';
import type { Cost, Slayer, SlayerRecord } from '@r0cksolid/emerald-core';
import { readJson } from './checked.ts';

/** Where NEU states each slayer's levels, boss XP, highest tier and boss name. */
const LEVELING_FILE = 'constants/leveling.json';
/** Where NEU states what starting a boss costs, by tier. */
const MISC_FILE = 'constants/misc.json';

/** A list of positive whole numbers, such as XP or coin amounts. */
const PositiveIntegersSchema = Type.Array(Type.Integer({ minimum: 1 }));

/** The part of NEU's leveling file the importer reads, each keyed by slayer. */
const LevelingSchema = Type.Object({
  /** The total XP each level needs, level 1 first. */
  slayer_xp: Type.Record(Type.String(), PositiveIntegersSchema),
  /** The XP a kill gives, tier 1 first, for every slayer `slayer_boss_xp_type` doesn't list. */
  slayer_boss_xp: PositiveIntegersSchema,
  slayer_boss_xp_type: Type.Record(Type.String(), PositiveIntegersSchema),
  slayer_to_highest_tier: Type.Record(
    Type.String(),
    Type.Integer({ minimum: 1 }),
  ),
  /** Each boss's shown name, to its slayer. */
  fancy_name_to_slayer: Type.Record(Type.String(), Type.String()),
});

/** The part of NEU's misc file the importer reads: the coins to start a boss, tier 1 first. */
const MiscSchema = Type.Object({ slayer_cost: PositiveIntegersSchema });

/**
 * Level totals NEU gets wrong, by slayer: the first totals NEU gives, and the right ones.
 * A correction replaces those totals only while NEU's list still starts with the wrong
 * ones, so a fix upstream retires it, and a change to any later total leaves it applying.
 *
 * @remarks
 * NEU gives Tarantula Broodfather the Revenant Horror's first two totals, 5 and 15. The
 * community wiki's Spider Slayer page (https://hypixelskyblock.minecraft.wiki/w/Spider_Slayer)
 * gives 10 and 25.
 */
const LEVEL_CORRECTIONS: ReadonlyMap<
  Slayer,
  { readonly wrong: readonly number[]; readonly right: readonly number[] }
> = new Map([['spider', { wrong: [5, 15], right: [10, 25] }]]);

const coins = (amount: number): Cost => ({ kind: 'coins', amount });
const motes = (count: number): Cost => ({
  kind: 'item',
  id: 'SKYBLOCK_MOTE',
  count,
});

/**
 * What starting a boss costs, tier 1 first, for a slayer whose costs NEU gets wrong. NEU
 * gives one list of coins for every slayer, which is right for the others but not these:
 *
 * - Inferno Demonlord costs more coins, as the community wiki's Inferno Demonlord page
 *   (https://hypixelskyblock.minecraft.wiki/w/Inferno_Demonlord) gives them.
 * - Riftstalker Bloodfiend's boss is in the Rift, where coins aren't spent, so it costs
 *   Motes, as the wiki's Riftstalker Bloodfiend page
 *   (https://hypixelskyblock.minecraft.wiki/w/Riftstalker_Bloodfiend) gives them.
 */
const OWN_COSTS: Partial<Record<Slayer, readonly Cost[]>> = {
  blaze: [10_000, 25_000, 60_000, 150_000].map(coins),
  vampire: [2000, 4000, 5000, 7000, 10_000].map(motes),
};

/**
 * Finds the highest tier of a boss NEU has an item file for, or 0 with none: each file's
 * id is the boss's shown name in capitals with underscores, then the tier, such as
 * `SVEN_PACKMASTER_5_BOSS`. A lower tier's file need not be there, since the import can
 * leave out a file it can't read.
 */
function highestBossFileTier(
  name: string,
  itemIds: ReadonlySet<string>,
): number {
  const prefix = `${name.toUpperCase().replaceAll(' ', '_')}_`;
  const tiers = [...itemIds].flatMap((id) => {
    const tier =
      id.startsWith(prefix) && id.endsWith('_BOSS')
        ? Number(id.slice(prefix.length, -'_BOSS'.length))
        : Number.NaN;
    return Number.isInteger(tier) && tier > 0 ? [tier] : [];
  });
  return Math.max(0, ...tiers);
}

const isSlayer = (key: string): key is Slayer =>
  (SLAYERS as readonly string[]).includes(key);

/**
 * Reads every slayer's record from NEU's constants.
 *
 * @remarks
 * A slayer's tiers run from 1 to its highest tier, the higher of NEU's stated highest tier
 * and the one {@link highestBossFileTier} finds, since NEU can add a boss's file before it
 * updates its constants. Each tier has the XP a kill gives, from the
 * slayer's own list when NEU has one and the shared list otherwise, and its cost, from
 * {@link OWN_COSTS} when it lists the slayer and NEU's coins otherwise. Its level totals
 * are NEU's, unless {@link LEVEL_CORRECTIONS} corrects them. Whether the totals rise is the
 * catalog's rule, which the write gate checks on the corrected records.
 *
 * @param directory - The NEU checkout.
 * @param itemIds - The id of every item file the import read, which includes each boss's.
 * @returns One record per slayer, in `SLAYERS` order.
 * @throws Error when a file is missing or doesn't fit the shape read, when NEU's levels,
 * highest tiers, boss XP lists or boss names name a slayer `SLAYERS` doesn't list, when NEU
 * lacks one it does, when a slayer has no boss name or two, or when its boss XP or cost
 * list is shorter than its highest tier.
 */
export async function readSlayers(
  directory: string,
  itemIds: ReadonlySet<string>,
): Promise<SlayerRecord[]> {
  const leveling = await readJson(directory, LEVELING_FILE, LevelingSchema);
  const { slayer_cost: coinCosts } = await readJson(
    directory,
    MISC_FILE,
    MiscSchema,
  );
  const unknown = [
    ...Object.keys(leveling.slayer_xp),
    ...Object.keys(leveling.slayer_to_highest_tier),
    ...Object.keys(leveling.slayer_boss_xp_type),
    ...Object.values(leveling.fancy_name_to_slayer),
  ].find((key) => !isSlayer(key));
  if (unknown !== undefined) {
    throw new Error(
      `${LEVELING_FILE} gives slayer ${unknown}, which SLAYERS in packages/core/src/slayer.ts doesn't list.`,
    );
  }
  return SLAYERS.map((slayer): SlayerRecord => {
    const levels = leveling.slayer_xp[slayer];
    const statedTier = leveling.slayer_to_highest_tier[slayer];
    if (levels === undefined || statedTier === undefined) {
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
    const highestTier = Math.max(
      statedTier,
      highestBossFileTier(name, itemIds),
    );
    const bossXp =
      leveling.slayer_boss_xp_type[slayer] ?? leveling.slayer_boss_xp;
    const costs = OWN_COSTS[slayer] ?? coinCosts.map(coins);
    const tiers = bossXp.slice(0, highestTier).flatMap((xp, index) => {
      const cost = costs[index];
      return cost ? [{ tier: index + 1, xp, cost }] : [];
    });
    if (tiers.length < highestTier) {
      throw new Error(
        `Slayer ${slayer} has ${highestTier} tiers, but boss XP and a cost for only ${tiers.length}.`,
      );
    }
    const correction = LEVEL_CORRECTIONS.get(slayer);
    const corrected =
      correction &&
      correction.wrong.every((total, index) => levels[index] === total)
        ? [...correction.right, ...levels.slice(correction.wrong.length)]
        : levels;
    return { id: slayer, name, levels: corrected, tiers };
  });
}
