// Island names come from a NEU file of their own, so they are checked against the committed
// snapshot: a refresh that brings an island id islands.json does not name fails here.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { loadItemCatalog } from './loader.ts';
import type { Snapshot } from './snapshot.ts';

const committed = fileURLToPath(new URL('../data/', import.meta.url));
const { islands, npcs, mobVariants }: Snapshot = JSON.parse(
  await readFile(`${committed}snapshot.json`, 'utf8'),
);

it('names the island of every committed NPC and mob variant that has one', async () => {
  expect(npcs.length).toBeGreaterThan(400);
  expect(
    [...npcs, ...mobVariants].flatMap(({ id, islandId }) =>
      islandId === undefined || Object.hasOwn(islands, islandId)
        ? []
        : [`${id}: ${islandId}`],
    ),
  ).toEqual([]);
  const catalog = await loadItemCatalog(committed, null);
  expect(catalog.npcOf('SANGER_NPC')).toEqual({ island: 'Torrhus Canyon' });
});
