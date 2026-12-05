import { Type } from 'typebox';
import type { Static } from 'typebox';

/** How runes, enchanted books and minions write a level: as the game does, or in digits. */
export const LEVEL_STYLES = ['roman', 'number'] as const;
export const LevelStyleSchema = Type.Enum(LEVEL_STYLES);
export type LevelStyle = Static<typeof LevelStyleSchema>;

/** The style of a catalog that names none. */
export const DEFAULT_LEVEL_STYLE: LevelStyle = 'roman';

/** Whether some text names a level style, for a setting or an option a person typed. */
export const isLevelStyle = (text: string): text is LevelStyle =>
  (LEVEL_STYLES as readonly string[]).includes(text);

/** Roman numeral steps, largest first, subtractive pairs included. */
const NUMERALS = [
  [1000, 'M'],
  [900, 'CM'],
  [500, 'D'],
  [400, 'CD'],
  [100, 'C'],
  [90, 'XC'],
  [50, 'L'],
  [40, 'XL'],
  [10, 'X'],
  [9, 'IX'],
  [5, 'V'],
  [4, 'IV'],
  [1, 'I'],
] as const;

/** The largest number a canonical numeral writes, which also bounds its length. */
const MAX_NUMERAL = 3999;

/**
 * Reads a canonical Roman numeral.
 *
 * @param numeral - The numeral, such as `XII`.
 * @returns Its value, or `undefined` when it isn't canonical, such as `IIX`.
 */
export function fromRoman(numeral: string): number | undefined {
  let rest = numeral;
  let value = 0;
  for (const [step, symbol] of NUMERALS) {
    while (rest.startsWith(symbol)) {
      value += step;
      rest = rest.slice(symbol.length);
    }
  }
  return value > 0 && toRoman(value) === numeral ? value : undefined;
}

/**
 * Writes an integer as a Roman numeral.
 *
 * @param value - The number. An id supplies it, so it can be any size.
 * @returns The numeral in canonical form, such as `XII`, or an empty string when
 * `value` is outside 1 to {@link MAX_NUMERAL}.
 */
export function toRoman(value: number): string {
  if (value < 1 || value > MAX_NUMERAL) {
    return '';
  }
  let rest = value;
  return NUMERALS.map(([step, numeral]) => {
    const times = Math.floor(rest / step);
    rest -= times * step;
    return numeral.repeat(times);
  }).join('');
}

/**
 * Writes a level, tier or similar order in a level style.
 *
 * @param order - The level, such as 12.
 * @param style - The style to write it in.
 * @returns `XII` in the `roman` style (empty past {@link MAX_NUMERAL}), `12` in `number`.
 */
export function writeLevel(order: number, style: LevelStyle): string {
  return style === 'number' ? String(order) : toRoman(order);
}

/** The numeral a rune, book or minion name ends in: its level, such as the `XII` of a minion. */
const LEVEL_WORD = /(?<=\s)[IVXLCDM]+$/;

/**
 * Writes the name of a rune, enchanted book or minion in a level style. Every other name
 * keeps the game's spelling, so `summarize` only passes those three here, and callers read
 * the result from a catalog's answers rather than calling this themselves.
 *
 * @param name - The name, ending in its level as the game writes it.
 * @param style - The style to write it in.
 * @returns The name, with its level rewritten by {@link writeLevel}. A trailing word that
 * isn't a canonical numeral is left as it is.
 */
export function styledName(name: string, style: LevelStyle): string {
  return name.replace(LEVEL_WORD, (word) => {
    const level = fromRoman(word);
    return level === undefined ? word : writeLevel(level, style);
  });
}
