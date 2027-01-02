import type { DeepReadonly } from '../../shared/deep-readonly.ts'
import { groupBy } from '../../shared/group-by.ts'
import { once } from '../../shared/once.ts'
import { chestOf, chestOrder } from './chests.ts'
import type { Chest, ChestLoot, LootData } from './schema.ts'

/**
 * Lookups over the reward chests' loot tables. Results are shared with every caller; they are
 * read-only types, not frozen objects.
 */
export type Loot = {
  /**
   * Every chest with a loot table: the Catacombs' by floor, the normal mode before Master
   * Mode, then Kuudra's by tier, each place's cheapest chest first.
   */
  readonly chests: () => ReadonlyArray<Chest>
  /**
   * Every row of a chest's loot table, in the table's order. Chests are compared by value, so
   * one needn't come from `chests`. Empty for a chest without a table.
   */
  readonly contentsOf: (chest: Chest) => DeepReadonly<Array<ChestLoot>>
  /**
   * Every row that gives the item, in the data's order, which {@link sortChestLoot} orders for
   * display; empty for an item no chest holds. A chest can hold one item in several rows.
   */
  readonly lootFor: (itemId: string) => DeepReadonly<Array<ChestLoot>>
}

/** A chest as one text, the same for every equal chest. */
const chestKey = (chest: Chest) => JSON.stringify(chestOf(chest))

/**
 * Builds the loot's lookups, each index on first use.
 *
 * @param records - The content of `loot.json`, which the importer checked. The lookups trust
 * it, so other records must pass `LootDataSchema`.
 */
export function createLoot({ rows }: Omit<LootData, 'schemaVersion'>): Loot {
  const byChest = once(() => groupBy(rows, (row) => [chestKey(row)]))
  const byItem = once(() => groupBy(rows, ({ item }) => [item]))
  const chests = once(() =>
    [...byChest().values()]
      .map(([row]) => chestOf(row))
      .toSorted((a, b) => a.kind.localeCompare(b.kind) || chestOrder(a) - chestOrder(b)),
  )
  return {
    chests,
    contentsOf: (chest) => byChest().get(chestKey(chest)) ?? [],
    lootFor: (itemId) => byItem().get(itemId) ?? [],
  }
}

/** The coins opening a chest costs, apart from any item. */
const coinsOf = ({ costs }: DeepReadonly<ChestLoot>) =>
  costs.reduce((sum, cost) => sum + (cost.kind === 'coins' ? cost.amount : 0), 0)

/** How many of its item a row gives a chest, on average. */
const yieldOf = ({ percent, minCount, maxCount }: DeepReadonly<ChestLoot>) =>
  (percent / 100) * ((minCount + maxCount) / 2)

/**
 * Orders one item's chest loot for display.
 *
 * @param rows - The rows, in any order.
 * @returns A copy, the row that gives the most on average first, which is the one with the
 * best chance unless their amounts differ, as essence's do. Ties go to the cheapest in
 * coins, then by floor, the normal mode before Master Mode, or by Kuudra's tier, then by
 * chest.
 */
export const sortChestLoot = (rows: ReadonlyArray<DeepReadonly<ChestLoot>>): ReadonlyArray<DeepReadonly<ChestLoot>> =>
  rows.toSorted((a, b) => yieldOf(b) - yieldOf(a) || coinsOf(a) - coinsOf(b) || chestOrder(a) - chestOrder(b))
