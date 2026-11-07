import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { itemPlan, type Snapshot } from '@r0cksolid/emerald-core';
import {
  COMMITTED_DATA_DIRECTORY,
  loadItemCatalog,
} from '@r0cksolid/emerald-core/loader';
import { expect, it } from 'vitest';
import { questOf, remaining } from './quest.ts';

const catalog = await loadItemCatalog(COMMITTED_DATA_DIRECTORY, null);
const { recipes }: Snapshot = JSON.parse(
  await readFile(join(COMMITTED_DATA_DIRECTORY, 'snapshot.json'), 'utf8'),
);

/** Each material's and currency's count, by id, as the plan totals them and as the quest's tree does. */
function totals(id: string) {
  const plan = itemPlan(catalog, id, 1);
  const sorted = (entries: [string, number][]) =>
    JSON.stringify(entries.toSorted(([a], [b]) => a.localeCompare(b)));
  return {
    plan: sorted(
      [...plan.materials, ...plan.totals.currencies].map((each) => [
        'item' in each ? each.item : each.id,
        each.count,
      ]),
    ),
    quest: sorted(
      remaining(questOf(catalog, id, 1), new Set()).gather.map((each) => [
        each.node.item,
        each.total,
      ]),
    ),
  };
}

// A step two branches share is made once for both, so its inputs are split between the
// branches, not rounded up in each: one log makes the planks both of a Fence Gate's need.
it("asks for every committed item's plan totals exactly", () => {
  expect(totals('FENCE_GATE').quest).toEqual(totals('FENCE_GATE').plan);
  const wrong = [...new Set(recipes.map((recipe) => recipe.output))].filter(
    (id) => {
      const { plan, quest } = totals(id);
      return quest !== plan;
    },
  );
  expect(wrong).toEqual([]);
});
