import type { DeepReadonly } from '../../shared/deep-readonly.ts'
import { once } from '../../shared/once.ts'
import { createFusion } from './fusion.ts'
import type { Fusion, FusionOutput, ShardOrigins } from './fusion.ts'
import type { ShardRecord, ShardsData } from './schema.ts'

/**
 * Lookups over the attribute shards and what the Fusion Machine makes of them. Results are
 * shared with every caller; they are read-only types, not frozen objects.
 */
export type Shards = {
  /** Every shard's record, lowest rarity first, then lower number. */
  readonly all: () => DeepReadonly<Array<ShardRecord>>
  /** One shard's record, or `undefined` for an id that is no shard. */
  readonly get: (shardId: string) => DeepReadonly<ShardRecord> | undefined
  /**
   * The shards that fuse into a shard by an ID or a Chameleon fusion, each with one pair that
   * shows it; `undefined` for an id that is no shard. The shard's own `recipe` says what a
   * Special fusion takes, and `fusionsFor` lists every pair.
   */
  readonly originsOf: (shardId: string) => DeepReadonly<ShardOrigins> | undefined
  /**
   * What the Fusion Machine offers for two shards, in its order and the same whichever comes
   * first; empty when it refuses the pair, or when either id is no shard.
   */
  readonly fuse: (aId: string, bId: string) => DeepReadonly<Array<FusionOutput>>
  /**
   * Every pair the Fusion Machine offers a shard for, Specials included, each once; empty for
   * a shard nothing fuses into, and for an id that is no shard. The first call for a shard
   * fuses every pair of shards, and the answers are kept; docs/SHARDS.md says what that costs.
   */
  readonly fusionsFor: (shardId: string) => DeepReadonly<Array<Fusion>>
}

/**
 * Builds the shards' lookups, each index on first use.
 *
 * @param records - The content of `shards.json`, which the importer checked. The lookups trust
 * it, so other records must pass `ShardsDataSchema` and be in the order {@link Shards.all}
 * answers, and no two may share an id, or both their rarity and number. They must be every shard
 * there is, because what a fusion gives depends on which numbers exist.
 */
export function createShards({ shards }: Omit<ShardsData, 'schemaVersion'>): Shards {
  const byId = once(() => new Map(shards.map((shard) => [shard.id, shard])))
  // Ways and plans ask about every item, and only a shard needs the fusion engine.
  const fusion = once(() => createFusion(shards))
  return {
    all: () => shards,
    get: (shardId) => byId().get(shardId),
    originsOf: (shardId) => (byId().has(shardId) ? fusion().originsOf(shardId) : undefined),
    fuse: (aId, bId) => {
      const a = byId().get(aId)
      const b = byId().get(bId)
      return a && b ? fusion().fuse(a, b) : []
    },
    fusionsFor: (shardId) => (byId().has(shardId) ? fusion().fusionsFor(shardId) : []),
  }
}
