import { describe, expect, it } from 'vitest';
import { testCatalog, testItem } from '../testing/catalog.ts';
import { forgeReduction, forgeTime } from './forge-time.ts';
import { CRAFT_SLOTS } from './model.ts';
import type { ForgeRecipe } from './model.ts';
import { itemPlan } from './plan.ts';

/** A complete forge of one `output` from `count` of `input`, taking `seconds` a run. */
const forge = (
  output: string,
  input: string,
  count: number,
  seconds: number,
): ForgeRecipe => ({
  kind: 'forge',
  id: `${output}:forge:0`,
  output,
  outputCount: 1,
  completeness: { status: 'complete' },
  costs: [{ kind: 'item', id: input, count }],
  durationSeconds: seconds,
});

describe('forgeReduction', () => {
  it.each([
    [0, false, 0],
    [1, false, 10.5],
    [19, false, 19.5],
    [20, false, 30],
    [0, true, 25],
    [1, true, 32.875],
    [20, true, 47.5],
  ])(
    'takes off at Quick Forge %i, Cole %s, %s percent',
    (quickForge, cole, percent) => {
      expect(forgeReduction({ quickForge, cole })).toBe(percent);
    },
  );
});

describe('forgeTime', () => {
  // WIDGET is crafted from GEAR, forged from 2 BAR each, forged from ORE, a material.
  const catalog = testCatalog({
    items: ['ORE', 'BAR', 'GEAR', 'WIDGET'].map((id) => testItem(id, id)),
    recipes: [
      forge('BAR', 'ORE', 1, 7),
      forge('GEAR', 'BAR', 2, 100),
      {
        kind: 'craft',
        id: 'WIDGET:craft:0',
        output: 'WIDGET',
        outputCount: 1,
        completeness: { status: 'complete' },
        costs: [{ kind: 'item', id: 'GEAR', count: 1, slot: CRAFT_SLOTS[0] }],
      },
    ],
  });
  const plan = itemPlan(catalog, 'WIDGET', 5);

  it('fills the slots in rounds per forge step, reduced and rounded, leaving out other stations', () => {
    // 10 BAR runs take 4 rounds and 5 GEAR runs 2; 10.5% off: 25.06 s, under a minute, to
    // the second, and 179 s to the minute.
    expect(forgeTime(plan, { slots: 3, quickForge: 1, cole: false })).toEqual({
      seconds: 205,
      steps: [
        { item: 'BAR', rounds: 4, seconds: 25 },
        { item: 'GEAR', rounds: 2, seconds: 180 },
      ],
    });
  });

  it.each([
    { slots: 1, quickForge: 0 },
    { slots: 8, quickForge: 0 },
    { slots: 2.5, quickForge: 0 },
    { slots: 2, quickForge: 21 },
    { slots: 2, quickForge: 0.5 },
  ])(
    'throws a RangeError for $slots slots at Quick Forge $quickForge',
    (setup) => {
      expect(() => forgeTime(plan, { ...setup, cole: false })).toThrow(
        RangeError,
      );
    },
  );
});
