// A quest: an item's plan as a checklist to tick off, one row per item. Pure: the state
// holds a quest and its ticks, and the view draws them.
import { itemPlan } from '@r0cksolid/emerald-core';
import type {
  FusionOption,
  ItemCatalog,
  PlanStep,
  Purchase,
  Way,
} from '@r0cksolid/emerald-core';

/**
 * One row of the checklist: an item the plan gets, how many of it, and the steps that
 * take it. A row is keyed by its item, since the plan gets each item once.
 */
export type Row = {
  readonly item: string;
  /** How many of it the plan gets, before anything is ticked. */
  readonly count: number;
  /** The items whose steps take it, in the plan's order; none for the quest's item. */
  readonly usedBy: readonly string[];
} & (
  | { readonly kind: 'step'; readonly step: PlanStep }
  | {
      readonly kind: 'material';
      readonly ways: readonly Way[];
      /** What buying the plan's count of it would take, when it is a collection item. */
      readonly purchase: Purchase | undefined;
      /** A shard's cheapest pairs, as its plan lists them. */
      readonly fusionOptions: readonly FusionOption[] | undefined;
    }
  | { readonly kind: 'currency' }
);

/** A count of an item to get, as a checklist of everything its plan gets. */
export type Quest = {
  readonly item: string;
  readonly count: number;
  /**
   * The materials, then the currencies, then the steps in the plan's order, which puts
   * each step after its inputs and the quest's item last.
   */
  readonly rows: readonly Row[];
};

/**
 * Builds the quest for a count of an item from its plan.
 *
 * @throws As {@link itemPlan} does, for an unknown id or a count out of range.
 */
export function questOf(
  catalog: ItemCatalog,
  item: string,
  count: number,
): Quest {
  const plan = itemPlan(catalog, item, count);
  const usedBy = new Map<string, string[]>();
  for (const step of plan.steps) {
    for (const part of [...step.inputs, ...step.currencies]) {
      usedBy.set(part.id, [...(usedBy.get(part.id) ?? []), step.item]);
    }
  }
  const users = (id: string) => usedBy.get(id) ?? [];
  return {
    item,
    count,
    rows: [
      ...plan.materials.map((material): Row => ({
        kind: 'material',
        item: material.item,
        count: material.count,
        usedBy: users(material.item),
        ways: material.ways,
        purchase: material.purchase,
        fusionOptions: material.fusionOptions,
      })),
      ...plan.totals.currencies.map((currency): Row => ({
        kind: 'currency',
        item: currency.id,
        count: currency.count,
        usedBy: users(currency.id),
      })),
      ...plan.steps.map((step): Row => ({
        kind: 'step',
        item: step.item,
        count: step.count,
        usedBy: users(step.item),
        step,
      })),
    ],
  };
}

/** What a quest has left with some rows ticked. */
export type Remaining = {
  /**
   * How many of each row's item are still to get, by item: none once it is ticked, or
   * once every step that takes it is ticked or needs none of it.
   */
  readonly rest: ReadonlyMap<string, number>;
  /** The runs each step still takes, by item. */
  readonly runs: ReadonlyMap<string, number>;
  readonly coins: number;
  readonly seconds: number;
  /** The steps with something left to make. */
  readonly steps: number;
  /** The materials and currencies with something left to get. */
  readonly materials: number;
  /** The rows with nothing left. */
  readonly finished: number;
};

/**
 * What is left of a quest with the given items ticked.
 *
 * @remarks
 * A tick means the player has that row's item in hand, so whatever it is made from is no
 * longer needed for it. Walking the steps from the quest's item down, each step's demand
 * is what the steps that take it still need; its runs are that demand over what one run
 * makes, rounded up, or none once it is ticked; and those runs pass their per-run inputs
 * and currencies down. With nothing ticked this is the plan's own count of every row, so
 * its coins and seconds are the plan's totals.
 *
 * This is {@link itemPlan}'s demand pass again, with the plan's ways held fixed, so a
 * step the planner would buy from a cheaper offer at a smaller demand keeps its plan's
 * offer. It stays here while the quest is its only caller; a second caller should get it
 * from the core instead, for example as a count in hand that `itemPlan` takes.
 */
export function remaining(quest: Quest, done: ReadonlySet<string>): Remaining {
  const need = new Map([[quest.item, quest.count]]);
  const add = (id: string, count: number) =>
    need.set(id, (need.get(id) ?? 0) + count);
  const runs = new Map<string, number>();
  let coins = 0;
  let seconds = 0;
  const steps = quest.rows.flatMap((row) =>
    row.kind === 'step' ? [row.step] : [],
  );
  for (const step of steps.toReversed()) {
    const left = done.has(step.item)
      ? 0
      : Math.ceil((need.get(step.item) ?? 0) / step.outputCount);
    runs.set(step.item, left);
    for (const part of [...step.inputs, ...step.currencies]) {
      add(part.id, (part.count / step.runs) * left);
    }
    coins += (step.coins / step.runs) * left;
    seconds += (step.durationSeconds / step.runs) * left;
  }
  const rest = new Map(
    quest.rows.map((row) => [
      row.item,
      done.has(row.item) ? 0 : (need.get(row.item) ?? 0),
    ]),
  );
  const open = quest.rows.filter((row) => (rest.get(row.item) ?? 0) > 0);
  return {
    rest,
    runs,
    coins: Math.round(coins),
    seconds: Math.round(seconds),
    steps: open.filter((row) => row.kind === 'step').length,
    materials: open.filter((row) => row.kind !== 'step').length,
    finished: quest.rows.length - open.length,
  };
}
