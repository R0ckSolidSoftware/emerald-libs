import { expect, it } from 'vitest';
import { editField, fieldFrom, fieldText, fieldValue } from './number-field.ts';

const typed = (text: string, max?: number) =>
  editField({ text: '' }, { type: 'type', text }, max);

it.each([
  ['6,553,600', '6,553,600', 6_553_600],
  ['0045', '45', 45],
  // Shortened as the game shows it, a pasted `137.1K/180K` included.
  ['137.1K/180K', '137.1k', 137_100],
  ['1.005k', '1.005k', 1005],
  ['0.5M', '0.5m', 500_000],
  // Never a fraction.
  ['137.1', '137.1', 137],
  ['1.23456k', '1.23456k', 1234],
  // One point and one suffix.
  ['1.2.3km', '1.23k', 1230],
  ['99999999999999999', '999,999,999,999,999', 999_999_999_999_999],
])('reads %s as it is typed', (text, shown, value) => {
  expect(fieldText(typed(text))).toBe(shown);
  expect(fieldValue(typed(text))).toBe(value);
});

it('ignores what would pass its maximum, a suffix included', () => {
  expect(fieldValue(typed('1234', 500))).toBe(123);
  expect(fieldValue(typed('200k', 180_000))).toBe(200);
});

it('opens on a digit alone, and erases back to an empty field', () => {
  expect(['k', '.', ' '].map((key) => fieldFrom(key))).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
  const erase = { type: 'erase', what: 'character' } as const;
  expect(fieldText(editField(typed('1234k'), erase))).toBe('1,234');
  const empty = editField(typed('4'), erase);
  expect([fieldText(empty), fieldValue(empty)]).toEqual(['', undefined]);
});
