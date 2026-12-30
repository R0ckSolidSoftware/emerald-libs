import { expect, it } from 'vitest';
import type { Item } from '@r0cksolid/emerald-core';
import { readBrewing } from './brewing.ts';

const item = (id: string, displayName: string, lore: string[] = []): Item => ({
  id,
  displayName,
  rarity: 'COMMON',
  lore,
  wikiLinks: [],
  icon: { kind: 'none' },
});

const potions = (effect: string, id: string, levels: readonly string[]) =>
  levels.map((level, index) =>
    item(`${id};${index + 1}`, `${effect} ${level} Potion`),
  );

const items = [
  ...potions('Speed', 'POTION_SPEED', ['I', 'II', 'III', 'IV', 'V', 'VI']),
  ...potions('Slowness', 'POTION_SLOWNESS', ['I', 'II']),
  ...potions('True Resistance', 'POTION_TRUE_DEFENSE', ['I']),
  item('POTION', 'Water Bottle'),
  item('POTION_AWKWARD', 'Awkward Potion'),
  item('NETHER_STALK', 'Nether Wart'),
  item('SUGAR', 'Sugar'),
  item('EYE', 'Fermented Spider Eye'),
  item('CACTUS', 'Cactus', ['Brewing Ingredient']),
  item('BUILDER_CACTUS', 'Cactus', ['Decoration Item']),
  item('GLOWSTONE_DUST', 'Glowstone Dust'),
  item('ENCHANTED_GLOWSTONE_DUST', 'Enchanted Glowstone Dust'),
  item('ENCHANTED_GLOWSTONE', 'Enchanted Glowstone'),
];

const potion = (id: string, maxLevel: number, ingredients: string) =>
  `{ maxLevel = ${maxLevel}, color = 'Blue', ttColor = '9', id = '${id}', ingredients = ${ingredients} }`;
const speed = potion('SPEED', 6, "{ [1]='Sugar', ['6text']='[[Trinity]]' }");

const AWKWARD = 'It is made by adding [[Nether Wart]] to [[Water Bottle]]s.';

/** Each recipe as its output and what one brew takes, the Awkward Potion's first. */
const read = async (entries: string, awkward = AWKWARD, among = items) =>
  (
    await readBrewing(among, async (requests) =>
      requests.map(([title = '']) => ({
        title,
        revision: 1,
        text: title === 'Awkward Potion' ? awkward : `return { ${entries} }`,
      })),
    )
  ).map(({ output, costs }) => [
    output,
    ...costs.map(({ id, count }) => `${count} ${id}`),
  ]);

it("brews each level by the wiki module's rule, up to three above an ingredient", async () => {
  expect(await read(`['Speed'] = ${speed}`)).toEqual([
    ['POTION_AWKWARD', '3 POTION', '1 NETHER_STALK'],
    ['POTION_SPEED;1', '3 POTION_AWKWARD', '1 SUGAR'],
    ['POTION_SPEED;2', '3 POTION_SPEED;1', '1 GLOWSTONE_DUST'],
    ['POTION_SPEED;3', '3 POTION_SPEED;1', '1 ENCHANTED_GLOWSTONE_DUST'],
    ['POTION_SPEED;4', '3 POTION_SPEED;1', '1 ENCHANTED_GLOWSTONE'],
  ]);
});

it('brews from another base, at each level when the module says so', async () => {
  const slowness = potion(
    'SLOWNESS',
    2,
    "{ [1]='Fermented Spider Eye', basePotion='Speed Potion', basePotionUsedForLevel=true }",
  );
  expect(
    (await read(`['Speed'] = ${speed}, ['Slowness'] = ${slowness}`)).slice(5),
  ).toEqual([
    ['POTION_SLOWNESS;1', '3 POTION_SPEED;1', '1 EYE'],
    ['POTION_SLOWNESS;2', '3 POTION_SPEED;2', '1 EYE'],
  ]);
});

it('joins by name where the id differs, and tells the two Cactus items apart', async () => {
  const resistance = potion(
    'TRUE_RESISTANCE',
    1,
    "{ [1]='Cactus', basePotion='Water Bottle' }",
  );
  expect((await read(`['True Resistance'] = ${resistance}`)).slice(1)).toEqual([
    ['POTION_TRUE_DEFENSE;1', '3 POTION', '1 CACTUS'],
  ]);
});

it.each([
  [
    'an ingredient no item is',
    potion('SPEED', 1, "{ [1]='Suger' }"),
    'names Suger, which 0 items are',
  ],
  [
    'a potion no item is',
    potion('HASTE', 1, "{ [1]='Sugar' }"),
    'names Haste I Potion, which 0 items are',
  ],
  [
    'an unknown word among the ingredients',
    potion('SPEED', 1, "{ [1]='Sugar', base='Water Bottle' }"),
    'does not fit the model',
  ],
  [
    'an unknown field',
    "{ maxLevel = 1, color = '', ttColor = '', ingredient = {} }",
    'does not fit the model',
  ],
])('fails on %s', async (_, entry, message) => {
  await expect(read(`['Haste'] = ${entry}`)).rejects.toThrow(message);
});

it.each(['POTION', 'POTION_AWKWARD'])(
  'fails when NEU has no item %s, which brewing starts from',
  async (missing) => {
    const others = items.filter(({ id }) => id !== missing);
    await expect(read('', AWKWARD, others)).rejects.toThrow(
      `NEU has no item ${missing}`,
    );
  },
);

it.each([
  ['words its brewing another way', 'Brew it from [[Nether Wart]].'],
  [
    'gives two ways to brew it',
    `${AWKWARD}\n${AWKWARD.replace('Nether Wart', 'Sugar')}`,
  ],
])("fails when the Awkward Potion's page %s", async (_, text) => {
  await expect(read('', text)).rejects.toThrow(
    "Awkward Potion doesn't say in the known wording",
  );
});
