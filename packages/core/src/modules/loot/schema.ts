// Chest loot: what the reward chests at the end of a dungeon run or a Kuudra fight hold, from
// the wiki's loot tables, with what opening each chest costs.
import { z } from 'zod'
import type { DeepReadonly } from '../../shared/deep-readonly.ts'
import { SCHEMA_VERSION } from '../../shared/schema-version.ts'
import { CostSchema, IdSchema, ImmutableArray } from '../../shared/schema.ts'
import { DUNGEON_CHESTS, KUUDRA_CHESTS, KUUDRA_TIERS } from './chests.ts'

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
}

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
})
export type DungeonChestLoot = z.infer<typeof DungeonChestLootSchema>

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
})
export type KuudraChestLoot = z.infer<typeof KuudraChestLootSchema>

/** One row of a reward chest's loot table; `kind` says whose chest it is. */
export const ChestLootSchema = z.discriminatedUnion('kind', [DungeonChestLootSchema, KuudraChestLootSchema])
export type ChestLoot = z.infer<typeof ChestLootSchema>

/** What `loot.json` holds. */
export const LootDataSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /**
   * One record per row of a reward chest's loot table: the Catacombs' by floor and mode, then
   * Kuudra's by tier, each in the wiki page's order.
   */
  rows: ImmutableArray(ChestLootSchema),
})
export type LootData = z.infer<typeof LootDataSchema>

/** One reward chest, by what its rows say of it: the run or tier it ends, and its name. */
export const ChestSchema = z.discriminatedUnion('kind', [
  DungeonChestLootSchema.pick({ kind: true, floor: true, masterMode: true, chest: true }),
  KuudraChestLootSchema.pick({ kind: true, tier: true, chest: true }),
])
export type Chest = DeepReadonly<z.infer<typeof ChestSchema>>
