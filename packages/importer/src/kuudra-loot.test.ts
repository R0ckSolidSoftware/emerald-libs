import { expect, it } from 'vitest';
import type { Item } from '@r0cksolid/emerald-core';
import { readKuudraLoot } from './kuudra-loot.ts';

const item = (id: string, displayName: string, lore: string[] = []): Item => ({
  id,
  displayName,
  rarity: 'COMMON',
  lore,
  wikiLinks: [],
  icon: { kind: 'none' },
});

const items = [
  item('ESSENCE_CRIMSON', 'Crimson Essence'),
  item('KUUDRA_TEETH', 'Kuudra Teeth'),
  item('DYE_TENTACLE', 'Tentacle Dye'),
  item('INFERNO;1', 'Enchanted Book', ['Combinable in Anvil', '', 'Inferno I']),
  item('STRONG_MANA;5', 'Enchanted Book', [
    'Combinable in Anvil',
    '',
    'Strong Vitality V',
  ]),
  item('KUUDRA_TIER_KEY', 'Kuudra Key'),
  item('KUUDRA_INFERNAL_TIER_KEY', 'Infernal Kuudra Key'),
];

/** Reads a page whose tab of one tier holds this text, and the others none. */
const read = (tier: string, text: string) =>
  readKuudraLoot(items, async ([[title = ''] = []]) => [
    {
      title,
      revision: 1,
      text: ['Basic', 'Hot', 'Burning', 'Fiery', 'Infernal']
        .map((each) => `|-|${each}= \n${each === tier ? text : ''}`)
        .join('\n'),
    },
  ]);

const paid = (...rows: readonly string[]) =>
  [
    '{| class="wikitable"',
    '|+ Paid Chest (Slot 1 and 2)',
    '! colspan = 5 | First Slot',
    '|-',
    '! Item',
    ...rows.flatMap((row) => ['|-', row]),
    '|}',
  ].join('\n');

it('reads the free chest, with the rows the page marks as not confirmed', async () => {
  const table = `{| class="wikitable sortable"
|+ Free Chest
! Item
! Chance
|-
| {{RD|14 Crimson Essence %Not Confirmed%}}}
| 1
| {{Green|33.{{Overline|3}}%}}
|-
| {{Item|Crimson Essence|amount=200}}
| 1
| {{Green|100%}}
|-
|}`;
  const free = {
    kind: 'kuudra',
    item: 'ESSENCE_CRIMSON',
    costs: [],
    tier: 'Basic',
    chest: 'Free',
  };
  expect(await read('Basic', table)).toEqual([
    { ...free, minCount: 14, maxCount: 14, percent: 33.3, unconfirmed: true },
    { ...free, minCount: 200, maxCount: 200, percent: 100 },
  ]);
});

it("reads the paid chest's slots, its guaranteed rows and its lone drop, for the tier's key", async () => {
  const page = `{| class="wikitable ct"
|+ Paid Chest Guaranteed
|-
! Item
|-
| {{Item|Kuudra Teeth|amount=3-4}}
|}
{{Item|Tentacle Dye}} has a {{Chance|0.005%|1|20,000}} chance to appear.
${paid(
  `|{{Slot|Enchanted Book (Inferno)}}
|{{Item|Enchanted Book|enchant=Inferno|amount=1|image=|noimgpad=y}}
|{{aqua|0.38}}
|{{Chance|0.2%|1|493.58|chests}}
|{{Chance|0.21%|1|485.68|chests}}`,
  '! colspan = 5 | Second Slot',
  `|{{Slot|Enchanted Book (Strong Vitality V)}}
|{{Item|Enchanted Book|enchant=Strong Vitality V|amount=1|image=|noimgpad=y}}
|{{aqua|16.5}}
|{{Chance|8.8%|1|11.37|chests}}`,
)}`;
  const chest = {
    kind: 'kuudra',
    minCount: 1,
    maxCount: 1,
    costs: [{ kind: 'item', id: 'KUUDRA_INFERNAL_TIER_KEY', count: 1 }],
    tier: 'Infernal',
    chest: 'Paid',
  };
  expect(await read('Infernal', page)).toEqual([
    { ...chest, item: 'KUUDRA_TEETH', minCount: 3, maxCount: 4, percent: 100 },
    { ...chest, item: 'INFERNO;1', weight: 0.38, percent: 0.2, slot: 1 },
    { ...chest, item: 'STRONG_MANA;5', weight: 16.5, percent: 8.8, slot: 2 },
    { ...chest, item: 'DYE_TENTACLE', percent: 0.005 },
  ]);
});

const row = (name: string) => `|{{Slot|${name}}}
|{{Item|${name}|amount=1|image=|noimgpad=y}}
|{{aqua|1}}
|{{Chance|1%|1|100|chests}}`;

it.each([
  ['an item no item file is of', paid(row('Tooth')), 'no item is'],
  [
    'a table it does not know',
    paid(row('Kuudra Teeth')).replace('Paid Chest', 'Bonus Chest'),
    'a table called Bonus Chest',
  ],
  ['a line it does not know', 'The chests hold more.', 'an unknown line'],
  [
    'a row without a weight',
    paid(row('Kuudra Teeth').replace('aqua', 'red')),
    'is no weight',
  ],
])('fails on %s', async (_, text, message) => {
  await expect(read('Basic', text)).rejects.toThrow(message);
});

it('fails on a page that lacks a tier', async () => {
  await expect(
    readKuudraLoot(items, async () => [
      { title: 'Kuudra/Loot', revision: 1, text: '|-|Basic=\n' },
    ]),
  ).rejects.toThrow('has the tabs Basic');
});
