// A quest: an item's plan as a tree to tick off, from the item down to its materials. Pure:
// the state holds a quest and its ticks, and the view draws them.
import {
  itemPlan,
  type ItemCatalog,
  type PlanStep,
  type Purchase,
  type Way,
} from '@grind/core';

/**
 * One node of the tree. `key` is its path, `root/0/2`, so an item two steps need has a
 * node under each. `count` is how many this branch needs: its parent's input, scaled to
 * the parent's share of its step.
 */
export type Node = {
  readonly key: string;
  readonly item: string;
  readonly count: number;
  readonly depth: number;
  readonly children: readonly Node[];
} & (
  | {
      readonly kind: 'step';
      readonly step: PlanStep;
      /** This branch's part of the step, which may serve several branches. */
      readonly share: number;
    }
  | {
      readonly kind: 'material';
      readonly ways: readonly Way[];
      /** What buying the whole quest's count of it would take, when it is gathered. */
      readonly purchase: Purchase | undefined;
    }
  | { readonly kind: 'currency' }
);

/** A count of an item to get, as a tree from the item down to what it is made of. */
export type Quest = {
  readonly item: string;
  readonly count: number;
  readonly root: Node;
  /** Every node, preorder. */
  readonly nodes: readonly Node[];
};

/** Below this depth a branch is cut; a real plan is a few levels deep. */
const MAX_DEPTH = 40;

/** A node and every node below it, preorder. */
export const subtree = (node: Node): Node[] => [
  node,
  ...node.children.flatMap(subtree),
];

/** The key of a node's parent, or `undefined` for the root. */
export const parentKey = (key: string) =>
  key.includes('/') ? key.slice(0, key.lastIndexOf('/')) : undefined;

/**
 * Builds the quest for a count of an item from its plan: the item at the root, each
 * step's inputs and currencies below it, and materials as leaves.
 *
 * @throws As {@link itemPlan} does, for an unknown id or a count out of range.
 */
export function questOf(
  catalog: ItemCatalog,
  item: string,
  count: number,
): Quest {
  const plan = itemPlan(catalog, item, count);
  const steps = new Map(plan.steps.map((step) => [step.item, step]));
  const materials = new Map(
    plan.materials.map((material) => [material.item, material]),
  );
  const grow = (id: string, need: number, key: string, depth: number): Node => {
    const base = { key, item: id, count: need, depth };
    const step = steps.get(id);
    if (!step) {
      const material = materials.get(id);
      return {
        ...base,
        children: [],
        kind: 'material',
        ways: material?.ways ?? [],
        purchase: material?.purchase,
      };
    }
    const share = need / step.count;
    const scaled = (total: number) => Math.max(1, Math.ceil(total * share));
    const children: Node[] =
      depth < MAX_DEPTH
        ? [
            ...step.inputs.map((input, index) =>
              grow(input.id, scaled(input.count), `${key}/${index}`, depth + 1),
            ),
            ...step.currencies.map((currency, index): Node => ({
              key: `${key}/$${index}`,
              item: currency.id,
              count: scaled(currency.count),
              depth: depth + 1,
              children: [],
              kind: 'currency',
            })),
          ]
        : [];
    return { ...base, children, kind: 'step', step, share };
  };
  const root = grow(item, count, 'root', 0);
  return { item, count, root, nodes: subtree(root) };
}

/**
 * Ticks a node off, or back on: ticking marks its whole subtree done, since its inputs are
 * then in hand; unticking clears it and every node above, which are no longer done.
 *
 * @returns The new set of done keys.
 */
export function toggle(
  done: ReadonlySet<string>,
  node: Node,
): ReadonlySet<string> {
  const next = new Set(done);
  const on = !done.has(node.key);
  for (const each of subtree(node))
    if (on) next.add(each.key);
    else next.delete(each.key);
  if (!on)
    for (let up = parentKey(node.key); up; up = parentKey(up)) next.delete(up);
  return next;
}

/** A material to gather, with how many of it the quest needs and how many are left. */
export type Gather = {
  readonly node: Node;
  readonly total: number;
  readonly left: number;
};

/** What a quest has left: everything summed over the nodes not yet ticked. */
export type Remaining = {
  readonly coins: number;
  readonly seconds: number;
  readonly steps: number;
  /** Each material and currency once, in the order the tree first names it. */
  readonly gather: readonly Gather[];
  readonly ticked: number;
};

/** Sums what is left of a quest with the given nodes done. */
export function remaining(quest: Quest, done: ReadonlySet<string>): Remaining {
  let coins = 0;
  let seconds = 0;
  let steps = 0;
  const gather = new Map<string, Gather>();
  for (const node of quest.nodes) {
    const isDone = done.has(node.key);
    if (node.kind === 'step') {
      if (isDone) continue;
      steps++;
      coins += node.step.coins * node.share;
      seconds += node.step.durationSeconds * node.share;
      continue;
    }
    const entry = gather.get(node.item) ?? { node, total: 0, left: 0 };
    gather.set(node.item, {
      node: entry.node,
      total: entry.total + node.count,
      left: entry.left + (isDone ? 0 : node.count),
    });
  }
  return {
    coins: Math.round(coins),
    seconds: Math.round(seconds),
    steps,
    gather: [...gather.values()],
    ticked: quest.nodes.filter((node) => done.has(node.key)).length,
  };
}

/** A visible tree row: its node, and the `├─ └─ │` guides drawn before it. */
export type Row = { readonly node: Node; readonly guides: string };

/** The tree's rows as drawn, preorder, skipping the subtrees of folded nodes. */
export function visibleRows(
  quest: Quest,
  folded: ReadonlySet<string>,
): readonly Row[] {
  const rows: Row[] = [];
  const visit = (node: Node, guides: string, last: boolean) => {
    rows.push({
      node,
      guides: node.depth === 0 ? '' : `${guides}${last ? '└─' : '├─'}`,
    });
    if (folded.has(node.key)) return;
    const below = node.depth === 0 ? '' : `${guides}${last ? '  ' : '│ '}`;
    node.children.forEach((child, index) =>
      visit(child, below, index === node.children.length - 1),
    );
  };
  visit(quest.root, '', true);
  return rows;
}
