import { describe, expect, it } from 'vitest';
import { testCatalog, testItem } from '../testing/catalog.ts';
import { SHARDS } from '../testing/shards.ts';
import type { DropSource, Recipe } from './model.ts';

describe('createItemCatalog', () => {
  const heart = 'a'.repeat(64);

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
    const offer: Recipe = {
      kind: 'npc',
      id: 'DIAMOND:npc:0',
      output: 'DIAMOND',
      outputCount: 1,
      completeness: { status: 'complete' },
      costs: [{ kind: 'coins', amount: 50 }],
      seller: { id: 'MINE_MERCHANT_NPC', displayName: 'Mine Merchant' },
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
      { glyphSizes: new Map([[heart, { width: 16, height: 18 }]]) },
    );

    expect(catalog.item('DIAMOND')).toMatchObject({ displayName: 'Diamond' });
    expect(catalog.recipesFor('DIAMOND_BLOCK')).toEqual([craft]);
    expect(catalog.usesOf('DIAMOND')).toEqual([craft]);
    expect(catalog.offersBy('MINE_MERCHANT_NPC')).toEqual([offer]);
    expect(catalog.offersBy('DIAMOND')).toEqual([]);
    expect(catalog.collectionOf('DIAMOND')).toEqual({
      item: 'DIAMOND',
      skill: 'MINING',
    });
    expect(catalog.dropSourcesFor('DIAMOND')).toEqual([drop]);
    expect(catalog.dropsOf('GOBLIN_MONSTER')).toEqual([drop]);
    expect(catalog.summaryOf('BEE;2')).toMatchObject({
      category: 'pet',
      family: { key: 'pet:BEE', order: 2 },
    });
    expect(catalog.glyphs).toEqual({
      '❤': { assetId: heart, width: 16, height: 18 },
    });
    expect(catalog.search('diamond', 5, 0).rows).toHaveLength(2);
  });

  it('leaves the glyph table empty without sizes', () => {
    expect(testCatalog({ glyphs: { '❤': heart } }).glyphs).toEqual({});
  });

  it('rejects a stat glyph the glyph table lacks, and a glyph without a size', () => {
    expect(() =>
      testCatalog({ stats: { Health: { glyph: '❤', colour: 'c' } } }),
    ).toThrow(/Health.*U\+2764/);
    expect(() =>
      testCatalog({ glyphs: { '❤': heart } }, { glyphSizes: new Map() }),
    ).toThrow(/U\+2764/);
  });

  it("answers every pair that fuses into a shard from the catalog's shards", () => {
    const catalog = testCatalog({ shards: Object.values(SHARDS) });
    expect(catalog.fusionsInto(SHARDS.folf.id)).toContainEqual({
      inputs: [SHARDS.revenant, SHARDS.revenant],
      kind: 'id',
      count: 1,
    });
  });

  it('lists every shard record, lowest rarity first, then lower number', () => {
    const { folf, revenant, chocobun, foxtrot } = SHARDS;
    const catalog = testCatalog({
      shards: [folf, foxtrot, revenant, chocobun],
    });
    expect(catalog.shards).toEqual([chocobun, foxtrot, revenant, folf]);
  });
});
