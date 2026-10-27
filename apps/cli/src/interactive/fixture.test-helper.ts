// The fixture snapshot, extended in memory with a mob that has variants and a shard to hunt,
// and an NPC's own item, which the fixture lacks.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  createItemCatalog,
  type DropSource,
  type Item,
  type Meta,
  type Snapshot,
} from '@grind/core';

const fixture = new URL(
  '../../../../packages/core/testing/snapshot/',
  import.meta.url,
);
const read = async (name: string) =>
  JSON.parse(await readFile(fileURLToPath(new URL(name, fixture)), 'utf8'));
const snapshot: Snapshot = await read('snapshot.json');
const meta: Meta = await read('snapshot.meta.json');

/** A shard of the fixture's, which Zealot's hunts catch. */
export const SHARD = 'ATTRIBUTE_SHARD_FORTUNATE_FARMER;1';

const item = (id: string, displayName: string, lore: string[]): Item => ({
  id,
  displayName,
  rarity: 'UNKNOWN',
  icon: { kind: 'none' },
  wikiLinks: [],
  lore,
});

const drop = (
  table: number,
  displayName: string,
  dropped: string,
  percent: number,
  notes: string[] = [],
): DropSource => ({
  item: dropped,
  mob: {
    id: `ZEALOT_MONSTER__${table}`,
    itemId: 'ZEALOT_MONSTER',
    displayName,
    level: 55,
  },
  minCount: 1,
  maxCount: 1,
  chance: { kind: 'parsed', percent },
  notes,
  mobRequirements: ['Requirements:', ' - Combat Level 12'],
});

/** The fixture catalog, with Zealot (two variants) and the Mine Merchant as items. */
export const catalog = createItemCatalog(
  {
    ...snapshot,
    items: [
      ...snapshot.items,
      item('ZEALOT_MONSTER', 'Zealot (Monster)', [
        'Found exclusively in the Dragon’s Nest.',
        '❤ Health: 13,000',
        'Mob Types: Ender',
        'MONSTER',
      ]),
      item('MINE_MERCHANT_NPC', 'Mine Merchant (NPC)', ['Sells gems.']),
    ],
    dropSources: [
      ...snapshot.dropSources,
      drop(0, 'Zealot', 'REFINED_DIAMOND', 2),
      drop(0, 'Zealot', 'EMERALD', 100),
      // NEU lists one drop twice.
      drop(0, 'Zealot', 'EMERALD', 100),
      drop(0, 'Zealot', SHARD, 100, [
        ' - Catch with Pocket Black Hole.',
        ' - Kill Zealot while using Salts.',
      ]),
      drop(1, 'Zealot (Special)', 'EMERALD', 100),
    ],
  },
  meta,
);
