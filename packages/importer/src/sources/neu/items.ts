// The items as NEU gives them, and the records of `items.json` and `lore.json` made from them.
import { z } from 'zod'
import { IdSchema, ImmutableArray } from '@r0cksolid/emerald-core'
import { ItemRecordSchema, LoreRecordSchema } from '@r0cksolid/emerald-core/items'
import type { ItemRecord, LoreRecord } from '@r0cksolid/emerald-core/items'
import { describeItem } from './category.ts'
import { familyTags } from './family.ts'

/** What one item file says of its item, its name and lore as plain text without formatting codes. */
export const SourceItemSchema = z.strictObject({
  id: ItemRecordSchema.shape.id,
  displayName: ItemRecordSchema.shape.displayName,
  rarity: ItemRecordSchema.shape.rarity,
  lore: ImmutableArray(z.string()),
  wikiLinks: LoreRecordSchema.shape.wikiLinks,
  /**
   * The source's pet type, such as `BEE`, present only when the record is a pet by
   * both its level-placeholder name and its NBT. It is evidence, not a verdict:
   * {@link familyTags} still checks it against the id and rarity.
   */
  petType: IdSchema.exactOptional(),
})
export type SourceItem = z.infer<typeof SourceItemSchema>

/** The items' records, in the order given. */
export function itemRecordsOf(items: ReadonlyArray<SourceItem>): Array<ItemRecord> {
  const families = familyTags(items)
  return items.map((item) => {
    const family = families.get(item.id)
    return { ...describeItem(item), ...(family && { family }) }
  })
}

/** An item's lore record. */
export const loreRecordOf = ({ id, lore, wikiLinks, petType }: SourceItem): LoreRecord => ({
  id,
  lines: lore,
  wikiLinks,
  ...(petType !== undefined && { pet: true }),
})
