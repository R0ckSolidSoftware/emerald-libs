// The cheapest way to get each shard, hunting it or fusing it, by the shards a route
// consumes. The planner is its only caller.
import type { DeepReadonly } from './catalog.ts';
import type { Fusion } from './fusion.ts';
import type { ShardRecord } from './shard.ts';

/**
 * The shards one output takes: those hunted by a chance method, and those got every
 * time. A Special gives 2 per fusion, so either can be fractional.
 */
export type ShardCost = {
  readonly chance: number;
  readonly guaranteed: number;
};

/** A shard's cheapest route: its cost, and the fusion it takes, absent when it is hunted. */
export type ShardRoute = {
  readonly cost: ShardCost;
  readonly fusion?: DeepReadonly<Fusion>;
};

/** Whether `a` costs less than `b`: fewer chance shards always wins, then fewer in all. */
const cheaper = (a: ShardCost, b: ShardCost) =>
  a.chance === b.chance
    ? a.chance + a.guaranteed < b.chance + b.guaranteed
    : a.chance < b.chance;

/** No route: it loses to every cost, and every fusion taking it costs the same. */
const UNREACHABLE: ShardCost = { chance: Infinity, guaranteed: Infinity };

/**
 * Finds every shard's cheapest route.
 *
 * @remarks
 * Hunted shards start at their hunt cost and the rest have no route. Each pass recomputes
 * every shard from all its fusions, taking a fusion only when it costs less than hunting,
 * until a pass changes no cost; costs only fall, so the passes end. While each input's
 * amount is at least the output's count, as in every committed fusion, a fusion costs
 * more per output than either input, so no route makes a shard from itself. Among fusions
 * of equal cost the first in `fusionsInto`'s order wins.
 *
 * @param shards - Every shard record.
 * @param fusionsInto - Every fusion that makes a shard, by its id.
 * @param huntCost - What getting one of a shard without fusing costs, or `undefined` when
 * it can only be fused.
 * @returns Each shard's route by id; a shard with no route is absent.
 */
export function shardRoutes(
  shards: DeepReadonly<ShardRecord[]>,
  fusionsInto: (id: string) => DeepReadonly<Fusion[]>,
  huntCost: (shard: DeepReadonly<ShardRecord>) => ShardCost | undefined,
): ReadonlyMap<string, ShardRoute> {
  const hunts = shards.map((shard) => huntCost(shard) ?? UNREACHABLE);
  // Each shard's cost by its index in `shards`, and each fusion's inputs by theirs, looked
  // up once: a solve prices every fusion each pass, a few hundred thousand times in all.
  const costs = [...hunts];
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
      let best = hunts[target] ?? UNREACHABLE;
      let bestFusion: DeepReadonly<Fusion> | undefined;
      for (const { fusion, first, second } of fusions) {
        const a = costs[first] ?? UNREACHABLE;
        const b = costs[second] ?? UNREACHABLE;
        const [x, y] = fusion.inputs;
        const cost = {
          chance:
            (x.inputAmount * a.chance + y.inputAmount * b.chance) /
            fusion.count,
          guaranteed:
            (x.inputAmount * a.guaranteed + y.inputAmount * b.guaranteed) /
            fusion.count,
        };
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
