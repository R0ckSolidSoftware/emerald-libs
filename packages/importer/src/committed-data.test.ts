import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { createItemCatalog } from '@r0cksolid/emerald-core';
import type { Meta, Snapshot } from '@r0cksolid/emerald-core';
import { rarityName } from './formatting.ts';
import { DATA_FILES } from './data-files.ts';
import { ICON_MANIFEST_FILE } from './manifest.ts';
import { checkImportRecords } from './write-import.ts';

const dataDirectory = new URL('../../core/data/', import.meta.url);

/** Parses one committed data file. */
async function readData(file: string): Promise<unknown> {
  return JSON.parse(await readFile(new URL(file, dataDirectory), 'utf8'));
}

it('keeps the committed snapshot, meta and icon manifest in agreement', async () => {
  const records = {
    snapshot: await readData(DATA_FILES.snapshot),
    meta: await readData(DATA_FILES.meta),
    iconManifest: await readData(ICON_MANIFEST_FILE),
  };
  expect(() => checkImportRecords(records)).not.toThrow();
});

// The Griffin pet's lore counts the Mythological mob types each rarity digs up. Each such
// mob has one tier per rarity from the one that unlocks it up to Mythic, so a rarity's
// count is both its number of mobs and its number of tiers. A game change to the tier
// names then fails here instead of mislabelling mobs.
it("names one tier of as many mobs per Griffin rarity as the Griffin's lore counts", async () => {
  // The test above validates the committed snapshot against its schema.
  const { items, mobVariants } = (await readData('snapshot.json')) as Snapshot;
  const named = (rarity: string) => {
    const tiers = mobVariants.filter((variant) =>
      variant.requirements.includes(`${rarityName(rarity)} Griffin`),
    );
    return {
      tiers: tiers.length,
      mobs: new Set(tiers.map((tier) => tier.itemId)).size,
    };
  };
  // The count's line, where the game draws a glyph before Mythological.
  const counted = (lore: readonly string[]) => {
    const count = Number(
      lore
        .map((line) => /^(\d+) types of .*Mythological mobs can$/.exec(line))
        .find(Boolean)?.[1],
    );
    return { tiers: count, mobs: count };
  };
  const griffins = items.filter((item) => item.petType === 'GRIFFIN');
  expect(griffins).toHaveLength(6);
  expect(
    Object.fromEntries(griffins.map(({ rarity }) => [rarity, named(rarity)])),
  ).toEqual(
    Object.fromEntries(
      griffins.map(({ rarity, lore }) => [rarity, counted(lore)]),
    ),
  );
});

// NEU keeps an item file for each of these, and no player can hold one. A mayor's file is an
// NPC's, whatever its suffix says of the mayor.
it('holds no GUI button or test entry, and files every mayor under NPCs', async () => {
  const catalog = createItemCatalog({
    snapshot: (await readData('snapshot.json')) as Snapshot,
    meta: (await readData('snapshot.meta.json')) as Meta,
  });
  expect(
    [
      'SKYBLOCK_MENU',
      'SWAPPABLE_PREVIEW',
      'TEST_BUCKET_PLEASE_IGNORE',
      'MAXED_ENCHANT_BOOK',
    ].filter((id) => catalog.item(id)),
  ).toEqual([]);
  expect(catalog.summaryOf('SCORPIUS_SPECIAL_MAYOR_MONSTER')).toMatchObject({
    displayName: 'Scorpius',
    category: 'npc',
    badge: 'mayor',
  });
  expect(catalog.npcOf('SCORPIUS_SPECIAL_MAYOR_MONSTER')).toEqual({
    island: 'Hub',
    coordinates: { x: -8, y: 45, z: -115 },
  });
});

it('holds no two recipes that are equal apart from their id', async () => {
  const { recipes } = (await readData('snapshot.json')) as Snapshot;
  const seen = new Map<string, string>();
  const repeats = recipes.flatMap(({ id, ...recipe }) => {
    const text = JSON.stringify(recipe);
    const first = seen.get(text);
    seen.set(text, first ?? id);
    return first === undefined ? [] : [[first, id]];
  });
  expect(repeats).toEqual([]);
});

/** What a mob's shown name may gain in a variant's: its Griffin tier, or Master Mode. */
const TIER_PREFIX = /^(?:Blessed|Stalwart|Venerable|Exalted|Empyrean) /;
const MASTER_MODE = / \(Master Mode\)$/;

/**
 * The other variant names that rightly differ from their mob's item, by item id. Before
 * adding one, check it in the game or on the community wiki: a name NEU gets wrong belongs
 * in `MOB_NAME_CORRECTIONS` in `neu.ts` instead.
 */
const KNOWN_NAMES: Readonly<Record<string, readonly string[]>> = {
  BAYOU_SLUDGE_SC: ['Bayou Sludgling'],
  BUNBUN_CREATURE: ['BunBun'],
  ENDERMAN_PRIVATE_ISLAND_MONSTER: ['Enderman'],
  GORF_SC: ['Gorf'],
  HIVETHIEF_MONSTER: ['Hive Thief'],
  MAGMA_CUBE_MONSTER: ['Pack Magma Cube'],
  MAGMA_SLUG_SC: ['Baby Magma Slug'],
  MITHRIL_GRUBBER_SC: [
    'Medium Mithril Grubber',
    'Large Mithril Grubber',
    'Bloated Mithril Grubber',
  ],
  MOCHIBEAR_PANDA_CREATURE: ['Mochibear'],
  RAIN_SLIME_MONSTER: ['Slimey Slime'],
  SIAMESE_LYNXES_MONSTER: ['Siamese Lynx'],
  SKYBLOCK_FIG_TREE_GIFTS: ['Fig Tree Gift'],
  SKYBLOCK_HELIX_TREE_GIFTS: ['Helix Tree Gift'],
  SKYBLOCK_MANGROVE_TREE_GIFTS: ['Mangrove Tree Gift'],
  UNDEAD_MONSTER: ['Undead (early floors)', 'Undead (later floors)'],
  WETWING_SC: ['Wet Wing'],
};

// NEU writes a drop table's name by hand, apart from its mob's item, so a new typo there
// fails here instead of shipping.
it("names every mob variant as its mob's item does, or as a name known to be right", async () => {
  const snapshot = (await readData('snapshot.json')) as Snapshot;
  const catalog = createItemCatalog({
    snapshot,
    meta: (await readData('snapshot.meta.json')) as Meta,
  });
  const unknown = snapshot.mobVariants.filter(({ itemId, displayName }) => {
    const name = displayName.replace(TIER_PREFIX, '').replace(MASTER_MODE, '');
    return (
      name !== catalog.summaryOf(itemId)?.displayName &&
      !KNOWN_NAMES[itemId]?.includes(name)
    );
  });
  expect(
    unknown.map(({ itemId, displayName }) => `${itemId}: ${displayName}`),
  ).toEqual([]);
});

// These take the Enchantment Table's highest level as their Anvil cap. A name that leaves or
// joins the list means a page's words changed, so read the page before changing the list.
it('lists every enchantment whose wiki page states no Anvil cap', async () => {
  const { skipped } = (await readData('snapshot.meta.json')) as Meta;
  expect(
    skipped.filter(({ kind }) => kind === 'anvilCap').map(({ file }) => file),
  ).toEqual([
    'Dragon Tracer',
    'Angler',
    'Blast Protection',
    'Blessing (Enchantment)',
    'Butcher',
    'Caster',
    'Chance',
    'Cleave',
    'Critical',
    'Depth Strider',
    'Efficiency',
    'Fire Aspect',
    'Flame',
    'Fortune',
    'Frost Walker',
    'Harvesting',
    'Knockback (Enchantment)',
    'Looting',
    'Projectile Protection',
    'Punch',
    'Rainbow',
    'Smoldering',
    'Spiked Hook',
    'Drain',
  ]);
});

// A name that leaves or joins either list means NEU or the wiki changed: compare the two
// before changing it, since a health joined to the wrong mob is worse than none. The meta
// has each tier's health.
it('lists every mob variant and wiki page whose health joins nothing', async () => {
  const { skipped } = (await readData('snapshot.meta.json')) as Meta;
  const entries = skipped.filter(({ kind }) => kind === 'mobHealth');
  const variants: Record<string, string[]> = {};
  const pages: string[] = [];
  for (const { file, reason } of entries) {
    const [, name, problem] =
      /^No health for (.*?): (.*)\.$/.exec(reason) ?? [];
    if (name && problem) {
      const group = problem.replace(/ on the page .*/, ' on the page');
      variants[group] = [...(variants[group] ?? []), name];
    } else {
      const tiers = reason
        .replace('Health of no mob variant: ', '')
        .split('; ')
        .map((tier) => tier.replace(/ (?:without health|[\d,-]+)$/, ''));
      pages.push(`${file}: ${tiers.join(', ')}`);
    }
  }
  expect({ variants, pages }).toEqual({
    variants: {
      'the page has no mob of its level': [
        'Alligator [Lv 15]',
        'Bayou Sludgling [Lv 1]',
        'Blaze [Lv 27]',
        'Deadgehog [Lv 1]',
        'Fireproof Witch [Lv 75]',
        'Frozille [Lv 1]',
        'Hub Guardian [Lv 83]',
        'Joydive [Lv 5]',
        'Magma Boss [Lv 523]',
        'Pack Magma Cube [Lv 170]',
        'Baby Magma Slug [Lv 200]',
        'Pack Enforcer [Lv 109]',
        'Puff [Lv 1]',
        'Slimey Slime [Lv 13]',
        'Scribe [Lv 1]',
        'Shadow [Lv 1]',
        'Spider Jockey [Lv 7]',
        'Splitter Spider [Lv 5]',
        'Splitter Spider [Lv 7]',
        'Stridersurfer [Lv 55]',
        'Sven Alpha [Lv 238]',
        'Sven Follower [Lv 169]',
        'Volt [Lv 1]',
        'Weaver Spider [Lv 5]',
        'Weaver Spider [Lv 6]',
      ],
      "the wiki's tables have no mob on the page": [
        'Bat [Lv 1]',
        'Bat [Lv 1]',
        'Blue Jerry [Lv 27]',
        'Frosty [Lv 3]',
        'Golden Jerry [Lv 31]',
        'Green Gift',
        'Green Jerry [Lv 25]',
        "Jumpin' Jack [Lv 28]",
        'Not Chicken',
        'Party Gift',
        'Purple Jerry [Lv 29]',
        'Red Gift',
        "Seal's Treat Bag",
        'Silverfish [Lv 1]',
        'Lapis Corpse',
        'Tungsten Corpse',
        'Umber Corpse',
        'Vanguard Corpse',
        'Fig Tree Gift',
        'Helix Tree Gift',
        'Mangrove Tree Gift',
        'Slime',
        'Undead (early floors)',
        'Undead (later floors)',
        'White Gift',
      ],
      'the page has no mob of its name': [
        'Enderman',
        'Riftstalker Bloodfiend I',
        'Riftstalker Bloodfiend II',
        'Riftstalker Bloodfiend III',
        'Riftstalker Bloodfiend IV',
        'Riftstalker Bloodfiend V',
      ],
      'the page gives no health for it': ['Larva'],
      'the page gives no floor its health is on': [
        'Necron',
        'Necron (Master Mode)',
        'Thorn',
        'Thorn (Master Mode)',
      ],
      'the page gives 1,000 and 1,500 and 2,000 for it': ['Shellwise [Lv 1]'],
      'the page gives 15 tiers and NEU no level': [
        'Skeleton',
        'Spider',
        'Witch',
        'Zombie',
      ],
    },
    pages: [
      'Alligator: Alligator [Lv 132]',
      'Crypt Dreadlord: Crypt Dreadlord [Lv 113], Crypt Dreadlord [Lv 141], Crypt Dreadlord [Lv 340], Crypt Dreadlord [Lv 365]',
      'Crypt Souleater: Crypt Souleater [Lv 105], Crypt Souleater [Lv 137], Crypt Souleater [Lv 354], Crypt Souleater [Lv 364]',
      'Deadgehog: Deadgehog [Lv 2]',
      'Emerald Slime: Emerald Slime [Lv 11]',
      'Enderman (Private Island): Enderman (Private Island) [Lv 4], Enderman (Private Island) [Lv 5], Enderman (Private Island) [Lv 6], Enderman (Private Island) [Lv 7], Enderman (Private Island) [Lv 8], Enderman (Private Island) [Lv 9], Enderman (Private Island) [Lv 10], Enderman (Private Island) [Lv 12], Enderman (Private Island) [Lv 13], Enderman (Private Island) [Lv 14], Enderman (Private Island) [Lv 16], Enderman (Private Island) [Lv 18], Enderman (Private Island) [Lv 20], Enderman (Private Island) [Lv 22], Enderman (Private Island) [Lv 24]',
      'Fireproof Witch: Fireproof Witch [Lv 150]',
      'Frozille: Frozille [Lv 5]',
      'Creeperlobber: Creeperlobber [Lv 25]',
      'Fireslinger: Fireslinger [Lv 3]',
      'Murderlover: Murderlover [Lv 47]',
      'Hub Guardian: Hub Guardian [Lv 1]',
      'Joydive: Joydive [Lv 1]',
      'King Midas: King Midas [Lv 628], King Midas [Lv 677]',
      'Larva: Larva',
      'Livid: Livid (Clone) [Lv 430], Livid (Clone) [Lv 982]',
      'Lonely Spider: Lonely Spider [Lv 74], Lonely Spider [Lv 98], Lonely Spider [Lv 242], Lonely Spider [Lv 261]',
      'Necron: Necron',
      'Pack Enforcer: Pack Enforcer [Lv 207]',
      'Puff: Puff [Lv 7]',
      'Riftstalker Bloodfiend: Riftstalker Bloodfiend [Lv 10], Riftstalker Bloodfiend [Lv 11], Riftstalker Bloodfiend [Lv 12], Riftstalker Bloodfiend [Lv 13], Riftstalker Bloodfiend [Lv 14]',
      'Scribe: Scribe [Lv 5]',
      'Shadow Assassin: Shadow Assassin [Lv 196], Shadow Assassin [Lv 220], Shadow Assassin [Lv 552], Shadow Assassin [Lv 661], Shadow Assassin [Lv 712], Shadow Assassin [Lv 778], Shadow Assassin [Lv 842], Shadow Assassin [Lv 855]',
      'Shadow: Shadow [Lv 3]',
      'Shellwise: Shellwise [Lv 1], Shellwise [Lv 1], Shellwise [Lv 1]',
      'Skeleton: Skeleton [Lv 1], Skeleton [Lv 1], Skeleton [Lv 2], Skeleton [Lv 2], Skeleton [Lv 3], Skeleton [Lv 4], Skeleton [Lv 4], Skeleton [Lv 5], Skeleton [Lv 6], Skeleton [Lv 7], Skeleton [Lv 8], Skeleton [Lv 10], Skeleton [Lv 11], Skeleton [Lv 12], Skeleton [Lv 14]',
      'Spider: Spider [Lv 3], Spider [Lv 4], Spider [Lv 4], Spider [Lv 5], Spider [Lv 6], Spider [Lv 7], Spider [Lv 8], Spider [Lv 9], Spider [Lv 11], Spider [Lv 12], Spider [Lv 14], Spider [Lv 15], Spider [Lv 17], Spider [Lv 18], Spider [Lv 20]',
      'Stridersurfer: Stridersurfer [Lv 62]',
      'Sven Alpha: Sven Alpha [Lv 296]',
      'Sven Follower: Sven Follower [Lv 260]',
      'Tadgang: Liltad (in the message) [Lv 29]',
      'Tarantula Broodfather: Conjoined Brood [Lv 446]',
      'Thorn: Thorn [Lv 1]',
      'Volt: Volt [Lv 4]',
      'Witch: Witch [Lv 2], Witch [Lv 3], Witch [Lv 4], Witch [Lv 4], Witch [Lv 5], Witch [Lv 6], Witch [Lv 7], Witch [Lv 8], Witch [Lv 9], Witch [Lv 10], Witch [Lv 12], Witch [Lv 13], Witch [Lv 15], Witch [Lv 16], Witch [Lv 18]',
      'Zombie: Zombie [Lv 1], Zombie [Lv 2], Zombie [Lv 3], Zombie [Lv 3], Zombie [Lv 4], Zombie [Lv 5], Zombie [Lv 5], Zombie [Lv 6], Zombie [Lv 7], Zombie [Lv 8], Zombie [Lv 10], Zombie [Lv 11], Zombie [Lv 12], Zombie [Lv 14], Zombie [Lv 15]',
    ],
  });
});

// The wiki states no base XP for Master Mode IV to VII. A floor gains one, or one changes,
// when an editor writes it, so a refresh shows here.
it("holds the Catacombs' base XP for the floors the wiki states it for", async () => {
  const { floorXp } = (await readData('snapshot.json')) as Snapshot;
  expect(
    floorXp.map(({ floor, masterMode, baseXp }) => [
      `${masterMode ? 'M' : 'F'}${floor}`,
      baseXp,
    ]),
  ).toEqual([
    ['F1', 80],
    ['M1', 10_000],
    ['F2', 160],
    ['M2', 15_000],
    ['F3', 400],
    ['M3', 60_000],
    ['F4', 2400],
    ['F5', 2400],
    ['F6', 5000],
    ['F7', 30_000],
  ]);
});
