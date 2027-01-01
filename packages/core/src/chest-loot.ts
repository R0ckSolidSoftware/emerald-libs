// Chest loot: what the reward chests at the end of a dungeon run or a Kuudra fight hold, from
// the wiki's loot tables, with what opening each chest costs.
import { z } from 'zod';
import type { DeepReadonly } from './shared/deep-readonly.ts';
import { CostSchema, IdSchema, ImmutableArray } from './shared/schema.ts';

/** The Catacombs' reward chests, cheapest first. */
export const DUNGEON_CHESTS = [
  'Wood',
  'Gold',
  'Diamond',
  'Emerald',
  'Obsidian',
  'Bedrock',
] as const;

/** Kuudra's tiers, easiest first. */
export const KUUDRA_TIERS = [
  'Basic',
  'Hot',
  'Burning',
  'Fiery',
  'Infernal',
] as const;
export type KuudraTier = (typeof KUUDRA_TIERS)[number];

/** Each Kuudra tier's chests. */
const KUUDRA_CHESTS = ['Free', 'Paid'] as const;

/** What a row says of its item, whatever the chest. */
const lootProperties = {
  item: IdSchema,
  minCount: z.int().min(1),
  maxCount: z.int().min(1),
  /** What opening the chest costs when it holds this row; empty for a free chest. */
  costs: ImmutableArray(CostSchema),
  /**
   * The row's share of a roll, when the table gives one. Zero for a dungeon row that isn't
   * rolled, such as a guaranteed one.
   */
  weight: z.number().min(0).exactOptional(),
  /**
   * How often a chest holds the row, with nothing that raises the odds. It is an average, so
   * a row rolled several times a chest, such as 1 Wither Essence, passes 100, and a row that
   * only bonuses reach is 0.
   */
  percent: z.number().min(0),
  /** What else decides the row, such as `if not rolled, Power Dragon Shard drops instead`. */
  note: z.string().min(1).exactOptional(),
};

/** One row of a Catacombs reward chest's loot table. */
export const DungeonChestLootSchema = z.strictObject({
  kind: z.literal('dungeon'),
  ...lootProperties,
  floor: z.int().min(1).max(7),
  masterMode: z.boolean(),
  chest: z.enum(DUNGEON_CHESTS),
  /** The part of the chest's cost this row adds to the chest's own. */
  addedCoins: z.int().min(0),
  /** What the row takes of the chest's quality, which a run's score and bonuses raise. */
  quality: z.int().min(0),
});
export type DungeonChestLoot = z.infer<typeof DungeonChestLootSchema>;

/** One row of a Kuudra chest's loot table. */
export const KuudraChestLootSchema = z.strictObject({
  kind: z.literal('kuudra'),
  ...lootProperties,
  tier: z.enum(KUUDRA_TIERS),
  chest: z.enum(KUUDRA_CHESTS),
  /** Which of the paid chest's two rolls gives the row; absent for one it isn't rolled for. */
  slot: z.literal([1, 2]).exactOptional(),
  /** Set when the table marks the row as not confirmed. */
  unconfirmed: z.literal(true).exactOptional(),
});
export type KuudraChestLoot = z.infer<typeof KuudraChestLootSchema>;

/** One row of a reward chest's loot table; `kind` says whose chest it is. */
export const ChestLootSchema = z.discriminatedUnion('kind', [
  DungeonChestLootSchema,
  KuudraChestLootSchema,
]);
export type ChestLoot = z.infer<typeof ChestLootSchema>;

/** The coins opening a chest costs, apart from any item. */
const coinsOf = ({ costs }: DeepReadonly<ChestLoot>) =>
  costs.reduce(
    (sum, cost) => sum + (cost.kind === 'coins' ? cost.amount : 0),
    0,
  );

/** Where a row's chest comes in its kind's order: the place it is opened at, then the chest. */
function chestOrder(row: DeepReadonly<ChestLoot>): number {
  switch (row.kind) {
    case 'dungeon': {
      const place = row.floor * 2 + Number(row.masterMode);
      return place * DUNGEON_CHESTS.length + DUNGEON_CHESTS.indexOf(row.chest);
    }
    case 'kuudra': {
      const place = KUUDRA_TIERS.indexOf(row.tier);
      return place * KUUDRA_CHESTS.length + KUUDRA_CHESTS.indexOf(row.chest);
    }
  }
}

/** How many of its item a row gives a chest, on average. */
const yieldOf = ({ percent, minCount, maxCount }: DeepReadonly<ChestLoot>) =>
  (percent / 100) * ((minCount + maxCount) / 2);

/**
 * Orders one item's chest loot for display.
 *
 * @param rows - The rows, in any order.
 * @returns A copy, the row that gives the most on average first, which is the one with the
 * best chance unless their amounts differ, as essence's do. Ties go to the cheapest in
 * coins, then by floor, the normal mode before Master Mode, or by Kuudra's tier, then by
 * chest.
 */
export const sortChestLoot = (
  rows: readonly DeepReadonly<ChestLoot>[],
): readonly DeepReadonly<ChestLoot>[] =>
  rows.toSorted(
    (a, b) =>
      yieldOf(b) - yieldOf(a) ||
      coinsOf(a) - coinsOf(b) ||
      chestOrder(a) - chestOrder(b),
  );
