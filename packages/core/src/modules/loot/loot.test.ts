import { describe, expect, it } from 'vitest'
import { createLoot } from './loot.ts'
import type { Chest, ChestLoot } from './schema.ts'

const given = { minCount: 1, maxCount: 1, costs: [], percent: 1 }
const dungeon = (item: string, floor: number, masterMode: boolean, chest: 'Wood' | 'Bedrock'): ChestLoot => ({
  ...given,
  kind: 'dungeon',
  item,
  floor,
  masterMode,
  chest,
  addedCoins: 0,
  quality: 0,
})
const kuudra = (item: string, tier: 'Basic' | 'Hot', chest: 'Free' | 'Paid'): ChestLoot => ({
  ...given,
  kind: 'kuudra',
  item,
  tier,
  chest,
})

const rows = [
  kuudra('ESSENCE_CRIMSON', 'Hot', 'Free'),
  kuudra('KUUDRA_TEETH', 'Basic', 'Paid'),
  dungeon('RECOMBOBULATOR_3000', 1, true, 'Wood'),
  dungeon('RECOMBOBULATOR_3000', 1, false, 'Bedrock'),
  dungeon('ESSENCE_WITHER', 1, false, 'Wood'),
  dungeon('RECOMBOBULATOR_3000', 1, false, 'Wood'),
] as const
const { chests, contentsOf, lootFor } = createLoot({ rows })

describe('chests', () => {
  it('lists each chest once, the Catacombs before Kuudra, by place and then by chest', () => {
    expect(chests()).toEqual([
      { kind: 'dungeon', floor: 1, masterMode: false, chest: 'Wood' },
      { kind: 'dungeon', floor: 1, masterMode: false, chest: 'Bedrock' },
      { kind: 'dungeon', floor: 1, masterMode: true, chest: 'Wood' },
      { kind: 'kuudra', tier: 'Basic', chest: 'Paid' },
      { kind: 'kuudra', tier: 'Hot', chest: 'Free' },
    ])
  })
})

describe('contentsOf', () => {
  it("answers a chest's rows in the data's order, for any equal chest", () => {
    const wood: Chest = { chest: 'Wood', masterMode: false, floor: 1, kind: 'dungeon' }
    expect(contentsOf(wood)).toEqual([rows[4], rows[5]])
  })

  it('answers nothing for a chest without rows', () => {
    expect(contentsOf({ kind: 'kuudra', tier: 'Basic', chest: 'Free' })).toEqual([])
  })
})

describe('lootFor', () => {
  it("answers every row of an item in the data's order, and nothing for an item no chest holds", () => {
    expect(lootFor('RECOMBOBULATOR_3000')).toEqual([rows[2], rows[3], rows[5]])
    expect(lootFor('DIAMOND')).toEqual([])
  })
})
