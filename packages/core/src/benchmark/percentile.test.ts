import { describe, expect, it } from 'vitest';
import { percentile } from './percentile.ts';

const oneToTwenty = Array.from({ length: 20 }, (_, index) => 20 - index);

describe('percentile', () => {
  it('answers the nearest-rank percentile of unsorted samples', () => {
    expect(percentile(oneToTwenty, 95)).toBe(19);
    expect(percentile(oneToTwenty, 50)).toBe(10);
  });

  it('rounds the rank up rather than interpolating', () => {
    expect(percentile([4, 1, 3, 2, 10, 9, 8, 7, 6, 5], 95)).toBe(10);
    expect(percentile([3, 1, 2], 50)).toBe(2);
  });

  it('refuses an empty sample or a percentile outside (0, 100]', () => {
    expect(() => percentile([], 50)).toThrow();
    expect(() => percentile([1], 0)).toThrow(RangeError);
    expect(() => percentile([1], 101)).toThrow(RangeError);
  });
});
