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
