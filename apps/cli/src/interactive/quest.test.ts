import { fileURLToPath } from 'node:url';
import { loadItemCatalog } from '@r0cksolid/emerald-core/loader';
import { describe, expect, it } from 'vitest';
import { catalogOfCrafts } from './fixture.test-helper.ts';
import { questOf, remaining, toggle, visibleRows } from './quest.ts';
import type { Quest } from './quest.ts';

const fixture = fileURLToPath(
  new URL('../../../../packages/core/testing/snapshot/', import.meta.url),
);
const catalog = await loadItemCatalog(fixture, null);

/** The node of a quest for an item, the first in preorder. */
const nodeOf = (quest: Quest, item: string) => {
  const node = quest.nodes.find((each) => each.item === item);
  if (!node) {
    throw new Error(`no node for ${item}`);
  }
  return node;
};

describe('questOf', () => {
  it("grows the plan into a tree, scaling each branch's count to its share", () => {
    const quest = questOf(catalog, 'TIGER;4', 2);

    expect(quest.root).toMatchObject({ item: 'TIGER;4', kind: 'step' });
    expect(quest.root.children.map((child) => child.item)).toEqual([
      'TIGER;3',
      'ENCHANTED_RAW_CHICKEN',
    ]);
    // Down the Kat chain to the pet bought from Oringo, and the chicken it costs.
    expect(nodeOf(quest, 'RAW_CHICKEN')).toMatchObject({
      key: 'root/0/0/0/0/0',
      kind: 'material',
      count: 256,
      depth: 5,
    });
    expect(nodeOf(quest, 'ENCHANTED_RAW_CHICKEN')).toMatchObject({
      kind: 'material',
      count: 2048,
    });
  });

  it('keeps every step of a chain as long as a quest may be', () => {
    // MAX_NODES - 1 steps plus the base material: exactly at the limit.
    const levels = 999;
    const chain = new Map(
      Array.from({ length: levels }, (_, level) => [
        `LEVEL_${level}`,
        [level === levels - 1 ? 'BASE' : `LEVEL_${level + 1}`],
      ]),
    );
    const quest = questOf(catalogOfCrafts(chain), 'LEVEL_0', 1);

    expect(quest.nodes).toHaveLength(levels + 1);
    expect(
      remaining(quest, new Set()).gather.map(({ node }) => node.item),
    ).toEqual(['BASE']);
  });

  // Each level's two items share the next two, so the tree doubles at every level.
  it('refuses a tree too large to show, instead of building it', () => {
    const levels = 20;
    const ladder = new Map(
      Array.from({ length: levels }, (_, level) => {
        const next = [`A_${level + 1}`, `B_${level + 1}`];
        return [
          [`A_${level}`, next],
          [`B_${level}`, next],
        ] as const;
      }).flat(),
    );

    expect(() => questOf(catalogOfCrafts(ladder), 'A_0', 1)).toThrow(
      /too large to show/,
    );
  });
});

describe('toggle', () => {
  const quest = questOf(catalog, 'TIGER;4', 1);

  it('ticks a node and everything below it, and unticking clears the nodes above', () => {
    const pet = nodeOf(quest, 'TIGER;1');
    const ticked = toggle(new Set(), pet);
    expect([...ticked]).toEqual(
      ['TIGER;1', 'TIGER;0', 'RAW_CHICKEN'].map(
        (item) => nodeOf(quest, item).key,
      ),
    );

    const all = toggle(new Set(), quest.root);
    const unticked = toggle(all, nodeOf(quest, 'RAW_CHICKEN'));
    expect(
      ['TIGER;4', 'TIGER;0', 'RAW_CHICKEN', 'ENCHANTED_RAW_CHICKEN'].map(
        (item) => unticked.has(nodeOf(quest, item).key),
      ),
    ).toEqual([false, false, false, true]);
  });
});

describe('remaining', () => {
  const quest = questOf(catalog, 'TIGER;4', 1);

  it('sums the coins, time and steps of unticked steps, and what is left to gather', () => {
    const start = remaining(quest, new Set());
    expect(start).toMatchObject({ steps: 5, coins: 15_000_000, ticked: 0 });
    expect(start.gather.map(({ node, left }) => [node.item, left])).toEqual([
      ['RAW_CHICKEN', 128],
      ['ENCHANTED_RAW_CHICKEN', 1024],
    ]);

    const later = remaining(quest, toggle(new Set(), nodeOf(quest, 'TIGER;1')));
    expect(later).toMatchObject({ steps: 3, coins: 14_975_000, ticked: 3 });
    expect(later.gather[0]).toMatchObject({ total: 128, left: 0 });
  });
});

describe('visibleRows', () => {
  it('draws guides to each child, and hides a folded subtree', () => {
    const quest = questOf(catalog, 'TIGER;4', 1);
    const rows = visibleRows(quest, new Set());
    expect(rows.map(({ guides }) => guides).slice(0, 3)).toEqual([
      '',
      '├─',
      '│ └─',
    ]);
    expect(rows.at(-1)).toMatchObject({
      guides: '└─',
      node: { item: 'ENCHANTED_RAW_CHICKEN' },
    });

    const folded = visibleRows(quest, new Set([nodeOf(quest, 'TIGER;3').key]));
    expect(folded.map(({ node }) => node.item)).toEqual([
      'TIGER;4',
      'TIGER;3',
      'ENCHANTED_RAW_CHICKEN',
    ]);
  });
});
