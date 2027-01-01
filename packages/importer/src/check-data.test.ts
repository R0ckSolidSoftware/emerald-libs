import { describe, expect, it } from 'vitest'
import type { MutationRecord, PlantRecord } from '@r0cksolid/emerald-core/greenhouse'
import type { SlayerRecord } from '@r0cksolid/emerald-core/levels'
import type { ShardRecord } from '@r0cksolid/emerald-core/shards'
import { checkGreenhouse, checkLevels, checkShards } from './check-data.ts'

describe('checkGreenhouse', () => {
  const wart = { kind: 'item', id: 'NETHER_STALK' } as const
  const fire = { kind: 'fire' } as const
  const plants: Array<PlantRecord> = [
    { plant: wart, size: 1, surface: 'soul_sand' },
    { plant: fire, size: 1, surface: 'netherrack' },
  ]
  const ashwreath = (...required: Array<PlantRecord['plant']>): MutationRecord => ({
    id: 'ASHWREATH',
    size: 1,
    surface: 'soul_sand',
    requirements: required.map((plant) => ({ plant, count: 2 })),
  })

  it.each([
    ['NETHER_STALK', wart],
    ['Fire', fire],
  ])('rejects a requirement on %s without a record', (name, plant) => {
    expect(() => checkGreenhouse({ mutations: [ashwreath(plant)], plants: [] })).toThrow(
      `The mutation ASHWREATH requires ${name}, which has no plant or mutation record.`,
    )
  })

  it('rejects a mutation that requires one plant twice', () => {
    expect(() => checkGreenhouse({ mutations: [ashwreath(wart, fire, wart)], plants })).toThrow(
      'The mutation ASHWREATH requires NETHER_STALK twice.',
    )
  })

  it('takes an item whose id reads like Fire as another plant than the block', () => {
    const named = { kind: 'item', id: 'fire' } as const
    expect(() =>
      checkGreenhouse({
        mutations: [ashwreath(fire, named)],
        plants: [...plants, { plant: named, size: 1, surface: 'farmland' }],
      }),
    ).not.toThrow()
  })

  it('rejects two mutations with one id', () => {
    expect(() =>
      checkGreenhouse({
        mutations: [ashwreath(wart), ashwreath(fire)],
        plants,
      }),
    ).toThrow('The mutation ASHWREATH has more than one record.')
  })
})

describe('checkLevels', () => {
  const tier = (number: number) => ({ tier: number, xp: 5, cost: { kind: 'coins' as const, amount: 2000 } })
  const zombie: SlayerRecord = {
    id: 'zombie',
    name: 'Revenant Horror',
    levels: [5, 15],
    tiers: [tier(1), tier(2)],
  }
  const sound = { slayers: [zombie], catacombs: { levels: [50, 125], overflowXp: 75 }, floorXp: [] }

  it.each([
    [{ ...zombie, levels: [10, 5] }, "The zombie slayer's level totals must rise from at least 1, not: 10, 5."],
    [{ ...zombie, levels: [] }, "The zombie slayer's level totals must rise from at least 1, not: ."],
    [{ ...zombie, tiers: [tier(2)] }, "The zombie slayer's tiers must be numbered from 1 in order, not: 2."],
    [{ ...zombie, tiers: [] }, "The zombie slayer's tiers must be numbered from 1 in order, not: ."],
  ])('rejects the slayer record %#', (record, message) => {
    expect(() => checkLevels({ ...sound, slayers: [record] })).toThrow(message)
  })

  it('rejects two records of one slayer', () => {
    expect(() => checkLevels({ ...sound, slayers: [zombie, zombie] })).toThrow(
      'The slayer zombie has more than one record.',
    )
  })

  it.each([[[50, 40]], [[50, 50]]])('rejects a curve whose totals %j do not rise', (levels) => {
    expect(() => checkLevels({ ...sound, catacombs: { levels, overflowXp: 10 } })).toThrow(
      `The Catacombs curve's level totals must rise from at least 1, not: ${levels.join(', ')}.`,
    )
  })

  it('rejects two base XPs for one Catacombs floor and mode, and takes one for each mode', () => {
    const run = (masterMode: boolean, baseXp: number) => ({ floor: 1, masterMode, baseXp })
    expect(() => checkLevels({ ...sound, floorXp: [run(false, 80), run(true, 100)] })).not.toThrow()
    expect(() => checkLevels({ ...sound, floorXp: [run(true, 80), run(true, 100)] })).toThrow(
      'The Catacombs floor M1 has more than one record.',
    )
  })
})

describe('checkShards', () => {
  const grove: ShardRecord = {
    id: 'ATTRIBUTE_SHARD_NATURE_ELEMENTAL;1',
    code: 'C1',
    rarity: 'COMMON',
    number: 1,
    category: 'Forest',
    families: ['Elemental'],
    skillTab: 'Global',
    inputAmount: 2,
    synthesizable: true,
    chameleonable: true,
    huntingLines: [],
    fusingLines: [],
  }

  it.each([
    [{ ...grove, number: 2 }, 'The shard ATTRIBUTE_SHARD_NATURE_ELEMENTAL;1 has more than one record.'],
    [{ ...grove, id: 'ATTRIBUTE_SHARD_FOG_ELEMENTAL;1' }, 'The shard COMMON 1 has more than one record.'],
  ])('rejects two shards with one id, or with one rarity and number: %#', (second, message) => {
    expect(() => checkShards({ shards: [grove, second] })).toThrow(message)
  })
})
