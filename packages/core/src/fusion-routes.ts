// The cheapest way to get each shard, its own way or a fusion, by the shards a route
// consumes. The planner is its only caller.
import type { DeepReadonly } from './catalog.ts';
import type { Fusion } from './fusion.ts';
import type { ShardRecord } from './shard.ts';

/**
 * The shards one output takes, in three tiers: those hunted by a chance method, those paid
 * for (bought, traded or crafted), and those hunted every time. A Special gives 2 per
 * fusion, so any of them can be fractional.
 */
export type ShardCost = {
  readonly chance: number;
  readonly paid: number;
  readonly guaranteed: number;
};

/** A shard's cheapest route: its cost, and the fusion it takes, absent when its own way wins. */
export type ShardRoute = {
  readonly cost: ShardCost;
  readonly fusion?: DeepReadonly<Fusion>;
};

/** Whether `a` costs less than `b`, by the first three rules {@link shardRoutes} ranks routes by. */
function cheaper(a: ShardCost, b: ShardCost): boolean {
  if (a.chance !== b.chance) return a.chance < b.chance;
  if (a.paid !== b.paid) return a.paid < b.paid;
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
 * @param ownCost - What getting one of a shard without fusing costs, or `undefined` when
 * it can only be fused.
 * @returns Each shard's route by id; a shard with no route is absent.
 */
export function shardRoutes(
  shards: DeepReadonly<ShardRecord[]>,
  fusionsInto: (id: string) => DeepReadonly<Fusion[]>,
  ownCost: (shard: DeepReadonly<ShardRecord>) => ShardCost | undefined,
): ReadonlyMap<string, ShardRoute> {
  const own = shards.map((shard) => ownCost(shard) ?? UNREACHABLE);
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
      if (cheaper(best, costs[target] ?? UNREACHABLE)) changed = true;
      costs[target] = best;
      chosen[target] = bestFusion;
    });
  }
  return new Map(
    shards.flatMap(({ id }, index) => {
      const cost = costs[index] ?? UNREACHABLE;
      const fusion = chosen[index];
      if (cost === UNREACHABLE) return [];
      return [[id, fusion ? { cost, fusion } : { cost }] as const];
    }),
  );
}

/** A fusion and what one output of it costs. */
export type PricedFusion = {
  readonly fusion: DeepReadonly<Fusion>;
  readonly cost: ShardCost;
};

/**
 * Prices fusions by their inputs' routes and keeps the cheapest, by the order
 * {@link shardRoutes} chooses by: of a fused shard's fusions, the first kept is its
 * route's.
 *
 * @param fusions - The fusions into one shard, in `fusionsInto`'s order.
 * @param routes - Every shard's route, from {@link shardRoutes}.
 * @param limit - How many to keep.
 * @returns At most `limit` fusions, cheapest first; one taking a shard with no route is
 * left out, so every cost is finite.
 */
export function cheapestFusions(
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
    if (!a || !b) continue;
    const cost = fusionCost(fusion, a, b);
    const at = kept.findIndex((each) => cheaper(cost, each.cost));
    if (at === -1) kept.push({ fusion, cost });
    else kept.splice(at, 0, { fusion, cost });
    if (kept.length > limit) kept.pop();
  }
  return kept;
}
