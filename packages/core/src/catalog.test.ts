import { describe, expect, it } from 'vitest'
import { TEST_DIGIT_ASSET, testCatalog, testItem } from '../testing/catalog.ts'
import { MUTATIONS, PLANTS } from '../testing/greenhouse.ts'
import { SHARDS } from '../testing/shards.ts'
import { MutationRecordSchema } from './greenhouse.ts'
import type { DropSource, Recipe } from './model.ts'

describe('createItemCatalog', () => {
  const heart = 'a'.repeat(64)

  it('answers lookups over records held in memory', () => {
    const craft: Recipe = {
      kind: 'craft',
      id: 'DIAMOND_BLOCK:craft:0',
      output: 'DIAMOND_BLOCK',
      outputCount: 1,
      completeness: { status: 'complete' },
      // One item in two slots is still one use.
      costs: (['A1', 'A2'] as const).map((slot) => ({
        kind: 'item',
        id: 'DIAMOND',
        count: 1,
        slot,
      })),
    }
    const offer: Recipe = {
      kind: 'npc',
      id: 'DIAMOND:npc:0',
      output: 'DIAMOND',
      outputCount: 1,
      completeness: { status: 'complete' },
      costs: [{ kind: 'coins', amount: 50 }],
      seller: { id: 'MINE_MERCHANT_NPC', displayName: 'Mine Merchant' },
    }
    const drop: DropSource = {
      item: 'DIAMOND',
      mob: {
        id: 'GOBLIN_MONSTER__0',
        itemId: 'GOBLIN_MONSTER',
        displayName: 'Goblin',
      },
      minCount: 1,
      maxCount: 1,
      chance: { kind: 'parsed', percent: 5 },
      notes: [],
      mobRequirements: [],
    }

    const catalog = testCatalog(
      {
        items: [
          testItem('DIAMOND', 'Diamond'),
          testItem('DIAMOND_BLOCK', 'Block of Diamond'),
          ...[0, 2].map((tier) => ({
            ...testItem(`BEE;${tier}`, 'Bee', tier ? 'RARE' : 'COMMON'),
            petType: 'BEE',
          })),
        ],
        recipes: [craft, offer],
        dropSources: [drop],
        collections: [{ item: 'DIAMOND', skill: 'MINING' }],
        glyphs: { '❤': heart },
      },
      {
        glyphSizes: new Map([
          [heart, { width: 16, height: 18 }],
          [TEST_DIGIT_ASSET, { width: 12, height: 16 }],
        ]),
      },
    )

    expect(catalog.item('DIAMOND')).toMatchObject({ displayName: 'Diamond' })
    expect(catalog.recipesFor('DIAMOND_BLOCK')).toEqual([craft])
    expect(catalog.usesOf('DIAMOND')).toEqual([craft])
    expect(catalog.offersBy('MINE_MERCHANT_NPC')).toEqual([offer])
    expect(catalog.offersBy('DIAMOND')).toEqual([])
    expect(catalog.collectionOf('DIAMOND')).toEqual({
      item: 'DIAMOND',
      skill: 'MINING',
    })
    expect(catalog.dropSourcesFor('DIAMOND')).toEqual([drop])
    expect(catalog.dropsOf('GOBLIN_MONSTER')).toEqual([drop])
    expect(catalog.summaryOf('BEE;2')).toMatchObject({
      category: 'pet',
      family: { key: 'pet:BEE', order: 2 },
    })
    // A summary has no lore, and no family when the item is in none.
    expect(catalog.summaryOf('DIAMOND')).toStrictEqual({
      id: 'DIAMOND',
      displayName: 'Diamond',
      rarity: 'RARE',
      icon: { kind: 'none' },
      category: 'item',
    })
    expect(catalog.glyphs).toEqual({
      '❤': { assetId: heart, width: 16, height: 18 },
    })
    expect(catalog.digits?.['7']).toEqual({
      assetId: TEST_DIGIT_ASSET,
      width: 12,
      height: 16,
    })
    expect(catalog.search('diamond', 5, 0).rows).toHaveLength(2)
  })

  it('gives each digit its own glyph', () => {
    const digits = {
      '0': '0'.repeat(64),
      '1': '1'.repeat(64),
      '2': '2'.repeat(64),
      '3': '3'.repeat(64),
      '4': '4'.repeat(64),
      '5': '5'.repeat(64),
      '6': '6'.repeat(64),
      '7': '7'.repeat(64),
      '8': '8'.repeat(64),
      '9': '9'.repeat(64),
    }
    const size = { width: 12, height: 16 }
    const catalog = testCatalog(
      { items: [], digits },
      { glyphSizes: new Map(Object.values(digits).map((assetId) => [assetId, size])) },
    )

    expect(catalog.digits).toEqual(
      Object.fromEntries(Object.entries(digits).map(([digit, assetId]) => [digit, { assetId, ...size }])),
    )
  })

  /** A craft of `output` with no costs. */
  const craftOf = (output: string): Recipe => ({
    kind: 'craft',
    id: `${output}:craft:0`,
    output,
    outputCount: 1,
    completeness: { status: 'complete' },
    costs: [],
  })
  /** A drop of `item` from the first drop table of the mob item `mob`. */
  const dropFrom = (mob: string, displayName: string, item: string): DropSource => ({
    item,
    mob: { id: `${mob}__0`, itemId: mob, displayName },
    minCount: 1,
    maxCount: 1,
    chance: { kind: 'parsed', percent: 5 },
    notes: [],
    mobRequirements: [],
  })

  it('lists every recipe for an output in snapshot order', () => {
    // Forge before craft, so sorting by kind or id would reorder them.
    const craft = craftOf('DIAMOND')
    const forge: Recipe = {
      ...craft,
      kind: 'forge',
      id: 'DIAMOND:forge:0',
      durationSeconds: 60,
    }
    const catalog = testCatalog({
      recipes: [forge, craftOf('EMERALD'), craft],
    })
    expect(catalog.recipesFor('DIAMOND')).toEqual([forge, craft])
  })

  it('lists the drop sources of an item in snapshot order', () => {
    // Zealot before Goblin, so sorting by name or id would reorder them.
    const zealot = dropFrom('ZEALOT_MONSTER', 'Zealot', 'DIAMOND')
    const goblin = dropFrom('GOBLIN_MONSTER', 'Goblin', 'DIAMOND')
    const catalog = testCatalog({ dropSources: [zealot, goblin] })
    expect(catalog.dropSourcesFor('DIAMOND')).toEqual([zealot, goblin])
  })

  it("answers no drops for a drop table's id or for an item that is not a mob", () => {
    const catalog = testCatalog({
      dropSources: [dropFrom('GOBLIN_MONSTER', 'Goblin', 'DIAMOND')],
    })
    expect(catalog.dropsOf('GOBLIN_MONSTER__0')).toEqual([])
    expect(catalog.dropsOf('DIAMOND')).toEqual([])
  })

  it("answers an NPC's place and a mob's island by the island's name, or by its id when the table has none", () => {
    const coordinates = { x: -11, y: 200, z: -20 }
    const drop = dropFrom('GOBLIN_MONSTER', 'Goblin', 'DIAMOND')
    const goblin = {
      ...drop,
      mob: { ...drop.mob, island: 'Dwarven Mines', islandId: 'mining_3' },
    }
    const catalog = testCatalog({
      islands: { mining_3: 'Dwarven Mines' },
      npcs: [
        { id: 'MINE_MERCHANT_NPC', islandId: 'mining_3', coordinates },
        { id: 'LOST_NPC', islandId: 'nowhere' },
      ],
      dropSources: [goblin],
    })

    expect(catalog.npcOf('MINE_MERCHANT_NPC')).toEqual({
      island: 'Dwarven Mines',
      coordinates,
    })
    expect(catalog.npcOf('LOST_NPC')).toEqual({ island: 'nowhere' })
    expect(catalog.npcOf('DIAMOND')).toBeUndefined()
    expect(catalog.dropSourcesFor('DIAMOND')).toEqual([goblin])
  })

  it('answers unknown ids without throwing', () => {
    const catalog = testCatalog({
      items: [testItem('DIAMOND', 'Diamond')],
      recipes: [craftOf('DIAMOND')],
      dropSources: [dropFrom('GOBLIN_MONSTER', 'Goblin', 'DIAMOND')],
    })
    expect(catalog.item('MISSING')).toBeUndefined()
    expect(catalog.recipesFor('MISSING')).toEqual([])
    expect(catalog.usesOf('MISSING')).toEqual([])
    expect(catalog.dropSourcesFor('MISSING')).toEqual([])
  })

  it('rejects two records with one id rather than keeping the last', () => {
    expect(() =>
      testCatalog({
        items: [testItem('DIAMOND', 'Diamond'), testItem('DIAMOND', 'Gem')],
      }),
    ).toThrow('The item DIAMOND has more than one record.')
  })

  it('answers no summary for a missing id', () => {
    const catalog = testCatalog({ items: [testItem('DIAMOND', 'Diamond')] })
    expect(catalog.summaryOf('MISSING')).toBeUndefined()
  })

  it('leaves the glyph table empty and the digits out without sizes', () => {
    const catalog = testCatalog({ glyphs: { '❤': heart } })
    expect(catalog.glyphs).toEqual({})
    expect(catalog.digits).toBeUndefined()
  })

  it('rejects two base XPs for one Catacombs floor and mode', () => {
    const floorXp = [80, 100].map((baseXp) => ({
      floor: 1,
      masterMode: true,
      baseXp,
    }))
    expect(() => testCatalog({ floorXp })).toThrow('The Catacombs floor M1 has more than one record.')
  })

  it('rejects a stat glyph the glyph table lacks, and a glyph without a size', () => {
    expect(() => testCatalog({ stats: { Health: { glyph: '❤', colour: 'c' } } })).toThrow(/Health.*U\+2764/)
    expect(() => testCatalog({ glyphs: { '❤': heart } }, { glyphSizes: new Map() })).toThrow(/U\+2764/)
  })

  it("answers every pair that fuses into a shard from the catalog's shards", () => {
    const catalog = testCatalog({ shards: Object.values(SHARDS) })
    expect(catalog.fusionsInto(SHARDS.folf.id)).toContainEqual({
      inputs: [SHARDS.revenant, SHARDS.revenant],
      kind: 'id',
      count: 1,
    })
  })

  it('lists every shard record, lowest rarity first, then lower number', () => {
    const { folf, revenant, chocobun, foxtrot } = SHARDS
    const catalog = testCatalog({
      shards: [folf, foxtrot, revenant, chocobun],
    })
    expect(catalog.shards).toEqual([chocobun, foxtrot, revenant, folf])
  })
})

describe('Greenhouse lookups', () => {
  const greenhouse = testCatalog({
    mutations: Object.values(MUTATIONS),
    plants: PLANTS,
  })

  it("answers a mutation's record, and nothing for any other id", () => {
    expect(greenhouse.mutationOf('CINDERSHADE')).toEqual(MUTATIONS.cindershade)
    expect(greenhouse.mutationOf('NETHER_STALK')).toBeUndefined()
  })

  it('answers where any plant a requirement names can stand', () => {
    expect(greenhouse.plantOf({ kind: 'item', id: 'NETHER_STALK' })).toEqual({
      size: 1,
      surface: 'soul_sand',
    })
    expect(greenhouse.plantOf({ kind: 'fire' })).toEqual({
      size: 1,
      surface: 'netherrack',
    })
    expect(greenhouse.plantOf({ kind: 'item', id: 'NOCTILUME' })).toEqual({
      size: 2,
      surface: 'farmland',
    })
    expect(greenhouse.plantOf({ kind: 'item', id: 'DIAMOND' })).toBeUndefined()
  })

  it('rejects a requirement on a plant with no record, naming the mutation', () => {
    expect(() => testCatalog({ mutations: [MUTATIONS.ashwreath], plants: [] })).toThrow(/ASHWREATH.*NETHER_STALK/)
    expect(() =>
      testCatalog({
        mutations: [MUTATIONS.ashwreath],
        plants: PLANTS.filter(({ plant }) => plant.kind !== 'fire'),
      }),
    ).toThrow(/ASHWREATH.*Fire/)
  })

  it('rejects a mutation that requires one plant twice, naming the plant', () => {
    const { dustgrain } = MUTATIONS
    expect(() =>
      testCatalog({
        mutations: [
          {
            ...dustgrain,
            requirements: [...dustgrain.requirements, ...dustgrain.requirements],
          },
        ],
        plants: PLANTS,
      }),
    ).toThrow(/DUSTGRAIN.*WHEAT twice/)
    // An item whose id reads like Fire is still a different plant from the Fire block.
    const { ashwreath } = MUTATIONS
    expect(() =>
      testCatalog({
        mutations: [
          {
            ...ashwreath,
            requirements: [...ashwreath.requirements, { plant: { kind: 'item', id: 'Fire' }, count: 1 }],
          },
        ],
        plants: [
          ...PLANTS,
          {
            plant: { kind: 'item', id: 'Fire' },
            size: 1,
            surface: 'farmland',
          },
        ],
      }),
    ).not.toThrow()
  })

  it('holds a mutation to either requirements or a special rule', () => {
    const { lonelily, dustgrain } = MUTATIONS
    expect(MutationRecordSchema.safeParse(lonelily).success).toBe(true)
    expect(MutationRecordSchema.safeParse({ ...dustgrain, special: 'emptyRing' }).success).toBe(false)
    expect(MutationRecordSchema.safeParse({ ...dustgrain, requirements: [] }).success).toBe(false)
  })
})
