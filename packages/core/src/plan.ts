// An item's plan: the steps that make it, inputs first, and the materials they stop at.
// It reads each item's ways from the ways query and does no I/O.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import type { DeepReadonly, ItemCatalog } from './catalog.ts';
import { IdSchema, ImmutableArray, NpcRecipeSchema } from './model.ts';
import type { Fusion } from './fusion.ts';
import { FusionOptionsSchema, shardRouting } from './fusion-routes.ts';
import type { ShardChoice, ShardFusionWay } from './fusion-routes.ts';
import {
  givesItem,
  isGathered,
  isOpen,
  itemWays,
  StepWaySchema,
  WaySchema,
} from './ways.ts';
import type { Way } from './ways.ts';

/**
 * Whether an item is a currency, such as Bits, Brass, Motes or Anita's medals: NEU marks
 * its currency placeholders with the lore line `Used for NEU NPC-Shops`. A shop takes a
 * currency as an item cost, but it is a cost, never planned, which also keeps the
 * exchanges between Anita's medals out of every plan.
 */
export const isCurrency = (catalog: ItemCatalog, id: string): boolean =>
  catalog.item(id)?.lore.includes('Used for NEU NPC-Shops') ?? false;

/** An item and how many of it. */
const ItemCountSchema = Type.Object(
  { id: IdSchema, count: Type.Integer({ minimum: 1 }) },
  { additionalProperties: false },
);

/**
 * One step of a plan: the way chosen for an item, a recipe or Shard fusion way (see
 * {@link StepWaySchema}), how many of the item the plan needs, and the runs that takes,
 * each run yielding `outputCount` of it. `inputs` are its
 * item costs and `currencies` its currency costs; they, `coins` and `durationSeconds`
 * total every run, at the snapshot's base values. The requirement is the recipe's unlock
 * text. `otherWays` are the ways that give the item and the plan did not choose,
 * unexpanded. A shard's `fusionOptions` are its cheapest pairs.
 */
export const PlanStepSchema = Type.Object(
  {
    item: IdSchema,
    way: StepWaySchema,
    count: Type.Integer({ minimum: 1 }),
    runs: Type.Integer({ minimum: 1 }),
    outputCount: Type.Integer({ minimum: 1 }),
    inputs: ImmutableArray(ItemCountSchema),
    currencies: ImmutableArray(ItemCountSchema),
    coins: Type.Number({ minimum: 0 }),
    durationSeconds: Type.Integer({ minimum: 0 }),
    requirement: Type.Optional(Type.String()),
    otherWays: ImmutableArray(WaySchema),
    fusionOptions: FusionOptionsSchema,
  },
  { additionalProperties: false },
);
export type PlanStep = DeepReadonly<Static<typeof PlanStepSchema>>;

/**
 * What buying a collected material instead would take: the NPC offer, its runs for the
 * material's count, and their coins.
 */
export const PurchaseSchema = Type.Object(
  {
    offer: NpcRecipeSchema,
    runs: Type.Integer({ minimum: 1 }),
    coins: Type.Number({ minimum: 0 }),
  },
  { additionalProperties: false },
);
export type Purchase = DeepReadonly<Static<typeof PurchaseSchema>>;

/**
 * An item no step makes: how many of it the plan needs, and every way that gives it. An
 * empty list means the data knows no way. A currency is a material only when it is the item
 * planned. A collected material (see {@link itemPlan}) carries `purchase` when an NPC sells
 * it for coins; the totals leave that price out. A shard's `fusionOptions` are its cheapest pairs.
 */
export const PlanMaterialSchema = Type.Object(
  {
    item: IdSchema,
    count: Type.Integer({ minimum: 1 }),
    ways: ImmutableArray(WaySchema),
    purchase: Type.Optional(PurchaseSchema),
    fusionOptions: FusionOptionsSchema,
  },
  { additionalProperties: false },
);
export type PlanMaterial = DeepReadonly<Static<typeof PlanMaterialSchema>>;

/**
 * What a plan's steps need together: coins, each currency in the order the steps first
 * name it, and station time, at the snapshot's base values. They are requirements, not a
 * shopping list.
 */
export const PlanTotalsSchema = Type.Object(
  {
    coins: Type.Number({ minimum: 0 }),
    currencies: ImmutableArray(ItemCountSchema),
    durationSeconds: Type.Integer({ minimum: 0 }),
  },
  { additionalProperties: false },
);
export type PlanTotals = DeepReadonly<Static<typeof PlanTotalsSchema>>;

/**
 * An item's plan: its steps, inputs first and the item last, each item once, its
 * materials, and their totals.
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

/**
 * A way with one list of costs: a Make station's recipe, or an NPC offer or trade. A
 * Shard fusion way holds many pairs instead, a drop's yield is chance, and a listed source
 * states no costs.
 */
type RecipeWay = Extract<Way, { evidence: 'recipe' }>;

const isRecipeWay = (way: Way): way is RecipeWay => way.evidence === 'recipe';

/**
 * Whether the taxonomy lets a way expand: a Make way on a plannable station, or a Buy
 * way. Other Obtain methods, such as salvaging, never expand, whatever their records hold.
 */
const expands = (way: RecipeWay) =>
  way.branch === 'make' ? way.plannable : way.group === 'buy';

/** A way whose record is an NPC offer. */
type NpcOfferWay = RecipeWay & {
  readonly record: Extract<RecipeWay['record'], { kind: 'npc' }>;
};

/**
 * An NPC offer whose only costs are coins. Use it as a filter step only: in an `if`,
 * TypeScript's false branch would wrongly rule out NPC records, yet an NPC offer that
 * costs items lands there.
 */
const isCoinsOnly = (way: RecipeWay): way is NpcOfferWay =>
  way.record.kind === 'npc' &&
  way.record.costs.every((cost) => cost.kind === 'coins');

/** Whether a way's costs are fixed: no trade cost spans a range. */
const isFixed = ({ record }: RecipeWay) =>
  record.kind !== 'trade' ||
  record.costs.every((cost) => (cost.maxCount ?? cost.count) <= cost.count);

/**
 * Whether a way unpacks its output's packed form: it has a single item cost entry, and
 * that item can be made or bought from the output. Entries are counted, not ids, so a
 * block's recipe of nine one-gem slots packs rather than unpacks.
 */
function unpacks(catalog: ItemCatalog, way: RecipeWay): boolean {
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

/** Throws a RangeError unless a caller's count is a whole number of at least 1. */
function checkCount(count: number): void {
  if (!Number.isSafeInteger(count) || count < 1) {
    throw new RangeError(
      `The count must be a whole number of at least 1, not ${count}.`,
    );
  }
}

/**
 * Returns a count, or throws a RangeError naming what it counts once it leaves the
 * safe-integer range, where a number can no longer hold every digit.
 */
function exact(count: number, what: string): number {
  if (!Number.isSafeInteger(count)) {
    throw new RangeError(
      `The plan needs more ${what} than a count can hold exactly.`,
    );
  }
  return count;
}

/** Adds a count to an id's entry, keeping the order ids first appear in. */
const add = (counts: Map<string, number>, id: string, count: number) =>
  counts.set(id, (counts.get(id) ?? 0) + count);

/** Lists counts as the schema's `{ id, count }` entries, each multiplied by `times`. */
const counted = (counts: ReadonlyMap<string, number>, times = 1) =>
  [...counts].map(([id, count]) => ({ id, count: count * times }));

/** A way's costs for one run: coins, and items and currencies merged by id. */
function runCosts(catalog: ItemCatalog, { record }: RecipeWay) {
  const items = new Map<string, number>();
  const currencies = new Map<string, number>();
  let coins = 0;
  for (const cost of record.costs) {
    if (cost.kind === 'coins') {
      coins += cost.amount;
    } else {
      add(
        isCurrency(catalog, cost.id) ? currencies : items,
        cost.id,
        cost.count,
      );
    }
  }
  return { coins, items, currencies };
}

/** The items a way takes, each once; currencies are costs, not inputs. */
const inputIds = (catalog: ItemCatalog, way: RecipeWay) => [
  ...runCosts(catalog, way).items.keys(),
];

/**
 * What an offer gives and takes per run, so two offers that cost the same count as one,
 * however their records write the costs.
 */
const offerKey = (catalog: ItemCatalog, way: RecipeWay) => {
  const { coins, items, currencies } = runCosts(catalog, way);
  return JSON.stringify([
    way.record.outputCount,
    coins,
    [...items, ...currencies].toSorted(([a], [b]) => a.localeCompare(b)),
  ]);
};

/** How many runs of a recipe or offer make `needed` of its output. */
const runsFor = (
  { outputCount }: { readonly outputCount: number },
  needed: number,
) => Math.ceil(needed / outputCount);

/** The coins-only offer costing least for `needed` of its output, then the first. */
function cheapest<Offer extends RecipeWay>(
  catalog: ItemCatalog,
  offers: readonly [Offer, ...Offer[]],
  needed: number,
): Offer {
  const price = (offer: Offer) =>
    runCosts(catalog, offer).coins * runsFor(offer.record, needed);
  return offers.reduce((best, offer) =>
    price(offer) < price(best) ? offer : best,
  );
}

/** A step's way and what its runs for the item's demand take. */
type StepRuns = Pick<
  PlanStep,
  | 'way'
  | 'runs'
  | 'outputCount'
  | 'inputs'
  | 'currencies'
  | 'coins'
  | 'durationSeconds'
  | 'requirement'
>;

/** The runs of a recipe or offer that make `needed` of its output. */
function recipeRuns(
  catalog: ItemCatalog,
  way: RecipeWay,
  needed: number,
): StepRuns {
  const runs = runsFor(way.record, needed);
  const costs = runCosts(catalog, way);
  const { record } = way;
  return {
    way,
    runs,
    outputCount: record.outputCount,
    inputs: counted(costs.items, runs),
    currencies: counted(costs.currencies, runs),
    coins: costs.coins * runs,
    durationSeconds:
      'durationSeconds' in record ? record.durationSeconds * runs : 0,
    ...(record.unlockText !== undefined && { requirement: record.unlockText }),
  };
}

/**
 * The runs of a fusion that make `needed` of its output. Each slot takes its shard's input
 * amount, so a self-pair takes it twice. Fusing is free and instant.
 */
function fusionRuns(
  way: ShardFusionWay,
  fusion: DeepReadonly<Fusion>,
  needed: number,
): StepRuns {
  const runs = Math.ceil(needed / fusion.count);
  const perRun = new Map<string, number>();
  for (const input of fusion.inputs) {
    add(perRun, input.id, input.inputAmount);
  }
  return {
    way,
    runs,
    outputCount: fusion.count,
    inputs: counted(perRun, runs),
    currencies: [],
    coins: 0,
    durationSeconds: 0,
  };
}

/**
 * What the choice pass fixed for an item: a way, the coins-only offers whose cheapest the
 * demand pass picks once the item's demand is known, a shard's fusion, or nothing, which
 * leaves the item a material.
 */
type Choice =
  | { readonly kind: 'way'; readonly way: RecipeWay }
  | {
      readonly kind: 'coinOffers';
      readonly offers: readonly [RecipeWay, ...RecipeWay[]];
    }
  | Extract<ShardChoice, { kind: 'fusion' }>
  | { readonly kind: 'material' };

/** The runs a choice that gives a step takes for `needed` of its item. */
function stepRuns(
  catalog: ItemCatalog,
  choice: Exclude<Choice, { kind: 'material' }>,
  needed: number,
): StepRuns {
  switch (choice.kind) {
    case 'way':
      return recipeRuns(catalog, choice.way, needed);
    case 'coinOffers':
      return recipeRuns(
        catalog,
        cheapest(catalog, choice.offers, needed),
        needed,
      );
    case 'fusion':
      return fusionRuns(choice.way, choice.fusion, needed);
  }
}

/**
 * Whether an item is a raw material a player collects in bulk: it has a collection, so it
 * is gathered by hand or, for Combat's, killed for, or it has a Gathering way of another
 * kind ({@link isGathered}), such as a mined block or a mushroom broken for Farming XP. A
 * listed source, such as a book's Fishing line, is a chance catch, so it doesn't count.
 */
const isCollected = (catalog: ItemCatalog, item: string) =>
  catalog.collectionOf(item) !== undefined || isGathered(catalog, item);

/**
 * What buying a count of a collected material instead would take: the complete,
 * always-open coins-only NPC offer costing least for the count, then the first, with its
 * runs and coins; `undefined` when the material has no such offer.
 */
function purchaseOf(
  catalog: ItemCatalog,
  ways: readonly Way[],
  count: number,
): Purchase | undefined {
  const [first, ...rest] = ways
    .filter(isRecipeWay)
    .filter(
      (way) =>
        expands(way) &&
        way.record.completeness.status === 'complete' &&
        isOpen(way),
    )
    .filter(isCoinsOnly);
  if (!first) {
    return undefined;
  }
  const { record } = cheapest(catalog, [first, ...rest], count);
  return priceFor({ offer: record }, count);
}

/**
 * What buying `count` of a material takes at a purchase's offer: the runs that make the
 * count and their coins. It prices at that offer even where another would cost less for
 * `count`, so a view can price part of a plan's purchase as the plan does; for a plan's
 * purchase and its own count, it returns that purchase. The plan prices its own
 * purchases with it, from the offer alone, and only offers paid in coins alone.
 *
 * @throws Error for an offer that takes anything besides coins or that the importer could
 * not read whole, and RangeError for a count that is not a whole number of at least 1, or
 * for coins too many to hold.
 */
export function priceFor(
  { offer }: Pick<Purchase, 'offer'>,
  count: number,
): Purchase {
  checkCount(count);
  if (offer.completeness.status !== 'complete') {
    throw new Error(`The offer ${offer.id} lists only some of its costs.`);
  }
  if (offer.costs.some((cost) => cost.kind !== 'coins')) {
    throw new Error(`The offer ${offer.id} takes more than coins.`);
  }
  const runs = runsFor(offer, count);
  const perRun = offer.costs.reduce(
    (coins, cost) => (cost.kind === 'coins' ? coins + cost.amount : coins),
    0,
  );
  const coins = perRun * runs;
  if (!Number.isFinite(coins)) {
    throw new RangeError(
      `Buying ${count} at ${offer.id} costs too many coins.`,
    );
  }
  return { offer, runs, coins };
}

/** An item's ways, as the ways query lists them. */
type WaysOf = (item: string) => readonly Way[];

/** Whether each item a way takes has a way passing `test`. */
const sourced = (
  catalog: ItemCatalog,
  waysOf: WaysOf,
  way: RecipeWay,
  test: (input: Way) => boolean,
) => inputIds(catalog, way).every((input) => waysOf(input).some(test));

/**
 * Whether a way is always open, looking one level down: no gate on the way itself, and
 * each item it takes has an always-open way. An input with no known way fails it.
 */
const openThrough = (catalog: ItemCatalog, waysOf: WaysOf, way: RecipeWay) =>
  isOpen(way) && sourced(catalog, waysOf, way, isOpen);

/**
 * Picks an item's way by the rules every item follows (see {@link itemPlan}). A way taking
 * an item on `path`, the items still being broken down, would close a loop, so it is
 * never eligible. Shard fusion is not among these rules.
 */
function ruleChoice(
  catalog: ItemCatalog,
  waysOf: WaysOf,
  item: string,
  path: ReadonlySet<string>,
): Choice {
  if (isCurrency(catalog, item) || isCollected(catalog, item)) {
    return { kind: 'material' };
  }
  const eligible = waysOf(item)
    .filter(isRecipeWay)
    .filter(
      (way) =>
        expands(way) &&
        way.record.completeness.status === 'complete' &&
        isFixed(way) &&
        !unpacks(catalog, way) &&
        !inputIds(catalog, way).some((input) => path.has(input)),
    );
  const recipes = eligible.filter((way) => way.branch === 'make');
  const openRecipe = recipes.find((way) => openThrough(catalog, waysOf, way));
  // A gated offer is taken only when nothing always open replaces it. A recipe carries
  // no gate of its own, so it answers by its inputs, as openRecipe. A Make way with no
  // recipe, Shard fusion or a listed source, has no one list of inputs, so it answers as
  // it stands.
  const alwaysOpen =
    openRecipe !== undefined ||
    waysOf(item).some(
      (way) => (way.branch === 'obtain' || !isRecipeWay(way)) && isOpen(way),
    );
  const offers = eligible.filter(
    (way) => way.branch === 'obtain' && (isOpen(way) || !alwaysOpen),
  );
  const [coinOffer, ...otherOffers] = offers.filter(isCoinsOnly);
  if (coinOffer) {
    return { kind: 'coinOffers', offers: [coinOffer, ...otherOffers] };
  }
  const recipe =
    openRecipe ??
    recipes.find((way) => sourced(catalog, waysOf, way, () => true)) ??
    recipes[0];
  if (recipe) {
    return { kind: 'way', way: recipe };
  }
  const [offer] = offers;
  return offer &&
    new Set(offers.map((each) => offerKey(catalog, each))).size === 1
    ? { kind: 'way', way: offer }
    : { kind: 'material' };
}

/**
 * Whether the rules pay for a shard, judged on its own with nothing on the path: they give
 * it a step and its way passes {@link openThrough}, the test an always-open recipe passes,
 * so a coupon nobody can get pays for nothing. `itemPlan` hands it to `shardRouting`,
 * which prices the shard as paid by it. Exported, not public, for the committed-snapshot
 * test, since a plan does not show a shard's own cost.
 */
export function rulesPayFor(
  catalog: ItemCatalog,
  waysOf: WaysOf,
  shard: string,
): boolean {
  const choice = ruleChoice(catalog, waysOf, shard, new Set());
  // Coin offers are all open or all gated: one open offer keeps the gated ones out.
  const ways =
    choice.kind === 'way'
      ? [choice.way]
      : choice.kind === 'coinOffers'
        ? choice.offers
        : [];
  return (
    ways.length > 0 && ways.every((way) => openThrough(catalog, waysOf, way))
  );
}

/** Lists an item's ways that give it, once each, however often it is asked. */
function memoWays(catalog: ItemCatalog): WaysOf {
  const ways = new Map<string, readonly Way[]>();
  return (item) => {
    const known = ways.get(item);
    if (known) {
      return known;
    }
    const answer = itemWays(catalog, item).filter(givesItem);
    ways.set(item, answer);
    return answer;
  };
}

/**
 * Plans how to get a count of an item, down to the materials no step makes.
 *
 * @remarks
 * A way expands only when it is a Make way on a plannable station or a Buy way, its
 * recipe is complete, and its costs are fixed, which a trade cost with a range is not.
 * Two rules keep loops out: a way that unpacks is never chosen, or `DIAMOND` would plan
 * as unpacking `DIAMOND_BLOCK`, and neither is a way that takes an item the plan is still
 * breaking down, a safety net for loops the first rule misses.
 *
 * A collected item, one with a collection (`collectionOf`) or a Gathering way of another
 * kind ({@link isGathered}), is always a material, even when an NPC sells it or a recipe
 * makes it, since a player collects it, by hand or, for Combat's, from mobs, rather than
 * buy it in bulk. It is priced as a purchase when an NPC sells it. Without market prices
 * the plan cannot compare a craft with a purchase, so any other item gets one way, by
 * the first of these rules that gives one, and is otherwise a material:
 * 1. A coins-only NPC offer, even where a craft's inputs cost less: the cheapest for the
 *    item's whole demand, then the first in snapshot order, which sorts by seller id.
 * 2. A Make recipe: the first in ways order (station, then snapshot order) whose item
 *    inputs each have an ungated way, else whose inputs all have a known way, else the
 *    first. Currencies are not item inputs, so they never disqualify a recipe. The
 *    known-way rule keeps a recipe taking something nothing produces, such as a repair,
 *    from beating one the plan can follow.
 * 3. An offer with item or currency costs, when it is the item's only one; offers with
 *    identical costs count as one. When the offers differ, the first could cost far more
 *    than another, so the item is a material listing them.
 *
 * An attribute shard takes its cheapest route instead (see {@link shardRouting}). A fusion
 * route gives a Shard fusion step, taking each input's amount per run, its runs the
 * demand over the output's count, rounded up, unless an input is a shard the plan is
 * still breaking down. Otherwise a shard hunted every time is a material even when the
 * rules would buy or craft it, and any other shard takes the rules' choice.
 *
 * Every shard in the plan lists up to three of its cheapest pairs as `fusionOptions`,
 * priced the same way, the one a Shard fusion step takes marked `planned`.
 *
 * Gated offers, open only during an event or under a mayor perk, count only when nothing
 * always open replaces them: the item has no ungated Obtain way, no Make way without a
 * recipe, such as Shard fusion or a listed craft, and no Make recipe whose
 * inputs each have an ungated way. That check looks one level down, so an input with an
 * ungated way can still lead to a gated step further down.
 *
 * The Enchantment Table puts an enchantment on gear and gives no book, so no step,
 * material or `otherWays` holds its row (see {@link givesItem}).
 *
 * A listed source has no costs, so it never expands, and a book whose only ways are
 * listed sources is a material listing them. It is still a known way, and an ungated one
 * unless it carries a gate, so an ungated one stops a gated offer being taken.
 *
 * An item's demand from every step that needs it, at any depth, is merged before its runs
 * are rounded up, so an item reached twice is rounded once: rounding each branch apart
 * would make too many runs whenever a recipe yields more than one. Currencies are
 * totalled, never planned.
 *
 * @param catalog - The item catalog.
 * @param id - The item's id.
 * @param count - How many of the item to plan for.
 * @returns The plan. An item with nothing to expand, a currency included, plans as no
 * steps, with itself as the only material.
 * @throws Error naming an id with no item, and RangeError for a count that is not a
 * whole number of at least 1, for a plan whose counts or station time leave the
 * safe-integer range, or for a material's purchase that costs too many coins to hold.
 */
export function itemPlan(
  catalog: ItemCatalog,
  id: string,
  count = 1,
): ItemPlan {
  if (catalog.item(id) === undefined) {
    throw new Error(`No item has the id ${id}.`);
  }
  checkCount(count);
  const waysOf = memoWays(catalog);
  const shards = shardRouting(catalog, waysOf, (shard) =>
    rulesPayFor(catalog, waysOf, shard),
  );

  // The choice pass: a depth-first walk that fixes each item's way the first time it is
  // reached. A way taking an item still on the walk's path would close a loop, so it is
  // never eligible. Finishing order puts every item after its inputs. A shard's route
  // decides its step, or leaves it to the rules.
  const path = new Set<string>();
  const choose = (item: string): Choice => {
    const shard = shards.choice(item, path);
    return shard.kind === 'rules'
      ? ruleChoice(catalog, waysOf, item, path)
      : shard;
  };
  const visited = new Set<string>();
  const order: { item: string; choice: Choice }[] = [];
  const visit = (item: string) => {
    if (visited.has(item)) {
      return;
    }
    visited.add(item);
    path.add(item);
    const choice = choose(item);
    if (choice.kind === 'way') {
      for (const input of inputIds(catalog, choice.way)) {
        visit(input);
      }
    }
    if (choice.kind === 'fusion') {
      for (const input of choice.fusion.inputs) {
        visit(input.id);
      }
    }
    path.delete(item);
    order.push({ item, choice });
  };
  visit(id);

  // The demand pass, item last to inputs first: every item that needs an input comes
  // before it, so an item's demand is whole when its runs are set. Every input a step
  // takes is visited here, so checking each demand checks every input count.
  const demand = new Map([[id, count]]);
  const steps: PlanStep[] = [];
  const materials: PlanMaterial[] = [];
  for (const { item, choice } of order.toReversed()) {
    const needed = exact(demand.get(item) ?? 0, item);
    const options = shards.options(
      item,
      choice.kind === 'fusion' ? choice.fusion : undefined,
    );
    if (choice.kind === 'material') {
      const ways = waysOf(item);
      const purchase = isCollected(catalog, item)
        ? purchaseOf(catalog, ways, needed)
        : undefined;
      materials.unshift({
        item,
        count: needed,
        ways,
        ...(purchase && { purchase }),
        ...(options && { fusionOptions: options }),
      });
      continue;
    }
    const { way, ...made } = stepRuns(catalog, choice, needed);
    for (const input of made.inputs) {
      add(demand, input.id, input.count);
    }
    steps.unshift({
      item,
      way,
      count: needed,
      ...made,
      otherWays: waysOf(item).filter((other) => other !== way),
      ...(options && { fusionOptions: options }),
    });
  }

  const currencies = new Map<string, number>();
  for (const step of steps) {
    for (const cost of step.currencies) {
      add(currencies, cost.id, cost.count);
    }
  }
  for (const [currency, total] of currencies) {
    exact(total, currency);
  }
  return {
    steps,
    materials,
    totals: {
      coins: steps.reduce((total, step) => total + step.coins, 0),
      currencies: counted(currencies),
      durationSeconds: exact(
        steps.reduce((total, step) => total + step.durationSeconds, 0),
        'station time',
      ),
    },
  };
}
