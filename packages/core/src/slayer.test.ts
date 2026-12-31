import { describe, expect, it } from 'vitest';
import { testCatalog } from '../testing/catalog.ts';
import { slayerGoal, slayerLevel } from './slayer.ts';
import type { SlayerRecord } from './slayer.ts';

const coins = (amount: number) => ({ kind: 'coins' as const, amount });
const motes = (count: number) => ({
  kind: 'item' as const,
  id: 'SKYBLOCK_MOTE',
  count,
});

const ZOMBIE: SlayerRecord = {
  id: 'zombie',
  name: 'Revenant Horror',
  levels: [5, 15, 200, 1000, 5000, 20_000, 100_000, 400_000, 1_000_000],
  tiers: [
    { tier: 1, xp: 5, cost: coins(2000) },
    { tier: 2, xp: 25, cost: coins(7500) },
    { tier: 3, xp: 100, cost: coins(20_000) },
    { tier: 4, xp: 500, cost: coins(50_000) },
    { tier: 5, xp: 1500, cost: coins(100_000) },
  ],
};

const VAMPIRE: SlayerRecord = {
  id: 'vampire',
  name: 'Riftstalker Bloodfiend',
  levels: [20, 75, 240, 840, 2400],
  tiers: [
    { tier: 1, xp: 10, cost: motes(2000) },
    { tier: 2, xp: 25, cost: motes(4000) },
  ],
};

const catalog = testCatalog({ slayers: [ZOMBIE, VAMPIRE] });

describe('slayerGoal', () => {
  it('answers how many bosses of each tier, and what they cost, reach a level from no XP', () => {
    expect(slayerGoal(catalog, 'zombie', { xp: 0, level: 7 })).toEqual({
      slayer: 'zombie',
      xp: 0,
      level: 7,
      xpNeeded: 100_000,
      tiers: [
        { tier: 1, xp: 5, bosses: 20_000, cost: coins(40_000_000) },
        { tier: 2, xp: 25, bosses: 4000, cost: coins(30_000_000) },
        { tier: 3, xp: 100, bosses: 1000, cost: coins(20_000_000) },
        { tier: 4, xp: 500, bosses: 200, cost: coins(10_000_000) },
        // 100,000 / 1,500 is 66.7, so a 67th boss finishes the level.
        { tier: 5, xp: 1500, bosses: 67, cost: coins(6_700_000) },
      ],
    });
  });

  it('counts from the XP already earned, and multiplies a cost in an item', () => {
    expect(slayerGoal(catalog, 'vampire', { xp: 100, level: 3 })).toEqual({
      slayer: 'vampire',
      xp: 100,
      level: 3,
      xpNeeded: 140,
      tiers: [
        { tier: 1, xp: 10, bosses: 14, cost: motes(28_000) },
        { tier: 2, xp: 25, bosses: 6, cost: motes(24_000) },
      ],
    });
  });

  it('needs no boss when the XP already reaches the level', () => {
    expect(slayerGoal(catalog, 'zombie', { xp: 100_000, level: 7 })).toEqual({
      slayer: 'zombie',
      xp: 100_000,
      level: 7,
      xpNeeded: 0,
      tiers: [],
    });
  });

  it.each([
    [
      { xp: 0, level: 0 },
      'The level must be a whole number from 1 to 9, not 0.',
    ],
    [
      { xp: 0, level: 10 },
      'The level must be a whole number from 1 to 9, not 10.',
    ],
    [
      { xp: -1, level: 7 },
      'The XP must be a whole number from 0 to 9007199254740991, not -1.',
    ],
    [
      { xp: 0.5, level: 7 },
      'The XP must be a whole number from 0 to 9007199254740991, not 0.5.',
    ],
    [
      { xp: 2 ** 53, level: 7 },
      'The XP must be a whole number from 0 to 9007199254740991, not 9007199254740992.',
    ],
  ])('rejects %o', (goal, message) => {
    expect(() => slayerGoal(catalog, 'zombie', goal)).toThrow(
      new RangeError(message),
    );
  });

  it('rejects a slayer the catalog has no record of', () => {
    expect(() => slayerGoal(catalog, 'wolf', { xp: 0, level: 1 })).toThrow(
      'The snapshot has no wolf slayer.',
    );
  });
});

describe('slayerLevel', () => {
  it.each([
    [4, 0],
    [100_000, 7],
    [99_999, 6],
    [5_000_000, 9],
  ])('places %i XP at level %i', (xp, level) => {
    expect(slayerLevel(ZOMBIE, xp)).toBe(level);
  });
});

describe('the slayer records a catalog accepts', () => {
  it.each([
    [
      { ...ZOMBIE, levels: [10, 5] },
      "The zombie slayer's level totals must rise from at least 1, not: 10, 5.",
    ],
    [
      { ...ZOMBIE, levels: [] },
      "The zombie slayer's level totals must rise from at least 1, not: .",
    ],
    [
      { ...ZOMBIE, tiers: ZOMBIE.tiers.slice(1) },
      "The zombie slayer's tiers must be numbered from 1 in order, not: 2, 3, 4, 5.",
    ],
    [
      { ...ZOMBIE, tiers: [] },
      "The zombie slayer's tiers must be numbered from 1 in order, not: .",
    ],
  ])('rejects %#', (record, message) => {
    expect(() => testCatalog({ slayers: [record] })).toThrow(message);
  });

  it('rejects two records of one slayer', () => {
    expect(() => testCatalog({ slayers: [ZOMBIE, ZOMBIE] })).toThrow(
      'The slayer zombie has more than one record.',
    );
  });
});
