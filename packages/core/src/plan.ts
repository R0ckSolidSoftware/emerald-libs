// An item's plan: the steps that make it, inputs first, and the materials they stop at.
// It reads each item's ways from the ways query and does no I/O.
import { Type, type Static } from 'typebox';
import type { DeepReadonly, ItemCatalog } from './catalog.ts';
import { IdSchema, ImmutableArray } from './model.ts';
import { itemWays, listWays, WaySchema, type Way } from './ways.ts';

/**
 * Whether an item is a currency, such as Bits, Copper, Motes or Anita's medals: NEU marks
 * its currency placeholders with the lore line `Used for NEU NPC-Shops`. A shop takes a
 * currency as an item cost, but it is a cost, never planned.
 */
const isCurrency = (catalog: ItemCatalog, id: string): boolean =>
  catalog.item(id)?.lore.includes('Used for NEU NPC-Shops') ?? false;

/** An item and how many of it. */
const ItemCountSchema = Type.Object(
  { id: IdSchema, count: Type.Integer({ minimum: 1 }) },
  { additionalProperties: false },
);

/**
 * One step of a plan: the way chosen for an item, how many of the item the plan needs,
 * and the runs that takes, each run yielding the recipe's output count. `inputs`, `coins`
 * and `durationSeconds` are every run's together, at the snapshot's base values. The
 * requirement is the recipe's unlock text. `otherWays` are the item's ways the plan did
 * not choose, unexpanded.
 */
export const PlanStepSchema = Type.Object(
  {
    item: IdSchema,
    way: WaySchema,
    count: Type.Integer({ minimum: 1 }),
    runs: Type.Integer({ minimum: 1 }),
    inputs: ImmutableArray(ItemCountSchema),
    coins: Type.Number({ minimum: 0 }),
    durationSeconds: Type.Integer({ minimum: 0 }),
    requirement: Type.Optional(Type.String()),
    otherWays: ImmutableArray(WaySchema),
  },
  { additionalProperties: false },
);
export type PlanStep = DeepReadonly<Static<typeof PlanStepSchema>>;

/**
 * An item no step makes: how many of it the plan needs, and every way to get it. An empty
 * list means the data knows no way.
 */
export const PlanMaterialSchema = Type.Object(
  {
    item: IdSchema,
    count: Type.Integer({ minimum: 1 }),
    ways: ImmutableArray(WaySchema),
  },
  { additionalProperties: false },
);
export type PlanMaterial = DeepReadonly<Static<typeof PlanMaterialSchema>>;

/**
 * What a plan's steps need together: coins and station time, at the snapshot's base
 * values. They are requirements, not a shopping list.
 */
export const PlanTotalsSchema = Type.Object(
  {
    coins: Type.Number({ minimum: 0 }),
    durationSeconds: Type.Integer({ minimum: 0 }),
  },
  { additionalProperties: false },
);
export type PlanTotals = Static<typeof PlanTotalsSchema>;

/**
 * An item's plan: its steps, inputs first and the item last, its materials, and their
 * totals.
 */
export const ItemPlanSchema = Type.Object(
  {
    steps: ImmutableArray(PlanStepSchema),
    materials: ImmutableArray(PlanMaterialSchema),
    totals: PlanTotalsSchema,
  },
  { additionalProperties: false },
);
export type ItemPlan = DeepReadonly<Static<typeof ItemPlanSchema>>;

/** A way the plan can expand: a Make station's recipe, which has one fixed list of costs. */
type ExpandingWay = Extract<
  Way,
  { branch: 'make'; record: { costs: unknown } }
>;

/**
 * Whether a way is a Make station's recipe. A Shard fusion way holds many pairs, not one
 * list of costs, so it is not.
 */
const isRecipeAtStation = (way: Way): way is ExpandingWay =>
  way.branch === 'make' && 'costs' in way.record;

/** A way's item costs for one run, merged by id, in the order they first appear. */
function itemCosts(way: ExpandingWay): Map<string, number> {
  const costs = new Map<string, number>();
  for (const cost of way.record.costs)
    if (cost.kind === 'item')
      costs.set(cost.id, (costs.get(cost.id) ?? 0) + cost.count);
  return costs;
}

/** The ids a way takes as items, each once. */
const inputIds = (way: ExpandingWay) => [...itemCosts(way).keys()];

/** A way's coin cost for one run. */
const coinsPerRun = (way: ExpandingWay) =>
  way.record.costs.reduce(
    (total, cost) => total + (cost.kind === 'coins' ? cost.amount : 0),
    0,
  );

/**
 * Whether a way unpacks its output's packed form: it has a single item cost entry, and
 * that item can be made or bought from the output. Entries are counted, not ids, so a
 * block's recipe of nine one-gem slots packs rather than unpacks.
 */
function unpacks(catalog: ItemCatalog, way: ExpandingWay): boolean {
  const [only, ...rest] = way.record.costs.flatMap((cost) =>
    cost.kind === 'item' ? [cost.id] : [],
  );
  return (
    only !== undefined &&
    rest.length === 0 &&
    catalog
      .recipesFor(only)
      .some((recipe) =>
        recipe.costs.some(
          (cost) => cost.kind === 'item' && cost.id === way.record.output,
        ),
      )
  );
}

/**
 * Plans how to get a count of an item, down to the materials no step makes.
 *
 * @remarks
 * Only a Make way on a plannable station whose recipe is complete expands, and never one
 * that unpacks or that takes an item the plan is still breaking down. Among an item's
 * eligible recipes, the first in ways order (station, then snapshot order) whose item
 * inputs all have a known way wins, else the first. Each item gets one way and one step,
 * its demand from every step that needs it merged before its runs are rounded up.
 *
 * @param catalog - The item catalog.
 * @param id - The item's id.
 * @param count - How many of the item to plan for.
 * @returns The plan. An item with nothing to expand plans as no steps, with itself as the
 * only material.
 * @throws Error naming an id with no item, and RangeError for a count that is not a
 * whole number of at least 1.
 */
export function itemPlan(
  catalog: ItemCatalog,
  id: string,
  count = 1,
): ItemPlan {
  if (catalog.item(id) === undefined)
    throw new Error(`No item has the id ${id}.`);
  if (!Number.isSafeInteger(count) || count < 1)
    throw new RangeError(
      `The count must be a whole number of at least 1, not ${count}.`,
    );
  const ways = new Map<string, readonly Way[]>();
  const waysOf = (item: string) => {
    const known = ways.get(item);
    if (known) return known;
    const listed = listWays(itemWays(catalog, item));
    ways.set(item, listed);
    return listed;
  };
  /** Whether the data knows a way to get an item: it has one, or it is a currency. */
  const isSourced = (item: string) =>
    waysOf(item).length > 0 || isCurrency(catalog, item);
  // The choice pass: a depth-first walk that fixes each item's way the first time it is
  // reached, skipping any way that takes an item still on the walk's path, which would
  // close a loop. Finishing order puts every item after its inputs.
  const chosen = new Map<string, ExpandingWay | undefined>();
  const path = new Set<string>();
  const order: string[] = [];
  const visit = (item: string) => {
    if (chosen.has(item)) return;
    path.add(item);
    const eligible = waysOf(item)
      .filter(isRecipeAtStation)
      .filter(
        (way) =>
          way.plannable &&
          way.record.completeness.status === 'complete' &&
          !unpacks(catalog, way) &&
          !inputIds(way).some((input) => path.has(input)),
      );
    const way =
      eligible.find((each) => inputIds(each).every(isSourced)) ?? eligible[0];
    chosen.set(item, way);
    for (const input of way ? inputIds(way) : []) visit(input);
    path.delete(item);
    order.push(item);
  };
  visit(id);

  // The demand pass, item last to inputs first: every item that needs an input comes
  // before it, so an item's demand is whole when its runs are set.
  const demand = new Map([[id, count]]);
  const steps: PlanStep[] = [];
  const materials: PlanMaterial[] = [];
  for (const item of order.toReversed()) {
    const needed = demand.get(item) ?? 0;
    const way = chosen.get(item);
    if (way === undefined) {
      materials.unshift({ item, count: needed, ways: waysOf(item) });
      continue;
    }
    const runs = Math.ceil(needed / way.record.outputCount);
    const inputs = [...itemCosts(way)].map(([input, perRun]) => ({
      id: input,
      count: perRun * runs,
    }));
    for (const input of inputs)
      demand.set(input.id, (demand.get(input.id) ?? 0) + input.count);
    const { record } = way;
    steps.unshift({
      item,
      way,
      count: needed,
      runs,
      inputs,
      coins: coinsPerRun(way) * runs,
      durationSeconds:
        'durationSeconds' in record ? record.durationSeconds * runs : 0,
      ...(record.unlockText !== undefined && {
        requirement: record.unlockText,
      }),
      otherWays: waysOf(item).filter((other) => other !== way),
    });
  }
  const sum = (of: (step: PlanStep) => number) =>
    steps.reduce((total, step) => total + of(step), 0);
  return {
    steps,
    materials,
    totals: {
      coins: sum((step) => step.coins),
      durationSeconds: sum((step) => step.durationSeconds),
    },
  };
}
