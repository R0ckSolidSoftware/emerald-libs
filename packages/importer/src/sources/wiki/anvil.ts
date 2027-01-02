// Combining enchanted books in an Anvil. Two books of one level make one of the next, up to
// the enchantment's Anvil cap, which only the wiki states, in one sentence on its page.
import { bookName, completenessOf, fromRoman, sourceLinesOf } from '@r0cksolid/emerald-core'
import type { BookName, CoverageEntry } from '@r0cksolid/emerald-core'
import type { SourceItem } from '../neu/items.ts'
import type { AnvilRecipe } from '@r0cksolid/emerald-core/recipes'
import type { WikiPage, WikiReader } from './wiki.ts'

/** One level of an enchantment's books. */
type Book = BookName & Pick<SourceItem, 'id' | 'lore'>

/** Levels that combine: two books of a level from `from` make the next, up to `to`. */
type Range = { readonly from: number; readonly to: number }

/** The infobox every enchantment's page has, and no other page. */
const ENCHANTMENT_PAGE = /\{\{\s*Infobox\/Enchantment\b/
/** A line that says something of combining in an Anvil now, not in the page's history. */
const COMBINING_LINE = /^(?!\{\{history\b)(?=.*\banvil\b).*\bcombin/i
/**
 * The sentence that states a cap, such as `{{Item|Enchanted Book|enchant=Feather Falling
 * VI-IX}} can be combined on an {{Item|Anvil}} up to {{Ench|Feather Falling X}}.` The books
 * can name the levels that combine, or only the lowest. The page of an enchantment the
 * game no longer gives says `could`.
 */
const CAP_SENTENCE =
  /\{\{(?:Item\|Enchanted Book\|enchant ?= ?|Ench\|book=1\|)(?<name>[^{}|]+?)(?: (?<from>[IVX]+)(?:-(?<last>[IVX]+))?)?\}\} (?:can|could) be combined [io]n an (?:\{\{Item\|Anvil\}\}|\[\[Anvil\]\]),? up to \{\{Ench\|(?<capped>[^{}|]+) (?<to>[IVX]+)\}\}/

/** The enchantments whose pages share one sentence, which calls each `Turbo-Crop`. */
const TURBO_CROPS: ReadonlySet<string> = new Set([
  'Turbo-Cacti',
  'Turbo-Cane',
  'Turbo-Carrot',
  'Turbo-Cocoa',
  'Turbo-Melon',
  'Turbo-Moonflower',
  'Turbo-Mushrooms',
  'Turbo-Potato',
  'Turbo-Pumpkin',
  'Turbo-Rose',
  'Turbo-Sunflower',
  'Turbo-Warts',
  'Turbo-Wheat',
])

/**
 * Reads the levels an enchantment's page says combine, from level I unless it names a
 * lowest one.
 *
 * @param page - The enchantment's page.
 * @param enchantment - Its in-game name, which the sentence must give.
 * @returns The levels, or `undefined` when the page doesn't speak of combining.
 * @throws Error naming a page that isn't an enchantment's, or one whose words on combining
 * aren't one sentence of the known wording about this enchantment, or speak of it twice.
 */
function capOf({ title, text }: WikiPage, enchantment: string): Range | undefined {
  if (!ENCHANTMENT_PAGE.test(text)) {
    throw new Error(`The wiki page ${title} is not an enchantment's.`)
  }
  const [line, ...others] = text.split('\n').filter((each) => COMBINING_LINE.test(each))
  if (line === undefined) {
    return undefined
  }
  const { name, from, last, capped, to } = CAP_SENTENCE.exec(line)?.groups ?? {}
  const known = TURBO_CROPS.has(enchantment) ? 'Turbo-Crop' : enchantment
  const lowest = fromRoman(from ?? 'I')
  const cap = fromRoman(to ?? '')
  if (
    others.length > 0 ||
    line.split(/\bcombin/i).length > 2 ||
    name !== known ||
    capped !== known ||
    !lowest ||
    !cap ||
    lowest >= cap ||
    (last !== undefined && fromRoman(last) !== cap - 1)
  ) {
    throw new Error(
      `The wiki page ${title} doesn't state its Anvil cap in the known wording: ${[line, ...others].join(' ')}`,
    )
  }
  return { from: lowest, to: cap }
}

/** The highest level the Enchantment Table gives, by the books' lore. */
const tableMaxOf = (books: ReadonlyArray<Book>) =>
  Math.max(
    0,
    ...books
      .flatMap(({ lore }) => sourceLinesOf(lore))
      .flatMap(({ name, to }) => (name === 'Enchantment Table' ? [to] : [])),
  )

/** The levels that combine: the page's own, and the table's where the page says nothing. */
function rangesOf(cap: Range | undefined, tableMax: number): ReadonlyArray<Range> {
  const table = { from: 1, to: tableMax }
  if (!cap) {
    return [table]
  }
  return cap.from > 1 ? [table, cap] : [cap]
}

/** The levelled books by enchantment, for each enchantment with several, in id order. */
function bookFamilies(items: ReadonlyArray<SourceItem>): ReadonlyArray<readonly [string, ReadonlyArray<Book>]> {
  const books = items.flatMap((item): Array<Book> => {
    const name = bookName(item.id, item.lore)
    return name ? [{ ...name, id: item.id, lore: item.lore }] : []
  })
  return [...new Set(books.map(({ enchantment }) => enchantment))]
    .toSorted()
    .flatMap((each): ReadonlyArray<readonly [string, ReadonlyArray<Book>]> => {
      const levels = books.filter(({ enchantment }) => enchantment === each)
      return levels.length > 1 ? [[each, levels]] : []
    })
}

/**
 * Gives each enchanted book its Anvil recipe: two books of the level below, for each level
 * that combines.
 *
 * @remarks
 * An enchantment's page on the wiki, found by its in-game name, states its cap. Two rules
 * fill what a page leaves out from the books' own lore. Both take the highest level the
 * Enchantment Table gives, because most table enchantments whose page states a cap have
 * that one:
 *
 * - A page that states no cap gives its books that one, and is listed as skipped.
 * - A page that names a lowest level, such as Feather Falling's VI, says nothing of the
 *   levels under it, which combine up to that one.
 *
 * Combining takes the two books and nothing else, neither coins nor XP. An enchantment with
 * books of one level is never read, since they combine into nothing.
 *
 * @param items - Every item of the import.
 * @param wiki - Reads the enchantments' pages.
 * @returns The recipes by enchantment, then level, and the skipped entries.
 * @throws Error when a page can't be read (see {@link capOf}), or states no cap for an
 * enchantment the Enchantment Table doesn't give.
 */
export async function readAnvil(
  items: ReadonlyArray<SourceItem>,
  wiki: WikiReader,
): Promise<{
  recipes: Array<Omit<AnvilRecipe, 'id'>>
  skipped: Array<CoverageEntry>
}> {
  const families = bookFamilies(items)
  const pages = await wiki(
    families.map(([, [first]]) =>
      // The enchantment's own page has the suffix when another thing shares its name.
      first ? [`${first.name} (Enchantment)`, first.name] : [],
    ),
  )
  const read = families.map(([enchantment, books], index) => {
    const page = pages[index]
    const [first] = books
    if (!page || !first) {
      throw new Error(`No wiki page was read for ${enchantment}.`)
    }
    const cap = capOf(page, first.name)
    const tableMax = tableMaxOf(books)
    if (!cap && tableMax === 0) {
      throw new Error(
        `The wiki page ${page.title} states no Anvil cap, and the Enchantment Table doesn't give ${enchantment}.`,
      )
    }
    const ranges = rangesOf(cap, tableMax)
    const idAt = (level: number) => books.find(({ order }) => order === level)?.id
    return {
      recipes: books
        .toSorted((a, b) => a.order - b.order)
        .flatMap(({ id, order }) => {
          const below = idAt(order - 1)
          return below !== undefined && ranges.some(({ from, to }) => order > from && order <= to)
            ? [
                {
                  kind: 'anvil' as const,
                  output: id,
                  outputCount: 1,
                  completeness: completenessOf([]),
                  costs: [{ kind: 'item' as const, id: below, count: 2 }],
                },
              ]
            : []
        }),
      skipped: cap
        ? []
        : [
            {
              kind: 'anvilCap' as const,
              file: page.title,
              reason: `The page states no Anvil cap for ${enchantment}; its books combine up to level ${tableMax}, the Enchantment Table's highest.`,
            },
          ],
    }
  })
  return {
    recipes: read.flatMap(({ recipes }) => recipes),
    skipped: read.flatMap(({ skipped }) => skipped),
  }
}
