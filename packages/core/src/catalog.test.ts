import { describe, expect, it } from 'vitest';
import { testCatalog, testItem } from '../testing/catalog.ts';
import type { DropSource, Recipe } from './index.ts';

describe('createItemCatalog', () => {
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
    };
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
    };
    const glyph = { assetId: 'a'.repeat(64), width: 14, height: 14 };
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
        recipes: [craft],
        dropSources: [drop],
      },
      { '': glyph },
    );

    expect(catalog.item('DIAMOND')).toMatchObject({ displayName: 'Diamond' });
    expect(catalog.recipesFor('DIAMOND_BLOCK')).toEqual([craft]);
    expect(catalog.usesOf('DIAMOND')).toEqual([craft]);
    expect(catalog.dropSourcesFor('DIAMOND')).toEqual([drop]);
    expect(catalog.dropsOf('GOBLIN_MONSTER')).toEqual([drop]);
    expect(catalog.summaryOf('BEE;2')).toMatchObject({
      category: 'pet',
      family: { key: 'pet:BEE', order: 2 },
    });
    expect(catalog.glyphs).toEqual({ '': glyph });
    expect(catalog.search('diamond', 5, 0).rows).toHaveLength(2);
  });
});
