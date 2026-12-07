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

  it('leaves the whole plan with nothing ticked', () => {
    const start = remaining(quest, new Set());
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

  it('covers what a ticked step is made from, and what only it takes', () => {
    const later = remaining(quest, new Set(['TIGER;1']));
    expect(later).toMatchObject({
      steps: 3,
      materials: 1,
      coins: 14_975_000,
      finished: 3,
    });
    expect(later.rest.get('RAW_CHICKEN')).toBe(0);
    expect(later.rest.get('ENCHANTED_RAW_CHICKEN')).toBe(1024);
  });

  // Top takes Mid and Shared, and Mid takes Shared too, so ticking Mid leaves Top's part.
  it('keeps the part of a shared input that an unticked step still needs', () => {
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
    const left = (done: Set<string>) =>
      Object.fromEntries(remaining(shared, done).rest);

    expect(left(new Set())).toMatchObject({ SHARED: 2, ORE: 2, BASE: 1 });
    expect(left(new Set(['MID']))).toMatchObject({
      SHARED: 1,
      ORE: 1,
      BASE: 0,
    });
  });
});
