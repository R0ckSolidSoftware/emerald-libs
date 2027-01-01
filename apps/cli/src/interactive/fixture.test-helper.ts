// The fixture snapshot, extended in memory with a mob that has variants and a shard to hunt,
// a slayer boss's lore, a mob whose lore names its one type, and an NPC's own item, which
// the fixture lacks.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { CRAFT_SLOTS, createItemCatalog } from '@r0cksolid/emerald-core';
import type {
  Item,
  ItemCatalog,
  LevelStyle,
  Meta,
  MobVariant,
  Snapshot,
  StoredDropSource,
} from '@r0cksolid/emerald-core';
import type { Row } from './quest.ts';
import { initialState, reduce } from './state.ts';
import type { Action, State } from './state.ts';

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

const zealot = (table: number, displayName: string): MobVariant => ({
  id: `ZEALOT_MONSTER__${table}`,
  itemId: 'ZEALOT_MONSTER',
  displayName,
  level: 55,
  requirements: ['Requirements:', ' - Combat Level 12'],
});

const drop = (
  table: number,
  dropped: string,
  percent: number,
  notes: string[] = [],
): StoredDropSource => ({
  item: dropped,
  mob: `ZEALOT_MONSTER__${table}`,
  minCount: 1,
  maxCount: 1,
  chance: { kind: 'parsed', percent },
  notes,
});

/** The fixture's records, plus a complete craft of each key from one each of its ids. Ids the fixture lacks get a stub item. */
export const catalogOfCrafts = (
  crafts: ReadonlyMap<string, readonly string[]>,
) => {
  const known = new Set(snapshot.items.map(({ id }) => id));
  const ids = new Set(
    [...crafts.keys(), ...[...crafts.values()].flat()].filter(
      (id) => !known.has(id),
    ),
  );
  return createItemCatalog({
    snapshot: {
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
  });
};

/**
 * The fixture catalog, with Zealot (two variants), Zombie and the Mine Merchant as
 * items, writing levels in `levels`.
 */
export const catalogIn = (levels?: LevelStyle) =>
  createItemCatalog(
    {
      snapshot: {
        ...snapshot,
        items: [
          ...snapshot.items,
          item('ZEALOT_MONSTER', 'Zealot (Monster)', [
            'Found exclusively in the Dragon’s Nest.',
            'Mob Types: Ender',
            'MONSTER',
          ]),
          // As the snapshot holds it, with the type's glyph.
          item('ZOMBIE_MONSTER', 'Zombie (Monster)', [
            'Mob Type: \uE084 Undead',
            '',
            'Brains.',
            '',
            'Found on Private Islands.',
          ]),
          item('MINE_MERCHANT_NPC', 'Mine Merchant (NPC)', ['Sells gems.']),
        ],
        mobVariants: [
          ...snapshot.mobVariants,
          zealot(0, 'Zealot'),
          zealot(1, 'Zealot (Special)'),
        ],
        dropSources: [
          ...snapshot.dropSources,
          drop(0, 'REFINED_DIAMOND', 2),
          drop(0, 'EMERALD', 100),
          // NEU lists one drop twice.
          drop(0, 'EMERALD', 100),
          // A count that can be zero makes the odds per kill unknown.
          { ...drop(0, 'DIAMONITE', 100), minCount: 0, maxCount: 2 },
          // Beside its methods, a hunted table's notes can word a fusion or another way in.
          drop(0, SHARD, 100, [
            'Catch with Pocket Black Hole.',
            'Kill Zealot while using Salts.',
            'Fusing Zealot Shard with Ender Category.',
            'Obtained from Pandas on Galatea.',
          ]),
          drop(1, 'EMERALD', 100),
        ],
      },
      meta,
    },
    { levels },
  );

/** The fixture catalog in the default level style. */
export const catalog = catalogIn();

/**
 * The quest for the first search row of `query`, with the ways of its first row that `is`
 * matches open.
 *
 * @throws When the search opens no quest, or no row matches.
 */
export function waysOf(
  catalog: ItemCatalog,
  query: string,
  is: (row: Row) => boolean,
): State {
  const play = (from: State, actions: Action[]) =>
    actions.reduce((state, action) => reduce(catalog, state, action), from);
  const quest = play(initialState(catalog), [
    { type: 'type', text: query },
    { type: 'open' },
  ]);
  if (quest.screen.kind !== 'quest') {
    throw new Error(`"${query}" opened a ${quest.screen.kind}`);
  }
  const by = quest.screen.quest.rows.findIndex(is);
  if (by < 0) {
    throw new Error(`no row of the quest for "${query}" matches`);
  }
  return play(quest, [{ type: 'move', by }, { type: 'open' }]);
}
