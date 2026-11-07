// The fixture snapshot, extended in memory with a mob that has variants and a shard to hunt,
// a slayer boss's lore, and an NPC's own item, which the fixture lacks.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  CRAFT_SLOTS,
  createItemCatalog,
  type DropSource,
  type Item,
  type LevelStyle,
  type Meta,
  type Snapshot,
} from '@r0cksolid/emerald-core';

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

/** The fixture's records, plus a complete craft of each key from one each of its ids. */
export const catalogOfCrafts = (
  crafts: ReadonlyMap<string, readonly string[]>,
) => {
  const ids = new Set([...crafts.keys(), ...[...crafts.values()].flat()]);
  return createItemCatalog(
    {
      ...snapshot,
      items: [...snapshot.items, ...[...ids].map((id) => item(id, id, []))],
      recipes: [
        ...snapshot.recipes,
        ...[...crafts].map(([output, inputs]) => ({
          kind: 'craft' as const,
          id: `${output}:craft:0`,
          output,
          outputCount: 1,
          completeness: { status: 'complete' as const },
          costs: CRAFT_SLOTS.flatMap((slot, index) => {
            const id = inputs[index];
            return id ? [{ kind: 'item' as const, id, count: 1, slot }] : [];
          }),
        })),
      ],
    },
    meta,
  );
};

/**
 * The fixture catalog, with Zealot (two variants), a slayer boss and the Mine Merchant as
 * items, writing levels in `levels`.
 */
export const catalogIn = (levels?: LevelStyle) =>
  createItemCatalog(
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
        item('REVENANT_HORROR_5_BOSS', 'Revenant Horror (Boss)', [
          'Excruciating',
          'Health: 10,000,000❤',
          'BOSS',
        ]),
        item('MINE_MERCHANT_NPC', 'Mine Merchant (NPC)', ['Sells gems.']),
      ],
      dropSources: [
        ...snapshot.dropSources,
        drop(0, 'Zealot', 'REFINED_DIAMOND', 2),
        drop(0, 'Zealot', 'EMERALD', 100),
        // NEU lists one drop twice.
        drop(0, 'Zealot', 'EMERALD', 100),
        // A count that can be zero makes the odds per kill unknown.
        { ...drop(0, 'Zealot', 'DIAMONITE', 100), minCount: 0, maxCount: 2 },
        // Beside its methods, a hunted table's notes can word a fusion or another way in.
        drop(0, 'Zealot', SHARD, 100, [
          ' - Catch with Pocket Black Hole.',
          ' - Kill Zealot while using Salts.',
          ' - Fusing Zealot Shard with Ender Category.',
          ' - Obtained from Pandas on Galatea.',
        ]),
        drop(1, 'Zealot (Special)', 'EMERALD', 100),
      ],
    },
    meta,
    { levels },
  );

/** The fixture catalog in the default level style. */
export const catalog = catalogIn();
