import { describe, expect, expectTypeOf, it } from 'vitest';
import { testCatalog, testItem } from '../testing/catalog.ts';
import { SHARDS } from '../testing/shards.ts';
import { CRAFT_SLOTS } from './model.ts';
import type {
  CraftCost,
  CraftRecipe,
  DropSource,
  ForgeRecipe,
  Item,
  NpcRecipe,
  Recipe,
  TradeCost,
  TradeRecipe,
} from './model.ts';
import type { Cost } from './shared/schema.ts';
import { itemPlan, PlanStepSchema, priceFor } from './plan.ts';
import type { ItemPlan, PlanStep } from './plan.ts';
import type { ShardRecipe, ShardRecord } from './shard.ts';
import type { Snapshot } from './snapshot.ts';
import { itemWays, StepWaySchema } from './ways.ts';
import type { StepWay } from './ways.ts';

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

/** An NPC offer of `output` from a seller, which may gate it. */
const npc = (
  output: string,
  costs: Cost[],
  seller = 'SHOP_NPC',
  outputCount = 1,
): NpcRecipe => ({
  kind: 'npc',
  id: `${output}:npc:${seller}:${outputCount}`,
  output,
  outputCount,
  completeness: { status: 'complete' },
  costs,
  seller: { id: seller, displayName: seller },
});
const coins = (amount: number): Cost => ({ kind: 'coins', amount });
const item = (id: string, count: number) => ({
  kind: 'item' as const,
  id,
  count,
});

/** A trade of `output`; a cost with a `maxCount` above its `count` is ranged. */
const trade = (
  output: string,
  costs: TradeCost[],
  ordinal = 0,
): TradeRecipe => ({
  kind: 'trade',
  id: `${output}:trade:${ordinal}`,
  output,
  outputCount: 1,
  completeness: { status: 'complete' },
  costs,
});

/** A levelled book whose lore lists one source, such as ` - Bazaar (I)`. */
const listedBook = (id: string, line: string): Item => ({
  ...testItem(id, 'Enchanted Book'),
  lore: ['Combinable in Anvil', '', 'Test Book I', '', 'Sources:', line],
});

/**
 * A catalog holding an item for every id the recipes name, and the given records. The
 * listed currencies carry NEU's currency lore line.
 */
const catalogOf = (
  records: Partial<Pick<Snapshot, 'recipes' | 'collections'>>,
  currencies: readonly string[] = [],
) => {
  const ids = new Set(
    (records.recipes ?? []).flatMap((recipe) => [
      recipe.output,
      ...recipe.costs.flatMap((cost) =>
        cost.kind === 'item' ? [cost.id] : [],
      ),
    ]),
  );
  return testCatalog({
    items: [...ids].map((id) => ({
      ...testItem(id, id),
      ...(currencies.includes(id) && { lore: ['Used for NEU NPC-Shops'] }),
    })),
    ...records,
  });
};

describe('itemPlan', () => {
  it("types a step's way as a StepWay: a recipe way or the Shard fusion way", () => {
    expect(PlanStepSchema.shape.way).toBe(StepWaySchema);
    expectTypeOf<PlanStep['way']>().toEqualTypeOf<StepWay>();
    expectTypeOf<StepWay['method']>().toEqualTypeOf<
      | 'npcShopsAndTrades'
      | 'crafting'
      | 'forging'
      | 'kat'
      | 'anvil'
      | 'brewing'
      | 'shardFusion'
    >();
    // A station that gains a listed arm must not widen what a step can take.
    expectTypeOf<StepWay['evidence']>().toEqualTypeOf<'recipe' | 'fusion'>();
  });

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
            listedBook('LISTED;1', ' - Bazaar (I)'),
            listedBook('GATED;1', ' - Scorpius (I)'),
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

    it('counts a listed source as a known way', () => {
      const viaBook = craft('TOP', [['LISTED;1', 1]], 1, 3);
      expect(topStep(unsourced, viaBook)?.way.record).toEqual(viaBook);
    });

    it('counts a gated listed source as a known way', () => {
      const viaGated = craft('TOP', [['GATED;1', 1]], 1, 3);
      expect(topStep(unsourced, viaGated)?.way.record).toEqual(viaGated);
    });

    it('does not count a gated listed source as an ungated way', () => {
      const viaGated = craft('TOP', [['GATED;1', 1]], 1, 3);
      expect(topStep(viaGated, sourced)?.way.record).toEqual(sourced);
    });

    it('falls back to the first when none has every input sourced', () => {
      expect(
        topStep(unsourced, craft('TOP', [['UNSOURCED', 2]], 1, 3))?.way.record,
      ).toEqual(unsourced);
    });
  });

  it("scales a forge step's coins and time by its runs, and carries its requirement and yield", () => {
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
        outputCount: 2,
        inputs: [{ id: 'ORE', count: 12 }],
        coins: 3000,
        durationSeconds: 10_800,
        requirement: 'Requires: HotM 3',
      },
    ]);
    expect(plan.totals).toEqual({
      coins: 3000,
      currencies: [],
      durationSeconds: 10_800,
    });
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
      const ways = (id: string) => itemWays(catalog, id);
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
            ways: itemWays(catalog, grove.id),
          },
        ],
        totals: { coins: 0, currencies: [], durationSeconds: 0 },
      });
      expect(itemPlan(catalog, 'DUST').materials).toEqual([
        { item: 'DUST', count: 1, ways: [] },
      ]);
    });
  });

  it('leaves a book with only a listed source a material, listing that way', () => {
    const { steps, materials } = itemPlan(
      testCatalog({ items: [listedBook('LISTED;1', ' - Bazaar (I)')] }),
      'LISTED;1',
    );
    expect(steps).toEqual([]);
    expect(materials.map(({ item }) => item)).toEqual(['LISTED;1']);
    expect(materials[0]?.ways.map((way) => way.record)).toEqual([
      { kind: 'listed', name: 'Bazaar' },
    ]);
  });

  it('still crafts a book listing Fishing, which is no gathering by hand', () => {
    const recipe = craft('FISHED;1', [['SCRAP', 1]]);
    const { steps } = itemPlan(
      testCatalog({
        items: [
          listedBook('FISHED;1', ' - Fishing (I)'),
          testItem('SCRAP', 'Scrap'),
        ],
        recipes: [recipe],
      }),
      'FISHED;1',
    );
    expect(steps.map((step) => step.way.record)).toEqual([recipe]);
  });

  describe('buying', () => {
    const recordOf = (plan: ItemPlan, id: string) =>
      plan.steps.find((step) => step.item === id)?.way.record;

    it('takes a coins-only offer over a craft, and a craft over an offer with item costs', () => {
      const bought = npc('TOP', [coins(10)]);
      const crafted = craft('TOP', [['BASE', 1]]);
      const bartered = npc('TOP', [item('BASE', 1)], 'BARTER_NPC');
      const catalog = (...recipes: Recipe[]) => catalogOf({ recipes });
      expect(
        recordOf(itemPlan(catalog(crafted, bartered, bought), 'TOP'), 'TOP'),
      ).toEqual(bought);
      expect(
        recordOf(itemPlan(catalog(bartered, crafted), 'TOP'), 'TOP'),
      ).toEqual(crafted);
    });

    it('takes the coins-only offer costing least for the whole demand', () => {
      const single = npc('ARROW', [coins(40)], 'WEAPONSMITH_NPC');
      const stack = npc('ARROW', [coins(320)], 'JAX_NPC', 64);
      const catalog = catalogOf({ recipes: [single, stack] });
      expect(recordOf(itemPlan(catalog, 'ARROW', 1), 'ARROW')).toEqual(single);
      expect(itemPlan(catalog, 'ARROW', 64).steps).toMatchObject([
        { way: { record: stack }, runs: 1, coins: 320 },
      ]);
    });

    it('takes an ungated seller over a cheaper gated one, then the first on a tie', () => {
      // gates.ts gates BINGO_NPC's whole shop to Bingo.
      const gated = npc('TOP', [coins(5)], 'BINGO_NPC');
      const first = npc('TOP', [coins(10)], 'FIRST_NPC');
      const second = npc('TOP', [coins(10)], 'SECOND_NPC');
      const plan = itemPlan(
        catalogOf({ recipes: [gated, first, second] }),
        'TOP',
      );
      expect(recordOf(plan, 'TOP')).toEqual(first);
    });

    it('takes a craft over a gated coins-only offer only when its inputs have an ungated way', () => {
      const gated = npc('TOP', [coins(10)], 'BINGO_NPC');
      const crafted = craft('TOP', [['BASE', 1]]);
      const planOf = (base: NpcRecipe) =>
        itemPlan(catalogOf({ recipes: [gated, crafted, base] }), 'TOP');
      expect(recordOf(planOf(npc('BASE', [coins(1)])), 'TOP')).toEqual(crafted);
      expect(
        recordOf(planOf(npc('BASE', [coins(1)], 'BINGO_NPC')), 'TOP'),
      ).toEqual(gated);
    });

    it('leaves an item a material over a gated offer when a listed source is always open', () => {
      const planOf = (line: string, cost: Cost) =>
        itemPlan(
          testCatalog({
            items: [listedBook('LISTED;1', line), testItem('BASE', 'Base')],
            recipes: [npc('LISTED;1', [cost], 'BINGO_NPC')],
          }),
          'LISTED;1',
        );
      expect(planOf(' - Bazaar (I)', coins(5)).steps).toEqual([]);
      expect(planOf(' - Bazaar (I)', item('BASE', 1)).steps).toEqual([]);
      // The Enchantment Table gives no book, so it replaces no offer.
      expect(planOf(' - Enchantment Table (I)', coins(5)).steps).toHaveLength(
        1,
      );
    });

    it('leaves an item a material over a gated offer when a chance drop is always open', () => {
      const plan = itemPlan(
        testCatalog({
          items: [testItem('TOP', 'Top')],
          recipes: [npc('TOP', [coins(5)], 'BINGO_NPC')],
          dropSources: [
            {
              item: 'TOP',
              mob: { id: 'ZOMBIE__0', itemId: 'ZOMBIE', displayName: 'Zombie' },
              minCount: 1,
              maxCount: 1,
              chance: { kind: 'parsed', percent: 1 },
              notes: [],
              mobRequirements: [],
            },
          ],
        }),
        'TOP',
      );
      expect(plan.steps).toEqual([]);
    });

    it('leaves a shard a material over a gated offer when a Hunting way is always open', () => {
      const { crow } = SHARDS;
      const plan = itemPlan(
        testCatalog({
          items: [testItem(crow.id, 'Crow Shard')],
          recipes: [npc(crow.id, [coins(5)], 'BINGO_NPC')],
          shards: [crow],
        }),
        crow.id,
      );
      expect(plan.steps).toEqual([]);
    });

    it('leaves a shard with a Shard fusion way a material over a gated offer', () => {
      const { grove } = SHARDS;
      const plan = itemPlan(
        testCatalog({
          items: [testItem(grove.id, 'Grove Shard')],
          recipes: [npc(grove.id, [coins(5)], 'BINGO_NPC')],
          shards: [grove],
        }),
        grove.id,
      );
      expect(plan.steps).toEqual([]);
    });

    it('takes an ungated trade over a gated coins-only offer', () => {
      const gated = npc('TOP', [coins(5)], 'BINGO_NPC');
      const open = trade('TOP', [item('BASE', 1)]);
      const plan = itemPlan(catalogOf({ recipes: [gated, open] }), 'TOP');
      expect(recordOf(plan, 'TOP')).toEqual(open);
    });

    it('takes an ungated offer among identical offers with item costs', () => {
      const gated = npc('TOP', [item('BASE', 1)], 'BINGO_NPC');
      const open = npc('TOP', [item('BASE', 1)], 'OPEN_NPC');
      const plan = itemPlan(catalogOf({ recipes: [gated, open] }), 'TOP');
      expect(recordOf(plan, 'TOP')).toEqual(open);
    });

    it("expands an item's one eligible offer, counting identical offers once", () => {
      const offer = trade('TOP', [item('BASE', 3)], 0);
      // The same cost, written with its fields in another order and an equal range.
      const reordered = trade(
        'TOP',
        [{ count: 3, id: 'BASE', kind: 'item' }],
        1,
      );
      const ranged = trade('TOP', [{ ...item('BASE', 3), maxCount: 3 }], 2);
      const plan = itemPlan(
        catalogOf({ recipes: [offer, reordered, ranged] }),
        'TOP',
        2,
      );
      expect(plan.steps).toMatchObject([
        {
          item: 'TOP',
          way: { record: offer },
          inputs: [{ id: 'BASE', count: 6 }],
        },
      ]);
    });

    it('leaves an item with differing offers, or only a ranged trade, a material', () => {
      const differing = [
        trade('TOP', [item('BASE', 3)], 0),
        trade('TOP', [item('OTHER', 1)], 1),
      ];
      const ranged = trade('TOP', [{ ...item('BASE', 3), maxCount: 5 }]);
      const material = (recipes: Recipe[]) =>
        itemPlan(catalogOf({ recipes }), 'TOP');
      expect(material(differing)).toMatchObject({
        steps: [],
        materials: [
          { item: 'TOP', ways: differing.map((record) => ({ record })) },
        ],
      });
      expect(material([ranged]).steps).toEqual([]);
    });

    it('never buys back by unpacking', () => {
      const unpack = npc('GEM', [item('BLOCK', 1)], 'SHOP_NPC', 9);
      const plan = itemPlan(
        catalogOf({
          recipes: [unpack, craft('BLOCK', Array(9).fill(['GEM', 1]))],
        }),
        'GEM',
      );
      expect(plan.steps).toEqual([]);
    });
  });

  describe('gathering', () => {
    const sold = npc('OBSIDIAN', [coins(50)], 'PEARL_DEALER_NPC');
    const packed = craft('OBSIDIAN', [['OBSIDIAN_BLOCK', 1]], 9);
    const catalog = catalogOf({
      recipes: [sold, packed, craft('TOP', [['OBSIDIAN', 2]])],
      collections: [{ item: 'OBSIDIAN', skill: 'MINING' }],
    });

    it('leaves a gathered item a material, even when an NPC sells it for coins or a recipe makes it', () => {
      const plan = itemPlan(catalog, 'TOP', 3);
      expect(plan.steps.map((step) => step.item)).toEqual(['TOP']);
      expect(plan.materials).toMatchObject([
        {
          item: 'OBSIDIAN',
          count: 6,
          ways: [
            { method: 'gathering', record: { skill: 'MINING' } },
            { record: sold },
            { record: packed },
          ],
        },
      ]);
      expect(plan.totals.coins).toBe(0);
    });

    it('leaves a Combat collection item a material priced as a purchase, without a Gathering way', () => {
      const rod = npc('ROD', [coins(50)]);
      const combat = catalogOf({
        recipes: [
          rod,
          craft('ROD', [['POWDER', 2]]),
          craft('TOP', [['ROD', 2]]),
        ],
        collections: [{ item: 'ROD', skill: 'COMBAT' }],
      });
      const { steps, materials } = itemPlan(combat, 'TOP');
      expect(steps.map((step) => step.item)).toEqual(['TOP']);
      expect(materials).toMatchObject([
        {
          item: 'ROD',
          count: 2,
          purchase: { offer: rod, runs: 2, coins: 100 },
        },
      ]);
      expect(materials[0]?.ways.map((way) => way.method)).toEqual([
        'npcShopsAndTrades',
        'crafting',
      ]);
    });

    it('leaves an item whose only Gathering way is a skill action a material priced as a purchase', () => {
      const sold = npc('SPORE', [coins(12)]);
      const gathered = testCatalog({
        items: [
          { ...testItem('SPORE', 'Spore'), lore: ['Collection Item'] },
          testItem('TOP', 'Top'),
        ],
        recipes: [sold, craft('TOP', [['SPORE', 2]])],
        skillActions: [
          { item: 'SPORE', skill: 'FARMING', action: 'BREAK_BLOCK', xp: 6 },
        ],
      });
      const { steps, materials } = itemPlan(gathered, 'TOP');
      expect(steps.map((step) => step.item)).toEqual(['TOP']);
      expect(materials).toMatchObject([
        {
          item: 'SPORE',
          count: 2,
          ways: [{ evidence: 'skillAction' }, { record: sold }],
          purchase: { offer: sold, runs: 2, coins: 24 },
        },
      ]);
    });

    it('prices buying a gathered material on its entry, by its cheapest always-open coins-only offer', () => {
      const stack = npc('OBSIDIAN', [coins(2000)], 'BULK_NPC', 64);
      const gated = npc('OBSIDIAN', [coins(1)], 'BINGO_NPC');
      const bulk = catalogOf({
        recipes: [sold, stack, gated],
        collections: [{ item: 'OBSIDIAN', skill: 'MINING' }],
      });
      const purchase = (count: number) =>
        itemPlan(bulk, 'OBSIDIAN', count).materials[0]?.purchase;
      expect(purchase(6)).toEqual({ offer: sold, runs: 6, coins: 300 });
      expect(purchase(64)).toEqual({ offer: stack, runs: 1, coins: 2000 });
      // A price is coins, not a count, so a fraction of a coin is kept as it is.
      const half = npc('OBSIDIAN', [coins(0.5)], 'HALF_NPC');
      const cheap = catalogOf({
        recipes: [half],
        collections: [{ item: 'OBSIDIAN', skill: 'MINING' }],
      });
      expect(itemPlan(cheap, 'OBSIDIAN', 3).materials[0]?.purchase).toEqual({
        offer: half,
        runs: 3,
        coins: 1.5,
      });
      // A gathered material nobody sells has no price.
      const unsold = catalogOf({
        recipes: [craft('TOP', [['ORE', 1]])],
        collections: [{ item: 'ORE', skill: 'MINING' }],
      });
      expect(itemPlan(unsold, 'TOP').materials).toEqual([
        { item: 'ORE', count: 1, ways: expect.any(Array) },
      ]);
    });

    it("reprices a plan's purchase for another count at the plan's offer", () => {
      const stack = npc('OBSIDIAN', [coins(2000)], 'BULK_NPC', 64);
      const bulk = catalogOf({
        recipes: [sold, stack],
        collections: [{ item: 'OBSIDIAN', skill: 'MINING' }],
      });
      const purchase = itemPlan(bulk, 'OBSIDIAN', 64).materials[0]?.purchase;
      if (!purchase) {
        throw new Error('no purchase');
      }
      expect(priceFor(purchase, 64)).toEqual(purchase);
      // 65 at the plan's stack offer, though 65 sold singly would cost less.
      expect(priceFor(purchase, 65)).toEqual({
        offer: stack,
        runs: 2,
        coins: 4000,
      });
      for (const count of [0, -1, 1.5]) {
        expect(() => priceFor(purchase, count)).toThrow(RangeError);
      }
      expect(() =>
        priceFor({ offer: npc('OBSIDIAN', [coins(1e308)], 'RICH_NPC') }, 2),
      ).toThrow(RangeError);
      expect(() =>
        priceFor({ offer: npc('OBSIDIAN', [item('SKYBLOCK_BIT', 100)]) }, 1),
      ).toThrow(/takes more than coins/);
      expect(() =>
        priceFor(
          {
            offer: {
              ...npc('OBSIDIAN', [coins(10)]),
              completeness: {
                status: 'incomplete',
                issues: [{ kind: 'missing-cost' }],
              },
            },
          },
          1,
        ),
      ).toThrow(/lists only some of its costs/);
    });
  });

  describe('currencies', () => {
    const catalog = catalogOf(
      {
        recipes: [
          npc('TOP', [item('MIDDLE', 1), item('SKYBLOCK_BIT', 100), coins(5)]),
          npc('MIDDLE', [item('SKYBLOCK_BIT', 50), item('SKYBLOCK_COPPER', 2)]),
          npc('SKYBLOCK_BIT', [item('SKYBLOCK_COPPER', 1)]),
        ],
      },
      ['SKYBLOCK_BIT', 'SKYBLOCK_COPPER'],
    );

    it('totals currency costs per currency, never planning one', () => {
      const plan = itemPlan(catalog, 'TOP', 2);
      expect(
        plan.steps.map(({ item, inputs, currencies }) => ({
          item,
          inputs,
          currencies,
        })),
      ).toEqual([
        {
          item: 'MIDDLE',
          inputs: [],
          currencies: [
            { id: 'SKYBLOCK_BIT', count: 100 },
            { id: 'SKYBLOCK_COPPER', count: 4 },
          ],
        },
        {
          item: 'TOP',
          inputs: [{ id: 'MIDDLE', count: 2 }],
          currencies: [{ id: 'SKYBLOCK_BIT', count: 200 }],
        },
      ]);
      expect(plan.materials).toEqual([]);
      expect(plan.totals).toEqual({
        coins: 10,
        currencies: [
          { id: 'SKYBLOCK_BIT', count: 300 },
          { id: 'SKYBLOCK_COPPER', count: 4 },
        ],
        durationSeconds: 0,
      });
    });

    it('plans a currency itself as its own material, with its ways', () => {
      expect(itemPlan(catalog, 'SKYBLOCK_BIT', 3)).toMatchObject({
        steps: [],
        materials: [
          {
            item: 'SKYBLOCK_BIT',
            count: 3,
            ways: [{ method: 'npcShopsAndTrades' }],
          },
        ],
      });
    });
  });

  it('rejects an unknown id, naming it, and a count below one', () => {
    expect(() => itemPlan(testCatalog(), 'NO_SUCH_ITEM')).toThrow(
      'NO_SUCH_ITEM',
    );
    const catalog = catalogOf({ recipes: [craft('TOP', [['BASE', 1]])] });
    expect(() => itemPlan(catalog, 'TOP', 0)).toThrow(RangeError);
  });

  it('rejects a plan whose counts or station time pass the safe-integer range', () => {
    const doubled = catalogOf({ recipes: [craft('TOP', [['BASE', 2]])] });
    expect(() => itemPlan(doubled, 'TOP', Number.MAX_SAFE_INTEGER)).toThrow(
      new RangeError('The plan needs more BASE than a count can hold exactly.'),
    );
    const priced = catalogOf({ recipes: [craft('TOP', [['BIT', 2]])] }, [
      'BIT',
    ]);
    expect(() => itemPlan(priced, 'TOP', Number.MAX_SAFE_INTEGER)).toThrow(
      new RangeError('The plan needs more BIT than a count can hold exactly.'),
    );
    const forge: ForgeRecipe = {
      kind: 'forge',
      id: 'GEAR:forge:0',
      output: 'GEAR',
      outputCount: 1,
      completeness: { status: 'complete' },
      costs: [{ kind: 'item', id: 'ORE', count: 1 }],
      durationSeconds: 3600,
      hotmTier: 1,
    };
    const forged = catalogOf({ recipes: [forge] });
    expect(() => itemPlan(forged, 'GEAR', Number.MAX_SAFE_INTEGER)).toThrow(
      RangeError,
    );
  });

  it('plans past a recipe it does not choose whose costs pass the safe-integer range', () => {
    const bought = npc('TOP', [coins(1)]);
    const huge = craft('TOP', [
      ['BASE', Number.MAX_SAFE_INTEGER],
      ['BASE', 1],
    ]);
    const plan = itemPlan(catalogOf({ recipes: [huge, bought] }), 'TOP');
    expect(plan.steps).toMatchObject([{ way: { record: bought } }]);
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

  describe('shard fusion', () => {
    /**
     * A Common Forest shard, hunted as `huntingLines` say. It is not synthesizable, so it
     * is no pair's ID result and every fusion in these tests comes from a Special recipe.
     */
    const shard = (
      number: number,
      overrides: Partial<ShardRecord> = {},
    ): ShardRecord => ({
      id: `SHARD_${number}`,
      code: `C${number}`,
      rarity: 'COMMON',
      number,
      category: 'Forest',
      families: [],
      skillTab: 'Global',
      inputAmount: 2,
      synthesizable: false,
      chameleonable: false,
      huntingLines: [],
      fusingLines: [],
      ...overrides,
    });
    const lasso = ['Catch with Lasso.'];
    const charm = ['Charm Howling Spirit.'];
    /** A Special recipe taking any of `first` in one slot and any of `second` in the other. */
    const fusedFrom = (
      first: readonly ShardRecord[],
      second: readonly ShardRecord[],
    ): Partial<ShardRecord> => {
      const anyOf = (shards: readonly ShardRecord[]) => ({
        join: 'or' as const,
        tokens: shards.map(({ id }) => ({ kind: 'shard' as const, id })),
      });
      const recipe: ShardRecipe = {
        inputs: [anyOf(first), anyOf(second)],
        genericPlus: false,
      };
      return { recipe, fusingLines: ['Fusing the test shards.'] };
    };
    /** A catalog of shards, each also an item, plus any other records. */
    const shardCatalog = (
      shards: readonly ShardRecord[],
      recipes: Recipe[] = [],
    ) =>
      testCatalog({
        items: shards.map(({ id }) => testItem(id, id)),
        shards: [...shards],
        recipes,
      });
    const a = shard(1, { huntingLines: lasso });
    const b = shard(2, { huntingLines: lasso });
    /**
     * A Special's option from two inputs in record order, costing only shards hunted every
     * time; `planned` when it is the fusion the step takes.
     */
    const option = (
      first: ShardRecord,
      second: ShardRecord,
      guaranteed: number,
      planned = false,
    ) => ({
      inputs: [first, second].map(({ id, inputAmount }) => ({
        id,
        amount: inputAmount,
      })),
      outputCount: 2,
      cost: { chance: 0, paid: 0, guaranteed },
      planned,
    });

    it('fuses a shard that can only be fused from its cheapest pair', () => {
      // Numbered first, so its pair comes first and only cost can pass it over.
      const costly = shard(0, { huntingLines: lasso, inputAmount: 5 });
      const target = shard(9, fusedFrom([costly, a], [b]));
      const plan = itemPlan(shardCatalog([a, b, costly, target]), target.id, 2);
      expect(plan.steps).toMatchObject([
        {
          item: target.id,
          way: { method: 'shardFusion' },
          count: 2,
          runs: 1,
          inputs: [
            { id: a.id, count: 2 },
            { id: b.id, count: 2 },
          ],
          currencies: [],
          coins: 0,
          durationSeconds: 0,
        },
      ]);
      expect(plan.steps[0]?.fusionOptions).toEqual([
        option(a, b, 2, true),
        option(costly, b, 3.5),
      ]);
      // A shard nothing fuses into has no options.
      expect(plan.materials).toEqual([
        expect.not.objectContaining({ fusionOptions: expect.anything() }),
        expect.not.objectContaining({ fusionOptions: expect.anything() }),
      ]);
      expect(plan.materials.map(({ item }) => item)).toEqual([a.id, b.id]);
    });

    it("lists a hunted shard's three cheapest pairs, cheapest first", () => {
      // Numbered so that record order differs from cost order.
      const four = shard(5, { huntingLines: lasso, inputAmount: 4 });
      const charmed = shard(6, { huntingLines: charm });
      const three = shard(7, { huntingLines: lasso, inputAmount: 3 });
      const target = shard(9, {
        ...fusedFrom([a, four, charmed, three], [b]),
        huntingLines: lasso,
      });
      const plan = itemPlan(
        shardCatalog([a, b, four, charmed, three, target]),
        target.id,
      );
      expect(plan.materials).toEqual([
        {
          item: target.id,
          count: 1,
          ways: expect.any(Array),
          fusionOptions: [
            option(a, b, 2),
            option(b, three, 2.5),
            option(b, four, 3),
          ],
        },
      ]);
    });

    it('lists fewer pairs when an input has no route, and none for other items', () => {
      const stranded = shard(5);
      const target = shard(9, {
        ...fusedFrom([a, stranded], [b]),
        huntingLines: lasso,
      });
      const shards = [a, b, stranded, target];
      const catalog = testCatalog({
        items: [
          ...shards.map(({ id }) => testItem(id, id)),
          testItem('TOOL', 'Tool'),
        ],
        shards,
        recipes: [craft('TOOL', [[target.id, 1]])],
      });
      const plan = itemPlan(catalog, 'TOOL');
      expect(plan.steps[0]).not.toHaveProperty('fusionOptions');
      expect(plan.materials[0]?.fusionOptions).toEqual([option(a, b, 2)]);
    });

    it('fuses the first of two equally cheap pairs, the only option it plans', () => {
      const twin = shard(3, { huntingLines: lasso });
      const target = shard(9, fusedFrom([twin, a], [b]));
      const [step] = itemPlan(
        shardCatalog([a, b, twin, target]),
        target.id,
      ).steps;
      expect(step?.inputs.map(({ id }) => id)).toEqual([a.id, b.id]);
      expect(step?.fusionOptions).toEqual([
        option(a, b, 2, true),
        option(b, twin, 2),
      ]);
    });

    it('keeps a shard hunted every time a material, though it fuses', () => {
      const target = shard(9, { ...fusedFrom([a], [b]), huntingLines: lasso });
      expect(itemPlan(shardCatalog([a, b, target]), target.id).steps).toEqual(
        [],
      );
    });

    it('halves the runs for a Special, which gives 2', () => {
      const target = shard(9, fusedFrom([a], [b]));
      const plan = itemPlan(shardCatalog([a, b, target]), target.id, 3);
      expect(plan.steps).toMatchObject([
        {
          runs: 2,
          outputCount: 2,
          inputs: [
            { id: a.id, count: 4 },
            { id: b.id, count: 4 },
          ],
        },
      ]);
    });

    it('takes twice the input amount from a self-pair', () => {
      const target = shard(9, fusedFrom([a], [a]));
      const plan = itemPlan(shardCatalog([a, target]), target.id, 2);
      expect(plan.steps).toMatchObject([
        { runs: 1, inputs: [{ id: a.id, count: 4 }] },
      ]);
    });

    it('takes more lassoed shards over fewer with a charmed one', () => {
      // 5 lassoed and 2 lassoed per 2 outputs, against 2 charmed and 2 lassoed.
      // The charmed pair comes first, so only cost can pass it over.
      const charmed = shard(3, { huntingLines: charm });
      const many = shard(4, { huntingLines: lasso, inputAmount: 5 });
      const target = shard(9, fusedFrom([charmed, many], [b]));
      const plan = itemPlan(
        shardCatalog([b, many, charmed, target]),
        target.id,
        2,
      );
      expect(plan.steps).toMatchObject([
        {
          inputs: [
            { id: b.id, count: 2 },
            { id: many.id, count: 5 },
          ],
        },
      ]);
    });

    it('fuses a charmed shard from lassoed shards, still listing its Charm', () => {
      const target = shard(9, { ...fusedFrom([a], [b]), huntingLines: charm });
      const [step] = itemPlan(shardCatalog([a, b, target]), target.id).steps;
      expect(step?.way.method).toBe('shardFusion');
      expect(step?.otherWays).toContainEqual(
        expect.objectContaining({
          method: 'hunting',
          record: { hunt: { kind: 'charm', mobs: 'Howling Spirit' } },
        }),
      );
    });

    it('fuses a shard down through another shard that can only be fused', () => {
      const middle = shard(8, fusedFrom([a], [b]));
      const target = shard(9, fusedFrom([middle], [a]));
      const plan = itemPlan(shardCatalog([a, b, middle, target]), target.id, 2);
      expect(plan.steps).toMatchObject([
        { item: middle.id, runs: 1, inputs: [{ id: a.id }, { id: b.id }] },
        { item: target.id, runs: 1, inputs: [{ id: a.id }, { id: middle.id }] },
      ]);
    });

    it('takes the cheapest route between two shards that fuse into each other', () => {
      // `looped` fuses from `other` and `a`, and `other` from `looped` or `b`, and `a`.
      const looped = shard(8, fusedFrom([shard(9)], [a]));
      const other = shard(9, fusedFrom([looped, b], [a]));
      const plan = itemPlan(shardCatalog([a, b, looped, other]), looped.id, 2);
      expect(plan.steps.map(({ item }) => item)).toEqual([other.id, looped.id]);
      expect(plan.steps[0]?.inputs.map(({ id }) => id)).toEqual([a.id, b.id]);
    });

    it('leaves a shard a material when its fusion takes an item the plan is still breaking down', () => {
      // `crafted` is crafted from `target`, whose cheapest route fuses it from `crafted`.
      const crafted = shard(5);
      const target = shard(9, {
        ...fusedFrom([crafted], [a]),
        huntingLines: charm,
      });
      const plan = itemPlan(
        shardCatalog(
          [a, crafted, target],
          [craft(crafted.id, [[target.id, 1]])],
        ),
        crafted.id,
      );
      expect(plan.steps.map(({ item }) => item)).toEqual([crafted.id]);
      expect(plan.materials.map(({ item }) => item)).toEqual([target.id]);
    });

    it('plans no option on a shard step that buys rather than fuses', () => {
      const charmed = shard(3, { huntingLines: charm });
      const sold = shard(4, fusedFrom([charmed], [a]));
      const plan = itemPlan(
        shardCatalog([a, charmed, sold], [npc(sold.id, [coins(100)])]),
        sold.id,
      );
      expect(plan.steps.map(({ item, way }) => [item, way.method])).toEqual([
        [sold.id, 'npcShopsAndTrades'],
      ]);
      expect(
        plan.steps[0]?.fusionOptions?.map(({ planned }) => planned),
      ).toEqual([false]);
    });

    it('fuses from a shard sold for coins rather than a charmed one', () => {
      const sold = shard(4);
      const charmed = shard(3, { huntingLines: charm });
      const target = shard(9, fusedFrom([sold, charmed], [a]));
      const plan = itemPlan(
        shardCatalog([a, sold, charmed, target], [npc(sold.id, [coins(100)])]),
        target.id,
      );
      expect(plan.steps.map(({ item, way }) => [item, way.method])).toEqual([
        [sold.id, 'npcShopsAndTrades'],
        [target.id, 'shardFusion'],
      ]);
      expect(plan.steps[1]?.fusionOptions?.[0]?.cost).toEqual({
        chance: 0,
        paid: 1,
        guaranteed: 1,
      });
    });

    describe('crafted from a coupon only sold during Bingo', () => {
      const coupon = npc('COUPON', [coins(5)], 'BINGO_NPC');
      const charmed = shard(3, { huntingLines: charm });
      const crafted = shard(4, {
        ...fusedFrom([charmed], [charmed]),
        huntingLines: charm,
      });
      const recipes = [craft(crafted.id, [['COUPON', 1]]), coupon];

      it('prices the shard as chance, not paid', () => {
        const target = shard(9, fusedFrom([crafted], [crafted]));
        const step = itemPlan(
          shardCatalog([charmed, crafted, target], recipes),
          target.id,
        ).steps.find(({ item }) => item === target.id);
        expect(step?.fusionOptions?.map(({ cost }) => cost)).toEqual([
          { chance: 2, paid: 0, guaranteed: 0 },
        ]);
      });

      // Its Charm, one chance shard, beats fusing two charmed ones, so the rules plan it.
      it('crafts the shard and buys its coupon, as the rules give it', () => {
        const plan = itemPlan(
          shardCatalog([charmed, crafted], recipes),
          crafted.id,
        );
        expect(plan.steps).toMatchObject([
          { item: 'COUPON', way: { record: coupon } },
          { item: crafted.id, way: { method: 'crafting' } },
        ]);
      });
    });

    it('prices no pair through a shard sold only during Bingo', () => {
      const gated = shard(2);
      const charmed = shard(3, { huntingLines: charm });
      const target = shard(9, fusedFrom([gated, charmed], [a]));
      const plan = itemPlan(
        shardCatalog(
          [a, gated, charmed, target],
          [npc(gated.id, [coins(5)], 'BINGO_NPC')],
        ),
        target.id,
      );
      expect(
        plan.steps[0]?.fusionOptions?.map(({ inputs }) =>
          inputs.map(({ id }) => id),
        ),
      ).toEqual([[a.id, charmed.id]]);
    });

    it('hunts a lassoed shard rather than buy it', () => {
      const sold = shard(4, { huntingLines: lasso });
      const plan = itemPlan(
        shardCatalog([sold], [npc(sold.id, [coins(100)])]),
        sold.id,
      );
      expect(plan.steps).toEqual([]);
      expect(plan.materials.map(({ item }) => item)).toEqual([sold.id]);
    });

    it('fuses a shard sold for coins from hunted shards rather than buy it', () => {
      const sold = shard(4, fusedFrom([a], [b]));
      const plan = itemPlan(
        shardCatalog([a, b, sold], [npc(sold.id, [coins(100)])]),
        sold.id,
      );
      expect(plan.steps.map(({ item, way }) => [item, way.method])).toEqual([
        [sold.id, 'shardFusion'],
      ]);
    });
  });
});
