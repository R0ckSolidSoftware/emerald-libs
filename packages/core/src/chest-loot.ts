// Chest loot: what the reward chests at the end of a dungeon run hold, from the wiki's loot
// tables, with what opening each chest costs.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import type { DeepReadonly } from './catalog.ts';
import { CostSchema, IdSchema, ImmutableArray } from './model.ts';

/** The Catacombs' reward chests, cheapest first. */
export const DUNGEON_CHESTS = [
  'Wood',
  'Gold',
  'Diamond',
  'Emerald',
  'Obsidian',
  'Bedrock',
] as const;

/** What a row says of its item, whatever the chest. */
const lootProperties = {
  item: IdSchema,
  minCount: Type.Integer({ minimum: 1 }),
  maxCount: Type.Integer({ minimum: 1 }),
  /** What opening the chest costs when it holds this row; empty for a free chest. */
  costs: ImmutableArray(CostSchema),
  /** The row's share of a roll. Zero for a row that isn't rolled, such as a guaranteed one. */
  weight: Type.Number({ minimum: 0 }),
  /**
   * How often a chest holds the row, with nothing that raises the odds. It is an average, so
   * a row rolled several times a chest, such as 1 Wither Essence, passes 100, and a row that
   * only bonuses reach is 0.
   */
  percent: Type.Number({ minimum: 0 }),
  /** What else decides the row, such as `if not rolled, Power Dragon Shard drops instead`. */
  note: Type.Optional(Type.String({ minLength: 1 })),
};

/** One row of a Catacombs reward chest's loot table. */
export const DungeonChestLootSchema = Type.Object(
  {
    kind: Type.Literal('dungeon'),
    ...lootProperties,
    floor: Type.Integer({ minimum: 1, maximum: 7 }),
    masterMode: Type.Boolean(),
    chest: Type.Enum(DUNGEON_CHESTS),
    /** The part of the chest's cost this row adds to the chest's own. */
    addedCoins: Type.Integer({ minimum: 0 }),
    /** What the row takes of the chest's quality, which a run's score and bonuses raise. */
    quality: Type.Integer({ minimum: 0 }),
  },
  { additionalProperties: false },
);
export type DungeonChestLoot = Static<typeof DungeonChestLootSchema>;

export const ChestLootSchema = DungeonChestLootSchema;
export type ChestLoot = Static<typeof ChestLootSchema>;

/** The coins opening a chest costs, apart from any item. */
const coinsOf = ({ costs }: DeepReadonly<ChestLoot>) =>
  costs.reduce(
    (sum, cost) => sum + (cost.kind === 'coins' ? cost.amount : 0),
    0,
  );

/** How many of its item a row gives a chest, on average. */
const yieldOf = ({ percent, minCount, maxCount }: DeepReadonly<ChestLoot>) =>
  (percent / 100) * ((minCount + maxCount) / 2);

/**
 * Orders one item's chest loot for display.
 *
 * @param rows - The rows, in any order.
 * @returns A copy, the row that gives the most on average first, which is the one with the
 * best chance unless their amounts differ, as essence's do. Ties go to the cheapest, then by
 * floor, the normal mode before Master Mode, and by chest.
 */
export const sortChestLoot = (
  rows: readonly DeepReadonly<ChestLoot>[],
): readonly DeepReadonly<ChestLoot>[] =>
  rows.toSorted(
    (a, b) =>
      yieldOf(b) - yieldOf(a) ||
      coinsOf(a) - coinsOf(b) ||
      a.floor - b.floor ||
      Number(a.masterMode) - Number(b.masterMode) ||
      DUNGEON_CHESTS.indexOf(a.chest) - DUNGEON_CHESTS.indexOf(b.chest),
  );
