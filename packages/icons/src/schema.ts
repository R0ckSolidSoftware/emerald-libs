import { SCHEMA_VERSION } from '@r0cksolid/emerald-core'
import { StatColourSchema } from '@r0cksolid/emerald-core/items'
import { z } from 'zod'
import { DIGITS } from './characters.ts'

/** Finished local PNG, fixed-host remote head, or an explicit rarity glyph. */
export const IconSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('generated'),
    assetId: z.string().regex(/^[0-9a-f]{64}$/),
    variant: z.enum(['native', 'sized']),
  }),
  z.strictObject({
    kind: z.literal('head'),
    skin: z.string().regex(/^[0-9a-f]{1,64}$/),
  }),
  z.strictObject({ kind: z.literal('none') }),
])
export type Icon = z.infer<typeof IconSchema>

/**
 * One character: one UTF-16 unit, or a surrogate pair for a character beyond the Basic
 * Multilingual Plane, such as 🦴 U+1F9B4.
 */
const CharacterSchema = z.string().regex(/^(?:[\uD800-\uDBFF][\uDC00-\uDFFF]|[\s\S])$/)

/** The asset id of a finished `-glyph.png`. */
const GlyphAssetIdSchema = z.string().regex(/^[0-9a-f]{64}$/)

/**
 * The game font's glyphs: each symbol the page draws as Minecraft does, mapped to the asset
 * id of its finished `-glyph.png`.
 *
 * @remarks
 * The table holds every symbol of the pack's font, its private-use characters from U+E000
 * to U+F8FF and the tick and cross on the same sheets, and each other symbol that item text
 * uses and the game draws from its own font sheets or GNU Unifont. A key is one code point.
 */
export const GlyphTableSchema = z.record(CharacterSchema, GlyphAssetIdSchema)
export type GlyphTable = z.infer<typeof GlyphTableSchema>

/**
 * The game font's digits: each of {@link DIGITS} mapped to the asset id of its finished
 * `-glyph.png`, which a page draws a stack count with.
 *
 * @remarks
 * It is a table of its own, apart from {@link GlyphTableSchema}, because item text keeps
 * its digits as text: a page that replaced every character of the glyph table would
 * otherwise draw every number in lore in pixels. Every digit is present.
 */
export const DigitTableSchema = z.record(z.enum(DIGITS), GlyphAssetIdSchema)
export type DigitTable = z.infer<typeof DigitTableSchema>

/**
 * One glyph as a page draws it: its `-glyph.png`'s asset id, and the PNG's width and height
 * in pixels.
 *
 * @remarks
 * The sizes are read from each PNG when the icons are loaded, not stored in the data.
 * Glyph PNGs differ in size, as the game's glyphs do: a pack glyph is 14×14, while ❤ is
 * 16×18.
 */
export const GlyphSchema = z.strictObject({
  assetId: GlyphAssetIdSchema,
  width: z.int().min(1),
  height: z.int().min(1),
})
export type Glyph = z.infer<typeof GlyphSchema>

/**
 * The game font's digits as a page draws a stack count with them: each of {@link DIGITS}
 * with its `-glyph.png`'s asset id and size, as {@link GlyphSchema} gives them. Every digit
 * is present.
 */
export const DigitGlyphsSchema = z.record(z.enum(DIGITS), GlyphSchema)
export type DigitGlyphs = z.infer<typeof DigitGlyphsSchema>

/**
 * One glyph as an item's page draws it: its {@link GlyphSchema}, and the stat
 * colour it takes in item text when the stats that name it with a colour all give the
 * same one; `itemGlyphs` in `glyphs.ts` gives the rule.
 */
export const ItemGlyphSchema = z.strictObject({
  ...GlyphSchema.shape,
  colour: StatColourSchema.exactOptional(),
})

/** Glyphs by character, each with its PNG's size and any colour; see {@link ItemGlyphSchema}. */
export const ItemGlyphsSchema = z.record(CharacterSchema, ItemGlyphSchema)
export type ItemGlyphs = z.infer<typeof ItemGlyphsSchema>

/** What `icons.json` holds. */
export const IconsDataSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** Every item's icon, by the item's id, in the items' order. */
  icons: z.record(z.string().min(1), IconSchema),
  glyphs: GlyphTableSchema,
  /** The digits a stack count is drawn with, apart from the glyphs of item text. */
  digits: DigitTableSchema,
})
export type IconsData = z.infer<typeof IconsDataSchema>
