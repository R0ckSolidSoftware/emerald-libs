/** The digits the game writes a stack count with, in order. */
export const DIGITS = [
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
] as const;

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
