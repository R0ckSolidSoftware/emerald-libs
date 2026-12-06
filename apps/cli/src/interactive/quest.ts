// A quest: an item's plan as a tree to tick off, from the item down to its materials. Pure:
// the state holds a quest and its ticks, and the view draws them.
import { itemPlan } from '@r0cksolid/emerald-core';
import type {
  FusionOption,
  ItemCatalog,
  ItemPlan,
  PlanStep,
  Purchase,
  Way,
} from '@r0cksolid/emerald-core';

/**
 * One node of the tree. `key` is its path, `root/0/2`, so an item two steps need has a
 * node under each. `count` is how many this branch needs: its part of what its parent's
 * step takes, so the branches of one step add up to the plan's count for it.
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
      /** The plan's runs of the step, made once for every branch it serves. */
      readonly runs: number;
      /** Whether other branches share the step, so this branch needs less than its count. */
      readonly shared: boolean;
      /** This branch's part of the step's coins, unrounded, so its branches add up to them. */
      readonly coins: number;
      /** This branch's part of the step's seconds, unrounded like its coins. */
      readonly seconds: number;
    }
  | {
      readonly kind: 'material';
      readonly ways: readonly Way[];
      /** What buying the whole quest's count of it would take, when it is a collection item. */
      readonly purchase: Purchase | undefined;
      /** A shard's cheapest pairs, as its plan lists them. */
      readonly fusionOptions: readonly FusionOption[] | undefined;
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

/**
 * The most nodes a quest may have. Copying shared items can double a tree at every level,
 * and a chain of a few thousand steps overflows the stack; a real plan stays in the hundreds.
 */
const MAX_NODES = 1000;

/** A node and every node below it, preorder. */
export const subtree = (node: Node): Node[] => [
  node,
  ...node.children.flatMap(subtree),
];

/** The key of a node's parent, or `undefined` for the root. */
export const parentKey = (key: string) =>
  key.includes('/') ? key.slice(0, key.lastIndexOf('/')) : undefined;

/**
 * Splits a whole `total` into whole parts in proportion to `weights`, adding up to it
 * exactly: each part is its quota rounded down, and what that leaves goes one each to the
 * largest remainders, the earliest first.
 */
function apportion(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((all, weight) => all + weight, 0);
  if (sum === 0) {
    return weights.map(() => 0);
  }
  const quotas = weights.map((weight) => (total * weight) / sum);
  const parts = quotas.map(Math.floor);
  const left = total - parts.reduce((all, part) => all + part, 0);
  const byRemainder = quotas
    .map((quota, index) => ({ index, remainder: quota - Math.floor(quota) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  const extra = new Set(byRemainder.slice(0, left).map(({ index }) => index));
  return parts.map((part, index) => part + (extra.has(index) ? 1 : 0));
}

/**
 * How many nodes the tree of a plan's item has, counted without building it, since the
 * tree may be too large to build. The plan lists each step after its inputs, so their
 * sizes are known by then.
 */
function treeSize(plan: ItemPlan, item: string): number {
  const sizes = new Map<string, number>();
  for (const step of plan.steps) {
    sizes.set(
      step.item,
      step.inputs.reduce(
        (size, input) => size + (sizes.get(input.id) ?? 1),
        1 + step.currencies.length,
      ),
    );
  }
  return sizes.get(item) ?? 1;
}

/** A tree node before its count is known. */
type Shape = {
  readonly key: string;
  readonly item: string;
  readonly depth: number;
  readonly currency: boolean;
  /** The step's inputs, then its currencies, in the step's order. */
  readonly children: readonly Shape[];
};

/**
 * Builds the quest for a count of an item from its plan: the item at the root, each
 * step's inputs and currencies below it, and materials as leaves.
 *
 * @remarks
 * The plan pools an item's demand before rounding its runs, so an item two branches need
 * is made once for both. The quest keeps that: each input and currency total of a step is
 * split across the step's nodes in proportion to their counts, in whole items (see
 * {@link apportion}). Every item's counts across the tree then add up to the plan's, and
 * a branch whose part comes to nothing, because another branch's runs cover it, is left
 * out.
 *
 * @throws As {@link itemPlan} does, for an unknown id or a count out of range, and for a
 * tree of more than {@link MAX_NODES} nodes.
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

  const size = treeSize(plan, item);
  if (size > MAX_NODES) {
    throw new RangeError(
      `The quest for ${item} is too large to show: ${size} nodes, over the limit of ${MAX_NODES}.`,
    );
  }

  const shapeOf = (id: string, key: string, depth: number): Shape => {
    const step = steps.get(id);
    const children = step
      ? [
          ...step.inputs.map((input, index) =>
            shapeOf(input.id, `${key}/${index}`, depth + 1),
          ),
          ...step.currencies.map((currency, index) => ({
            key: `${key}/$${index}`,
            item: currency.id,
            depth: depth + 1,
            currency: true,
            children: [],
          })),
        ]
      : [];
    return { key, item: id, depth, currency: false, children };
  };
  const shape = shapeOf(item, 'root', 0);

  // Steps from the item down: the plan lists each step after its inputs, so every step
  // that needs this one has had its counts split before it.
  const counts = new Map([[shape.key, count]]);
  const byItem = new Map<string, Shape[]>();
  for (const node of flatten(shape)) {
    if (node.currency || !steps.has(node.item)) {
      continue;
    }
    const nodes = byItem.get(node.item) ?? [];
    nodes.push(node);
    byItem.set(node.item, nodes);
  }
  for (const step of plan.steps.toReversed()) {
    const nodes = byItem.get(step.item) ?? [];
    const needs = nodes.map((node) => counts.get(node.key) ?? 0);
    [...step.inputs, ...step.currencies].forEach((part, index) =>
      apportion(part.count, needs).forEach((each, at) => {
        const child = nodes[at]?.children[index];
        if (child) {
          counts.set(child.key, each);
        }
      }),
    );
  }

  const grow = (node: Shape): Node => {
    const base = {
      key: node.key,
      item: node.item,
      count: counts.get(node.key) ?? 0,
      depth: node.depth,
    };
    if (node.currency) {
      return { ...base, children: [], kind: 'currency' };
    }
    const step = steps.get(node.item);
    if (!step) {
      const material = materials.get(node.item);
      return {
        ...base,
        children: [],
        kind: 'material',
        ways: material?.ways ?? [],
        purchase: material?.purchase,
        fusionOptions: material?.fusionOptions,
      };
    }
    const share = base.count / step.count;
    return {
      ...base,
      children: node.children
        .filter((child) => (counts.get(child.key) ?? 0) > 0)
        .map(grow),
      kind: 'step',
      step,
      runs: step.runs,
      shared: base.count < step.count,
      coins: step.coins * share,
      seconds: step.durationSeconds * share,
    };
  };
  const root = grow(shape);
  return { item, count, root, nodes: subtree(root) };
}

/** A shape and every shape below it, preorder. */
const flatten = (shape: Shape): Shape[] => [
  shape,
  ...shape.children.flatMap(flatten),
];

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
  for (const each of subtree(node)) {
    if (on) {
      next.add(each.key);
    } else {
      next.delete(each.key);
    }
  }
  if (!on) {
    for (let up = parentKey(node.key); up; up = parentKey(up)) {
      next.delete(up);
    }
  }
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
      if (isDone) {
        continue;
      }
      steps++;
      coins += node.coins;
      seconds += node.seconds;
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
    if (folded.has(node.key)) {
      return;
    }
    const below = node.depth === 0 ? '' : `${guides}${last ? '  ' : '│ '}`;
    node.children.forEach((child, index) =>
      visit(child, below, index === node.children.length - 1),
    );
  };
  visit(quest.root, '', true);
  return rows;
}
