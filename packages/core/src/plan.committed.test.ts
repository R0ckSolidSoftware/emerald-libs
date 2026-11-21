// The plan's choice rule is checked on small catalogs elsewhere; these check it against
// real data, asserting only the property that matters for each item, so a snapshot
// refresh fails here only when the rule misjudges it. When one fails, find out whether
// the data changed or the rule is wrong before changing the assertion.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { Compile } from 'typebox/compile';
import { describe, expect, it } from 'vitest';
import { loadItemCatalog } from './loader.ts';
import { isCurrency, ItemPlanSchema, itemPlan } from './plan.ts';
import type { Snapshot } from './snapshot.ts';
import { isOpen, ItemWaysSchema, itemWays, type Way } from './ways.ts';

const committed = fileURLToPath(new URL('../data/', import.meta.url));
const catalog = await loadItemCatalog(committed, null);
const { items, recipes }: Pick<Snapshot, 'items' | 'recipes'> = JSON.parse(
  await readFile(`${committed}snapshot.json`, 'utf8'),
);

const plan = (id: string, count = 1) => itemPlan(catalog, id, count);
const stepOf = (id: string, count = 1) =>
  plan(id, count).steps.find((step) => step.item === id);
const materialOf = (id: string) =>
  plan(id).materials.find((material) => material.item === id);

describe('plans on the committed snapshot', () => {
  it("matches every item's ways and plan to their schemas", () => {
    const ways = Compile(ItemWaysSchema);
    const plans = Compile(ItemPlanSchema);
    const invalid = items
      .map((item) => item.id)
      .filter(
        (id) => !ways.Check(itemWays(catalog, id)) || !plans.Check(plan(id)),
      );
    expect(invalid).toEqual([]);
  });

  it('leaves EMERALD a material listing its villager trades', () => {
    const trades = materialOf('EMERALD')?.ways.filter(
      (way) =>
        way.method === 'npcShopsAndTrades' && way.record.kind === 'trade',
    );
    expect(trades?.length).toBeGreaterThan(1);
  });

  it('buys ARROW from different shops for 1 and for 64', () => {
    const sellerOf = (count: number) => {
      const way = stepOf('ARROW', count)?.way;
      return way?.method === 'npcShopsAndTrades' && way.record.kind === 'npc'
        ? way.record.seller.id
        : undefined;
    };
    expect(sellerOf(1)).toBeDefined();
    expect(sellerOf(64)).toBeDefined();
    expect(sellerOf(1)).not.toBe(sellerOf(64));
  });

  it('crafts PIGGY_BANK from a chest and enchanted pork, not by repair', () => {
    expect(stepOf('PIGGY_BANK')?.inputs.map((input) => input.id)).toEqual(
      expect.arrayContaining(['CHEST', 'ENCHANTED_PORK']),
    );
  });

  it("totals ABICASE_BLUE_AQUA's Bits as currency", () => {
    expect(plan('ABICASE_BLUE_AQUA').totals.currencies).toContainEqual({
      id: 'SKYBLOCK_BIT',
      count: expect.any(Number),
    });
  });

  it('leaves JACOBS_TICKET a material listing its three medal offers', () => {
    const medals = ['BRONZE', 'SILVER', 'GOLD'].map(
      (metal) => `SKYBLOCK_${metal}_MEDAL`,
    );
    const offers = materialOf('JACOBS_TICKET')?.ways.flatMap((way) =>
      way.method === 'npcShopsAndTrades' && way.evidence === 'recipe'
        ? way.record.costs.flatMap((cost) =>
            cost.kind === 'item' ? [cost.id] : [],
          )
        : [],
    );
    expect(offers?.toSorted()).toEqual(medals.toSorted());
  });

  it('walks BEE;4 down its Kat chain to BEE;0', () => {
    const bees = plan('BEE;4').steps.filter((step) =>
      step.item.startsWith('BEE;'),
    );
    expect(bees.map((step) => step.item)).toEqual([
      'BEE;0',
      'BEE;1',
      'BEE;2',
      'BEE;3',
      'BEE;4',
    ]);
    expect(bees.slice(1).map((step) => step.way.method)).toEqual(
      Array(4).fill('kat'),
    );
  });

  // Sherry sells only during Jerry's Workshop, and ICE is a Mining collection item, so the
  // craft's input is always open and the craft replaces her.
  it("crafts PACKED_ICE from gathered ICE rather than buy Sherry's gated offer", () => {
    expect(stepOf('PACKED_ICE')?.way.method).toBe('crafting');
    expect(materialOf('ICE')?.ways.map((way) => way.method)).toContain(
      'gathering',
    );
  });

  // Einary sells this book only during Jerry's Workshop, and the Bazaar lists it all year.
  it("leaves LOOTING;4 a material rather than wait for Einary's gated offer", () => {
    expect(plan('LOOTING;4').steps).toEqual([]);
    expect(materialOf('LOOTING;4')?.ways.map((way) => way.method)).toContain(
      'bazaarAndAuctionHouse',
    );
  });

  // Sherry sells this sack only during Jerry's Workshop, and a trade is always open.
  it("trades for LARGE_WINTER_SACK rather than wait for Sherry's gated offer", () => {
    expect(stepOf('LARGE_WINTER_SACK')?.way).toMatchObject({
      record: { kind: 'trade' },
    });
  });

  // Brynmor sells this shard only under Mining Fiesta; fusing it costs no paid shards.
  it('fuses the Packrat Shard rather than buy it from Brynmor', () => {
    expect(stepOf('ATTRIBUTE_SHARD_FIESTA_FORTUNE;1')?.way.method).toBe(
      'shardFusion',
    );
  });

  it("gathers TERMINATOR's Obsidian and Quartz rather than buy them", () => {
    const terminator = plan('TERMINATOR');
    expect(
      terminator.materials
        .filter(({ item }) => item === 'OBSIDIAN' || item === 'QUARTZ')
        .map(({ item }) => item),
    ).toEqual(['OBSIDIAN', 'QUARTZ']);
    expect(terminator.steps.map((step) => step.item)).not.toContain('OBSIDIAN');
  });

  it('fuses a shard that can only be fused down to hunted shards', () => {
    const fused = plan('ATTRIBUTE_SHARD_NATURE_ELEMENTAL;1');
    expect(fused.steps.map((step) => step.way.method)).toEqual(['shardFusion']);
    expect(
      fused.materials.every(({ ways }) =>
        ways.some((way) => way.method === 'hunting'),
      ),
    ).toBe(true);
  });

  // Every shard the planner can't get otherwise fuses down to shards it can hunt.
  it('leaves every shard plan ending in shards with an always-open Obtain way', () => {
    const open = (way: Way) => way.branch === 'obtain' && isOpen(way);
    const stranded = catalog.shards.flatMap((shard) =>
      plan(shard.id)
        .materials.filter(
          ({ item, ways }) =>
            catalog.shardOf(item) !== undefined && !ways.some(open),
        )
        .map(({ item }) => `${shard.id} needs ${item}`),
    );
    expect(stranded).toEqual([]);
  });

  it('plans exactly the fusion each Shard fusion step takes, and nothing elsewhere', () => {
    const wrong = catalog.shards.flatMap((shard) => {
      const { steps, materials } = plan(shard.id);
      return [...steps, ...materials].flatMap((entry) => {
        const planned = (entry.fusionOptions ?? []).filter(
          (option) => option.planned,
        );
        if (!('way' in entry) || entry.way.method !== 'shardFusion')
          return planned.length === 0 ? [] : [`${shard.id}: ${entry.item}`];
        // The planned pair, run `runs` times, takes exactly the step's inputs.
        const [option] = planned;
        const perRun = (id: string) =>
          (option?.inputs ?? [])
            .filter((input) => input.id === id)
            .reduce((total, { amount }) => total + amount, 0);
        const fits =
          planned.length === 1 &&
          option !== undefined &&
          entry.runs === Math.ceil(entry.count / option.outputCount) &&
          option.inputs.every(({ id }) =>
            entry.inputs.some((input) => input.id === id),
          ) &&
          entry.inputs.every(
            ({ id, count }) => count === entry.runs * perRun(id),
          );
        return fits ? [] : [`${shard.id}: ${entry.item}`];
      });
    });
    expect(wrong).toEqual([]);
  });

  // Route costs rise along every fusion only while each input's amount is at least the
  // output's count; with 1 per slot and 2 out, a route could make a shard from itself.
  it('takes at least as many of each fusion input as the fusion gives', () => {
    const cheap = catalog.shards.flatMap((shard) =>
      catalog
        .fusionsInto(shard.id)
        .filter(({ inputs, count }) =>
          inputs.some(({ inputAmount }) => inputAmount < count),
        )
        .map(
          ({ inputs }) =>
            `${inputs.map(({ id }) => id).join(' + ')} → ${shard.id}`,
        ),
    );
    expect(cheap).toEqual([]);
  });

  it('buys the Arthropod Fortune Shard from Sanger rather than fuse it', () => {
    expect(stepOf('ATTRIBUTE_SHARD_ARTHROPOD_FORTUNE;1')?.way).toMatchObject({
      method: 'npcShopsAndTrades',
      record: { seller: { displayName: 'Sanger' } },
    });
  });

  // Every recipe kind is a plannable station or Buy today, so a recipe can expand when it
  // is complete, has fixed costs and does not make a currency. The planner breaks
  // unpacking pairs and self-loops by rule; any other loop is new and needs a look.
  it('has no loops among expanding recipes but unpacking pairs and self-loops', () => {
    const expanding = recipes.flatMap((recipe) => {
      const fixed =
        recipe.kind !== 'trade' ||
        recipe.costs.every(
          (cost) => (cost.maxCount ?? cost.count) <= cost.count,
        );
      if (
        recipe.completeness.status !== 'complete' ||
        !fixed ||
        isCurrency(catalog, recipe.output)
      )
        return [];
      const entries = recipe.costs.flatMap((cost) =>
        cost.kind === 'item' ? [cost.id] : [],
      );
      return [{ output: recipe.output, entries }];
    });
    const edge = (output: string, input: string) => `${output} ${input}`;
    const edges = new Set(
      expanding.flatMap(({ output, entries }) =>
        entries.map((input) => edge(output, input)),
      ),
    );
    // Each recipe adds its inputs, except an unpacking one: a single item cost entry
    // made from the output. Its packing partner stays, as the planner keeps it.
    const inputs = new Map<string, Set<string>>();
    for (const { output, entries } of expanding) {
      const [only, ...rest] = entries;
      if (
        only !== undefined &&
        rest.length === 0 &&
        edges.has(edge(only, output))
      )
        continue;
      const ids = inputs.get(output) ?? new Set();
      inputs.set(output, ids);
      for (const input of entries)
        if (input !== output && !isCurrency(catalog, input)) ids.add(input);
    }
    const done = new Set<string>();
    const onPath: string[] = [];
    const loops: string[][] = [];
    const walk = (item: string) => {
      if (done.has(item)) return;
      const at = onPath.indexOf(item);
      if (at >= 0) {
        loops.push([...onPath.slice(at), item]);
        return;
      }
      onPath.push(item);
      for (const input of inputs.get(item) ?? []) walk(input);
      onPath.pop();
      done.add(item);
    };
    for (const item of inputs.keys()) walk(item);
    expect(loops).toEqual([]);
  });
});
