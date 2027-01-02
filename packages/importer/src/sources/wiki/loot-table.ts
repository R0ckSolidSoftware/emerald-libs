// What the readers of the wiki's loot tables share: finding the items the tables name, and
// reading their chances.
import { bookName } from '@r0cksolid/emerald-core'
import { itemCategory } from '../neu/category.ts'
import type { SourceItem } from '../neu/items.ts'
import type { ChestLoot } from '@r0cksolid/emerald-core/loot'

/** Finds the ids of the items a loot table names. Each throws when it isn't exactly one. */
export type ItemFinder = {
  readonly named: (name: string) => string
  /** An enchanted book, by its in-game name and level. */
  readonly book: (name: string, level: number) => string
  /** A pet, by its rarity too. */
  readonly pet: (name: string, rarity: string) => string
}

/** Binds an {@link ItemFinder} to the items of an import. */
export function itemFinder(items: ReadonlyArray<SourceItem>): ItemFinder {
  const only = (what: string, fits: (item: SourceItem) => boolean) => {
    const [item, ...others] = items.filter(fits)
    if (!item || others.length > 0) {
      throw new Error(`Chest loot names ${what}, which ${item ? 'several items are' : 'no item is'}.`)
    }
    return item.id
  }
  return {
    named: (name) => only(name, ({ displayName }) => displayName === name),
    book: (name, level) =>
      only(`the book ${name} ${level}`, (item) => {
        const book = bookName(item.id, item.lore)
        return book?.name === name && book.order === level
      }),
    pet: (name, rarity) =>
      only(
        `the ${rarity} pet ${name}`,
        (item) => item.displayName === name && item.rarity === rarity.toUpperCase() && itemCategory(item) === 'pet',
      ),
  }
}

/**
 * A chance, such as `{{Chance|0.7519%|1|133|runs}}`, `{{Green|100%}} (guaranteed)` or
 * `{{Green|33.{{Overline|3}}%}}`.
 */
const CHANCE = /^\{\{(?:Chance|Green)\|(?<percent>\d+(?:\.\d+)?)%(?:\|[\d.,|]+(?:\|\w+)?)?\}\}(?: \((?<aside>.+)\))?$/

/**
 * Reads a chance, with what the table says beside it unless the percentage says it already.
 *
 * @throws Error when the chance is in another wording.
 */
export function chanceOf(text: string): Pick<ChestLoot, 'percent' | 'note'> {
  const { percent, aside } = CHANCE.exec(text.replace(/\{\{Overline\|(\d)\}\}/, '$1'))?.groups ?? {}
  if (percent === undefined) {
    throw new Error(`The chance ${text} is not in a known wording.`)
  }
  const note =
    aside === 'guaranteed' || aside === 'never' ? undefined : aside?.replaceAll(/\{\{Item\|([^{}|]+)\}\}/g, '$1')
  return { percent: Number(percent), ...(note !== undefined && { note }) }
}
