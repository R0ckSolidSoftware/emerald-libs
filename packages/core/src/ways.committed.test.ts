// The drop rules read lore NEU editors write by hand, so they are checked against the
// committed snapshot: a refresh that moves a named mob, or splits a table, fails here.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadItemCatalog } from './loader.ts';
import type { Snapshot } from './snapshot.ts';
import { itemWays } from './ways.ts';

const committed = fileURLToPath(new URL('../data/', import.meta.url));
const catalog = await loadItemCatalog(committed, null);
const { dropSources }: Pick<Snapshot, 'dropSources'> = JSON.parse(
  await readFile(`${committed}snapshot.json`, 'utf8'),
);

/** The methods each drop table's drops were placed under, by table id. */
const methodsByTable = new Map<string, Set<string>>();
for (const item of new Set(dropSources.map((source) => source.item))) {
  const { obtain } = itemWays(catalog, item);
  for (const way of [...obtain.activities, ...obtain.openAndBreakDown]) {
    if (way.method === 'hunting') continue;
    const methods = methodsByTable.get(way.record.mob.id) ?? new Set();
    methodsByTable.set(way.record.mob.id, methods.add(way.method));
  }
}

describe('drop attribution on the committed snapshot', () => {
  it.each([
    ['BONZO_BOSS', 'dungeons'],
    ['REVENANT_HORROR_5_BOSS', 'slayers'],
    ['SKYBLOCK_CORPSE_LAPIS', 'glaciteMineshafts'],
    ['SKYBLOCK_FIG_TREE_GIFTS', 'gathering'],
    ['GREEN_GIFT', 'openingContainers'],
    ['ZOMBIE_MONSTER', 'mobDrops'],
  ])('places every drop of %s under %s', (mob, method) => {
    const tables = [
      ...new Set(catalog.dropsOf(mob).map((source) => source.mob.id)),
    ];
    expect(tables).not.toEqual([]);
    for (const table of tables)
      expect([...(methodsByTable.get(table) ?? [])]).toEqual([method]);
  });

  it('places every drop source, and never splits a table across methods', () => {
    expect(methodsByTable.size).toBe(
      new Set(dropSources.map((source) => source.mob.id)).size,
    );
    const split = [...methodsByTable].filter(([, methods]) => methods.size > 1);
    expect(split).toEqual([]);
  });
});
