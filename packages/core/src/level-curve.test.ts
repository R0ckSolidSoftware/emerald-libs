import { describe, expect, it } from 'vitest';
import { testCatalog } from '../testing/catalog.ts';
import { levelForXp, levelGoal, xpForLevel } from './level-curve.ts';

/** Catacombs' first three levels, capped at 3, then 1,000 XP a level. */
const curve = { levels: [50, 125, 235], overflowXp: 1000 };

describe('xpForLevel', () => {
  it.each([
    [0, 0],
    [1, 50],
    [3, 235],
    [5, 2235],
  ])('needs at level %i a total of %i XP', (level, xp) => {
    expect(xpForLevel(curve, level)).toBe(xp);
  });

  it.each([-1, 1.5])('rejects level %s', (level) => {
    expect(() => xpForLevel(curve, level)).toThrow(RangeError);
  });
});

describe('levelForXp', () => {
  it.each([
    [0, { level: 0, xpIntoLevel: 0, xpForNextLevel: 50 }],
    [100, { level: 1, xpIntoLevel: 50, xpForNextLevel: 75 }],
    [125, { level: 2, xpIntoLevel: 0, xpForNextLevel: 110 }],
    [235, { level: 3, xpIntoLevel: 0, xpForNextLevel: 1000 }],
    [2500, { level: 5, xpIntoLevel: 265, xpForNextLevel: 1000 }],
  ])('places %i XP', (xp, progress) => {
    expect(levelForXp(curve, xp)).toEqual(progress);
  });

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('rejects %s XP', (xp) => {
    expect(() => levelForXp(curve, xp)).toThrow(RangeError);
  });
});

describe('levelGoal', () => {
  it('answers what some XP still needs for a level, past the cap too', () => {
    expect(levelGoal(curve, { xp: 100, level: 4 })).toEqual({
      xp: 100,
      level: 4,
      xpNeeded: 1135,
      start: { level: 1, xpIntoLevel: 50, xpForNextLevel: 75 },
    });
  });

  it('aims at the next level when given none', () => {
    expect(levelGoal(curve, { xp: 100 })).toMatchObject({
      level: 2,
      xpNeeded: 25,
    });
  });

  it('needs nothing for a level already reached', () => {
    expect(levelGoal(curve, { xp: 235, level: 2 }).xpNeeded).toBe(0);
  });

  it('rejects a level whose total XP is past exact counting', () => {
    expect(() =>
      levelGoal(curve, { xp: 0, level: Number.MAX_SAFE_INTEGER }),
    ).toThrow(RangeError);
  });
});

describe('the catalog', () => {
  it.each([[[50, 40]], [[50, 50]]])(
    'refuses a curve whose totals %j do not rise',
    (levels) => {
      expect(() =>
        testCatalog({ catacombs: { levels, overflowXp: 10 } }),
      ).toThrow(
        `The Catacombs curve's level totals must rise from at least 1, not: ${levels.join(', ')}.`,
      );
    },
  );

  it('refuses a total past exact counting', () => {
    expect(() =>
      testCatalog({ catacombs: { levels: [50, 2 ** 53], overflowXp: 10 } }),
    ).toThrow(
      "The Catacombs curve's level totals must be at most 9007199254740991, not: 50, 9007199254740992.",
    );
  });
});
