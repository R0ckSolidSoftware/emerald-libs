import { Type } from 'typebox';
import type { Static } from 'typebox';

/**
 * Minecraft's sixteen colour codes, the character after `§` in a formatting code, from
 * `0` (black) to `f` (white).
 */
export const STAT_COLOURS = [
  '0',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  'a',
  'b',
  'c',
  'd',
  'e',
  'f',
] as const;

/** The game's colour for a stat: a Minecraft colour code; see {@link STAT_COLOURS}. */
export const StatColourSchema = Type.Enum(STAT_COLOURS);
export type StatColour = Static<typeof StatColourSchema>;

/** How the game marks one stat: its symbol and its colour. */
export const StatLookSchema = Type.Object(
  {
    /**
     * The symbol the lore writes before the stat's name: one code point that the glyph
     * table draws, a pack-font glyph or an ordinary symbol such as `☯`.
     */
    glyph: Type.Optional(
      Type.String({
        pattern: String.raw`^(?:[^\uD800-\uDFFF]|[\uD800-\uDBFF][\uDC00-\uDFFF])$`,
      }),
    ),
    /** The colour of the stat's values in the game's stat lines. */
    colour: Type.Optional(StatColourSchema),
  },
  { additionalProperties: false },
);
export type StatLook = Static<typeof StatLookSchema>;

/**
 * The stat table: every stat name the lore's stat lines use, as written, mapped to how
 * the game marks it. The importer derives it from NEU's lore.
 */
export const StatTableSchema = Type.Record(
  Type.String({ minLength: 1 }),
  StatLookSchema,
  { additionalProperties: false },
);
export type StatTable = Static<typeof StatTableSchema>;

/**
 * Rewrites each old stat symbol in lore with the pack glyph of the stat it marks, so
 * `50 ❁ Damage and 30 ❁ Strength` reads with Damage's pack glyph, U+E050, and
 * Strength's, U+E00D.
 *
 * @remarks
 * Older lore marks a stat with a symbol from Minecraft's font, such as ❁, ❤ or ✎, where
 * newer lore writes the pack's private-use glyph. A symbol is replaced only when a stat
 * name that the table gives a pack glyph follows it directly, with at most one space and
 * one line break between, and no letter follows the name. The symbol is keyed on that
 * name, not on itself, since one symbol can mark several stats: ❁ marks both Damage and
 * Strength. A symbol before any other word, as in `⊙ Ender mobs` or `☠ Requires`, stays,
 * and so does one that ends a line when the next line opens with a `Name: value` label,
 * since that symbol belongs to its own line's value, as the ❤ of a boss's `Health: 500❤`
 * above `Damage: 15 per second` does. A symbol is any non-ASCII character in Unicode's
 * symbol (`\p{S}`) or other punctuation (`\p{Po}`) category.
 *
 * Names match case-sensitively and longest first, so `❣ Health Regen` takes Health
 * Regen's glyph, not Health's.
 *
 * @param lore - Lore lines, in order; a symbol may end one line and its name open the next.
 * @param table - The stat table; `{}` changes nothing.
 * @returns The lines with each such symbol replaced, one line for each line given.
 */
export function packStatSymbols(
  lore: readonly string[],
  table: Readonly<StatTable>,
): string[] {
  const glyphByName = new Map(
    Object.entries(table).flatMap(([name, { glyph }]) =>
      glyph !== undefined && isPrivateUse(glyph) ? [[name, glyph]] : [],
    ),
  );
  if (glyphByName.size === 0) {
    return [...lore];
  }
  const names = [...glyphByName.keys()]
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`));
  const pattern = new RegExp(
    `(?![\\0-\\x7F])[\\p{S}\\p{Po}]((?: ?\\n)? ?)(${names.join('|')})(?!\\p{L})`,
    'gu',
  );
  const text = lore.join('\n');
  return text
    .replaceAll(
      pattern,
      (written: string, gap: string, name: string, at: number) => {
        const opensLabelLine =
          gap.includes('\n') && text[at + written.length] === ':';
        return opensLabelLine
          ? written
          : `${glyphByName.get(name) ?? ''}${gap}${name}`;
      },
    )
    .split('\n');
}

/**
 * Says whether a character is in the Basic Multilingual Plane's private-use area, where
 * the pack puts its own symbols.
 *
 * @param char - One code point.
 * @returns Whether it lies from U+E000 to U+F8FF.
 */
export function isPrivateUse(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return code >= 0xe000 && code <= 0xf8ff;
}

/**
 * Names a character by its code point, as Unicode writes it, for messages.
 *
 * @param char - One code point.
 * @returns `U+` and the code point in upper-case hex, at least four digits, such as
 * `U+262F`.
 */
export function codePointLabel(char: string): string {
  const hex = (char.codePointAt(0) ?? 0).toString(16).toUpperCase();
  return `U+${hex.padStart(4, '0')}`;
}
