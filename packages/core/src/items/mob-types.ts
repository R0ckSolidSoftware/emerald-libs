// A mob's type line, which its summary's types and its details are both read from.

/** A mob's type line, labelled `Mob Type` or `Mob Types` in any case, and the text after it. */
const MOB_TYPE_LINE = /^Mob Types?:(.*)$/i
/** A qualifier after a type, such as `Arcane (Phase 1 & 2)`. */
const TYPE_QUALIFIER = /\(.*\)$/
/**
 * A run of game glyphs: private-use characters that only an item's page draws, with the
 * whitespace beside them.
 */
const GAME_GLYPHS = /\s*\p{Co}+\s*/gu

/**
 * Reads a lore line as a mob's type line, such as `Mob Types: Aquatic, Animal`, where NEU
 * draws a game glyph before each type. Item details and pages use it to tell the line
 * apart from the rest of a mob's lore.
 *
 * @param line - A lore line, as `linesOf` answers it.
 * @returns The types the line names, as written but without their glyphs or a qualifier
 * such as `(Phase 1)`, and none when it reads `None!`; or `undefined` when the line is not
 * a type line.
 */
export function mobTypeLine(line: string): Array<string> | undefined {
  const [, text] = MOB_TYPE_LINE.exec(line) ?? []
  if (text === undefined) {
    return undefined
  }
  if (text.trim() === 'None!') {
    return []
  }
  return text.split(',').map((name) => name.replaceAll(GAME_GLYPHS, '').replace(TYPE_QUALIFIER, '').trim())
}
