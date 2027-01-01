import { z } from 'zod';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { testCatalog, testItem } from '../testing/catalog.ts';
import { SHARDS } from '../testing/shards.ts';
import type { ItemCatalog } from './catalog.ts';
import type { DeepReadonly } from './shared/deep-readonly.ts';
import type { ChestLoot } from './chest-loot.ts';
import type { Collection, Skill } from './collections.ts';
import type {
  CraftRecipe,
  DropSource,
  ForgeRecipe,
  Item,
  NpcRecipe,
  Recipe,
  TradeRecipe,
} from './model.ts';
import { givesItem, itemWays, LISTED_METHODS, WaySchema } from './ways.ts';
import type { MakeStation, ObtainGroup, ObtainMethod, Way } from './ways.ts';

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

/** The Obtain ways in `groups`, in the answer's order. */
const obtainedBy = (ways: readonly Way[], ...groups: readonly ObtainGroup[]) =>
  ways.filter(
    (way): way is Extract<Way, { branch: 'obtain' }> =>
      way.branch === 'obtain' && groups.includes(way.group),
  );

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
    expect(ways).toEqual([
      {
        branch: 'obtain',
        group: 'activities',
        method: 'mobDrops',
        evidence: 'drop',
        record: drop,
        tags: [],
      },
      {
        branch: 'obtain',
        group: 'activities',
        method: 'mobDrops',
        evidence: 'drop',
        record: rareDrop,
        tags: [],
      },
      {
        branch: 'obtain',
        group: 'activities',
        method: 'hunting',
        evidence: 'hunt',
        record: { hunt: { kind: 'charm', mobs: 'Skeletor' } },
        tags: [],
      },
      {
        branch: 'obtain',
        group: 'buy',
        method: 'npcShopsAndTrades',
        evidence: 'recipe',
        record: trade,
        tags: [],
      },
      {
        branch: 'obtain',
        group: 'buy',
        method: 'npcShopsAndTrades',
        evidence: 'recipe',
        record: npc,
        tags: [],
      },
      {
        branch: 'make',
        method: 'crafting',
        evidence: 'recipe',
        plannable: true,
        record: craft,
        tags: [],
      },
      {
        branch: 'make',
        method: 'forging',
        evidence: 'recipe',
        plannable: true,
        record: forge,
        tags: [],
      },
      {
        branch: 'make',
        method: 'shardFusion',
        evidence: 'fusion',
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
    ]);
    expect(z.array(WaySchema).safeParse(ways).success).toBe(true);
  });

  it("narrows a way to its record's type by its evidence", () => {
    const narrowed = (way: Way) => {
      if (way.evidence === 'drop') {
        expectTypeOf(way.record).toEqualTypeOf<DeepReadonly<DropSource>>();
        return way.record.mob.itemId;
      }
      if (way.evidence === 'recipe') {
        expectTypeOf(way.record).toEqualTypeOf<DeepReadonly<Recipe>>();
        return way.record.kind;
      }
      return undefined;
    };
    expect(ways.map(narrowed)).toEqual([
      'SKELETOR_MONSTER',
      'SKELETOR_MONSTER',
      undefined,
      'trade',
      'npc',
      'craft',
      'forge',
      undefined,
    ]);
  });

  it('lists the same taxonomy in its constants and its answer', () => {
    expectTypeOf(ways).toEqualTypeOf<readonly Way[]>();
    expectTypeOf<Way['method']>().toEqualTypeOf<ObtainMethod | MakeStation>();
  });

  it('answers no ways for an item without any, and for an unknown id', () => {
    expect(itemWays(catalog, 'BONE')).toEqual([]);
    expect(itemWays(catalog, 'NO_SUCH_ITEM')).toEqual([]);
  });
});

describe('itemWays on drop sources', () => {
  /** A 10% drop of `LOOT` from the mob item's table, unless the overrides say otherwise. */
  const dropOf = (
    itemId: string,
    overrides: Partial<Omit<DropSource, 'mob'>> = {},
  ): DropSource => ({
    item: 'LOOT',
    mob: { id: `${itemId}__0`, itemId, displayName: itemId },
    minCount: 1,
    maxCount: 1,
    chance: { kind: 'parsed', percent: 10 },
    notes: [],
    mobRequirements: [],
    ...overrides,
  });
  const mob = (
    id: string,
    lore: readonly string[] = ['A mob.'],
    displayName = id,
  ) => ({ ...testItem(id, displayName), lore });
  const placesOf = (catalog: ItemCatalog) => {
    return obtainedBy(
      itemWays(catalog, 'LOOT'),
      'activities',
      'openAndBreakDown',
    ).map((way) => [
      way.method,
      way.evidence === 'collection'
        ? way.record.skill
        : way.evidence === 'drop'
          ? way.record.mob.itemId
          : '',
    ]);
  };

  it('attributes each drop source to its activity by the first rule it matches', () => {
    const quest =
      'spawn from slain Zombies while fulfilling a Revenant Horror Tier V Quest.';
    const catalog = testCatalog({
      items: [
        mob('ZOMBIE'),
        mob(
          'REVENANT_SYCOPHANT_MINIBOSS',
          [quest],
          'Revenant Sycophant (Miniboss)',
        ),
        // A Quest line marks a slayer miniboss only on a Miniboss, and a Miniboss
        // needs the Quest line.
        mob('QUEST_ZOMBIE', [quest], 'Quest Zombie (Monster)'),
        mob('ASHFANG_MINIBOSS', ['A mob.'], 'Ashfang (Miniboss)'),
      ],
      // The island is matched by its id, whatever the table names it.
      islands: { dungeon: 'The Catacombs' },
      dropSources: [
        dropOf('GREEN_GIFT'),
        dropOf('SKYBLOCK_FIG_TREE_GIFTS', {
          mobRequirements: ['Tree Gifts are bundles of loot that is rewarded'],
        }),
        dropOf('SKYBLOCK_CORPSE_LAPIS', {
          mobRequirements: ['deep within the Glacite Mineshafts.'],
        }),
        dropOf('REVENANT_SYCOPHANT_MINIBOSS'),
        dropOf('REVENANT_HORROR_3_BOSS'),
        dropOf('BONZO_BOSS', { notes: ['Chest Price: 1,250,000 coins'] }),
        {
          ...dropOf('WITHERMANCER_MONSTER'),
          mob: {
            id: 'WITHERMANCER_MONSTER__0',
            itemId: 'WITHERMANCER_MONSTER',
            displayName: 'Withermancer',
            island: 'The Catacombs',
            islandId: 'dungeon',
          },
        },
        dropOf('QUEST_ZOMBIE'),
        dropOf('ASHFANG_MINIBOSS'),
        dropOf('ZOMBIE'),
      ],
    });

    expect(placesOf(catalog)).toEqual([
      ['mobDrops', 'ASHFANG_MINIBOSS'],
      ['mobDrops', 'QUEST_ZOMBIE'],
      ['mobDrops', 'ZOMBIE'],
      ['slayers', 'REVENANT_HORROR_3_BOSS'],
      ['slayers', 'REVENANT_SYCOPHANT_MINIBOSS'],
      ['dungeons', 'BONZO_BOSS'],
      ['dungeons', 'WITHERMANCER_MONSTER'],
      ['glaciteMineshafts', 'SKYBLOCK_CORPSE_LAPIS'],
      ['treeGifts', 'SKYBLOCK_FIG_TREE_GIFTS'],
      ['openingContainers', 'GREEN_GIFT'],
    ]);
  });

  it("gives a collection item one Gathering way holding its skill, before its mobs' drops, unless the skill is Combat", () => {
    const collected = (skill: Skill) =>
      testCatalog({
        collections: [{ item: 'LOOT', skill }],
        dropSources: [dropOf('ZOMBIE')],
      });
    expect(placesOf(collected('MINING'))).toEqual([
      ['gathering', 'MINING'],
      ['mobDrops', 'ZOMBIE'],
    ]);
    expect(placesOf(collected('COMBAT'))).toEqual([['mobDrops', 'ZOMBIE']]);
  });

  it('gives an item no collection counts one Gathering way per block that drops it, and a collection item none', () => {
    const blocks = [
      { name: 'Loot Ore', drop: 'LOOT', breakingPower: 5 },
      { name: 'Pure Loot', drop: 'LOOT', breakingPower: 3 },
    ];
    const gathering = {
      branch: 'obtain',
      group: 'activities',
      method: 'gathering',
      tags: [],
    };
    const waysWith = (collections: readonly Collection[]) =>
      itemWays(testCatalog({ collections, minedBlocks: blocks }), 'LOOT');

    expect(waysWith([])).toEqual(
      blocks.map((record) => ({ ...gathering, evidence: 'block', record })),
    );
    const collection = { item: 'LOOT', skill: 'MINING' } as const;
    expect(waysWith([collection])).toEqual([
      { ...gathering, evidence: 'collection', record: collection },
    ]);
  });

  it('gives a collection item no collection counts a Gathering way per block-breaking skill action, and other items none', () => {
    const breaking = {
      item: 'SPORE',
      skill: 'FARMING',
      action: 'BREAK_BLOCK',
      xp: 6,
    } as const;
    const skillActions = [
      breaking,
      { ...breaking, action: 'MINION_STORAGE', xp: 0.3 },
    ] as const;
    const waysWith = (lore: string[], collections: readonly Collection[]) =>
      itemWays(
        testCatalog({
          items: [{ ...testItem('SPORE', 'Spore'), lore }],
          collections,
          skillActions,
        }),
        'SPORE',
      );
    const collection = { item: 'SPORE', skill: 'FARMING' } as const;

    expect(waysWith(['Collection Item'], [])).toEqual([
      {
        branch: 'obtain',
        group: 'activities',
        method: 'gathering',
        evidence: 'skillAction',
        record: breaking,
        tags: [],
      },
    ]);
    expect(waysWith(['A line of lore.'], [])).toEqual([]);
    expect(waysWith(['Collection Item'], [collection])).toMatchObject([
      { evidence: 'collection', record: collection },
    ]);
  });

  it('gives a drop matching several rules to the first, Dungeons before the rest', () => {
    const catalog = testCatalog({
      dropSources: [
        dropOf('REVENANT_HORROR_3_BOSS', {
          notes: ['Chest Price: 1 coins'],
          mobRequirements: ['deep within the Glacite Mineshafts.'],
        }),
      ],
    });
    expect(placesOf(catalog)).toEqual([['dungeons', 'REVENANT_HORROR_3_BOSS']]);
  });
});

describe('itemWays on hunting', () => {
  const shard = {
    ...testItem(id, 'Skeletor Shard'),
    lore: ['RARE COMBAT SHARD (ID R30)'],
  };

  it("makes a shard's tables naming hunting methods its Hunting ways, then the menu lines and other notes none states", () => {
    const catalog = testCatalog({
      items: [shard],
      dropSources: [
        {
          ...drop,
          chance: { kind: 'parsed', percent: 100 },
          notes: [
            'Catch with Pocket Black Hole.',
            'Charm Skeletor.',
            // A fusion, which the shard's fusing lines state, and a way in that is no
            // way to hunt this mob.
            'Fusing Lapis Skeleton Shard with Rare or higher.',
            'Obtained from Pandas on Galatea.',
          ],
        },
        // The same mob's other table names a method again, which is kept once.
        { ...rareDrop, notes: ['Catch with Pocket Black Hole.'] },
        // A slayer boss drops the shard outright, so that stays a drop.
        {
          ...drop,
          mob: {
            id: 'REVENANT_HORROR_4_BOSS__0',
            itemId: 'REVENANT_HORROR_4_BOSS',
            displayName: 'Revenant Horror IV',
          },
        },
      ],
      shards: [
        {
          ...skeletor,
          huntingLines: ['Charm Skeletor.', 'Place Hunting Traps in Crypt.'],
        },
      ],
    });

    expect(
      obtainedBy(itemWays(catalog, id), 'activities').map((way) =>
        way.method === 'hunting' ? way.record : way.method,
      ),
    ).toEqual([
      'slayers',
      { hunt: { kind: 'catch', tool: 'Pocket Black Hole' }, mob: drop.mob },
      { hunt: { kind: 'charm', mobs: 'Skeletor' }, mob: drop.mob },
      { hunt: { kind: 'trap', place: 'Crypt' } },
      { hunt: { kind: 'other', text: 'Obtained from Pandas on Galatea.' } },
    ]);
  });

  it("leaves out a menu line that a drop's note already says", () => {
    const line = 'Hunted in the Moonglade Marsh.';
    const catalog = testCatalog({
      items: [shard],
      dropSources: [{ ...drop, notes: [line] }],
      shards: [{ ...skeletor, huntingLines: [line, 'Hunted in the Hub.'] }],
    });

    expect(
      obtainedBy(itemWays(catalog, id), 'activities').map((way) =>
        way.method === 'hunting' ? way.record : way.method,
      ),
    ).toEqual([
      'mobDrops',
      { hunt: { kind: 'other', text: 'Hunted in the Hub.' } },
    ]);
  });

  const huntTags = (catalog: ItemCatalog) =>
    obtainedBy(itemWays(catalog, id), 'activities').map((way) => way.tags);

  it('gates a hunt merged from twins by every twin', () => {
    const catch_ = 'Catch with Pocket Black Hole.';
    const catalog = testCatalog({
      items: [shard],
      dropSources: [
        { ...drop, notes: [catch_] },
        {
          ...rareDrop,
          notes: [catch_],
          mobRequirements: ["- Jerry's Workshop"],
        },
      ],
      shards: [{ ...skeletor, huntingLines: [] }],
    });
    expect(huntTags(catalog)).toEqual([
      [{ kind: 'when', event: "Jerry's Workshop" }],
    ]);
  });

  it("gives a menu line's gates to each mob way stating its hunt", () => {
    const trap = "Place Hunting Traps in Jerry's Workshop. (Underwater).";
    const catalog = testCatalog({
      items: [shard],
      dropSources: [
        { ...drop, notes: [trap] },
        {
          ...drop,
          mob: { id: 'FOLF__0', itemId: 'FOLF', displayName: 'Folf' },
          notes: [trap],
        },
      ],
      shards: [{ ...skeletor, huntingLines: [trap] }],
    });
    expect(huntTags(catalog)).toEqual([
      [{ kind: 'when', event: "Jerry's Workshop" }],
      [{ kind: 'when', event: "Jerry's Workshop" }],
    ]);
  });

  it('makes a menu line naming the Critter Safari a Critter Safari way, not a Hunting way', () => {
    const catalog = testCatalog({
      items: [shard],
      shards: [
        {
          ...skeletor,
          huntingLines: [
            'Floor Drop in Icy Biome of the Critter Safari.',
            'Place Hunting Traps in Crypt.',
          ],
        },
      ],
    });
    expect(
      obtainedBy(itemWays(catalog, id), 'activities').map(
        ({ method, record }) => ({ method, record }),
      ),
    ).toEqual([
      { method: 'hunting', record: { hunt: { kind: 'trap', place: 'Crypt' } } },
      { method: 'critterSafari', record: { kind: 'floorDrop', biome: 'Icy' } },
    ]);
  });

  it("drops a shop line that its NPC's offer repeats, and keeps it without one", () => {
    const line = "Purchased in Sanger's Shop.";
    const huntsWith = (seller: string) =>
      itemWays(
        testCatalog({
          items: [shard],
          recipes: [{ ...npc, seller: { id: seller, displayName: seller } }],
          shards: [{ ...skeletor, huntingLines: [line] }],
        }),
        id,
      ).filter((way) => way.method === 'hunting');
    expect(huntsWith('SANGER_NPC')).toEqual([]);
    expect(huntsWith('AGATHA_NPC').map((way) => way.record)).toEqual([
      { hunt: { kind: 'other', text: line } },
    ]);
  });
});

describe('itemWays on menu lines naming a reward chest', () => {
  const row = { item: id, minCount: 1, maxCount: 1, costs: [], percent: 1 };
  const kuudra: ChestLoot = {
    ...row,
    kind: 'kuudra',
    tier: 'Basic',
    chest: 'Paid',
  };
  const floor = (number: number, masterMode: boolean): ChestLoot => ({
    ...row,
    kind: 'dungeon',
    floor: number,
    masterMode,
    chest: 'Wood',
    addedCoins: 0,
    quality: 0,
  });
  const both =
    'Obtained from Catacombs Floor VII and Master Catacombs Floor VII.';

  it.each([
    ['Obtained from Kuudra.', [floor(7, false)], [kuudra]],
    [
      'Obtained from Master Catacombs Floor I.',
      [kuudra, floor(1, false), floor(2, true)],
      [floor(1, true)],
    ],
    [both, [floor(7, true)], [floor(7, false), floor(7, true)]],
  ])('keeps "%s" until those chests hold the shard', (line, others, own) => {
    const huntsWith = (chestLoot: ChestLoot[]) =>
      itemWays(
        testCatalog({
          items: [testItem(id, 'Skeletor Shard')],
          shards: [{ ...skeletor, huntingLines: [line] }],
          chestLoot,
        }),
        id,
      )
        .filter((way) => way.method === 'hunting')
        .map((way) => way.record);
    expect(huntsWith(others)).toEqual([
      { hunt: { kind: 'other', text: line } },
    ]);
    expect(huntsWith(own)).toEqual([]);
  });
});

describe('itemWays on upgrades', () => {
  const craft = (output: string, ...inputs: string[]): CraftRecipe => ({
    kind: 'craft',
    id: `${output}:craft:0`,
    output,
    outputCount: 1,
    completeness: { status: 'complete' },
    costs: inputs.map((id, index) => ({
      kind: 'item',
      id,
      count: 1,
      slot: (['A1', 'A2', 'A3'] as const)[index] ?? 'B1',
    })),
  });
  const book = (id: string, line: string) => ({
    ...testItem(id, 'Enchanted Book', 'COMMON'),
    lore: ['Combinable in Anvil', '', line],
  });
  const catalog = testCatalog({
    items: [
      testItem('ACACIA_GENERATOR_1', 'Acacia Minion I'),
      testItem('ACACIA_GENERATOR_2', 'Acacia Minion II'),
      testItem('ACACIA_GENERATOR_3', 'Acacia Minion III'),
      book('AIMING;1', 'Dragon Tracer I'),
      book('AIMING;2', 'Dragon Tracer II'),
      ...(['COMMON', 'UNCOMMON'] as const).map((rarity, tier) => ({
        ...testItem(`BEE;${tier}`, 'Bee', rarity),
        petType: 'BEE',
      })),
    ],
    recipes: [
      craft('ACACIA_GENERATOR_2', 'ACACIA_GENERATOR_1', 'ACACIA_LOG'),
      craft('ACACIA_GENERATOR_1', 'ACACIA_LOG'),
      craft('ACACIA_GENERATOR_3', 'ACACIA_GENERATOR_3'),
      craft('AIMING;2', 'AIMING;1', 'AIMING;1'),
      {
        kind: 'kat',
        id: 'BEE;1:kat:0',
        output: 'BEE;1',
        outputCount: 1,
        completeness: { status: 'complete' },
        costs: [{ kind: 'item', id: 'BEE;0', count: 1 }],
        durationSeconds: 60,
      },
      // Einary sells tier III for tier II, only during Jerry's Workshop.
      {
        kind: 'npc',
        id: 'ACACIA_GENERATOR_3:npc:0',
        output: 'ACACIA_GENERATOR_3',
        outputCount: 1,
        completeness: { status: 'complete' },
        costs: [
          { kind: 'item', id: 'ACACIA_GENERATOR_2', count: 1 },
          { kind: 'coins', amount: 1000 },
        ],
        seller: { id: 'EINARY_NPC', displayName: 'Einary' },
      },
    ],
  });
  const tagsOf = (id: string) => itemWays(catalog, id).map((way) => way.tags);

  it('tags a Make way whose input is an earlier tier of its output as an upgrade', () => {
    expect(tagsOf('BEE;1')).toEqual([[{ kind: 'upgrade' }]]);
    expect(tagsOf('ACACIA_GENERATOR_2')).toEqual([[{ kind: 'upgrade' }]]);
    expect(tagsOf('AIMING;2')).toEqual([[{ kind: 'upgrade' }]]);
  });

  it('tags an NPC offer that takes an earlier tier as an upgrade, beside its gate', () => {
    expect(tagsOf('ACACIA_GENERATOR_3')).toEqual([
      [{ kind: 'when', event: "Jerry's Workshop" }, { kind: 'upgrade' }],
      // The craft from the same tier is no upgrade.
      [],
    ]);
  });

  it('leaves a way untagged without an earlier-tier input', () => {
    expect(tagsOf('ACACIA_GENERATOR_1')).toEqual([[]]);
  });
});

describe('itemWays on events and mayor perks', () => {
  const offer = (seller: string, output: string): NpcRecipe => ({
    kind: 'npc',
    id: `${output}:npc:${seller}`,
    output,
    outputCount: 1,
    completeness: { status: 'complete' },
    costs: [{ kind: 'coins', amount: 10 }],
    seller: { id: seller, displayName: seller },
  });
  const drop = (mobRequirements: readonly string[]): DropSource => ({
    item: 'LOOT',
    mob: { id: 'MOB__0', itemId: 'MOB', displayName: 'Mob' },
    minCount: 1,
    maxCount: 1,
    chance: { kind: 'parsed', percent: 10 },
    notes: [],
    mobRequirements,
  });
  const tagsOf = (catalog: ItemCatalog, id: string) => {
    return obtainedBy(itemWays(catalog, id), 'activities', 'buy').map(
      (way) => way.tags,
    );
  };

  it("tags a shard's Attribute Menu line that states a gate", () => {
    const catalog = testCatalog({
      items: [testItem(skeletor.id, 'Skeletor Shard')],
      shards: [
        {
          ...skeletor,
          huntingLines: [
            "Place Hunting Traps in Jerry's Workshop. (Underwater).",
            'Place Hunting Traps in Crypt.',
          ],
        },
      ],
    });
    expect(tagsOf(catalog, skeletor.id)).toEqual([
      [{ kind: 'when', event: "Jerry's Workshop" }],
      [],
    ]);
  });

  it("gates a mythological shard's Hunting line by both its shard and its line", () => {
    const king = { ...skeletor, id: 'ATTRIBUTE_SHARD_KING_OF_GREED;1' };
    const catalog = testCatalog({
      items: [testItem(king.id, 'King Minos Shard')],
      shards: [
        {
          ...king,
          huntingLines: [
            "Place Hunting Traps in Jerry's Workshop. (Underwater).",
          ],
        },
      ],
    });
    expect(tagsOf(catalog, king.id)).toEqual([
      [
        { kind: 'mayorPerk', perk: 'Mythological Ritual' },
        { kind: 'when', event: "Jerry's Workshop" },
      ],
    ]);
  });

  it('tags a drop by its requirement lines', () => {
    const tags = (...lines: string[]) =>
      tagsOf(testCatalog({ dropSources: [drop(lines)] }), 'LOOT');
    expect(tags("- Jerry's Workshop")).toEqual([
      [{ kind: 'when', event: "Jerry's Workshop" }],
    ]);
    expect(tags('Only during', 'the Year of the Pig event.')).toEqual([
      [{ kind: 'when', event: 'Year of the Pig' }],
    ]);
    expect(tags('- Spooky Festival')).toEqual([
      [{ kind: 'when', event: 'Spooky Festival' }],
    ]);
    // A line listed twice gates the drop once.
    expect(tags('- Spooky Festival', '- Spooky Festival')).toEqual([
      [{ kind: 'when', event: 'Spooky Festival' }],
    ]);
    expect(tags('- Fishing Festival')).toEqual([
      [{ kind: 'mayorPerk', perk: 'Fishing Festival' }],
    ]);
    expect(tags('Kill it at night.')).toEqual([[]]);
  });

  it("tags a drop by its mob's Mythological type", () => {
    const tags = (typeLine: string) =>
      tagsOf(
        testCatalog({
          items: [
            { ...testItem('MOB', 'Mob (Event Monster)'), lore: [typeLine] },
          ],
          dropSources: [drop([])],
        }),
        'LOOT',
      );
    expect(tags('Mob Types: \u{E07E} Mythological, \u{E07B} Humanoid')).toEqual(
      [[{ kind: 'mayorPerk', perk: 'Mythological Ritual' }]],
    );
    expect(tags('Mob Type: \u{E07B} Humanoid')).toEqual([[]]);
  });

  it("tags an NPC offer by its seller's shop, or by the offer itself", () => {
    const catalog = testCatalog({
      recipes: [
        offer('BINGO_NPC', 'BINGO_TALISMAN'),
        offer('ADVENTURER_NPC', 'BINGO_TALISMAN'),
        offer('DOUG_NPC', 'CARNIVAL_MASK'),
        offer('BRYNMOR_NPC', 'FIESTA_FLASK'),
        offer('BRYNMOR_NPC', 'MINING_PUMPKIN'),
      ],
    });
    expect(tagsOf(catalog, 'BINGO_TALISMAN')).toEqual([
      [{ kind: 'when', event: 'Bingo' }],
      [],
    ]);
    expect(tagsOf(catalog, 'CARNIVAL_MASK')).toEqual([
      [{ kind: 'mayorPerk', perk: 'Chivalrous Carnival' }],
    ]);
    expect(tagsOf(catalog, 'FIESTA_FLASK')).toEqual([
      [{ kind: 'mayorPerk', perk: 'Mining Fiesta' }],
    ]);
    expect(tagsOf(catalog, 'MINING_PUMPKIN')).toEqual([[]]);
  });
});

describe('itemWays on listed sources', () => {
  /** A levelled book whose lore holds the given source block. */
  const book = (id: string, ...block: readonly string[]): Item => ({
    ...testItem(id, 'Enchanted Book'),
    lore: [
      'Combinable in Anvil',
      '',
      'Test Book I',
      'Does a thing.',
      '',
      ...block,
      '',
      'Applied To:',
      ' - Sword',
      '',
      'COMMON',
    ],
  });
  const listedOf = (
    item: Item,
    records: Parameters<typeof testCatalog>[0] = {},
  ) =>
    itemWays(
      testCatalog({ ...records, items: [item, ...(records.items ?? [])] }),
      item.id,
    ).filter((way) => way.evidence === 'listed');

  it('places a line under its method, holding the name the lore writes', () => {
    expect(listedOf(book('TEST;7', 'Sources:', ' - Catacombs (VII)'))).toEqual([
      {
        branch: 'obtain',
        group: 'activities',
        method: 'dungeons',
        evidence: 'listed',
        record: { kind: 'listed', name: 'Catacombs' },
        tags: [],
      },
    ]);
  });

  it('holds a drop and a listed source under one method, each stating its evidence', () => {
    const item = book('TEST;7', 'Sources:', ' - Catacombs (VII)');
    const chestLoot = {
      ...drop,
      item: item.id,
      notes: ['Chest Price: 1 coins'],
    };
    const ways = itemWays(
      testCatalog({ items: [item], dropSources: [chestLoot] }),
      item.id,
    );
    expect(ways.map(({ method, evidence }) => [method, evidence])).toEqual([
      ['dungeons', 'drop'],
      ['dungeons', 'listed'],
    ]);
  });

  it('replaces chest drops and the listed source with the rows of the chest loot', () => {
    const item = book('TEST;7', 'Sources:', ' - Catacombs (VII)');
    const row = (chest: 'Wood' | 'Gold', percent: number): ChestLoot => ({
      kind: 'dungeon',
      item: item.id,
      minCount: 1,
      maxCount: 1,
      costs: [],
      weight: 1,
      percent,
      floor: 1,
      masterMode: false,
      chest,
      addedCoins: 0,
      quality: 1,
    });
    const ways = itemWays(
      testCatalog({
        items: [item],
        dropSources: [
          { ...drop, item: item.id, notes: ['Chest Price: 1 coins'] },
          { ...drop, item: item.id },
        ],
        chestLoot: [row('Wood', 1), row('Gold', 5)],
      }),
      item.id,
    );
    expect(
      ways.map((way) =>
        way.evidence === 'chest' ? way.record.chest : way.evidence,
      ),
    ).toEqual(['drop', 'Gold', 'Wood']);
  });

  it("keeps only lines whose level range covers the book's level", () => {
    const names = (id: string, ...block: readonly string[]) =>
      listedOf(book(id, 'Sources:', ...block)).map((way) => way.record.name);
    expect(names('TEST;6', ' - Catacombs (VII)')).toEqual([]);
    expect(names('TEST;6', ' - Catacombs (VI-VII)')).toEqual(['Catacombs']);
    expect(names('TEST;8', ' - Catacombs (VI-VII)')).toEqual([]);
    expect(names('TEST;4', ' - Catacombs (IV)')).toEqual(['Catacombs']);
  });

  it('reads both headings and both line shapes, in the first block only', () => {
    const names = (id: string, ...lore: readonly string[]) =>
      listedOf(book(id, ...lore)).map((way) => way.record.name);
    expect(names('TEST;7', 'Source:', ' - Catacombs (VII)')).toEqual([
      'Catacombs',
    ]);
    expect(names('TEST;3', 'Source:', 'I-V: Catacombs')).toEqual(['Catacombs']);
    expect(names('TEST;6', 'Source:', 'I-V: Catacombs')).toEqual([]);
    // A trailing comma carries the range onto the next line.
    expect(names('TEST;2', 'Source:', 'I-II: Catacombs,', 'Fishing')).toEqual([
      'Fishing',
      'Catacombs',
    ]);
    // A block that closes the lore keeps its last line.
    expect(
      listedOf({
        ...book('TEST;7'),
        lore: [
          'Combinable in Anvil',
          '',
          'Test Book I',
          'Sources:',
          ' - Catacombs (VII)',
        ],
      }).map((way) => way.record.name),
    ).toEqual(['Catacombs']);
    expect(
      names(
        'TEST;7',
        'Sources:',
        ' - Catacombs (VII)',
        '',
        'Source:',
        'VII: Fishing',
      ),
    ).toEqual(['Catacombs']);
  });

  it('makes no way from an upgrade item, or from a name the table lacks', () => {
    const lines = ['Sources:', ' - Catacombs (VII)', ' - Severed Hand (VII)'];
    expect(
      listedOf(book('TEST;7', ...lines)).map((way) => way.record.name),
    ).toEqual(['Catacombs']);
    expect(listedOf(book('TEST;7', 'Sources:', ' - Unheard Of (VII)'))).toEqual(
      [],
    );
  });

  it('drops a line repeating a structured drop, offer or craft, keeping the rest', () => {
    const names = (item: Item, records: Parameters<typeof testCatalog>[0]) =>
      listedOf(item, records).map((way) => way.record.name);
    const id = 'TEST;1';
    const blockOf = (...lines: readonly string[]) =>
      book(id, 'Sources:', ...lines);

    const fromMob = (itemId: string): DropSource => ({
      ...drop,
      item: id,
      mob: { ...drop.mob, id: `${itemId}__0`, itemId },
    });
    const line = ' - Tarantula Broodfather (I)';
    const other = ' - Riftstalker Bloodfiend (I)';
    expect(
      names(blockOf(line, other), {
        dropSources: [fromMob('TARANTULA_BROODFATHER_3_BOSS')],
      }),
    ).toEqual(['Riftstalker Bloodfiend']);
    // Another mob's drop in the same method repeats nothing.
    expect(
      names(blockOf(line), {
        dropSources: [fromMob('SVEN_PACKMASTER_3_BOSS')],
      }),
    ).toEqual(['Tarantula Broodfather']);

    const offerBy = (seller: string): NpcRecipe => ({
      ...npc,
      output: id,
      seller: { id: seller, displayName: seller },
    });
    expect(
      names(blockOf(' - Community Shop (I)', ' - Mollim (I)'), {
        recipes: [offerBy('ELIZABETH_NPC')],
      }),
    ).toEqual(['Mollim']);
    expect(
      names(blockOf(' - Community Shop (I)'), {
        recipes: [offerBy('PEARL_DEALER_NPC')],
      }),
    ).toEqual(['Community Shop']);

    const crafted = { ...craft, output: id };
    expect(
      names(blockOf(' - Crafting Recipe (I)', ' - Gemstone Collection (I)'), {
        recipes: [crafted],
      }),
    ).toEqual([]);
    expect(names(blockOf(' - Ice Collection (I)'), {})).toEqual([
      'Ice Collection',
    ]);
  });

  it("tags a line with its row's gate, or its named NPC's", () => {
    const tagsOf = (line: string) =>
      listedOf(book('TEST;1', 'Sources:', line)).map((way) => way.tags);
    expect(tagsOf(' - Frozen Alex (I)')).toEqual([
      [{ kind: 'when', event: "Jerry's Workshop" }],
    ]);
    expect(tagsOf(' - Spooky Festival (I)')).toEqual([
      [{ kind: 'when', event: 'Spooky Festival' }],
    ]);
    expect(tagsOf(' - Mythological Event (I)')).toEqual([
      [{ kind: 'mayorPerk', perk: 'Mythological Ritual' }],
    ]);
    expect(tagsOf(' - Mollim (I)')).toEqual([[]]);
  });

  it('lists structured ways before listed ones, and answers none without a block', () => {
    const item = book('TEST;1', 'Sources:', ' - Mollim (I)');
    const offer: NpcRecipe = { ...npc, output: item.id };
    const ways = itemWays(
      testCatalog({ items: [item], recipes: [offer] }),
      item.id,
    );
    expect(ways.map((way) => way.record)).toEqual([
      offer,
      { kind: 'listed', name: 'Mollim' },
    ]);
    expect(listedOf(book('TEST;1'))).toEqual([]);
  });

  it('reaches the methods only listed sources fill, in taxonomy order', () => {
    const item = book(
      'TEST;1',
      'Sources:',
      ' - Experiments (I)',
      ' - Kuudra (I)',
      ' - Catacombs (I)',
      " - Jacob's Farming Contest (I)",
    );
    expect(listedOf(item).map((way) => way.method)).toEqual([
      'dungeons',
      'kuudra',
      'experimentationTable',
      'contests',
    ]);
  });

  it('gates a Raffle of the Century line by its event', () => {
    const [way] = listedOf(
      book('TEST;3', 'Sources:', ' - Raffle of the Century (III)'),
    );
    expect(way?.method).toBe('contests');
    expect(way?.tags).toEqual([
      { kind: 'when', event: 'Raffle of the Century' },
    ]);
  });

  it('fills the Buy methods around NPC shops, in taxonomy order', () => {
    const item = book(
      'TEST;1',
      'Sources:',
      ' - Dark Auction (I)',
      ' - Mollim (I)',
      ' - Bazaar (I)',
    );
    const ways = itemWays(testCatalog({ items: [item] }), item.id);
    expect(ways.map((way) => way.method)).toEqual([
      'bazaarAndAuctionHouse',
      'npcShopsAndTrades',
      'darkAuction',
    ]);
  });

  it("keeps a book's Enchantment Table row, which gives no book", () => {
    const item = book('TEST;1', 'Sources:', ' - Enchantment Table (I-V)');
    const ways = itemWays(testCatalog({ items: [item] }), item.id);
    expect(ways).toEqual([
      {
        branch: 'make',
        method: 'enchantmentTable',
        evidence: 'listed',
        plannable: false,
        record: { kind: 'listed', name: 'Enchantment Table' },
        tags: [],
      },
    ]);
    expect(ways.some(givesItem)).toBe(false);
  });

  it('gates a Scorpius line by his Darker Auctions perk', () => {
    const [way] = listedOf(book('TEST;7', 'Sources:', ' - Scorpius (VII)'));
    expect(way?.method).toBe('darkAuction');
    expect(way?.tags).toEqual([{ kind: 'mayorPerk', perk: 'Darker Auctions' }]);
  });
});

describe('WaySchema on listed sources', () => {
  const record = { kind: 'listed', name: 'A source' } as const;
  const obtainListed = (group: string, method: string) => ({
    branch: 'obtain',
    group,
    method,
    evidence: 'listed',
    record,
    tags: [],
  });
  const makeListed = (method: string) => ({
    branch: 'make',
    method,
    evidence: 'listed',
    plannable: true,
    record,
    tags: [],
  });

  it('takes a listed way under each method LISTED_METHODS places, and rejects a method outside its group', () => {
    const placed = [
      ...Object.entries(LISTED_METHODS.obtain).flatMap(([group, methods]) =>
        methods.map((method) => obtainListed(group, method)),
      ),
      ...LISTED_METHODS.make.map(makeListed),
    ];
    expect(placed.filter((way) => !WaySchema.safeParse(way).success)).toEqual(
      [],
    );
    expect(
      WaySchema.safeParse(obtainListed('activities', 'hunting')).success,
    ).toBe(false);
    expect(
      WaySchema.safeParse(obtainListed('activities', 'darkAuction')).success,
    ).toBe(false);
    expect(WaySchema.safeParse(makeListed('forging')).success).toBe(false);
  });
});
