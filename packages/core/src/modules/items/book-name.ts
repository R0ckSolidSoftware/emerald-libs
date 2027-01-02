// An enchanted book's in-game name, which only its lore gives.
import { toRoman } from '../../shared/level-style.ts'

/** A levelled book's id: its enchantment, then the level, such as `AIMING;5`. */
const BOOK_ID = /^([A-Z0-9_]+);([0-9]+)$/
/**
 * A book's name line: the enchantment, then its level, such as `Dragon Tracer V`. Scuba
 * above level 1 writes a number, as in `Scuba 2`.
 */
const BOOK_LINE = /^(.+) (?:[IVXLCDM]+|[0-9]+)$/

/** A levelled enchanted book's in-game name, read from its lore, and its id's parts. */
export type BookName = {
  /** The id before the `;`, such as `AIMING`. */
  enchantment: string
  /** The level the id gives, such as 5 for `AIMING;5`. */
  order: number
  /** The name with its level as a Roman numeral, such as `Dragon Tracer V`. */
  line: string
  /** The enchantment without its level, such as `Dragon Tracer`. */
  name: string
}

/**
 * Reads a levelled enchanted book's name from its id and lore.
 *
 * @remarks
 * A book's display name is only "Enchanted Book", and its id is no in-game name
 * (`AIMING` is Dragon Tracer). The lore opens with "Combinable in Anvil", a blank line,
 * then the name and level. The level comes from the id, because the lore doesn't always
 * write it as a numeral.
 *
 * @param id - The item's id.
 * @param lore - Its lore, as `linesOf` answers it.
 * @returns The name, or `undefined` when the id ends in no level, as that of the generic
 * `ENCHANTED_BOOK`, or the lore breaks that layout, as every other item's does.
 */
export function bookName(id: string, lore: ReadonlyArray<string>): BookName | undefined {
  const [, enchantment, suffix] = BOOK_ID.exec(id) ?? []
  const [anvil, blank, line = ''] = lore
  const [, name] = BOOK_LINE.exec(line) ?? []
  const order = Number(suffix)
  const level = toRoman(order)
  if (!enchantment || anvil !== 'Combinable in Anvil' || blank !== '' || !name || !level) {
    return undefined
  }
  return { enchantment, order, line: `${name} ${level}`, name }
}
