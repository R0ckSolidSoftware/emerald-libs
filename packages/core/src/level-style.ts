import { Type, type Static } from 'typebox';
import { fromRoman } from './family.ts';

/** How names write a level or tier: as the game does, or in digits. */
export const LEVEL_STYLES = ['roman', 'number'] as const;
export const LevelStyleSchema = Type.Enum(LEVEL_STYLES);
export type LevelStyle = Static<typeof LevelStyleSchema>;

/** The style of a catalog that names none. */
export const DEFAULT_LEVEL_STYLE: LevelStyle = 'roman';

/** Whether some text names a level style, for a setting or an option a person typed. */
export const isLevelStyle = (text: string): text is LevelStyle =>
  (LEVEL_STYLES as readonly string[]).includes(text);

/** A word of nothing but numeral letters, with whitespace or an end on each side. */
const NUMERAL_WORD = /(?<=^|\s)[IVXLCDM]+(?=\s|$)/g;
/**
 * The words that always number a series, though the ids don't say so: `CACTUS_KNIFE` is
 * `Cactus Knife Mk. I`, `CAMPFIRE_TALISMAN_10` is a Cultist Badge III, and
 * `ABIPHONE_XIII_PRO` writes its numeral in letters.
 */
const SERIES_WORD = /(?:Mk\.|Badge|Abiphone) $/;

/**
 * Writes a shown name in a level style. A catalog runs every shown name through this, so
 * callers read the result from its answers rather than calling it themselves.
 *
 * @remarks
 * A numeral word only counts as a level when the id holds the same number or it follows a
 * {@link SERIES_WORD}, because a name can't tell a level from a title: `Inferno Demonlord IV`
 * is `INFERNO_DEMONLORD_4_BOSS`, while `Barbarian Duke X` is `BARBARIAN_DUKE_X_MINIBOSS` and
 * stays as it is.
 *
 * @param name - The name, with its numerals as the game writes them.
 * @param id - The id of the item or mob it names.
 * @param style - The style to write it in.
 * @returns The name, with each level in digits when the style is `number`.
 */
export function styledName(
  name: string,
  id: string,
  style: LevelStyle,
): string {
  if (style === 'roman') return name;
  const numbers = new Set(id.match(/[0-9]+/g)?.map(Number));
  return name.replace(NUMERAL_WORD, (word, offset: number) => {
    const value = fromRoman(word);
    const isLevel =
      value !== undefined &&
      (numbers.has(value) || SERIES_WORD.test(name.slice(0, offset)));
    return isLevel ? String(value) : word;
  });
}
