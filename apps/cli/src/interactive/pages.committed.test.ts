import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Snapshot } from '@r0cksolid/emerald-core';
import {
  committedDataDirectory,
  loadItemCatalog,
} from '@r0cksolid/emerald-core/loader';
import { expect, it } from 'vitest';
import { mobOf } from './pages.ts';

const catalog = await loadItemCatalog(committedDataDirectory(), null);
const { mobVariants }: Snapshot = JSON.parse(
  await readFile(join(committedDataDirectory(), 'snapshot.json'), 'utf8'),
);

// The Mythological Ritual's mobs list their health under a bare `❤ Health:` header, one
// `[label] amount ❤` line per tier, and need a Griffin whose rarity NEU tells only by its
// colour.
it("reads a Mythological mob's health tiers, not as where it lives, and the Griffins it needs", () => {
  const hunter = mobOf(catalog, 'MINOS_HUNTER_MONSTER');
  expect(hunter).toMatchObject({
    about: expect.stringMatching(/without having a Griffin Pet\.$/),
    health: [
      '4,000 (No Pet/Griffin)',
      '15,000 (Griffin)',
      '100,000 (Griffin)',
      '350,000 (Griffin)',
      '1,000,000 (Griffin)',
      '1,750,000 (Griffin)',
    ],
  });
  expect(hunter.variants[0]?.needs).toEqual([
    'Common Griffin: 57.14%',
    'Uncommon Griffin: 26.57%',
  ]);
  // The Siamese Lynxes count two bodies in each amount.
  expect(mobOf(catalog, 'SIAMESE_LYNXES_MONSTER').health).toEqual([
    '2 × 30,000 (Griffin/Griffin)',
    '2 × 150,000 (Griffin/Griffin)',
    '2 × 800,000 (Griffin)',
  ]);
});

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
