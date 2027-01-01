import { z } from 'zod'

/**
 * Minecraft's sixteen colour codes, the character after `§` in a formatting code, from
 * `0` (black) to `f` (white).
 */
export const STAT_COLOURS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'a', 'b', 'c', 'd', 'e', 'f'] as const

/** The game's colour for a stat: a Minecraft colour code; see {@link STAT_COLOURS}. */
export const StatColourSchema = z.enum(STAT_COLOURS)
export type StatColour = z.infer<typeof StatColourSchema>

/** How the game marks one stat: its symbol and its colour. */
export const StatLookSchema = z.strictObject({
  /**
   * The symbol the lore writes before the stat's name: one code point, either one of the
   * pack font's own, in the private-use area, or an ordinary symbol such as `☯`.
   */
  glyph: z
    .string()
    .regex(/^(?:[^\uD800-\uDFFF]|[\uD800-\uDBFF][\uDC00-\uDFFF])$/)
    .exactOptional(),
  /** The colour of the stat's values in the game's stat lines. */
  colour: StatColourSchema.exactOptional(),
})
export type StatLook = z.infer<typeof StatLookSchema>

/**
 * The stat table: every stat name the lore's stat lines use, as written, mapped to how
 * the game marks it. The importer derives it from NEU's lore.
 */
export const StatTableSchema = z.record(z.string().min(1), StatLookSchema)
export type StatTable = z.infer<typeof StatTableSchema>
