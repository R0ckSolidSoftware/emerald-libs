import { describe, expect, it } from 'vitest';
import { testCatalog, testItem } from '../testing/catalog.ts';
import { SHARDS } from '../testing/shards.ts';
import {
  CRAFT_SLOTS,
  type CraftCost,
  type CraftRecipe,
  type DropSource,
  type ForgeRecipe,
} from './model.ts';
import { itemPlan } from './plan.ts';
import type { Snapshot } from './snapshot.ts';
import { itemWays, listWays } from './ways.ts';

/** A complete craft of `output` from the given `[id, count]` costs, one slot each. */
const craft = (
  output: string,
  costs: readonly (readonly [string, number])[],
  outputCount = 1,
  ordinal = 0,
): CraftRecipe => ({
  kind: 'craft',
  id: `${output}:craft:${ordinal}`,
  output,
  outputCount,
  completeness: { status: 'complete' },
  costs: CRAFT_SLOTS.flatMap((slot, index): CraftCost[] => {
    const cost = costs[index];
    return cost ? [{ kind: 'item', id: cost[0], count: cost[1], slot }] : [];
  }),
});

/** A catalog holding an item for every id the recipes name, and the given records. */
const catalogOf = (records: Partial<Pick<Snapshot, 'recipes'>>) => {
  const ids = new Set(
    (records.recipes ?? []).flatMap((recipe) => [
      recipe.output,
      ...recipe.costs.flatMap((cost) =>
        cost.kind === 'item' ? [cost.id] : [],
      ),
    ]),
  );
  return testCatalog({
    items: [...ids].map((id) => testItem(id, id)),
    ...records,
  });
};

describe('itemPlan', () => {
  it('multiplies counts down a two-level craft, rounding runs up, inputs first', () => {
    const catalog = catalogOf({
      recipes: [
        craft('TOP', [['MIDDLE', 2]]),
        craft('MIDDLE', [['BASE', 3]], 4),
      ],
    });
    const plan = itemPlan(catalog, 'TOP', 3);
    expect(
      plan.steps.map(({ item, count, runs, inputs }) => ({
        item,
        count,
        runs,
        inputs,
      })),
    ).toEqual([
      { item: 'MIDDLE', count: 6, runs: 2, inputs: [{ id: 'BASE', count: 6 }] },
      { item: 'TOP', count: 3, runs: 3, inputs: [{ id: 'MIDDLE', count: 6 }] },
    ]);
    expect(plan.materials).toEqual([{ item: 'BASE', count: 6, ways: [] }]);
  });

  it('rounds an intermediate once, after demand from every depth arrives', () => {
    const catalog = catalogOf({
      recipes: [
        craft('TOP', [
          ['SHARED', 1],
          ['MIDDLE', 1],
        ]),
        craft('MIDDLE', [['SHARED', 1]]),
        craft('SHARED', [['BASE', 1]], 2),
      ],
    });
    const plan = itemPlan(catalog, 'TOP');
    expect(plan.steps.map(({ item, runs }) => [item, runs])).toEqual([
      ['SHARED', 1],
      ['MIDDLE', 1],
      ['TOP', 1],
    ]);
    expect(plan.materials).toEqual([{ item: 'BASE', count: 1, ways: [] }]);
  });

  describe('a block pair', () => {
    const catalog = catalogOf({
      recipes: [
        craft('BLOCK', Array(9).fill(['GEM', 1])),
        craft('GEM', [['BLOCK', 1]], 9),
      ],
    });

    it('never unpacks the block', () => {
      const plan = itemPlan(catalog, 'GEM');
      expect(plan.steps).toEqual([]);
      expect(plan.materials.map(({ item }) => item)).toEqual(['GEM']);
    });

    it('packs nine single-gem slots into a block', () => {
      expect(itemPlan(catalog, 'BLOCK').steps).toMatchObject([
        { item: 'BLOCK', inputs: [{ id: 'GEM', count: 9 }] },
      ]);
    });
  });

  describe('among recipes', () => {
    const unsourced = craft('TOP', [['UNSOURCED', 1]], 1, 0);
    const viaCurrency = craft('TOP', [['SKYBLOCK_BIT', 5]], 1, 1);
    const sourced = craft('TOP', [['SOURCED', 1]], 1, 2);
    /** The step for `TOP` when its recipes are these, `SOURCED` itself crafted. */
    const topStep = (...recipes: CraftRecipe[]) =>
      itemPlan(
        testCatalog({
          items: [
            testItem('TOP', 'Top'),
            testItem('UNSOURCED', 'Unsourced'),
            testItem('SOURCED', 'Sourced'),
            {
              ...testItem('SKYBLOCK_BIT', 'Bits'),
              lore: ['Used for NEU NPC-Shops'],
            },
          ],
          recipes: [...recipes, craft('SOURCED', [['UNSOURCED', 1]])],
        }),
        'TOP',
      ).steps.find((step) => step.item === 'TOP');

    it('takes the first whose inputs all have a known way, listing the others', () => {
      const top = topStep(unsourced, sourced);
      expect(top?.way.record).toEqual(sourced);
      expect(top?.otherWays.map((way) => way.record)).toEqual([unsourced]);
    });

    it('counts a currency input as having a known way', () => {
      expect(topStep(unsourced, viaCurrency)?.way.record).toEqual(viaCurrency);
    });

    it('falls back to the first when none has every input sourced', () => {
      expect(
        topStep(unsourced, craft('TOP', [['UNSOURCED', 2]], 1, 3))?.way.record,
      ).toEqual(unsourced);
    });
  });

  it("scales a forge step's coins and time by its runs, and carries its requirement", () => {
    const forge: ForgeRecipe = {
      kind: 'forge',
      id: 'GEAR:forge:0',
      output: 'GEAR',
      outputCount: 2,
      unlockText: 'Requires: HotM 3',
      completeness: { status: 'complete' },
      costs: [
        { kind: 'item', id: 'ORE', count: 4 },
        { kind: 'coins', amount: 1000 },
      ],
      durationSeconds: 3600,
      hotmTier: 3,
    };
    const plan = itemPlan(catalogOf({ recipes: [forge] }), 'GEAR', 5);
    expect(plan.steps).toMatchObject([
      {
        item: 'GEAR',
        runs: 3,
        inputs: [{ id: 'ORE', count: 12 }],
        coins: 3000,
        durationSeconds: 10_800,
        requirement: 'Requires: HotM 3',
      },
    ]);
    expect(plan.totals).toEqual({ coins: 3000, durationSeconds: 10_800 });
  });

  describe('materials', () => {
    const { grove } = SHARDS;
    const drop: DropSource = {
      item: 'BONE',
      mob: { id: 'SKELETON__0', itemId: 'SKELETON', displayName: 'Skeleton' },
      minCount: 1,
      maxCount: 1,
      chance: { kind: 'parsed', percent: 50 },
      notes: [],
      mobRequirements: [],
    };
    const incomplete: CraftRecipe = {
      ...craft('SCRAP', [['BONE', 1]]),
      completeness: {
        status: 'incomplete',
        issues: [{ kind: 'missing-cost' }],
      },
    };
    const catalog = testCatalog({
      items: [
        testItem('TOTEM', 'Totem'),
        testItem('BONE', 'Bone'),
        testItem('SCRAP', 'Scrap'),
        testItem('DUST', 'Dust'),
        testItem(grove.id, 'Grove Shard'),
      ],
      recipes: [
        craft('TOTEM', [
          ['BONE', 1],
          ['SCRAP', 1],
          ['DUST', 1],
          [grove.id, 1],
        ]),
        incomplete,
      ],
      dropSources: [drop],
      shards: [grove],
    });

    it('lists every way of each, empty when there is none', () => {
      const ways = (id: string) => listWays(itemWays(catalog, id));
      expect(itemPlan(catalog, 'TOTEM').materials).toEqual([
        { item: 'BONE', count: 1, ways: ways('BONE') },
        { item: 'SCRAP', count: 1, ways: ways('SCRAP') },
        { item: 'DUST', count: 1, ways: [] },
        { item: grove.id, count: 1, ways: ways(grove.id) },
      ]);
      expect(ways('BONE').map((way) => way.method)).toEqual(['mobDrops']);
      expect(ways('SCRAP').map((way) => way.record)).toEqual([incomplete]);
      expect(ways(grove.id).map((way) => way.method)).toEqual(['shardFusion']);
    });

    it('plans an item with no way to expand as its own only material', () => {
      expect(itemPlan(catalog, grove.id, 4)).toEqual({
        steps: [],
        materials: [
          {
            item: grove.id,
            count: 4,
            ways: listWays(itemWays(catalog, grove.id)),
          },
        ],
        totals: { coins: 0, durationSeconds: 0 },
      });
      expect(itemPlan(catalog, 'DUST').materials).toEqual([
        { item: 'DUST', count: 1, ways: [] },
      ]);
    });
  });

  it('rejects an unknown id, naming it, and a count below one', () => {
    expect(() => itemPlan(testCatalog(), 'NO_SUCH_ITEM')).toThrow(
      'NO_SUCH_ITEM',
    );
    const catalog = catalogOf({ recipes: [craft('TOP', [['BASE', 1]])] });
    expect(() => itemPlan(catalog, 'TOP', 0)).toThrow(RangeError);
  });

  it('breaks a loop through three items at the item that would close it', () => {
    const catalog = catalogOf({
      recipes: [
        craft('A', [
          ['B', 1],
          ['FILLER', 1],
        ]),
        craft('B', [
          ['C', 1],
          ['FILLER', 1],
        ]),
        craft('C', [
          ['A', 1],
          ['FILLER', 1],
        ]),
      ],
    });
    const plan = itemPlan(catalog, 'A');
    expect(plan.steps.map(({ item }) => item)).toEqual(['B', 'A']);
    expect(plan.materials).toMatchObject([
      { item: 'C', ways: [{ record: { id: 'C:craft:0' } }] },
      { item: 'FILLER' },
    ]);
  });
});
