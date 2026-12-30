import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { createItemCatalog } from '@r0cksolid/emerald-core';
import type { Meta, Snapshot } from '@r0cksolid/emerald-core';
import { rarityName } from './formatting.ts';
import { ICON_MANIFEST_FILE } from './manifest.ts';
import { checkImportRecords } from './write-import.ts';

const dataDirectory = new URL('../../core/data/', import.meta.url);

/** Parses one committed data file. */
async function readData(file: string): Promise<unknown> {
  return JSON.parse(await readFile(new URL(file, dataDirectory), 'utf8'));
}

it('keeps the committed snapshot, meta and icon manifest in agreement', async () => {
  const [snapshot, meta, iconManifest] = await Promise.all(
    ['snapshot.json', 'snapshot.meta.json', ICON_MANIFEST_FILE].map(readData),
  );
  expect(() =>
    checkImportRecords({ snapshot, meta, iconManifest }),
  ).not.toThrow();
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
  const catalog = createItemCatalog(
    (await readData('snapshot.json')) as Snapshot,
    (await readData('snapshot.meta.json')) as Meta,
  );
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
  const catalog = createItemCatalog(
    snapshot,
    (await readData('snapshot.meta.json')) as Meta,
  );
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
// has each entry's levels and healths.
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
      pages.push(`${file}: ${reason.split('; ').length}`);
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
      'Alligator: 1',
      'Crypt Dreadlord: 4',
      'Crypt Souleater: 4',
      'Deadgehog: 1',
      'Emerald Slime: 1',
      'Enderman (Private Island): 15',
      'Fireproof Witch: 1',
      'Frozille: 1',
      'Creeperlobber: 1',
      'Fireslinger: 1',
      'Murderlover: 1',
      'Hub Guardian: 1',
      'Joydive: 1',
      'King Midas: 2',
      'Larva: 1',
      'Livid: 2',
      'Lonely Spider: 4',
      'Necron: 1',
      'Pack Enforcer: 1',
      'Puff: 1',
      'Riftstalker Bloodfiend: 5',
      'Scribe: 1',
      'Shadow Assassin: 8',
      'Shadow: 1',
      'Shellwise: 3',
      'Skeleton: 15',
      'Spider: 15',
      'Stridersurfer: 1',
      'Sven Alpha: 1',
      'Sven Follower: 1',
      'Tadgang: 1',
      'Tarantula Broodfather: 1',
      'Thorn: 1',
      'Volt: 1',
      'Witch: 15',
      'Zombie: 15',
    ],
  });
});
