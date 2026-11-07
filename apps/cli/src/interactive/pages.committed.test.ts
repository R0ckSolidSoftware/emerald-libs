import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Snapshot } from '@r0cksolid/emerald-core';
import {
  COMMITTED_DATA_DIRECTORY,
  loadItemCatalog,
} from '@r0cksolid/emerald-core/loader';
import { expect, it } from 'vitest';
import { mobOf } from './pages.ts';

const catalog = await loadItemCatalog(COMMITTED_DATA_DIRECTORY, null);
const { dropSources }: Snapshot = JSON.parse(
  await readFile(join(COMMITTED_DATA_DIRECTORY, 'snapshot.json'), 'utf8'),
);

// NEU's hunting notes are prose its editors write by hand, and wrap over lines, so a
// refresh can bring a wording or a wrap the reader splits wrongly.
it('reads every hunting note on the committed mobs as one known method', () => {
  const mobs = new Set(dropSources.map((source) => source.mob.itemId));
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
