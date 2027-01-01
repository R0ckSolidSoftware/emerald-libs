import type { ItemCatalog } from './catalog.ts'
import type { ItemDetails } from './details-schema.ts'

/**
 * Reads an item's lore into structure, as `loreDetails` does, and adds a pet's values.
 *
 * @param catalog - The item catalog.
 * @param id - The item.
 * @returns The details, or `undefined` for an id that is no item.
 */
export function itemDetails(catalog: ItemCatalog, id: string): ItemDetails | undefined {
  const details = catalog.lore.detailsOf(id)
  const levels = catalog.pets.get(id)?.levels
  return details && { ...details, ...(levels && { pet: levels }) }
}
