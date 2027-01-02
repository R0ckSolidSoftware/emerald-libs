import type { DeepReadonly } from '../../shared/deep-readonly.ts'
import { once } from '../../shared/once.ts'
import { loreDetails } from './details.ts'
import type { LoreData, LoreDetails, StatTable } from './schema.ts'

/**
 * Lookups over the items' lore. Results are shared with every caller; they are read-only types,
 * not frozen objects.
 */
export type Lore = {
  /**
   * An item's lore as the game writes it, a pet's with its placeholders, such as `{DEFENSE}`;
   * empty for an item without lore or an id that is no item.
   */
  readonly linesOf: (itemId: string) => ReadonlyArray<string>
  /** The web addresses of an item's wiki pages; empty for an item without any or an id that is no item. */
  readonly wikiLinksOf: (itemId: string) => ReadonlyArray<string>
  /**
   * An item's lore read into structure, as {@link loreDetails} reads it with these records'
   * stat table, or `undefined` for an id that is no item.
   */
  readonly detailsOf: (itemId: string) => LoreDetails | undefined
  /** Each stat's glyph and colour, by name; see `StatTableSchema`. */
  readonly statStyles: () => DeepReadonly<StatTable>
}

/**
 * Builds the lore's lookups, each index on first use.
 *
 * @param records - The content of `lore.json`, which the importer checked. The lookups trust
 * it, so other records must pass `LoreDataSchema`, and no two may share an id.
 */
export function createLore({ lore, stats }: Omit<LoreData, 'schemaVersion'>): Lore {
  const byId = once(() => new Map(lore.map((record) => [record.id, record])))
  return {
    linesOf: (itemId) => byId().get(itemId)?.lines ?? [],
    wikiLinksOf: (itemId) => byId().get(itemId)?.wikiLinks ?? [],
    detailsOf: (itemId) => {
      const record = byId().get(itemId)
      return record && loreDetails(record, stats)
    },
    statStyles: () => stats,
  }
}
