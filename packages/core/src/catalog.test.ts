import { describe, expect, it } from 'vitest'
import { testCatalog, testItem } from '../testing/catalog.ts'
import type { DropSource } from './mobs/schema.ts'
import type { ItemRecipe } from './model.ts'

describe('createItemCatalog', () => {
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

    const catalog = testCatalog({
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
    })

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
      category: 'item',
    })
    expect(catalog.search('diamond', 5, 0).rows).toHaveLength(2)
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
})
