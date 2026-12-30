import { fileURLToPath } from 'node:url';
import { loadItemCatalog } from '@r0cksolid/emerald-core/loader';
import { describe, expect, it } from 'vitest';
import { catalogOfCrafts } from './fixture.test-helper.ts';
import { questOf, remaining } from './quest.ts';

const fixture = fileURLToPath(
  new URL('../../../../packages/core/testing/snapshot/', import.meta.url),
);
const catalog = await loadItemCatalog(fixture, null);

describe('questOf', () => {
  it("lists the plan's materials, then its steps, inputs first, each with what takes it", () => {
    const quest = questOf(catalog, 'TIGER;4', 2);

    expect(
      quest.rows.map(({ kind, item, count, usedBy }) => [
        kind,
        item,
        count,
        usedBy,
      ]),
    ).toEqual([
      ['material', 'RAW_CHICKEN', 256, ['TIGER;0']],
      ['material', 'ENCHANTED_RAW_CHICKEN', 2048, ['TIGER;4']],
      ['step', 'TIGER;0', 2, ['TIGER;1']],
      ['step', 'TIGER;1', 2, ['TIGER;2']],
      ['step', 'TIGER;2', 2, ['TIGER;3']],
      ['step', 'TIGER;3', 2, ['TIGER;4']],
      ['step', 'TIGER;4', 2, []],
    ]);
  });
});

describe('remaining', () => {
  const quest = questOf(catalog, 'TIGER;4', 1);

  it('leaves the whole plan with nothing in hand', () => {
    const start = remaining(quest, new Map());
    expect(start).toMatchObject({
      steps: 5,
      materials: 2,
      coins: 15_000_000,
      finished: 0,
    });
    expect(quest.rows.map(({ item }) => start.rest.get(item))).toEqual(
      quest.rows.map(({ count }) => count),
    );
  });

  it('covers what a step in hand is made from, and what only it takes', () => {
    const later = remaining(quest, new Map([['TIGER;1', 1]]));
    expect(later).toMatchObject({
      steps: 3,
      materials: 1,
      coins: 14_975_000,
      finished: 3,
    });
    expect(later.rest.get('RAW_CHICKEN')).toBe(0);
    expect(later.rest.get('ENCHANTED_RAW_CHICKEN')).toBe(1024);
  });

  // Top takes Mid and Shared, and Mid takes Shared too, so having Mid leaves Top's part.
  it('keeps the part of a shared input that another step still needs', () => {
    const shared = questOf(
      catalogOfCrafts(
        new Map([
          ['TOP', ['MID', 'SHARED']],
          ['MID', ['SHARED', 'BASE']],
          ['SHARED', ['ORE']],
        ]),
      ),
      'TOP',
      1,
    );
    const left = (have: Map<string, number>) =>
      Object.fromEntries(remaining(shared, have).rest);

    expect(left(new Map())).toMatchObject({ SHARED: 2, ORE: 2, BASE: 1 });
    expect(left(new Map([['MID', 1]]))).toMatchObject({
      SHARED: 1,
      ORE: 1,
      BASE: 0,
    });
  });

  it('shrinks a row by the part of it in hand, and what only it needs to match', () => {
    // Each Tiger;0 takes 128 Raw Chicken, and each later tier one of the tier before it.
    const three = questOf(catalog, 'TIGER;4', 3);
    const { rest, runs } = remaining(
      three,
      new Map([
        ['TIGER;1', 2],
        ['RAW_CHICKEN', 100],
      ]),
    );
    expect(rest.get('TIGER;1')).toBe(1);
    expect(runs.get('TIGER;0')).toBe(1);
    expect(rest.get('RAW_CHICKEN')).toBe(28);
    // More than what is left to need is none left, not less than none.
    const more = new Map([['TIGER;1', 5]]);
    expect(remaining(three, more).rest.get('RAW_CHICKEN')).toBe(0);
  });
});
