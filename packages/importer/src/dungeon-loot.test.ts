import { expect, it } from 'vitest';
import type { Item } from '@r0cksolid/emerald-core';
import { readDungeonLoot } from './dungeon-loot.ts';

const item = (
  id: string,
  displayName: string,
  fields: Partial<Item> = {},
): Item => ({
  id,
  displayName,
  rarity: 'COMMON',
  lore: [],
  wikiLinks: [],
  icon: { kind: 'none' },
  ...fields,
});

const items = [
  item('RECOMBOBULATOR_3000', 'Recombobulator 3000'),
  item('ESSENCE_UNDEAD', 'Undead Essence'),
  item('SPIRIT;3', 'Spirit', { rarity: 'EPIC', petType: 'SPIRIT' }),
  item('SPIRIT;4', 'Spirit', { rarity: 'LEGENDARY', petType: 'SPIRIT' }),
  item('ULTIMATE_BANK;1', 'Enchanted Book', {
    lore: ['Combinable in Anvil', '', 'Bank I'],
  }),
];

/** One row of floor I's page, with any parameter replaced. */
const entry = (parameters: Record<string, string>) =>
  [
    '{{Catacombs Chest Loot Table Entry',
    ...Object.entries({
      floor: '1',
      chest: 'Obsidian',
      entry: 'Recombobulator 3000',
      added_cost: '5,000,000',
      total_cost: '5,250,000',
      quality: '250',
      weight: '3',
      first_roll_chance: '{{Chance|3%|1|33.3|runs}}',
      average_chance_no_bonuses: '{{Chance|2.8571%|1|35|runs}}',
      average_chance_max_bonuses: '{{Chance|4%|1|25|runs}}',
      ...parameters,
    }).map(([name, value]) => `|${name} = ${value}`),
    '}}',
  ].join('\n');

/** Reads pages that all hold only a Recombobulator 3000, except floor I's. */
const read = async (firstPage: string) => {
  const rows = await readDungeonLoot(items, async (requests) =>
    requests.map(([title = ''], index) => ({
      title,
      revision: 1,
      text:
        index === 0
          ? firstPage
          : entry({
              floor: String(Math.floor(index / 2) + 1),
              ...(index % 2 === 1 && { master_mode: 'yes' }),
            }),
    })),
  );
  return rows.filter(({ floor, masterMode }) => floor === 1 && !masterMode);
};

it("reads a row's item, cost and chance without bonuses", async () => {
  expect(await read(`<tabber>\n${entry({})}\n|}`)).toEqual([
    {
      kind: 'dungeon',
      item: 'RECOMBOBULATOR_3000',
      minCount: 1,
      maxCount: 1,
      costs: [{ kind: 'coins', amount: 5_250_000 }],
      weight: 3,
      percent: 2.8571,
      floor: 1,
      masterMode: false,
      chest: 'Obsidian',
      addedCoins: 5_000_000,
      quality: 250,
    },
  ]);
});

it('reads amounts, books, pets, free chests and what is said beside a chance', async () => {
  const rows = await read(
    [
      entry({
        entry: '10 Undead Essence',
        total_cost: '0',
        average_chance_no_bonuses: '{{Green|100%}} (guaranteed)',
      }),
      entry({ entry: 'Enchanted Book &Bank 1&' }),
      entry({
        entry: '$legendary$ Spirit Pet',
        average_chance_no_bonuses:
          '{{Green|50%}} (if not rolled, {{Item|Undead Essence}} drops instead)',
      }),
    ].join('\n'),
  );
  expect(rows).toMatchObject([
    { item: 'ESSENCE_UNDEAD', minCount: 10, costs: [], percent: 100 },
    { item: 'ULTIMATE_BANK;1', minCount: 1 },
    {
      item: 'SPIRIT;4',
      percent: 50,
      note: 'if not rolled, Undead Essence drops instead',
    },
  ]);
  expect(rows[0]).not.toHaveProperty('note');
});

it.each([
  ['a page without rows', 'Moved.', 'holds no chest loot'],
  [
    'an item no item file is of',
    entry({ entry: 'Recombobulator' }),
    'names Recombobulator, which no item is',
  ],
  [
    'a chance in another wording',
    entry({ average_chance_no_bonuses: 'rare' }),
    'The chance rare',
  ],
  ['an unknown parameter', entry({ cost: '1' }), 'does not fit the model'],
  ["another floor's row", entry({ floor: '2' }), 'a row of another floor'],
  [
    'a row written on one line',
    '{{Catacombs Chest Loot Table Entry|floor=1}}',
    'does not fit the model',
  ],
])('fails on %s', async (_, page, message) => {
  await expect(read(page)).rejects.toThrow(message);
});
