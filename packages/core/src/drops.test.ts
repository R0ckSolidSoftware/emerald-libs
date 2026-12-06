import { Value } from 'typebox/value';
import { expect, it } from 'vitest';
import { dropOddsKind, mobId, sortDropSources } from './drops.ts';
import { StoredDropSourceSchema } from './model.ts';
import type { DropSource } from './model.ts';

it("names a mob's drop table by its item and tier", () => {
  expect(mobId('MAGE_OUTLAW_MINIBOSS', 12)).toBe('MAGE_OUTLAW_MINIBOSS__12');
});

it('reads a chance NEU does not give as unknown odds', () => {
  expect(dropOddsKind({ chance: { kind: 'unknown' }, minCount: 1 })).toBe(
    'unknown',
  );
});

it('rejects a raw chance without text', () => {
  const row = {
    item: 'LOG-1',
    mob: 'ZEALOT_MONSTER__0',
    minCount: 1,
    maxCount: 1,
    notes: [],
  };

  expect(
    Value.Check(StoredDropSourceSchema, {
      ...row,
      chance: { kind: 'raw', text: 'x1-2%' },
    }),
  ).toBe(true);
  expect(
    Value.Check(StoredDropSourceSchema, {
      ...row,
      chance: { kind: 'raw', text: '' },
    }),
  ).toBe(false);
});

it('orders drop sources by plain odds, then qualified odds, then unknown ones, best first', () => {
  const source = (
    mob: DropSource['mob'],
    chance: DropSource['chance'],
    qualifier?: string,
    minCount = 1,
  ): DropSource => ({
    item: 'SUMMONING_EYE',
    mob,
    minCount,
    maxCount: 1,
    chance,
    ...(qualifier && { qualifier }),
    notes: [],
    mobRequirements: [],
  });
  const percent = (value: number) => ({
    kind: 'parsed' as const,
    percent: value,
  });
  // Summoning Eye's five mobs as the snapshot stores them, plus six invented ones: two
  // qualified chances, an unread one, one NEU gives no chance for, one whose count can be
  // zero, which reads "Drop Count: x0-2" and so has unknown odds despite its 100%, and
  // "A Tied", which ties Seraph III's 0.6% and wins on level.
  const stored = [
    source(
      { id: 'UNSTATED__0', itemId: 'UNSTATED', displayName: 'Unstated' },
      { kind: 'unknown' },
    ),
    source(
      { id: 'UNREAD__0', itemId: 'UNREAD', displayName: 'Unread' },
      { kind: 'raw', text: 'x1-2%' },
    ),
    source(
      { id: 'CAN_DROP_NONE__0', itemId: 'CAN_DROP_NONE', displayName: 'None' },
      percent(100),
      undefined,
      0,
    ),
    source(
      {
        id: 'VOIDGLOOM_SERAPH_2_BOSS__0',
        itemId: 'VOIDGLOOM_SERAPH_2_BOSS',
        displayName: 'Voidgloom Seraph II',
      },
      percent(0.67),
    ),
    source(
      { id: 'PER_EYE__0', itemId: 'PER_EYE', displayName: 'Per Eye' },
      percent(50),
      'per Summoning Eye',
    ),
    source(
      { id: 'PER_HIT__0', itemId: 'PER_HIT', displayName: 'Per Hit' },
      percent(60),
      'per Hit',
    ),
    source(
      {
        id: 'VOIDGLOOM_SERAPH_3_BOSS__0',
        itemId: 'VOIDGLOOM_SERAPH_3_BOSS',
        displayName: 'Voidgloom Seraph III',
      },
      percent(0.6),
    ),
    source(
      {
        id: 'VOIDGLOOM_SERAPH_4_BOSS__0',
        itemId: 'VOIDGLOOM_SERAPH_4_BOSS',
        displayName: 'Voidgloom Seraph IV',
      },
      percent(0.6734),
    ),
    source(
      { id: 'TIED__0', itemId: 'TIED', displayName: 'A Tied', level: 90 },
      percent(0.6),
    ),
    source(
      {
        id: 'VOIDLING_EXTREMIST_MONSTER__0',
        itemId: 'VOIDLING_EXTREMIST_MONSTER',
        displayName: 'Voidling Extremist',
        level: 100,
      },
      percent(0.04),
    ),
    source(
      {
        id: 'ZEALOT_MONSTER__2',
        itemId: 'ZEALOT_MONSTER',
        displayName: 'Zealot (Special)',
        level: 55,
      },
      percent(100),
    ),
  ];

  expect(sortDropSources(stored).map((drop) => drop.mob.displayName)).toEqual([
    'Zealot (Special)',
    'Voidgloom Seraph IV',
    'Voidgloom Seraph II',
    'A Tied',
    'Voidgloom Seraph III',
    'Voidling Extremist',
    'Per Hit',
    'Per Eye',
    'None',
    'Unread',
    'Unstated',
  ]);
});
