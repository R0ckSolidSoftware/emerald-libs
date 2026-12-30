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
import { KUUDRA_TIERS } from './chest-loot.ts';
import { MOB_TYPES, mobTypeLine } from './category.ts';
import { isLevelledBook } from './family.ts';
import { HUNT_LINE_SOURCES, huntsOfDrop } from './hunting.ts';
import { loadItemCatalog } from './loader.ts';
import type { Snapshot } from './snapshot.ts';
import {
  SOURCE_PLACES,
  sourceLinesOf,
  unplacedSourceLines,
} from './sources.ts';
import { isChestDrop, itemWays } from './ways.ts';

const committed = fileURLToPath(new URL('../data/', import.meta.url));
const catalog = await loadItemCatalog(committed, null);
const {
  chestLoot,
  mobVariants,
  dropSources,
  items,
  recipes,
  shards,
}: Pick<
  Snapshot,
  'chestLoot' | 'mobVariants' | 'dropSources' | 'items' | 'recipes' | 'shards'
> = JSON.parse(await readFile(`${committed}snapshot.json`, 'utf8'));
const droppedItems = new Set(dropSources.map((source) => source.item));

/** The methods each drop table's drops were placed under, by table id. */
const methodsByTable = new Map<string, Set<string>>();
for (const item of droppedItems) {
  for (const way of itemWays(catalog, item)) {
    if (way.evidence !== 'drop') {
      continue;
    }
    const methods = methodsByTable.get(way.record.mob.id) ?? new Set();
    methodsByTable.set(way.record.mob.id, methods.add(way.method));
  }
}

describe('drop attribution on the committed snapshot', () => {
  it.each([
    // Only its island places it.
    ['SNIPER_MONSTER', 'dungeons'],
    ['REVENANT_HORROR_5_BOSS', 'slayers'],
    ['REVENANT_SYCOPHANT_MINIBOSS', 'slayers'],
    ['SKYBLOCK_CORPSE_LAPIS', 'glaciteMineshafts'],
    ['SKYBLOCK_FIG_TREE_GIFTS', 'treeGifts'],
    ['GREEN_GIFT', 'openingContainers'],
    ['ZOMBIE_MONSTER', 'mobDrops'],
  ])('places every drop of %s under %s', (mob, method) => {
    const tables = [
      ...new Set(catalog.dropsOf(mob).map((source) => source.mob.id)),
    ];
    expect(tables).not.toEqual([]);
    for (const table of tables) {
      expect([...(methodsByTable.get(table) ?? [])]).toEqual([method]);
    }
  });

  it('places every drop source, and never splits a table across methods', () => {
    // A shard's table that is a hunt is a Hunting way instead, and a floor boss's chests are
    // the chest loot's ways.
    const drops = [...droppedItems]
      .flatMap((item) => catalog.dropSourcesFor(item))
      .filter(
        (source) =>
          huntsOfDrop(catalog, source).length === 0 && !isChestDrop(source),
      );
    expect(methodsByTable.size).toBe(
      new Set(drops.map((source) => source.mob.id)).size,
    );
    const split = [...methodsByTable].filter(([, methods]) => methods.size > 1);
    expect(split).toEqual([]);
  });

  // Mobs are told by their name's suffix, so a renamed suffix would turn mobs into items
  // whose drops still land under a mob's method.
  it('finds a mob behind every drop table the drop rules place as a mob', () => {
    const notForMobs = new Set([
      'openingContainers',
      'glaciteMineshafts',
      'treeGifts',
    ]);
    const placedAsNotMob = (table: string) => {
      const methods = [...(methodsByTable.get(table) ?? [])];
      return (
        methods.length > 0 && methods.every((method) => notForMobs.has(method))
      );
    };
    const unmarked = mobVariants
      .filter(({ itemId }) => catalog.summaryOf(itemId)?.category !== 'mob')
      .filter(({ id }) => !placedAsNotMob(id))
      .map(({ itemId }) => itemId);
    expect(unmarked).toEqual([]);
  });
});

describe('event tags on the committed snapshot', () => {
  // A renamed NPC or a reworded line would silently stop tagging, so each key must occur.
  it('finds every requirement line, hunting line, seller and offer the tag map names', () => {
    const lines = new Set(
      mobVariants.flatMap((variant) => variant.requirements),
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
      [...HUNT_LINE_TAGS.keys(), ...HUNT_LINE_SOURCES.keys()].filter(
        (line) => !huntingLines.has(line),
      ),
    ).toEqual([]);
    expect(
      [...SELLER_TAGS.keys()].filter((seller) => !sellers.has(seller)),
    ).toEqual([]);
    const named = [...OFFER_TAGS].flatMap(([seller, outputs]) =>
      [...outputs.keys()].map((output) => `${seller} ${output}`),
    );
    expect(named.filter((offer) => !offers.includes(offer))).toEqual([]);
  });

  // The gate keys on the closed type list, so a new type would otherwise go unread.
  it('names only the mob types MOB_TYPES lists', () => {
    const named = new Set(
      items.flatMap(({ lore }) =>
        lore.flatMap((line) => mobTypeLine(line) ?? []),
      ),
    );
    const listed = new Set<string>(MOB_TYPES);
    expect([...named].filter((name) => !listed.has(name))).toEqual([]);
  });

  // A refresh that adds a Mythological mob would otherwise leave its shard ungated.
  it('gates exactly the shards named after a Mythological mob', () => {
    const shardNames = new Set(
      items.flatMap(({ id }) => {
        const summary = catalog.summaryOf(id);
        return summary?.mobTypes?.includes('Mythological')
          ? [`${summary.displayName} Shard`]
          : [];
      }),
    );
    const named = items
      .filter(({ displayName }) => shardNames.has(displayName))
      .map(({ id }) => id);
    expect(named.toSorted()).toEqual([...HUNT_SHARD_TAGS.keys()].toSorted());
  });

  it.each([...HUNT_SHARD_TAGS.keys()])(
    'gates every Hunting row of %s',
    (id) => {
      const tags = itemWays(catalog, id)
        .filter((way) => way.method === 'hunting')
        .map((way) => way.tags);
      expect(tags).not.toEqual([]);
      for (const each of tags) {
        expect(each).toEqual([
          { kind: 'mayorPerk', perk: 'Mythological Ritual' },
        ]);
      }
    },
  );

  it('gates the drops of exactly the Mythological mobs, by their type', () => {
    const gated = new Set(
      [...droppedItems].flatMap((item) =>
        itemWays(catalog, item).flatMap((way) =>
          way.evidence === 'drop' &&
          way.tags.some(
            (tag) =>
              tag.kind === 'mayorPerk' && tag.perk === 'Mythological Ritual',
          )
            ? [catalog.summaryOf(way.record.mob.itemId)?.displayName]
            : [],
        ),
      ),
    );
    expect([...gated].toSorted()).toEqual([
      'Cretan Bull',
      'Gaia Construct',
      'Harpy',
      'King Minos',
      'Manticore',
      'Minos Champion',
      'Minos Hunter',
      'Minos Inquisitor',
      'Minotaur',
      'Siamese Lynxes',
      'Sphinx',
      'Stranded Nymph',
    ]);
  });
});

describe('menu lines that are not hunting on the committed snapshot', () => {
  const shard = (name: string) => `ATTRIBUTE_SHARD_${name};1`;
  const huntsOf = (id: string) =>
    itemWays(catalog, id).flatMap((way) =>
      way.evidence === 'hunt' ? [way.record.hunt] : [],
    );
  const otherTexts = (id: string) =>
    huntsOf(id).flatMap((hunt) => (hunt.kind === 'other' ? [hunt.text] : []));

  it("drops Sanger's shop line beside Sanger's offer", () => {
    const line = "Purchased in Sanger's Shop.";
    const sanger = shards.filter(({ huntingLines }) =>
      huntingLines.includes(line),
    );
    expect(sanger).toHaveLength(5);
    for (const { id } of sanger) {
      expect(otherTexts(id)).not.toContain(line);
      expect(
        itemWays(catalog, id).some(
          (way) =>
            way.evidence === 'recipe' &&
            way.record.kind === 'npc' &&
            way.record.seller.id === 'SANGER_NPC',
        ),
      ).toBe(true);
    }
  });

  // Eight slayer bosses drop it, Sven Packmaster V the latest.
  it('drops the slayer line beside the Slayers drops it describes', () => {
    const id = shard('SLAYER_DISCOUNT');
    expect(
      itemWays(catalog, id).filter((way) => way.method === 'slayers'),
    ).toHaveLength(8);
    expect(huntsOf(id)).toEqual([]);
  });

  it.each(['MENDING', 'PITY', 'STAR_BAIT', 'WINGS_OF_DESTINY'])(
    'files the Kuudra line of %s under Kuudra',
    (name) => {
      const evidence = itemWays(catalog, shard(name))
        .filter((way) => way.method === 'kuudra')
        .map((way) => way.evidence);
      expect([...new Set(evidence)]).toEqual(['chest']);
      expect(otherTexts(shard(name))).toEqual([]);
    },
  );

  it('files tree gift lines under Tree gifts, once per gift', () => {
    expect(
      shards.filter(({ id }) =>
        otherTexts(id).some((text) => text.includes('Tree Gifts')),
      ),
    ).toEqual([]);
    const giftsOf = (name: string) =>
      itemWays(catalog, shard(name))
        .filter((way) => way.method === 'treeGifts')
        .map((way) =>
          way.evidence === 'listed' ? way.record.name : way.evidence,
        );
    expect(giftsOf('TOUGH_CLAWS')).toEqual(['drop']);
    expect(giftsOf('CHOP')).toEqual(['drop', 'drop', 'drop']);
    for (const name of [
      'NOCTURNAL_ANIMAL',
      'MOONGLADE_MASTERY',
      'FOREST_ESSENCE',
    ]) {
      expect(giftsOf(name)).toEqual(['Fig Tree Gift', 'Mangrove Tree Gift']);
    }
  });

  it("drops Brynmor's shop line, whose offer is gated by the Mining Fiesta", () => {
    expect(otherTexts(shard('FIESTA_FORTUNE'))).toEqual([]);
  });
});

describe('listed sources on the committed snapshot', () => {
  const books = items.filter(isLevelledBook);
  const listedOf = (id: string) =>
    itemWays(catalog, id).filter((way) => way.evidence === 'listed');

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
    ['SHARPNESS;7', ['Experiments', 'Bazaar']],
  ])('lists the sources of %s', (id, names) => {
    expect(listedOf(id).map((way) => way.record.name)).toEqual(names);
  });

  it('keeps a slayer drop in place of the listed source repeating it', () => {
    const slayers = itemWays(catalog, 'BANE_OF_ARTHROPODS;6').filter(
      (way) => way.method === 'slayers',
    );
    expect(slayers).toHaveLength(3);
    expect(slayers.filter((way) => way.evidence === 'listed')).toEqual([]);
  });

  it('gates a Scorpius book by Darker Auctions', () => {
    const scorpius = listedOf('POWER;7').find(
      (way) => way.record.name === 'Scorpius',
    );
    expect(scorpius?.tags).toEqual([
      { kind: 'mayorPerk', perk: 'Darker Auctions' },
    ]);
  });

  // The row carries its event's gate; its mob's Mythological type gives it too.
  it('gates a Mythological Event book by Mythological Ritual', () => {
    const event = listedOf('ULTIMATE_CHIMERA;2').find(
      (way) => way.record.name === 'Mythological Event',
    );
    expect(event?.tags).toEqual([
      { kind: 'mayorPerk', perk: 'Mythological Ritual' },
    ]);
  });

  it('answers no way for a book only an upgrade item reaches', () => {
    expect(itemWays(catalog, 'TURBO_WHEAT;6')).toEqual([]);
  });
});

describe('crafted books on the committed snapshot', () => {
  it('crafts no book whose recipe the game removed, and still SPIKED_HOOK;6', () => {
    const crafts = (id: string) =>
      itemWays(catalog, id).some((way) => way.method === 'crafting');
    const books = ['LIFE_STEAL;2', 'LUCK;4', 'POWER;4', 'VENOMOUS;4'];
    expect(books.filter((id) => !catalog.item(id))).toEqual([]);
    expect(books.filter(crafts)).toEqual([]);
    expect(crafts('SPIKED_HOOK;6')).toBe(true);
  });
});

describe('the Anvil on the committed snapshot', () => {
  const anvilWaysOf = (id: string) =>
    itemWays(catalog, id).filter((way) => way.method === 'anvil');

  it.each([
    // Its page names the cap, V.
    ['SHARPNESS;5', true],
    ['SHARPNESS;6', false],
    // Its page says VI to IX combine, and the Enchantment Table gives I to V.
    ['FEATHER_FALLING;7', true],
    ['FEATHER_FALLING;6', false],
    ['TABASCO;3', true],
  ])('combines two books into %s: %s', (id, combines) => {
    expect(anvilWaysOf(id)).toHaveLength(combines ? 1 : 0);
  });

  // The Enchantment Table alone lists levels I to V, and it gives no book to start from.
  it('answers no combination for a book whose lower levels nothing gives', () => {
    expect(catalog.recipesFor('AIMING;5').map(({ kind }) => kind)).toEqual([
      'anvil',
    ]);
    expect(anvilWaysOf('AIMING;5')).toEqual([]);
  });

  // An upgrade item, such as Vibrant Coral, takes a book past the Anvil's cap.
  it('combines no book into a level an upgrade item gives', () => {
    const upgraded = items
      .filter(({ id, lore }) => {
        const level = Number(id.split(';')[1]);
        return (
          anvilWaysOf(id).length > 0 &&
          sourceLinesOf(lore).some(
            ({ name, from, to }) =>
              SOURCE_PLACES.get(name)?.kind === 'upgrade' &&
              from <= level &&
              level <= to,
          )
        );
      })
      .map(({ id }) => id);
    // NEU's lore has Vibrant Coral give V, but by its wiki page the coral gives VI, and
    // the Anvil V.
    expect(upgraded).toEqual(['SCUBA;5']);
  });
});

describe('chest loot on the committed snapshot', () => {
  const chestWaysOf = (id: string) =>
    itemWays(catalog, id).filter((way) => way.evidence === 'chest');
  const dungeonWaysOf = (id: string) =>
    itemWays(catalog, id).filter((way) => way.method === 'dungeons');

  // Chest loot replaces NEU's chest drops as ways, so no floor may be lost by it.
  it("holds every item of NEU's floor boss chests on the same floor", () => {
    const bosses = [
      'BONZO_BOSS',
      'SCARF_BOSS',
      'PROFESSOR_BOSS',
      'THORN_BOSS',
      'LIVID_BOSS',
      'SADAN_BOSS',
      'NECRON_BOSS',
    ];
    const drops = bosses.flatMap((boss, index) =>
      catalog
        .dropsOf(boss)
        .filter(isChestDrop)
        .map(({ item, mob }) => ({
          item,
          floor: index + 1,
          masterMode: mob.displayName.endsWith('(Master Mode)'),
        })),
    );
    expect(drops).toHaveLength(
      dropSources.filter(({ notes }) =>
        notes.some((note) => note.startsWith('Chest Price:')),
      ).length,
    );
    expect(
      drops.filter(
        ({ item, floor, masterMode }) =>
          !catalog
            .chestLootFor(item)
            .some(
              (row) =>
                row.kind === 'dungeon' &&
                row.floor === floor &&
                row.masterMode === masterMode,
            ),
      ),
    ).toEqual([]);
  });

  it("replaces NEU's drops and a book's listed Catacombs with the rows", () => {
    expect(dungeonWaysOf('BONZO_STAFF').map((way) => way.evidence)).toEqual(
      Array(4).fill('chest'),
    );
    const listed = items
      .filter(({ id }) => chestWaysOf(id).length > 0)
      .filter(({ id }) =>
        dungeonWaysOf(id).some((way) => way.evidence === 'listed'),
      );
    expect(listed).toEqual([]);
    // No chest holds this level, so its lore is all that says it comes from there.
    expect(dungeonWaysOf('ULTIMATE_BANK;4')).toMatchObject([
      { evidence: 'listed', record: { name: 'Catacombs' } },
    ]);
  });

  it('orders the rows of NECRON_HANDLE best first, with what the chest costs', () => {
    expect(chestWaysOf('NECRON_HANDLE').map((way) => way.record)).toMatchObject(
      [
        {
          floor: 7,
          masterMode: true,
          chest: 'Bedrock',
          percent: 0.1296,
          costs: [{ kind: 'coins', amount: 100_000_000 }],
        },
        { floor: 7, masterMode: false, chest: 'Bedrock', percent: 0.1067 },
      ],
    );
  });

  // The page gives each slot's rows as shares of one roll, so a lost row leaves a gap.
  it.each(KUUDRA_TIERS)(
    "fills both slots of the %s tier's paid chest",
    (tier) => {
      for (const slot of [1, 2]) {
        const percents = chestLoot.flatMap((row) =>
          row.kind === 'kuudra' && row.tier === tier && row.slot === slot
            ? [row.percent]
            : [],
        );
        const total = percents.reduce((sum, percent) => sum + percent, 0);
        expect(Math.round(total)).toBe(100);
      }
    },
  );

  it("finds STRONG_MANA;5 in the Infernal tier's paid chest, for its key", () => {
    expect(itemWays(catalog, 'STRONG_MANA;5')).toMatchObject([
      {
        method: 'kuudra',
        evidence: 'chest',
        record: {
          tier: 'Infernal',
          chest: 'Paid',
          slot: 2,
          percent: 8.8,
          costs: [{ kind: 'item', id: 'KUUDRA_INFERNAL_TIER_KEY', count: 1 }],
        },
      },
      { method: 'bazaarAndAuctionHouse' },
      { method: 'anvil' },
    ]);
  });

  // The menu line names the floor, which the chest loot says too.
  it('leaves no hunting line beside the chest loot of a shard', () => {
    const shard = 'ATTRIBUTE_SHARD_CATACOMBS_EXPLORER;1';
    expect(itemWays(catalog, shard).map((way) => way.method)).not.toContain(
      'hunting',
    );
    expect(chestWaysOf(shard)).not.toEqual([]);
  });
});

describe('Brewing on the committed snapshot', () => {
  // A potion that leaves or joins the list, or changes its levels, means the wiki's potion
  // module changed, so read it before changing the list.
  it('brews these potions at these levels', () => {
    const levels: Record<string, string> = {};
    for (const { id } of items) {
      const [name = '', level = ''] = id.split(';');
      if (itemWays(catalog, id).some((way) => way.method === 'brewing')) {
        levels[name] = `${levels[name] ?? ''}${level}`;
      }
    }
    expect(levels).toMatchInlineSnapshot(`
      {
        "POTION_ABSORPTION": "12345678",
        "POTION_ADRENALINE": "12345678",
        "POTION_AGILITY": "1234",
        "POTION_ARCHERY": "1234",
        "POTION_AWKWARD": "",
        "POTION_BLINDNESS": "123",
        "POTION_BURNING": "1234",
        "POTION_COLD_RESISTANCE": "1234",
        "POTION_CRITICAL": "1234",
        "POTION_DAMAGE": "12345678",
        "POTION_DODGE": "1234",
        "POTION_EXPERIENCE": "1234",
        "POTION_FIRE_RESISTANCE": "1",
        "POTION_HASTE": "1234",
        "POTION_HEALING": "12345678",
        "POTION_INVISIBILITY": "1",
        "POTION_JUMP_BOOST": "1234",
        "POTION_KNOCKBACK": "1234",
        "POTION_MANA": "12345678",
        "POTION_NIGHT_VISION": "12",
        "POTION_PET_LUCK": "1234",
        "POTION_POISON": "1234",
        "POTION_RABBIT": "123456",
        "POTION_REGENERATION": "12345678",
        "POTION_RESISTANCE": "12345678",
        "POTION_SLOWNESS": "12345678",
        "POTION_SPEED": "12345678",
        "POTION_SPELUNKER": "1234",
        "POTION_STAMINA": "1234",
        "POTION_STRENGTH": "12345678",
        "POTION_STUN": "1234",
        "POTION_TRUE_DEFENSE": "1234",
        "POTION_VENOMOUS": "1234",
        "POTION_WATER_BREATHING": "123456",
        "POTION_WEAKNESS": "12345678",
        "POTION_WOUNDED": "1234",
      }
    `);
  });

  it('brews the Awkward Potion most potions start from out of Water Bottles', () => {
    expect(itemWays(catalog, 'POTION_AWKWARD')).toMatchObject([
      {
        method: 'brewing',
        record: {
          outputCount: 3,
          costs: [
            { id: 'POTION', count: 3 },
            { id: 'NETHER_STALK', count: 1 },
          ],
        },
      },
    ]);
  });

  it('brews POTION_SPEED;6 from the level its last ingredient gives', () => {
    expect(itemWays(catalog, 'POTION_SPEED;6')).toMatchObject([
      {
        method: 'brewing',
        plannable: true,
        record: {
          kind: 'brew',
          outputCount: 3,
          costs: [
            { id: 'POTION_SPEED;5', count: 3 },
            { id: 'GLOWSTONE_DUST', count: 1 },
          ],
        },
      },
    ]);
  });
});

describe('mined blocks on the committed snapshot', () => {
  it('gathers TITANIUM_ORE, which no collection counts, from its block', () => {
    expect(itemWays(catalog, 'TITANIUM_ORE')).toMatchObject([
      {
        method: 'gathering',
        evidence: 'block',
        record: { name: 'Titanium Ore', breakingPower: 5 },
      },
    ]);
  });
});

describe('skill actions on the committed snapshot', () => {
  // Its collection is Hypixel's aggregate Mushroom collection, so only its lore line and
  // the XP for breaking it say that it is farmed.
  it('gathers RED_MUSHROOM, a member of an aggregate collection, by breaking it', () => {
    expect(
      itemWays(catalog, 'RED_MUSHROOM').filter(
        (way) => way.method === 'gathering',
      ),
    ).toMatchObject([
      {
        evidence: 'skillAction',
        record: { skill: 'FARMING', action: 'BREAK_BLOCK' },
      },
    ]);
  });
});
