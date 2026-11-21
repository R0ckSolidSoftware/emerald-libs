// The drop rules, the event map and the source table key on text NEU editors write by
// hand, so they are checked against the committed snapshot: a refresh that moves a named
// mob, splits a table, or renames a mapped seller, line or source fails here.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  HUNT_LINE_TAGS,
  HUNT_SHARD_TAGS,
  OFFER_TAGS,
  REQUIREMENT_TAGS,
  SELLER_TAGS,
} from './gates.ts';
import { isLevelledBook } from './family.ts';
import { huntsOfDrop } from './hunting.ts';
import { loadItemCatalog } from './loader.ts';
import type { Snapshot } from './snapshot.ts';
import {
  SOURCE_PLACES,
  sourceLinesOf,
  unplacedSourceLines,
} from './sources.ts';
import { itemWays, listWays } from './ways.ts';

const committed = fileURLToPath(new URL('../data/', import.meta.url));
const catalog = await loadItemCatalog(committed, null);
const {
  dropSources,
  items,
  recipes,
  shards,
}: Pick<Snapshot, 'dropSources' | 'items' | 'recipes' | 'shards'> = JSON.parse(
  await readFile(`${committed}snapshot.json`, 'utf8'),
);

/** The methods each drop table's drops were placed under, by table id. */
const methodsByTable = new Map<string, Set<string>>();
for (const item of new Set(dropSources.map((source) => source.item))) {
  const { obtain } = itemWays(catalog, item);
  for (const way of [...obtain.activities, ...obtain.openAndBreakDown]) {
    if (way.evidence !== 'drop') continue;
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
  it('finds every requirement line, hunting line, seller and offer the tag map names', () => {
    const lines = new Set(
      dropSources.flatMap((source) => source.mobRequirements),
    );
    const huntingLines = new Set(shards.flatMap((shard) => shard.huntingLines));
    const offers = recipes.flatMap((recipe) =>
      recipe.kind === 'npc' ? [`${recipe.seller.id} ${recipe.output}`] : [],
    );
    const sellers = new Set(offers.map((offer) => offer.split(' ')[0]));
    expect(
      [...REQUIREMENT_TAGS.keys()].filter((line) => !lines.has(line)),
    ).toEqual([]);
    expect(
      [...HUNT_LINE_TAGS.keys()].filter((line) => !huntingLines.has(line)),
    ).toEqual([]);
    expect(
      [...SELLER_TAGS.keys()].filter((seller) => !sellers.has(seller)),
    ).toEqual([]);
    const named = [...OFFER_TAGS].flatMap(([seller, outputs]) =>
      [...outputs.keys()].map((output) => `${seller} ${output}`),
    );
    expect(named.filter((offer) => !offers.includes(offer))).toEqual([]);
  });

  // Hunts that collapse into one way keep the first one's tags, so a refresh that adds an
  // untagged twin of a mapped line would lose the gate while the line still occurs.
  it("gates the Packrat and Snowfin Shards' Hunting rows", () => {
    const huntTags = (id: string) =>
      listWays(itemWays(catalog, id))
        .filter((way) => way.method === 'hunting')
        .map((way) => way.tags);
    expect(huntTags('ATTRIBUTE_SHARD_FIESTA_FORTUNE;1')).toEqual([
      [{ kind: 'mayorPerk', perk: 'Mining Fiesta' }],
    ]);
    expect(huntTags('ATTRIBUTE_SHARD_WINTER_SERENDIPITY;1')).toEqual([
      [{ kind: 'when', event: "Jerry's Workshop" }],
    ]);
  });

  // A refresh that adds a creature would otherwise leave its shard ungated.
  it('gates exactly the shards named after a mythological creature', () => {
    const creatures = items.flatMap(({ displayName }) => {
      const [, name] =
        /^(.+) \(Mythological Creature\)$/.exec(displayName) ?? [];
      return name ? [`${name} Shard`] : [];
    });
    const named = items
      .filter(({ displayName }) => creatures.includes(displayName))
      .map(({ id }) => id);
    expect(named.toSorted()).toEqual([...HUNT_SHARD_TAGS.keys()].toSorted());
  });

  it.each([...HUNT_SHARD_TAGS.keys()])(
    'gates every Hunting row of %s',
    (id) => {
      const tags = listWays(itemWays(catalog, id))
        .filter((way) => way.method === 'hunting')
        .map((way) => way.tags);
      expect(tags).not.toEqual([]);
      for (const each of tags)
        expect(each).toEqual([
          { kind: 'mayorPerk', perk: 'Mythological Ritual' },
        ]);
    },
  );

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

describe('listed sources on the committed snapshot', () => {
  const books = items.filter(isLevelledBook);
  const listedOf = (id: string) =>
    listWays(itemWays(catalog, id)).filter((way) => way.evidence === 'listed');

  // Silex and Forest's Favor occur only out of any book's level, so every line counts.
  it('finds every row of the source table on a book', () => {
    const names = new Set(
      books.flatMap(({ lore }) => sourceLinesOf(lore).map(({ name }) => name)),
    );
    expect(
      [...SOURCE_PLACES.keys()].filter((name) => !names.has(name)),
    ).toEqual([]);
  });

  it('names only catalog items in the source table', () => {
    const ids = [...SOURCE_PLACES.values()].flatMap((place) =>
      place.kind === 'way' ? place.ids : [],
    );
    expect(ids.filter((id) => !catalog.item(id))).toEqual([]);
  });

  // A book that loses its heading has no line left for the import to reject.
  it('finds a source block on every book', () => {
    const bare = books.filter(({ lore }) => sourceLinesOf(lore).length === 0);
    expect(bare.map(({ id }) => id)).toEqual([]);
  });

  // The import rejects these, but the table is edited by hand between imports.
  it("places every line of every book's source block", () => {
    expect(books.flatMap(({ lore }) => unplacedSourceLines(lore))).toEqual([]);
  });

  it.each([
    ['SMITE;7', ['Catacombs']],
    ['ABSORB;1', ['Bazaar', 'Community Shop']],
    ['CHAMPION;1', ['Bazaar']],
    ['AIMING;1', ['Enchantment Table']],
    ['TELEKINESIS;1', ['Rusty', 'Enchantment Table']],
    ['SHARPNESS;5', ['Enchantment Table']],
    ['SHARPNESS;6', ['Experiments', 'Bazaar', 'Dark Auction']],
    ['SHARPNESS;7', ['Experiments', 'Bazaar', 'Scorpius']],
  ])('lists the sources of %s', (id, names) => {
    expect(listedOf(id).map((way) => way.record.name)).toEqual(names);
  });

  it('keeps a slayer drop in place of the listed source repeating it', () => {
    const slayers = listWays(itemWays(catalog, 'BANE_OF_ARTHROPODS;6')).filter(
      (way) => way.method === 'slayers',
    );
    expect(slayers).toHaveLength(3);
    expect(slayers.filter((way) => way.evidence === 'listed')).toEqual([]);
  });

  it('gates a Scorpius book by Darker Auctions', () => {
    const scorpius = listedOf('SHARPNESS;7').at(-1);
    expect(scorpius?.tags).toEqual([
      { kind: 'mayorPerk', perk: 'Darker Auctions' },
    ]);
  });

  // The row takes its gate from its mob's kind, which only the mob's name states.
  it('gates a Mythological Event book by Mythological Ritual', () => {
    const event = listedOf('ULTIMATE_CHIMERA;2').find(
      (way) => way.record.name === 'Mythological Event',
    );
    expect(event?.tags).toEqual([
      { kind: 'mayorPerk', perk: 'Mythological Ritual' },
    ]);
  });

  it('answers no way for a book only an upgrade item reaches', () => {
    expect(listWays(itemWays(catalog, 'TURBO_WHEAT;6'))).toEqual([]);
  });
});
