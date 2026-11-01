import { Type, type Static } from 'typebox';
import { fromRoman } from './family.ts';

/** How runes, enchanted books and minions write a level: as the game does, or in digits. */
export const LEVEL_STYLES = ['roman', 'number'] as const;
export const LevelStyleSchema = Type.Enum(LEVEL_STYLES);
export type LevelStyle = Static<typeof LevelStyleSchema>;

/** The style of a catalog that names none. */
export const DEFAULT_LEVEL_STYLE: LevelStyle = 'roman';

/** Whether some text names a level style, for a setting or an option a person typed. */
export const isLevelStyle = (text: string): text is LevelStyle =>
  (LEVEL_STYLES as readonly string[]).includes(text);

/** The numeral a rune, book or minion name ends in: its level, such as the `XII` of a minion. */
const LEVEL_WORD = /(?<=\s)[IVXLCDM]+$/;

/**
 * Writes the name of a rune, enchanted book or minion in a level style. Every other name
 * keeps the game's spelling, so `summarize` only passes those three here, and callers read
 * the result from a catalog's answers rather than calling this themselves.
 *
 * @param name - The name, ending in its level as the game writes it.
 * @param style - The style to write it in.
 * @returns The name, with its level in digits when the style is `number`.
 */
export function styledName(name: string, style: LevelStyle): string {
  if (style === 'roman') return name;
  return name.replace(LEVEL_WORD, (word) => String(fromRoman(word) ?? word));
}
