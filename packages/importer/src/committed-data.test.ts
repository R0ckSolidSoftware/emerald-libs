import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import type { Snapshot } from '@r0cksolid/emerald-core';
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
