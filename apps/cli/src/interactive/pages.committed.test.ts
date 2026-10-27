import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Snapshot } from '@grind/core';
import { COMMITTED_DATA_DIRECTORY, loadItemCatalog } from '@grind/core/loader';
import { expect, it } from 'vitest';
import { mobOf } from './pages.ts';

const catalog = await loadItemCatalog(COMMITTED_DATA_DIRECTORY, null);
const { dropSources }: Snapshot = JSON.parse(
  await readFile(join(COMMITTED_DATA_DIRECTORY, 'snapshot.json'), 'utf8'),
);

// NEU's hunting notes are prose its editors write by hand, so a refresh can bring a
// wording the reader splits wrongly; a method outside this list needs a look.
const METHODS = [
  'Pocket Black Hole',
  'Salts',
  'Hunting Trap',
  'Lasso',
  'Fishing Net',
  'Charm',
  'Other',
];

it('reads every hunting note on the committed mobs as one known method', () => {
  const mobs = new Set(dropSources.map((source) => source.mob.itemId));
  const methods = [...mobs].flatMap((id) =>
    mobOf(catalog, id).variants.flatMap((variant) =>
      variant.hunts.map((hunt) => hunt.method),
    ),
  );
  expect(methods.length).toBeGreaterThan(100);
  expect(
    [...new Set(methods)].filter((method) => !METHODS.includes(method)),
  ).toEqual([]);
});
