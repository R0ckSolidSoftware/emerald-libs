import type { DeepReadonly, LoreDetails, StatTable } from '@r0cksolid/emerald-core/items'
import { codePointLabel } from './characters.ts'
import { itemGlyphs } from './glyphs.ts'
import type { ItemText } from './glyphs.ts'
import type { DigitGlyphs, DigitTable, Glyph, GlyphTable, Icon, IconsData, ItemGlyphs } from './schema.ts'

/** A glyph PNG's width and height in pixels, as read from its header. */
export type GlyphSize = Pick<Glyph, 'width' | 'height'>

/**
 * Lookups over the items' icons and the game font's glyphs. Results are shared with every
 * caller; they are read-only types, not frozen objects.
 */
export type Icons = {
  /** An item's icon, or `undefined` for an id that is no item. */
  readonly iconOf: (itemId: string) => DeepReadonly<Icon> | undefined
  /**
   * The game font's glyphs, by character, each with its PNG's size; see {@link Glyph} and
   * `GlyphTableSchema`. Empty without sizes.
   */
  readonly glyphs: () => DeepReadonly<Record<string, Glyph>>
  /**
   * The game font's digits, each with its PNG's size, for drawing a stack count as the game
   * does; see {@link DigitGlyphs}. All ten, or `undefined` without sizes.
   */
  readonly digits: () => DeepReadonly<DigitGlyphs> | undefined
  /**
   * The glyphs an item's page draws, by character, each with its PNG's size and its stat
   * colour when it has one. Empty without sizes.
   *
   * @param item - The item, whose display name and lore are its text.
   * @param details - The item's details, as the core's `itemDetails` answers them.
   * @param stats - The core catalog's stat table.
   */
  readonly itemGlyphs: (
    item: ItemText,
    details: Pick<LoreDetails, 'stats'>,
    stats: DeepReadonly<StatTable>,
  ) => ItemGlyphs
}

/**
 * Gives one glyph its PNG's size.
 *
 * @param char - The glyph's character.
 * @param assetId - Its asset id.
 * @param sizes - Each glyph PNG's size, by asset id.
 * @returns The glyph, with its size.
 * @throws Error naming the glyph's code point and asset when the asset has no size.
 */
function sizedGlyph(char: string, assetId: string, sizes: ReadonlyMap<string, GlyphSize>): Glyph {
  const size = sizes.get(assetId)
  if (!size) {
    throw new Error(`The glyph ${codePointLabel(char)} has asset ${assetId}, which has no size.`)
  }
  return { assetId, ...size }
}

/**
 * Gives each glyph of the glyph table its PNG's size.
 *
 * @param table - The glyph table: each character's asset id.
 * @param sizes - Each glyph PNG's size, by asset id.
 * @returns The glyphs by character, with their sizes.
 * @throws Error naming the first glyph whose asset has no size, and its code point.
 */
function sizedGlyphs(table: GlyphTable, sizes: ReadonlyMap<string, GlyphSize>): Record<string, Glyph> {
  return Object.fromEntries(Object.entries(table).map(([char, assetId]) => [char, sizedGlyph(char, assetId, sizes)]))
}

/**
 * Gives each digit of the digit table its PNG's size.
 *
 * @param table - The digit table: each digit's asset id.
 * @param sizes - Each glyph PNG's size, by asset id.
 * @returns Every digit, with its size.
 * @throws Error naming the first digit whose asset has no size, and its code point.
 */
function sizedDigits(table: DigitTable, sizes: ReadonlyMap<string, GlyphSize>): DigitGlyphs {
  const sized = (digit: keyof DigitGlyphs) => sizedGlyph(digit, table[digit], sizes)
  return {
    0: sized('0'),
    1: sized('1'),
    2: sized('2'),
    3: sized('3'),
    4: sized('4'),
    5: sized('5'),
    6: sized('6'),
    7: sized('7'),
    8: sized('8'),
    9: sized('9'),
  }
}

/**
 * Builds the icons' lookups.
 *
 * @param records - The content of `icons.json`, which the importer checked. The lookups trust
 * it, so other records must pass `IconsDataSchema`.
 * @param sizes - Each glyph PNG's size, by asset id, digits included. Without it, as when
 * there are no generated images, there are no glyphs or digits.
 * @throws Error naming the first glyph or digit whose asset has no size in `sizes`.
 */
export function createIcons(
  { icons, glyphs: glyphTable, digits: digitTable }: Pick<IconsData, 'icons' | 'glyphs' | 'digits'>,
  sizes?: ReadonlyMap<string, GlyphSize>,
): Icons {
  const glyphs = sizes ? sizedGlyphs(glyphTable, sizes) : {}
  const digits = sizes && sizedDigits(digitTable, sizes)
  return {
    iconOf: (itemId) => (Object.hasOwn(icons, itemId) ? icons[itemId] : undefined),
    glyphs: () => glyphs,
    digits: () => digits,
    itemGlyphs: (item, details, stats) => itemGlyphs(item, details, { glyphs, stats }),
  }
}
