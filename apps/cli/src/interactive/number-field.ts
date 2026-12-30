// A field that whole numbers are typed into, such as how many of an item the player has, in
// full or shortened as the game shows them, such as `137.1k`. Pure: a screen holds an open
// field in its state, passes it the keys that edit it, and decides what opens, saves and
// drops it. The kit's `input` draws `fieldText`.
import { number } from '../format-ways.ts';

/** An open field: what is typed so far, in lower case, without separators. */
export type NumberField = { readonly text: string };

/** The reducer's actions that edit a field. */
export type FieldAction =
  | { readonly type: 'type'; readonly text: string }
  | { readonly type: 'erase'; readonly what: 'character' | 'word' | 'all' };

/** Digits, up to six decimals, the last one a millionth, and a suffix. */
const TYPED = /^(\d+)(?:\.(\d{0,6}))?([km]?)$/;

/** How many decimals each suffix makes whole. */
const PLACES: Readonly<Record<string, number>> = { k: 3, m: 6 };

/**
 * The whole number in a field, rounded down: `1.2345k` is 1,234, and `137.1` without a
 * suffix 137. Undefined once everything is erased.
 */
export function fieldValue({ text }: NumberField): number | undefined {
  const [, whole, decimals = '', suffix = ''] = TYPED.exec(text) ?? [];
  if (whole === undefined) {
    return undefined;
  }
  // Moving the digits is exact, where multiplying 1.005 by 1,000 falls short of 1,005.
  const places = PLACES[suffix] ?? 0;
  return Number(whole + decimals.slice(0, places).padEnd(places, '0'));
}

/**
 * A field after an action. Typed text adds its digits, one decimal point and, last, one `k`
 * or `m` in either case. A character that doesn't fit, such as a comma or anything after
 * the suffix, is ignored, and so is one that would take the number past `max`.
 */
export function editField(
  { text }: NumberField,
  action: FieldAction,
  max = Number.MAX_SAFE_INTEGER,
): NumberField {
  if (action.type === 'erase') {
    return { text: action.what === 'character' ? text.slice(0, -1) : '' };
  }
  return [...action.text.toLowerCase()].reduce<NumberField>(
    (field, typed) => {
      const leadingZero = field.text === '0' && /\d/.test(typed);
      const next = { text: leadingZero ? typed : field.text + typed };
      const value = fieldValue(next);
      return value !== undefined && value <= max ? next : field;
    },
    { text },
  );
}

/** The field a key opens over the number shown before it: a digit's, which starts a new one. */
export const fieldFrom = (
  key: string,
  max?: number,
): NumberField | undefined => {
  const field = editField({ text: '' }, { type: 'type', text: key }, max);
  return field.text === '' ? undefined : field;
};

/** What a field shows: what is typed, with thousands separators. */
export const fieldText = ({ text }: NumberField) =>
  text.replace(/^\d+/, (whole) => number(Number(whole)));
