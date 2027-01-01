import { describe, expect, it } from 'vitest'
import { TEST_DIGIT_ASSET, testCatalog, testItem } from '../testing/catalog.ts'
import type { DropSource } from './mobs/schema.ts'
import type { ItemRecipe } from './model.ts'

describe('createItemCatalog', () => {
  const heart = 'a'.repeat(64)

  it('answers lookups over records held in memory', () => {
    const craft: ItemRecipe = {
      kind: 'craft',
      id: 'DIAMOND_BLOCK:craft:0',
      output: 'DIAMOND_BLOCK',
      outputCount: 1,
      completeness: { status: 'complete' },
      costs: [{ kind: 'item', id: 'DIAMOND', count: 9, slot: 'A1' }],
    }
    const offer: ItemRecipe = {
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
    expect(catalog.recipes.recipesFor('DIAMOND_BLOCK')).toEqual([craft])
    expect(catalog.npcs.get('MINE_MERCHANT_NPC')?.offers).toEqual([offer])
    expect(catalog.collectionOf('DIAMOND')).toEqual({
      item: 'DIAMOND',
      skill: 'MINING',
    })
    expect(catalog.mobs.dropSourcesFor('DIAMOND')).toEqual([drop])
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

  it('answers unknown ids without throwing', () => {
    const catalog = testCatalog({
      items: [testItem('DIAMOND', 'Diamond')],
    })
    expect(catalog.item('MISSING')).toBeUndefined()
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
