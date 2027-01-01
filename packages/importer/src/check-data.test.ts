import { describe, expect, it } from 'vitest'
import type { MutationRecord, PlantRecord } from '@r0cksolid/emerald-core/greenhouse'
import type { SlayerRecord } from '@r0cksolid/emerald-core/levels'
import type { MobVariantRecord } from '@r0cksolid/emerald-core/mobs'
import type { KatRecipe, PetRecord } from '@r0cksolid/emerald-core/pets'
import type { ShardRecord } from '@r0cksolid/emerald-core/shards'
import type { ItemRecord } from '@r0cksolid/emerald-core/items'
import {
  checkGreenhouse,
  checkItems,
  checkLevels,
  checkLore,
  checkMobs,
  checkPets,
  checkShards,
  checkStatGlyphs,
} from './check-data.ts'

describe('checkStatGlyphs', () => {
  it.each([
    ['a pack glyph', { Strength: { glyph: '\uE0FF' } }, /Strength.*U\+E0FF/],
    ['a font symbol', { Health: { glyph: '❤', colour: 'c' } }, /Health.*U\+2764/],
  ] as const)('rejects %s the glyph table lacks', (_, stats, error) => {
    expect(() => checkStatGlyphs(stats, { '☯': 'a'.repeat(64) })).toThrow(error)
  })
})

describe('checkItems', () => {
  const book = (order: number, category: ItemRecord['category'] = 'enchantedBook'): ItemRecord => ({
    id: `SMITE;${order}`,
    displayName: 'Enchanted Book',
    rarity: 'COMMON',
    category,
    family: { kind: 'book', key: 'book:SMITE', base: 'Smite', order },
  })

  it('rejects two items with one id, and two collections of one item', () => {
    expect(() => checkItems({ items: [book(1), book(1)], collections: [] })).toThrow(
      'The item SMITE;1 has more than one record.',
    )
    const wheat = { item: 'WHEAT', skill: 'FARMING' } as const
    expect(() => checkItems({ items: [], collections: [wheat, wheat] })).toThrow(
      'The collection WHEAT has more than one record.',
    )
  })

  it('rejects a family whose members fall in different categories', () => {
    expect(() => checkItems({ items: [book(1), book(2)], collections: [] })).not.toThrow()
    expect(() => checkItems({ items: [book(1), book(2, 'pet')], collections: [] })).toThrow(
      'Family book:SMITE mixes the enchantedBook and pet categories',
    )
  })

  it('rejects lore that is missing, out of order, or of no item', () => {
    const check =
      (...orders: Array<number>) =>
      () =>
        checkLore(
          { lore: orders.map((order) => ({ id: book(order).id, lines: [], wikiLinks: [] })) },
          { items: [book(1), book(2)] },
        )
    expect(check(1, 2)).not.toThrow()
    expect(check(1)).toThrow('from SMITE;2 on')
    expect(check(2, 1)).toThrow('from SMITE;1 on')
    expect(check(1, 2, 3)).toThrow('from SMITE;3 on')
  })
})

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

describe('checkPets', () => {
  const pet = (order: number): PetRecord => ({
    id: `BEE;${order}`,
    lore: ['Farming Pet'],
  })
  const pets = [pet(0), pet(1)]
  const lore = pets.map((each) => ({ id: each.id, lines: each.lore, wikiLinks: [], pet: true as const }))
  const items = [
    { id: 'BEE;0', displayName: 'Bee', rarity: 'COMMON', category: 'pet' },
    { id: 'BEE;1', displayName: 'Bee', rarity: 'UNCOMMON', category: 'pet' },
  ] satisfies Array<ItemRecord>
  const upgrade = (ordinal: number): KatRecipe => ({
    kind: 'kat',
    id: `BEE;1:kat:${ordinal}`,
    output: 'BEE;1',
    outputCount: 1,
    completeness: { status: 'complete' },
    costs: [{ kind: 'item', id: 'BEE;0', count: 1 }],
    durationSeconds: 60,
  })
  const upgrades = [upgrade(0)]

  it("takes pets with their items' lore, and one upgrade to a pet", () => {
    expect(() => checkPets({ pets, upgrades }, { lore }, { items })).not.toThrow()
  })

  it('rejects two pets with one id', () => {
    expect(() => checkPets({ pets: [...pets, pet(1)], upgrades }, { lore }, { items })).toThrow(
      'The pet BEE;1 has more than one record.',
    )
  })

  it('rejects an upgrade that makes no pet, or costs no pet or two', () => {
    const honey = { kind: 'item', id: 'HONEY', count: 8 } as const
    const bee = { kind: 'item', id: 'BEE;0', count: 1 } as const
    const check = (changed: Partial<KatRecipe>) => () =>
      checkPets({ pets, upgrades: [{ ...upgrade(0), ...changed }] }, { lore }, { items })
    expect(check({ output: 'HONEY' })).toThrow('The Kat upgrade to HONEY makes no pet.')
    const message = "The Kat upgrade to BEE;1 doesn't cost exactly one pet."
    expect(check({ costs: [honey] })).toThrow(message)
    expect(check({ costs: [bee, bee] })).toThrow(message)
    // A chain could take the pet the upgrade makes for its input.
    expect(check({ costs: [{ ...bee, id: 'BEE;1' }, bee] })).toThrow(message)
  })

  it('rejects an upgrade from a pet of no lower rarity, which a Kat chain could follow in a circle', () => {
    const back = { ...upgrade(0), output: 'BEE;0', costs: [{ kind: 'item', id: 'BEE;1', count: 1 } as const] }
    expect(() => checkPets({ pets, upgrades: [...upgrades, back] }, { lore }, { items })).toThrow(
      "The Kat upgrade to BEE;0 doesn't cost a pet of a lower rarity.",
    )
  })

  it('rejects an item that only some of the files have as a pet', () => {
    const message = 'BEE;1 is a pet in some of the items, the lore and the pets, but not in all.'
    const unmarked = lore.map(({ pet: _pet, ...record }) =>
      record.id === 'BEE;1' ? record : { ...record, pet: true as const },
    )
    expect(() => checkPets({ pets: [pet(0)], upgrades: [] }, { lore }, { items })).toThrow(message)
    expect(() => checkPets({ pets, upgrades }, { lore: unmarked }, { items })).toThrow(message)
    expect(() => checkPets({ pets, upgrades }, { lore }, { items: items.slice(0, 1) })).toThrow(message)
  })

  it("rejects a pet with other lore than its item's", () => {
    const reworded = { ...pet(1), lore: ['Mining Pet'] }
    expect(() => checkPets({ pets: [pet(0), reworded], upgrades }, { lore }, { items })).toThrow(
      'The pet BEE;1 has other lore than its item.',
    )
  })

  it('rejects two Kat upgrades to one pet', () => {
    expect(() => checkPets({ pets, upgrades: [...upgrades, upgrade(1)] }, { lore }, { items })).toThrow(
      'The Kat upgrade to BEE;1 comes after another upgrade to that pet.',
    )
  })
})

describe('checkMobs', () => {
  const goblin: MobVariantRecord = {
    id: 'GOBLIN_MONSTER__0',
    itemId: 'GOBLIN_MONSTER',
    displayName: 'Goblin',
    requirements: [],
  }
  const drop = (mob: string) => ({
    item: 'DIAMOND',
    mob,
    minCount: 1,
    maxCount: 1,
    chance: { kind: 'unknown' as const },
    notes: [],
  })

  it('rejects two variants with one id', () => {
    expect(() => checkMobs({ variants: [goblin, goblin], drops: [] })).toThrow(
      'The mob variant GOBLIN_MONSTER__0 has more than one record.',
    )
  })

  it('rejects a drop naming a variant without a record', () => {
    expect(() => checkMobs({ variants: [goblin], drops: [drop(goblin.id), drop('GOBLIN_MONSTER__1')] })).toThrow(
      'A drop of DIAMOND names the mob variant GOBLIN_MONSTER__1, which has no record.',
    )
  })
})
