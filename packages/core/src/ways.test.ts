import { Value } from 'typebox/value';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { testCatalog, testItem } from '../testing/catalog.ts';
import { SHARDS } from '../testing/shards.ts';
import type { DeepReadonly } from './catalog.ts';
import type {
  CraftRecipe,
  DropSource,
  ForgeRecipe,
  NpcRecipe,
  TradeRecipe,
} from './model.ts';
import {
  itemWays,
  ItemWaysSchema,
  MAKE_STATIONS,
  OBTAIN_GROUPS,
  type ItemWays,
  type MakeStation,
  type ObtainGroup,
  type ObtainMethod,
  type Way,
} from './ways.ts';

const { skeletor, folf, revenant, chameleon } = SHARDS;
const id = skeletor.id;

const craft: CraftRecipe = {
  kind: 'craft',
  id: `${id}:craft:0`,
  output: id,
  outputCount: 1,
  completeness: { status: 'complete' },
  costs: [{ kind: 'item', id: 'BONE', count: 64, slot: 'B2' }],
};
const forge: ForgeRecipe = {
  kind: 'forge',
  id: `${id}:forge:0`,
  output: id,
  outputCount: 1,
  unlockText: 'Requires: HotM 3',
  completeness: { status: 'complete' },
  costs: [{ kind: 'coins', amount: 1000 }],
  durationSeconds: 3600,
  hotmTier: 3,
};
const npc: NpcRecipe = {
  kind: 'npc',
  id: `${id}:npc:0`,
  output: id,
  outputCount: 1,
  completeness: { status: 'complete' },
  costs: [{ kind: 'coins', amount: 500 }],
  seller: { id: 'AGATHA_NPC', displayName: 'Agatha' },
};
const trade: TradeRecipe = {
  kind: 'trade',
  id: `${id}:trade:0`,
  output: id,
  outputCount: 1,
  completeness: { status: 'complete' },
  costs: [{ kind: 'item', id: 'EMERALD', count: 2, maxCount: 4 }],
};
const drop: DropSource = {
  item: id,
  mob: {
    id: 'SKELETOR_MONSTER__0',
    itemId: 'SKELETOR_MONSTER',
    displayName: 'Skeletor',
  },
  minCount: 1,
  maxCount: 1,
  chance: { kind: 'parsed', percent: 1 },
  notes: [],
  mobRequirements: [],
};
const rareDrop: DropSource = {
  ...drop,
  mob: { ...drop.mob, id: 'SKELETOR_MONSTER__1' },
  chance: { kind: 'parsed', percent: 0.5 },
};

const empty = {
  obtain: { activities: [], buy: [], openAndBreakDown: [] },
  make: { crafting: [], forging: [], kat: [], shardFusion: [] },
};

describe('itemWays', () => {
  const catalog = testCatalog({
    items: [testItem(id, 'Skeletor Shard'), testItem('BONE', 'Bone')],
    recipes: [trade, npc, forge, craft],
    dropSources: [rareDrop, drop],
    shards: Object.values(SHARDS),
  });
  const ways = itemWays(catalog, id);

  it('places each record in its branch, group and station, in taxonomy order', () => {
    const input = (shard: { id: string; inputAmount: number }) => ({
      id: shard.id,
      amount: shard.inputAmount,
    });
    expect(ways).toEqual({
      obtain: {
        activities: [
          {
            branch: 'obtain',
            group: 'activities',
            method: 'mobDrops',
            record: drop,
            tags: [],
          },
          {
            branch: 'obtain',
            group: 'activities',
            method: 'mobDrops',
            record: rareDrop,
            tags: [],
          },
          {
            branch: 'obtain',
            group: 'activities',
            method: 'hunting',
            record: { huntingLines: ['Charm Skeletor.'] },
            tags: [],
          },
        ],
        buy: [
          {
            branch: 'obtain',
            group: 'buy',
            method: 'npcShopsAndTrades',
            record: trade,
            tags: [],
          },
          {
            branch: 'obtain',
            group: 'buy',
            method: 'npcShopsAndTrades',
            record: npc,
            tags: [],
          },
        ],
        openAndBreakDown: [],
      },
      make: {
        crafting: [
          {
            branch: 'make',
            method: 'crafting',
            plannable: true,
            record: craft,
            tags: [],
          },
        ],
        forging: [
          {
            branch: 'make',
            method: 'forging',
            plannable: true,
            record: forge,
            tags: [],
          },
        ],
        kat: [],
        shardFusion: [
          {
            branch: 'make',
            method: 'shardFusion',
            plannable: true,
            record: {
              fusingLines: ['Fusing Lapis Skeleton Shard with Rare or higher.'],
              idOrigins: [[input(folf), input(folf)]],
              chameleonOrigins: [
                [input(revenant), input(chameleon)],
                [input(folf), input(chameleon)],
              ],
            },
            tags: [],
          },
        ],
      },
    });
    expect(Value.Check(ItemWaysSchema, ways)).toBe(true);
  });

  it("narrows a way to its record's type by its method", () => {
    const narrowed = (way: Way) => {
      if (way.method === 'forging') {
        expectTypeOf(way.record).toEqualTypeOf<DeepReadonly<ForgeRecipe>>();
        return way.record.durationSeconds;
      }
      if (way.method === 'npcShopsAndTrades')
        expectTypeOf(way.record).toEqualTypeOf<
          DeepReadonly<NpcRecipe | TradeRecipe>
        >();
      return undefined;
    };
    expect(ways.make.forging.map(narrowed)).toEqual([3600]);
  });

  it('lists the same taxonomy in its constants and its answer', () => {
    expectTypeOf<Way['method']>().toEqualTypeOf<ObtainMethod | MakeStation>();
    expectTypeOf<keyof ItemWays['obtain']>().toEqualTypeOf<ObtainGroup>();
    expectTypeOf<keyof ItemWays['make']>().toEqualTypeOf<MakeStation>();
    expect(Object.keys(ways.obtain)).toEqual(Object.keys(OBTAIN_GROUPS));
    expect(Object.keys(ways.make)).toEqual(MAKE_STATIONS);
  });

  it('answers no ways for an item without any, and for an unknown id', () => {
    expect(itemWays(catalog, 'BONE')).toEqual(empty);
    expect(itemWays(catalog, 'NO_SUCH_ITEM')).toEqual(empty);
  });
});
