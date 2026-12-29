import { expect, it } from 'vitest';
import { plural } from './format-ways.ts';

it.each([
  [1, '1 coin'],
  [0, '0 coins'],
  [1.0001, '1.0001 coins'],
  [4.5, '4.5 coins'],
  [1.00000000001, '1.00000000001 coins'],
  [0.00000000001, '0.00000000001 coins'],
  // The noise of adding fractions up: 1.0000000000000002 and 0.30000000000000004.
  [1 + Number.EPSILON, '1 coin'],
  [0.1 + 0.2, '0.3 coins'],
  [Number.MAX_SAFE_INTEGER, '9,007,199,254,740,991 coins'],
])('writes %d with the noun its text calls for', (amount, text) => {
  expect(plural(amount, 'coin')).toBe(text);
});
