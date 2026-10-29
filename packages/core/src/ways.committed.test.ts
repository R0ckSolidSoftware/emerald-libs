// The drop rules and the event map key on text NEU editors write by hand, so they are
// checked against the committed snapshot: a refresh that moves a named mob, splits a
// table, or renames a mapped seller or line fails here.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { OFFER_TAGS, REQUIREMENT_TAGS, SELLER_TAGS } from './events.ts';
import { huntsOfDrop } from './hunting.ts';
import { loadItemCatalog } from './loader.ts';
import type { Snapshot } from './snapshot.ts';
import { itemWays, listWays } from './ways.ts';

const committed = fileURLToPath(new URL('../data/', import.meta.url));
const catalog = await loadItemCatalog(committed, null);
const { dropSources, recipes }: Pick<Snapshot, 'dropSources' | 'recipes'> =
  JSON.parse(await readFile(`${committed}snapshot.json`, 'utf8'));

/** The methods each drop table's drops were placed under, by table id. */
const methodsByTable = new Map<string, Set<string>>();
for (const item of new Set(dropSources.map((source) => source.item))) {
  const { obtain } = itemWays(catalog, item);
  for (const way of [...obtain.activities, ...obtain.openAndBreakDown]) {
    if (way.method === 'hunting' || way.method === 'gathering') continue;
    const methods = methodsByTable.get(way.record.mob.id) ?? new Set();
    methodsByTable.set(way.record.mob.id, methods.add(way.method));
  }
}

describe('drop attribution on the committed snapshot', () => {
  it.each([
    ['BONZO_BOSS', 'dungeons'],
    ['REVENANT_HORROR_5_BOSS', 'slayers'],
    ['SKYBLOCK_CORPSE_LAPIS', 'glaciteMineshafts'],
    ['SKYBLOCK_FIG_TREE_GIFTS', 'treeGifts'],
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
    // A shard's table that is a hunt is a Hunting way instead.
    const drops = dropSources.filter(
      (source) => huntsOfDrop(catalog, source).length === 0,
    );
    expect(methodsByTable.size).toBe(
      new Set(drops.map((source) => source.mob.id)).size,
    );
    const split = [...methodsByTable].filter(([, methods]) => methods.size > 1);
    expect(split).toEqual([]);
  });
});

describe('event tags on the committed snapshot', () => {
  // A renamed NPC or a reworded line would silently stop tagging, so each key must occur.
  it('finds every requirement line, seller and offer the tag map names', () => {
    const lines = new Set(
      dropSources.flatMap((source) => source.mobRequirements),
    );
    const offers = recipes.flatMap((recipe) =>
      recipe.kind === 'npc' ? [`${recipe.seller.id} ${recipe.output}`] : [],
    );
    const sellers = new Set(offers.map((offer) => offer.split(' ')[0]));
    expect(
      [...REQUIREMENT_TAGS.keys()].filter((line) => !lines.has(line)),
    ).toEqual([]);
    expect(
      [...SELLER_TAGS.keys()].filter((seller) => !sellers.has(seller)),
    ).toEqual([]);
    const named = [...OFFER_TAGS].flatMap(([seller, outputs]) =>
      [...outputs.keys()].map((output) => `${seller} ${output}`),
    );
    expect(named.filter((offer) => !offers.includes(offer))).toEqual([]);
  });

  it("gates a mythological creature's drops, read from its name", () => {
    const [source] = catalog.dropsOf('CRETAN_BULL_MONSTER');
    const way = listWays(itemWays(catalog, source?.item ?? '')).find(
      (each) => each.record === source,
    );
    expect(way?.tags).toContainEqual({
      kind: 'mayorPerk',
      perk: 'Mythological Ritual',
    });
  });
});
