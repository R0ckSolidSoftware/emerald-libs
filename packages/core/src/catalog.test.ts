import { describe, expect, it } from 'vitest'
import { TEST_DIGIT_ASSET, testCatalog, testItem } from '../testing/catalog.ts'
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
    expect(catalog.npcs.get('MINE_MERCHANT_NPC')?.offers).toEqual([offer])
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

  it("lists the recipes for an output, and those that use an item, in the data's order with offers last", () => {
    // Forge before craft, so sorting by kind or id would reorder them.
    const craft = craftOf('DIAMOND')
    const forge: Recipe = {
      ...craft,
      kind: 'forge',
      id: 'DIAMOND:forge:0',
      durationSeconds: 60,
    }
    const paid = { costs: [{ kind: 'item', id: 'COAL', count: 1 }] } as const
    const offer: Recipe = {
      ...craft,
      ...paid,
      kind: 'npc',
      id: 'DIAMOND:npc:0',
      seller: { id: 'MINE_MERCHANT_NPC', displayName: 'Mine Merchant' },
    }
    const trade: Recipe = { ...craft, ...paid, kind: 'trade', id: 'DIAMOND:trade:0' }
    const catalog = testCatalog({
      recipes: [offer, forge, craftOf('EMERALD'), craft, trade],
    })
    expect(catalog.recipesFor('DIAMOND')).toEqual([forge, craft, trade, offer])
    expect(catalog.usesOf('COAL')).toEqual([trade, offer])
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

  it("answers a mob's island by the island's name, or by its id when the table has none", () => {
    const drop = dropFrom('GOBLIN_MONSTER', 'Goblin', 'DIAMOND')
    const goblin = {
      ...drop,
      mob: { ...drop.mob, island: 'Dwarven Mines', islandId: 'mining_3' },
    }
    const lost = { ...drop, mob: { ...drop.mob, id: 'LOST_MONSTER__0', island: 'nowhere', islandId: 'nowhere' } }
    const catalog = testCatalog({
      islands: { mining_3: 'Dwarven Mines' },
      dropSources: [goblin, lost],
    })

    expect(catalog.dropSourcesFor('DIAMOND')).toEqual([goblin, lost])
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

  it('rejects a stat glyph the glyph table lacks, and a glyph without a size', () => {
    expect(() => testCatalog({ stats: { Health: { glyph: '❤', colour: 'c' } } })).toThrow(/Health.*U\+2764/)
    expect(() => testCatalog({ glyphs: { '❤': heart } }, { glyphSizes: new Map() })).toThrow(/U\+2764/)
  })
})
