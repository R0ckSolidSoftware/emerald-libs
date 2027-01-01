import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createItemCatalog } from '@r0cksolid/emerald-core';
import type { Meta, Snapshot } from '@r0cksolid/emerald-core';
import {
  committedDataDirectory,
  loadItemCatalog,
} from '@r0cksolid/emerald-core/loader';
import { describe, expect, it } from 'vitest';
import { namerOf } from '../namer.ts';
import { waysOf } from './fixture.test-helper.ts';
import { reduce, waysOn } from './state.ts';
import type { Action, State } from './state.ts';
import { waysSectionsOf } from './ways.ts';

const catalog = await loadItemCatalog(committedDataDirectory(), null);
const plain = (text: string) => text;

/** The overlay's rows for an item, each with the ids it leads to. */
const rowsOf = (item: string, from = catalog) =>
  waysSectionsOf(
    from,
    { kind: 'currency', item, count: 1, usedBy: [] },
    { dim: plain, tag: plain },
    namerOf(from, { name: plain, aside: plain }),
  )
    .flatMap(({ rows }) => rows)
    .map(({ text, targets }) => ({ text, ids: targets.map(({ id }) => id) }));

it.each([
  ['TELEKINESIS;1', 'Rusty', ['RUSTY_NPC']],
  ['DRAGON_HUNTER;6', 'Pearl Dealer', ['PEARL_DEALER_NPC']],
  ['RAINBOW;2', 'Mollim', ['MOLLIM_NPC']],
  [
    'ARCANE;6',
    'Chillblade and Chillshot',
    ['CHILLBLADE_MONSTER', 'CHILLSHOT_MONSTER'],
  ],
  // A slayer boss has a page per tier; its highest drops the most.
  ['SMARTY_PANTS;2', 'Voidgloom Seraph', ['VOIDGLOOM_SERAPH_4_BOSS']],
  ['FIRE_ASPECT;3', 'Inferno Demonlord', ['INFERNO_DEMONLORD_4_BOSS']],
  ['QUANTUM;3', 'Riftstalker Bloodfiend', ['RIFTSTALKER_BLOODFIEND_5_BOSS']],
  ['ATTRIBUTE_SHARD_WITCHS_FORTUNE;1', 'Charm · Sea Witch', ['SEA_WITCH_SC']],
  [
    'ATTRIBUTE_SHARD_ANIMAL_RESISTANCE;1',
    'Charm · Howling Spirit or Pack Spirit',
    ['HOWLING_SPIRIT_MONSTER', 'PACK_SPIRIT_MONSTER'],
  ],
  // Of six names in a list, the last is a mob's own, and the others its drop tables'.
  [
    'ATTRIBUTE_SHARD_MYTHOLOGICAL_RULER;1',
    'Charm · Stalwart Minos Hunter, Venerable Minos Hunter, Blessed Minos Hunter, Empyrean Minos Hunter, Exalted Minos Hunter, or Minos Hunter',
    ['MINOS_HUNTER_MONSTER'],
  ],
  // These name a mob's drop tables, and no mob itself.
  [
    'ATTRIBUTE_SHARD_BIG_GAME_HUNTER;1',
    'Charm · Exalted Sphinx or Empyrean Sphinx',
    ['SPHINX_MONSTER'],
  ],
  // No mob or drop table goes by this name.
  ['ATTRIBUTE_SHARD_MANA_REGENERATION;1', 'Charm · Atom', []],
  ['POWER;7', 'Scorpius', ['SCORPIUS_SPECIAL_MAYOR_MONSTER']],
  // An event names no one, though the core knows who sells its books.
  ['VAMPIRISM;6', 'Spooky Festival', []],
])('leads the row of %s that says %s to who it names', (item, says, ids) => {
  // A gate's tag can follow the name.
  const row = rowsOf(item).find(
    ({ text }) => text.replace(/ \[.*$/, '') === says,
  );
  expect(row?.ids).toEqual(ids);
});

describe('a name that others share', () => {
  /** The ids a row leads to once the snapshot also holds an NPC of each name. */
  const idsAmong = async (item: string, says: string, names: string[]) => {
    const read = async (name: string) =>
      JSON.parse(await readFile(join(committedDataDirectory(), name), 'utf8'));
    const snapshot: Snapshot = await read('snapshot.json');
    const meta: Meta = await read('snapshot.meta.json');
    const others = snapshot.items
      .filter(({ id }) => id === 'RUSTY_NPC')
      .flatMap((rusty) =>
        names.map((name, index) => ({
          ...rusty,
          id: `A${index}_OTHER_NPC`,
          displayName: `${name} (NPC)`,
        })),
      );
    const shared = createItemCatalog({
      snapshot: { ...snapshot, items: [...snapshot.items, ...others] },
      meta,
    });
    return rowsOf(item, shared).find(({ text }) => text === says)?.ids;
  };

  it.each([
    ['alone', ['Rusty']],
    // The search reads all three alike, and can rank the other spelling first.
    ['beside another spelling', ['rusty', 'Rusty']],
  ])('leads nowhere when two NPCs share it, %s', async (_, names) => {
    expect(await idsAmong('TELEKINESIS;1', 'Rusty', names)).toEqual([]);
  });

  it('leads a Charm hunt to a mob, never to an NPC of the same name', async () => {
    expect(
      await idsAmong('ATTRIBUTE_SHARD_WITCHS_FORTUNE;1', 'Charm · Sea Witch', [
        'Sea Witch',
      ]),
    ).toEqual(['SEA_WITCH_SC']);
    expect(
      await idsAmong('ATTRIBUTE_SHARD_MANA_REGENERATION;1', 'Charm · Atom', [
        'Atom',
      ]),
    ).toEqual([]);
  });
});

it('leads to each item this one is used in, one of the Rift included', () => {
  const used = rowsOf('DEADGEHOG_SPINE').at(-1);
  expect(used?.text).toContain('Enigma Soul');
  expect(used?.ids).toHaveLength(4);
  expect(used?.ids).toContain('SKYBLOCK_ENIGMA_SOUL');
});

it('opens the mob a Charm hunt names by its variant on that variant', () => {
  const shard = 'ATTRIBUTE_SHARD_MYTHOLOGICAL_FORTUNE;1';
  const by = rowsOf(shard).findIndex(({ text }) =>
    text.startsWith('Charm · Exalted Minotaur'),
  );
  const from = waysOf(catalog, 'minotaur shard', ({ item }) => item === shard);
  const { screen } = [
    { type: 'move', by } as const,
    { type: 'open' } as const,
  ].reduce((state, action) => reduce(catalog, state, action), from);
  expect(
    screen.kind === 'mob' && screen.mob.variants[screen.variant]?.label,
  ).toBe('Exalted Minotaur');
});

it('opens either of two mobs a listed source names, and Esc returns to its row', () => {
  const play = (from: State, ...actions: Action[]) =>
    actions.reduce((state, action) => reduce(catalog, state, action), from);
  const by = rowsOf('ARCANE;6').findIndex(
    ({ text }) => text === 'Chillblade and Chillshot',
  );
  const row = play(
    waysOf(catalog, 'arcane 6', ({ item }) => item === 'ARCANE;6'),
    { type: 'move', by },
  );
  expect(play(row, { type: 'open' }).screen).toMatchObject({
    kind: 'mob',
    mob: { id: 'CHILLBLADE_MONSTER' },
  });
  const second = play(row, { type: 'side', by: 1 });
  const mob = play(second, { type: 'open' });
  expect(mob.screen).toMatchObject({
    kind: 'mob',
    mob: { id: 'CHILLSHOT_MONSTER' },
  });
  expect(waysOn(play(mob, { type: 'back' }).screen)).toMatchObject({
    cursor: by,
    pick: 1,
  });
});
