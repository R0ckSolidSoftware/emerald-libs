import { bookName, toRoman } from '@r0cksolid/emerald-core'
import { PET_RARITIES } from '@r0cksolid/emerald-core/items'
import type { FamilyTag } from '@r0cksolid/emerald-core/items'
import type { SourceItem } from './items.ts'

/** The fields family membership is decided from. */
export type FamilyEvidence = Pick<SourceItem, 'id' | 'displayName' | 'rarity' | 'lore' | 'petType'>

/** A pet or book id: its base, then the variant, such as `BEE;4` or `AIMING;5`. */
const VARIANT_ID = /^([A-Z0-9_]+);([0-9]+)$/
/** A minion id: its base, then the tier, such as `ACACIA_GENERATOR_12`. */
const MINION_ID = /^([A-Z0-9_]+)_GENERATOR_([0-9]+)$/
/** A minion name: the shared base, then the tier as a numeral, such as `Acacia Minion XII`. */
const MINION_NAME = /^(.+ Minion) ([IVXLCDM]+)$/

/**
 * Tells whether an item is a levelled enchanted book: named "Enchanted Book", with an
 * id that ends in its level, such as `AIMING;5`. The generic `ENCHANTED_BOOK` is not.
 */
export const isLevelledBook = ({ id, displayName }: Pick<SourceItem, 'id' | 'displayName'>): boolean =>
  displayName === 'Enchanted Book' && VARIANT_ID.test(id)

/**
 * Classifies one item on its own evidence, before {@link familyTags} checks it against
 * the rest of its family.
 *
 * @remarks
 * A pet needs the importer's `petType`, which the source's name and NBT both vouch for;
 * a `;n` suffix alone proves nothing, since enchanted books, runes and potions use it
 * too. A minion needs its `_GENERATOR_<n>` id and its `<X> Minion <numeral>` name to
 * name the same tier. A book needs the lore layout {@link bookName} reads.
 *
 * @param item - The item's identifying fields.
 * @returns The item's tag, or `undefined` when any check fails.
 */
export function tagOf(item: FamilyEvidence): FamilyTag | undefined {
  const { id, displayName, rarity, petType } = item
  const book = bookName(id, item.lore)
  if (book) {
    const { enchantment, name, order } = book
    return { kind: 'book', key: `book:${enchantment}`, base: name, order }
  }
  if (petType !== undefined) {
    const [, base, suffix] = VARIANT_ID.exec(id) ?? []
    const order = Number(suffix)
    if (base !== petType || PET_RARITIES[order] !== rarity) {
      return undefined
    }
    return { kind: 'pet', key: `pet:${petType}`, base: displayName, order }
  }
  const [, base, tierText] = MINION_ID.exec(id) ?? []
  if (base === undefined) {
    return undefined
  }
  const [, name, numeral] = MINION_NAME.exec(displayName) ?? []
  const tier = Number(tierText)
  if (name === undefined || toRoman(tier) !== numeral) {
    return undefined
  }
  return { kind: 'minion', key: `minion:${base}`, base: name, order: tier }
}

/**
 * Tags every item that belongs to a recognized pet, minion or enchanted book family.
 *
 * @remarks
 * Membership is a property of the corpus, not of a query: a family needs at least two
 * members here, and a family whose members disagree on the base name or repeat a
 * variant is left out whole. Whether a family groups in a result still depends on how
 * many of its members that result includes.
 *
 * @param items - Every imported item.
 * @returns The tag of each member, by item id. Items absent from it stay individual.
 */
export function familyTags(items: ReadonlyArray<FamilyEvidence>): ReadonlyMap<string, FamilyTag> {
  const families = new Map<string, Array<{ id: string; tag: FamilyTag }>>()
  for (const item of items) {
    const tag = tagOf(item)
    if (!tag) {
      continue
    }
    const members = families.get(tag.key) ?? []
    members.push({ id: item.id, tag })
    families.set(tag.key, members)
  }
  return new Map(
    [...families.values()]
      .filter(
        (members) =>
          members.length >= 2 &&
          new Set(members.map(({ tag }) => tag.base)).size === 1 &&
          new Set(members.map(({ tag }) => tag.order)).size === members.length,
      )
      .flat()
      .map(({ id, tag }) => [id, tag]),
  )
}
