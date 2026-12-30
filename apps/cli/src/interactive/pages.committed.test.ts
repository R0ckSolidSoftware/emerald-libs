import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { itemWays } from '@r0cksolid/emerald-core';
import type { Snapshot } from '@r0cksolid/emerald-core';
import {
  committedDataDirectory,
  loadItemCatalog,
} from '@r0cksolid/emerald-core/loader';
import { expect, it } from 'vitest';
import { destinationOf, mobOf, noWayOf, pageOf } from './pages.ts';
import { rowTargets } from './ways.ts';

const catalog = await loadItemCatalog(committedDataDirectory(), null);
const { mobVariants }: Snapshot = JSON.parse(
  await readFile(join(committedDataDirectory(), 'snapshot.json'), 'utf8'),
);

// NEU's hunting notes are prose its editors write by hand, and wrap over lines, so a
// refresh can bring a wording or a wrap the reader splits wrongly.
it('reads every hunting note on the committed mobs as one known method', () => {
  const mobs = new Set(mobVariants.map((variant) => variant.itemId));
  const hunts = [...mobs].flatMap((id) =>
    mobOf(catalog, id).variants.flatMap((variant) =>
      variant.hunts.map((row) => row.hunt),
    ),
  );
  expect(hunts.length).toBeGreaterThan(100);
  expect(
    new Set(
      hunts.flatMap((hunt) => (hunt.kind === 'catch' ? [hunt.tool] : [])),
    ),
  ).toEqual(new Set(['Lasso', 'Fishing Net', 'Pocket Black Hole']));
  expect(
    hunts.filter(
      (hunt) =>
        hunt.kind === 'other' &&
        /(Catch with|Traps|Charm|Salts)/.test(hunt.text),
    ),
  ).toEqual([]);
});

// NEU gives no drops for some variants: none of Follower Soul's, and two of Sludge's three.
it('keeps the variants without drops, and opens on the first that has some', () => {
  const page = (id: string) => pageOf(catalog, 'mob', id);
  expect(page('FOLLOWER_SOUL_MINIBOSS')).toMatchObject({
    variant: 0,
    mob: {
      variants: [{ level: 320, health: [{ min: 3_000_000 }], drops: [] }],
    },
  });
  expect(page('SLUDGE_MONSTER')).toMatchObject({
    variant: 2,
    mob: {
      variants: [
        { label: 'Lv 78', island: 'Crystal Hollows', drops: [] },
        { label: 'Lv 60', island: 'Crystal Hollows', drops: [] },
        { label: 'Lv 47', island: 'Crystal Hollows' },
      ],
    },
  });
});

// NEU keeps corpses and gifts as mobs' drop tables. A gift is an item with ways of its own; a
// corpse has a page that would say only that no way to get it is known.
it("leads the ways overlay's rows to a gift's quest, but not to a corpse", () => {
  const targets = (item: string) =>
    rowTargets(catalog, { kind: 'currency', item, count: 1, usedBy: [] })
      .flat()
      .map(({ id }) => id);
  expect(targets('BATTLE_DISC')).toContain('RED_GIFT');
  expect(
    itemWays(catalog, 'AQUAMARINE_CRYSTAL').some(
      (way) =>
        way.evidence === 'drop' &&
        way.record.mob.itemId === 'SKYBLOCK_CORPSE_UMBER',
    ),
  ).toBe(true);
  expect(targets('AQUAMARINE_CRYSTAL')).not.toContain('SKYBLOCK_CORPSE_UMBER');
});

// NEU ends these items' names in `(Rift)`, which reads like the suffix of a mob's name.
it('opens the items of the Rift as items, not as mobs without drops', () => {
  expect(destinationOf(catalog, 'SKYBLOCK_ENIGMA_SOUL')).toBe('quest');
  for (const id of ['SKYBLOCK_FLY', 'SKYBLOCK_SILVERFISH', 'SKYBLOCK_SPIDER']) {
    expect(destinationOf(catalog, id)).toBe('noWay');
    expect(noWayOf(catalog, id).uses.length).toBeGreaterThan(0);
  }
});
