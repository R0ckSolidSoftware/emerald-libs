import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { itemPlan } from '@r0cksolid/emerald-core';
import type { Snapshot } from '@r0cksolid/emerald-core';
import {
  committedDataDirectory,
  loadItemCatalog,
} from '@r0cksolid/emerald-core/loader';
import { expect, it } from 'vitest';
import { questOf, remaining } from './quest.ts';
import type { Node } from './quest.ts';

const catalog = await loadItemCatalog(committedDataDirectory(), null);
const { recipes }: Snapshot = JSON.parse(
  await readFile(join(committedDataDirectory(), 'snapshot.json'), 'utf8'),
);

/** The output of every committed recipe, each once. */
const outputs = [...new Set(recipes.map((recipe) => recipe.output))];

/**
 * Each material's and currency's count, by id, then the coins and seconds, as the plan
 * totals them and as the quest's tree does.
 */
function totals(id: string) {
  const plan = itemPlan(catalog, id, 1);
  const left = remaining(questOf(catalog, id, 1), new Set());
  const sorted = (entries: [string, number][]) =>
    JSON.stringify(entries.toSorted(([a], [b]) => a.localeCompare(b)));
  return {
    plan:
      sorted(
        [...plan.materials, ...plan.totals.currencies].map((each) => [
          'item' in each ? each.item : each.id,
          each.count,
        ]),
      ) +
      ` ${Math.round(plan.totals.coins)} coins ${plan.totals.durationSeconds}s`,
    quest:
      sorted(left.gather.map((each) => [each.node.item, each.total])) +
      ` ${left.coins} coins ${left.seconds}s`,
  };
}

// A step two branches share is made once for both, so its inputs are split between the
// branches, not rounded up in each: one log makes the planks both of a Fence Gate's need.
it("asks for every committed item's plan totals exactly", () => {
  expect(totals('FENCE_GATE').quest).toEqual(totals('FENCE_GATE').plan);
  const wrong = outputs.filter((id) => {
    const { plan, quest } = totals(id);
    return quest !== plan;
  });
  expect(wrong).toEqual([]);
});

// The player makes a shared step's runs once, so every branch shows the plan's runs.
it("gives every step node of a committed item's quest its plan step's runs", () => {
  const wrong = outputs.flatMap((id) => {
    const runs = new Map(
      itemPlan(catalog, id, 1).steps.map((step) => [step.item, step.runs]),
    );
    return questOf(catalog, id, 1)
      .nodes.filter((node) => node.kind === 'step')
      .filter((node) => node.runs !== runs.get(node.item))
      .map((node) => `${id}: ${node.key}`);
  });
  expect(wrong).toEqual([]);
});

// Good Karma can only be fused, from Decent Karma, which can only be fused too.
it('draws a fused shard as fusion steps down to hunted shards', () => {
  const quest = questOf(catalog, 'ATTRIBUTE_SHARD_GOOD_KARMA;1', 1);
  /** A node as its item and how it is got, with a step's inputs below it. */
  const shape = (node: Node): unknown =>
    node.kind === 'step'
      ? {
          [`${node.item} by ${node.step.way.method}`]: node.children.map(shape),
        }
      : `${node.item} hunted: ${node.kind === 'material' && node.ways.some((way) => way.method === 'hunting')}`;
  expect(shape(quest.root)).toEqual({
    'ATTRIBUTE_SHARD_GOOD_KARMA;1 by shardFusion': [
      'ATTRIBUTE_SHARD_UNITY_IS_STRENGTH;1 hunted: true',
      {
        'ATTRIBUTE_SHARD_DECENT_KARMA;1 by shardFusion': [
          'ATTRIBUTE_SHARD_UNITY_IS_STRENGTH;1 hunted: true',
          'ATTRIBUTE_SHARD_BUCKET_LOVER;1 hunted: true',
        ],
      },
    ],
  });
});
