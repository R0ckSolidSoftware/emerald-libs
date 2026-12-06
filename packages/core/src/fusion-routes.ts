// The cheapest way to get each shard, its own way or a fusion, by the shards a route
// consumes, and the step and pairs a plan gives a shard from it. The planner is its only
// caller.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import type { DeepReadonly, ItemCatalog } from './catalog.ts';
import type { Fusion } from './fusion.ts';
import type { ShardRecord } from './shard.ts';
import { isOpen, ShardInputSchema } from './ways.ts';
import type { Way } from './ways.ts';

/**
 * The shards one output takes, in three tiers: those hunted by a chance method, those paid
 * for (bought, traded or crafted), and those hunted every time. A Special gives 2 per
 * fusion, so any of them can be fractional.
 */
export const ShardCostSchema = Type.Object(
  {
    chance: Type.Number({ minimum: 0 }),
    paid: Type.Number({ minimum: 0 }),
    guaranteed: Type.Number({ minimum: 0 }),
  },
  { additionalProperties: false },
);
export type ShardCost = DeepReadonly<Static<typeof ShardCostSchema>>;

/**
 * A pair that fuses into a shard: the two input shards in record order, each with the
 * amount a run takes, how many of the shard one run gives, and what one output costs.
 * `planned` is true only on the pair a Shard fusion step takes, so a material's options,
 * and those of a step that does not fuse, are all unplanned.
 */
export const FusionOptionSchema = Type.Object(
  {
    inputs: Type.Tuple([ShardInputSchema, ShardInputSchema]),
    outputCount: Type.Integer({ minimum: 1 }),
    cost: ShardCostSchema,
    planned: Type.Boolean(),
  },
  { additionalProperties: false },
);
export type FusionOption = DeepReadonly<Static<typeof FusionOptionSchema>>;

/**
 * How many of a shard's cheapest pairs a plan lists. Three keeps plans small, since a
 * shard can have thousands of pairs.
 */
const FUSION_OPTIONS = 3;

/**
 * Up to three of a shard's cheapest pairs, cheapest first; absent when no pair has both
 * inputs routed. A player who already holds other shards can pick another over the
 * plan's own route.
 */
export const FusionOptionsSchema = Type.Optional(
  Type.Immutable(
    Type.Array(FusionOptionSchema, { minItems: 1, maxItems: FUSION_OPTIONS }),
  ),
);

/**
 * A shard's best way without fusing, by the tier one of it costs: hunted every time, paid
 * for, or hunted by chance.
 */
type OwnWay = 'guaranteed' | 'paid' | 'chance';

/** What one shard got by each own way costs. */
const OWN_COST: Readonly<Record<OwnWay, ShardCost>> = {
  guaranteed: { chance: 0, paid: 0, guaranteed: 1 },
  paid: { chance: 0, paid: 1, guaranteed: 0 },
  chance: { chance: 1, paid: 0, guaranteed: 0 },
};

/**
 * A shard's cheapest route: its cost, its best own way, absent when it can only be fused,
 * and the fusion it takes, absent when its own way wins.
 */
type ShardRoute = {
  readonly cost: ShardCost;
  readonly own?: OwnWay;
  readonly fusion?: DeepReadonly<Fusion>;
};

/** Whether `a` costs less than `b`, by the first three rules {@link shardRoutes} ranks routes by. */
function cheaper(a: ShardCost, b: ShardCost): boolean {
  if (a.chance !== b.chance) {
    return a.chance < b.chance;
  }
  if (a.paid !== b.paid) {
    return a.paid < b.paid;
  }
  return a.guaranteed < b.guaranteed;
}

/** No route: it loses to every cost, and every fusion taking it costs the same. */
const UNREACHABLE: ShardCost = {
  chance: Infinity,
  paid: Infinity,
  guaranteed: Infinity,
};

/** What one output of a fusion costs, from what one of each input costs. */
const fusionCost = (
  { inputs: [x, y], count }: DeepReadonly<Fusion>,
  a: ShardCost,
  b: ShardCost,
): ShardCost => ({
  chance: (x.inputAmount * a.chance + y.inputAmount * b.chance) / count,
  paid: (x.inputAmount * a.paid + y.inputAmount * b.paid) / count,
  guaranteed:
    (x.inputAmount * a.guaranteed + y.inputAmount * b.guaranteed) / count,
});

/**
 * Finds every shard's cheapest route.
 *
 * @remarks
 * A route's cost is the shards one output consumes, and routes are ranked by it:
 * 1. Fewer chance shards always wins, so 20 trapped shards beat one charmed shard.
 * 2. Then fewer paid shards wins, so a fusion of shards hunted every time beats buying,
 *    whatever it costs in coins, while buying beats Charm.
 * 3. Then fewer shards in all wins.
 * 4. Then the earlier fusion in `fusionsInto`'s order, which is record order, wins.
 *
 * A shard takes a fusion only when it costs less than its own way, so a shard hunted
 * every time is never fused: every fusion costs at least two shards per output.
 *
 * Shards with a way of their own start at its cost and the rest have no route. Each pass
 * recomputes every shard from all its fusions until a pass changes no cost. Every cost is
 * positive, and while each input's amount is at least the output's count, as in every
 * committed fusion, a fusion costs strictly more per output than either input, compared
 * tier by tier. So no route takes the shard it makes, every route is a tree, and a pass
 * settles one more level of every tree, so the passes end.
 *
 * @param shards - Every shard record.
 * @param fusionsInto - Every fusion that makes a shard, by its id.
 * @param ownWay - A shard's best way without fusing, or `undefined` when it can only be
 * fused.
 * @returns Each shard's route by id; a shard with no route is absent.
 */
function shardRoutes(
  shards: DeepReadonly<ShardRecord[]>,
  fusionsInto: (id: string) => DeepReadonly<Fusion[]>,
  ownWay: (shard: DeepReadonly<ShardRecord>) => OwnWay | undefined,
): ReadonlyMap<string, ShardRoute> {
  const ownWays = shards.map(ownWay);
  const own = ownWays.map((way) => (way ? OWN_COST[way] : UNREACHABLE));
  // Each shard's cost by its index in `shards`, and each fusion's inputs by theirs, looked
  // up once: a solve prices every fusion each pass, a few hundred thousand times in all.
  const costs = [...own];
  const chosen: (DeepReadonly<Fusion> | undefined)[] = shards.map(
    () => undefined,
  );
  const indexOf = new Map(shards.map(({ id }, index) => [id, index]));
  const options = shards.map(({ id }) =>
    fusionsInto(id).map((fusion) => ({
      fusion,
      first: indexOf.get(fusion.inputs[0].id) ?? -1,
      second: indexOf.get(fusion.inputs[1].id) ?? -1,
    })),
  );
  let changed = true;
  while (changed) {
    changed = false;
    options.forEach((fusions, target) => {
      let best = own[target] ?? UNREACHABLE;
      let bestFusion: DeepReadonly<Fusion> | undefined;
      for (const { fusion, first, second } of fusions) {
        const a = costs[first] ?? UNREACHABLE;
        const b = costs[second] ?? UNREACHABLE;
        const cost = fusionCost(fusion, a, b);
        if (cheaper(cost, best)) {
          best = cost;
          bestFusion = fusion;
        }
      }
      if (cheaper(best, costs[target] ?? UNREACHABLE)) {
        changed = true;
      }
      costs[target] = best;
      chosen[target] = bestFusion;
    });
  }
  return new Map(
    shards.flatMap(({ id }, index) => {
      const cost = costs[index] ?? UNREACHABLE;
      const way = ownWays[index];
      const fusion = chosen[index];
      if (cost === UNREACHABLE) {
        return [];
      }
      const route: ShardRoute = {
        cost,
        ...(way && { own: way }),
        ...(fusion && { fusion }),
      };
      return [[id, route] as const];
    }),
  );
}

/** A fusion and what one output of it costs. */
type PricedFusion = {
  readonly fusion: DeepReadonly<Fusion>;
  readonly cost: ShardCost;
};

/**
 * Prices fusions by their inputs' routes and keeps the cheapest, by the order
 * {@link shardRoutes} chooses by, so a fused shard's route's fusion is always kept.
 *
 * @param fusions - The fusions into one shard, in `fusionsInto`'s order.
 * @param routes - Every shard's route, from {@link shardRoutes}.
 * @param limit - How many to keep.
 * @returns At most `limit` fusions, cheapest first; one taking a shard with no route is
 * left out, so every cost is finite.
 */
function cheapestFusions(
  fusions: DeepReadonly<Fusion[]>,
  routes: ReadonlyMap<string, ShardRoute>,
  limit: number,
): PricedFusion[] {
  // One pass keeping the cheapest so far: sorting a shard's thousands of pairs for every
  // shard in every plan cost the committed quests tens of milliseconds. A fusion goes
  // before the first kept one it costs less than, so ties keep their order.
  const kept: PricedFusion[] = [];
  for (const fusion of fusions) {
    const a = routes.get(fusion.inputs[0].id)?.cost;
    const b = routes.get(fusion.inputs[1].id)?.cost;
    if (!a || !b) {
      continue;
    }
    const cost = fusionCost(fusion, a, b);
    const at = kept.findIndex((each) => cheaper(cost, each.cost));
    if (at === -1) {
      kept.push({ fusion, cost });
    } else {
      kept.splice(at, 0, { fusion, cost });
    }
    if (kept.length > limit) {
      kept.pop();
    }
  }
  return kept;
}

/** Whether two fusions are the same pair, by value: their kind, inputs in order and count. */
const sameFusion = (a: DeepReadonly<Fusion>, b: DeepReadonly<Fusion>) =>
  a.kind === b.kind &&
  a.count === b.count &&
  a.inputs[0].id === b.inputs[0].id &&
  a.inputs[1].id === b.inputs[1].id;

/** A priced fusion as a plan lists it, planned when it is the `taken` one. */
const optionOf = (
  { fusion, cost }: PricedFusion,
  taken: DeepReadonly<Fusion> | undefined,
): FusionOption => {
  const [x, y] = fusion.inputs;
  return {
    inputs: [
      { id: x.id, amount: x.inputAmount },
      { id: y.id, amount: y.inputAmount },
    ],
    outputCount: fusion.count,
    cost,
    planned: taken !== undefined && sameFusion(fusion, taken),
  };
};

/** An item's ways, as the ways query lists them. */
type WaysOf = (item: string) => readonly Way[];

/** A shard's Shard fusion way. */
export type ShardFusionWay = Extract<Way, { method: 'shardFusion' }>;

/** A shard's always-open Obtain ways. */
const openObtainWays = (waysOf: WaysOf, id: string) =>
  waysOf(id).filter((way) => way.branch === 'obtain' && isOpen(way));

/** Whether a shard is hunted every time: an always-open catch with a tool, or a trap. */
const isHuntedEveryTime = (waysOf: WaysOf, id: string) =>
  openObtainWays(waysOf, id).some(
    (way) =>
      way.evidence === 'hunt' &&
      (way.record.hunt.kind === 'catch' || way.record.hunt.kind === 'trap'),
  );

/**
 * A shard's best way without fusing: guaranteed when it is hunted every time. Otherwise a
 * shard `rulesPay` says the planner's rules pay for, bought, traded or crafted, is paid
 * for. Otherwise Charm, Salts and every other always-open Obtain way are chance.
 * `undefined` when it has none of these.
 */
function ownWayOf(
  waysOf: WaysOf,
  rulesPay: (id: string) => boolean,
  id: string,
): OwnWay | undefined {
  if (isHuntedEveryTime(waysOf, id)) {
    return 'guaranteed';
  }
  if (rulesPay(id)) {
    return 'paid';
  }
  return openObtainWays(waysOf, id).length > 0 ? 'chance' : undefined;
}

// A catalog never changes, so its shards' routes are solved once, on its first plan that
// needs a shard, and every later plan, quest or `emerald plan` reuses them; each solve
// walks every pair. The cache is keyed by the catalog object, so a copy solves again.
const routesByCatalog = new WeakMap<
  ItemCatalog,
  ReadonlyMap<string, ShardRoute>
>();

/**
 * What a shard's route makes of its step: the fusion it takes, a material when it is
 * hunted every time, or else the planner's rules' choice, as for every item that is not
 * a shard.
 */
export type ShardChoice =
  | {
      readonly kind: 'fusion';
      readonly way: ShardFusionWay;
      readonly fusion: DeepReadonly<Fusion>;
    }
  | { readonly kind: 'material' }
  | { readonly kind: 'rules' };

/** What one plan asks of shard routing; see {@link shardRouting}. */
export type ShardRouting = {
  /**
   * An item's step as its route decides it. A fusion taking a shard on `path`, the items
   * still being broken down, would close a loop, so it is never taken; the shard then
   * falls back as though its own way had won.
   */
  readonly choice: (item: string, path: ReadonlySet<string>) => ShardChoice;
  /**
   * A shard's cheapest pairs by their routes, cheapest first, with the one that is
   * `taken`, the fusion its step takes, planned; `undefined` for an item that is not a
   * shard, or a shard with no pair whose inputs both have a route.
   */
  readonly options: (
    item: string,
    taken: DeepReadonly<Fusion> | undefined,
  ) => FusionOption[] | undefined;
};

/**
 * Routes a plan's shards by their cheapest routes (see {@link shardRoutes}). The planner
 * creates one per plan, passing its rule judgement in, and asks it for each shard's
 * choice and options.
 *
 * @param catalog - The item catalog. Its routes are solved on the first question about a
 * shard and kept for every later plan on the same catalog.
 * @param waysOf - An item's ways, as the ways query lists them.
 * @param rulesPay - Whether the planner's rules pay for a shard, judged on its own with
 * nothing on the path (`rulesPayFor` in `plan.ts` states when). Like `waysOf`, it must
 * answer from the catalog alone, since only the first plan's answers are kept.
 * @returns The plan's questions about shards.
 */
export function shardRouting(
  catalog: ItemCatalog,
  waysOf: WaysOf,
  rulesPay: (id: string) => boolean,
): ShardRouting {
  const routes = (): ReadonlyMap<string, ShardRoute> => {
    const known = routesByCatalog.get(catalog);
    if (known) {
      return known;
    }
    const solved = shardRoutes(catalog.shards, catalog.fusionsInto, (shard) =>
      ownWayOf(waysOf, rulesPay, shard.id),
    );
    routesByCatalog.set(catalog, solved);
    return solved;
  };
  return {
    choice: (item, path) => {
      // Only a shard asks for routes, so a plan without one never solves them.
      if (catalog.shardOf(item) === undefined) {
        return { kind: 'rules' };
      }
      const route = routes().get(item);
      const way = waysOf(item).find(
        (each): each is ShardFusionWay => each.method === 'shardFusion',
      );
      const fusion = route?.fusion;
      if (fusion && way && !fusion.inputs.some(({ id }) => path.has(id))) {
        return { kind: 'fusion', way, fusion };
      }
      // Hunting every time beats paying, so the rules' step is not taken. Any other own
      // way takes the rules' choice, whatever tier it was priced at.
      return route?.own === 'guaranteed'
        ? { kind: 'material' }
        : { kind: 'rules' };
    },
    options: (item, taken) => {
      if (catalog.shardOf(item) === undefined) {
        return undefined;
      }
      const options = cheapestFusions(
        catalog.fusionsInto(item),
        routes(),
        FUSION_OPTIONS,
      ).map((priced) => optionOf(priced, taken));
      return options.length > 0 ? options : undefined;
    },
  };
}
