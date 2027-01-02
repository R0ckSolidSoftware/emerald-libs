import { describe, expect, it } from 'vitest'
import { testCatalog, testItem, testPet } from '../testing/catalog.ts'
import type { DropSource } from './modules/mobs/schema.ts'
import type { ItemRecipe } from './item-recipes-schema.ts'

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
        testPet('BEE;0', 'Bee', 'COMMON'),
        testPet('BEE;2', 'Bee'),
      ],
      recipes: [craft, offer],
      dropSources: [drop],
      collections: [{ item: 'DIAMOND', skill: 'MINING' }],
    })

    expect(catalog.recipes.recipesFor('DIAMOND_BLOCK')).toEqual([craft])
    expect(catalog.npcs.get('MINE_MERCHANT_NPC')?.offers).toEqual([offer])
    expect(catalog.items.collectionOf('DIAMOND')).toEqual({
      item: 'DIAMOND',
      skill: 'MINING',
    })
    expect(catalog.mobs.dropSourcesFor('DIAMOND')).toEqual([drop])
    expect(catalog.items.get('BEE;2')).toMatchObject({
      category: 'pet',
      family: { key: 'pet:BEE', order: 2 },
    })
    // A summary has no lore, and no family when the item is in none.
    expect(catalog.items.get('DIAMOND')).toStrictEqual({
      id: 'DIAMOND',
      displayName: 'Diamond',
      rarity: 'RARE',
      category: 'item',
    })
    expect(catalog.items.search('diamond', 5, 0).rows).toHaveLength(2)
  })

  it('answers unknown ids without throwing', () => {
    const catalog = testCatalog({ items: [testItem('DIAMOND', 'Diamond')] })
    expect(catalog.items.get('MISSING')).toBeUndefined()
    expect(catalog.lore.linesOf('MISSING')).toEqual([])
    expect(catalog.lore.detailsOf('MISSING')).toBeUndefined()
  })
})
