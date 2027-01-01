import { packStatSymbols } from '@r0cksolid/emerald-core/items'
import type { DeepReadonly, LoreDetails, StatColour, StatLook, StatTable } from '@r0cksolid/emerald-core/items'
import type { Glyph, ItemGlyphs } from './schema.ts'

/** The text an item's page shows, whose glyphs it draws. */
export type ItemText = {
  readonly displayName: string
  readonly lore: ReadonlyArray<string>
}

/** The glyphs to pick from, by character, and the stat table that colours them. */
export type GlyphSource = {
  readonly glyphs: DeepReadonly<Record<string, Glyph>>
  readonly stats: DeepReadonly<StatTable>
}

/**
 * Picks the glyphs an item's page draws, each with its stat colour.
 *
 * @remarks
 * A glyph's colour is the one colour that the stats naming it with a colour give. A glyph
 * that stats of different colours share, or that no stat names with a colour, such as a
 * mob-type mark, has none. A stat row's leading glyph takes its own stat's colour instead,
 * so the two differ only for a glyph whose stats disagree.
 *
 * The text is read twice: as written, for the lore the page shows as the game does, and
 * with old stat symbols redrawn as pack glyphs, as the details read it.
 *
 * @param item - The item; its display name and lore are its text.
 * @param details - The item's details; each stat's glyph is drawn beside its name.
 * @param source - Every glyph, and the stat table; see {@link GlyphSource}.
 * @returns The entries of the given glyphs for every character either reading of the
 * text contains and every stat glyph, each with its colour when it has one.
 */
export function itemGlyphs(
  item: ItemText,
  details: Pick<LoreDetails, 'stats'>,
  { glyphs, stats }: GlyphSource,
): ItemGlyphs {
  const used = new Set([
    ...[item.displayName, ...item.lore, ...packStatSymbols(item.lore, stats)].flatMap((text) => Array.from(text)),
    ...details.stats.flatMap(({ glyph }) => glyph ?? []),
  ])
  const looks = Object.values(stats)
  return Object.fromEntries(
    Object.entries(glyphs)
      .filter(([char]) => used.has(char))
      .map(([char, glyph]) => {
        const colour = glyphColour(char, looks)
        return [char, colour === undefined ? glyph : { ...glyph, colour }]
      }),
  )
}

/**
 * Reads one glyph's colour from the stat table.
 *
 * @param char - The glyph's character.
 * @param looks - Every stat's look, from the stat table.
 * @returns The colour every stat that names the glyph with a colour gives, or `undefined`
 * when they disagree or there are none.
 */
function glyphColour(char: string, looks: ReadonlyArray<StatLook>): StatColour | undefined {
  const [colour, ...others] = new Set(
    looks.flatMap(({ glyph, colour }) => (glyph === char && colour !== undefined ? [colour] : [])),
  )
  return others.length === 0 ? colour : undefined
}
