import type { DeepReadonly } from '../../shared/deep-readonly.ts'
import { groupBy } from '../../shared/group-by.ts'
import { once, onceEach } from '../../shared/once.ts'
import type { DropSource, MobsData, MobVariantRecord, StoredDropSource } from './schema.ts'

/** One of a mob's variants, such as `Zealot (Special)`: what its record says, and its drops. */
export type MobVariant = Omit<MobVariantRecord, 'itemId' | 'islandId'> & {
  /** In the data's order; empty for a variant NEU gives no drops. */
  drops: ReadonlyArray<StoredDropSource>
}

/** A mob, which is met in one variant or several. */
export type Mob = {
  /** The item the mob is. */
  id: string
  /** In the data's order, and never empty. */
  variants: ReadonlyArray<MobVariant>
}

/**
 * Lookups over the mobs and their drops. Results are shared with every caller; they are
 * read-only types, not frozen objects.
 */
export type Mobs = {
  /** Every mob, in the order of its first variant in the data. */
  readonly all: () => DeepReadonly<Array<Mob>>
  /** One mob by the item it is, or `undefined` for an id that is no mob, such as a variant's. */
  readonly get: (mobItemId: string) => DeepReadonly<Mob> | undefined
  /** Every mob drop of the item, in the data's order: the mobs that drop it. */
  readonly dropSourcesFor: (itemId: string) => DeepReadonly<Array<DropSource>>
}

/**
 * Builds the mobs' lookups, each index on first use.
 *
 * @param records - The content of `mobs.json`, which the importer checked. The lookups trust
 * it, so other records must pass `MobsDataSchema`, no two variants may share an id, and each
 * drop must name a variant.
 */
export function createMobs({ variants, drops }: Omit<MobsData, 'schemaVersion'>): Mobs {
  const mobs = once(() => {
    const byVariant = groupBy(drops, ({ mob }) => [mob])
    return new Map(
      [...groupBy(variants, ({ itemId }) => [itemId])].map(([id, records]): [string, Mob] => [
        id,
        {
          id,
          variants: records.map(({ itemId: _mob, islandId: _island, ...variant }) => ({
            ...variant,
            drops: byVariant.get(variant.id) ?? [],
          })),
        },
      ]),
    )
  })
  const all = once(() => [...mobs().values()])
  const variantById = once(() => new Map(variants.map((variant) => [variant.id, variant])))
  const byItem = once(() => groupBy(drops, ({ item }) => [item]))
  const dropSourcesFor = onceEach((itemId: string) =>
    byItem()
      .get(itemId)
      ?.flatMap(({ item, mob: variantId, ...drop }): Array<DropSource> => {
        const variant = variantById().get(variantId)
        if (!variant) {
          return []
        }
        // The variant's health stays on its own record rather than repeating on every drop.
        const { health: _health, requirements, ...mob } = variant
        return [{ item, mob, ...drop, mobRequirements: requirements }]
      }),
  )
  return {
    all,
    get: (mobItemId) => mobs().get(mobItemId),
    dropSourcesFor: (itemId) => dropSourcesFor(itemId) ?? [],
  }
}
