import { expect, it } from 'vitest';
import type { Item } from '@r0cksolid/emerald-core';
import { readAnvil } from './anvil.ts';

/** The books of an enchantment at levels I to `levels`, with one line of sources. */
const books = (enchantment: string, levels: number, source: string): Item[] =>
  Array.from({ length: levels }, (_, index) => ({
    id: `${enchantment};${index + 1}`,
    displayName: 'Enchanted Book',
    rarity: 'COMMON',
    lore: [
      'Combinable in Anvil',
      '',
      `Growth ${index + 1}`,
      '',
      'Sources:',
      ` - ${source}`,
    ],
    wikiLinks: [],
    icon: { kind: 'none' },
  }));

/** Reads the books against a wiki whose every page has this text after its infobox. */
const read = (items: readonly Item[], text: string) =>
  readAnvil(items, async (requests) =>
    requests.map(([title = '']) => ({
      title,
      revision: 1,
      text: `{{Infobox/Enchantment}}\n${text}`,
    })),
  );

/** The level of each book the Anvil makes. */
const levelsOf = ({ recipes }: Awaited<ReturnType<typeof readAnvil>>) =>
  recipes.map(({ output }) => Number(output.split(';')[1]));

const table = 'Enchantment Table (I-III)';

it("combines two books of a level into the next, up to the page's cap", async () => {
  const anvil = await read(
    books('GROWTH', 7, table),
    '{{Item|Enchanted Book|enchant=Growth}} can be combined on an {{Item|Anvil}} up to {{Ench|Growth V}}.',
  );
  expect(levelsOf(anvil)).toEqual([2, 3, 4, 5]);
  expect(anvil.recipes[0]).toMatchObject({
    output: 'GROWTH;2',
    outputCount: 1,
    costs: [{ kind: 'item', id: 'GROWTH;1', count: 2 }],
  });
  expect(anvil.skipped).toEqual([]);
});

it("takes the Enchantment Table's highest level below a lowest one the page names", async () => {
  const anvil = await read(
    books('GROWTH', 9, table),
    '{{Item|Enchanted Book|enchant=Growth VI-VII}} can be combined on an {{Item|Anvil}} up to {{Ench|Growth VIII}}.',
  );
  expect(levelsOf(anvil)).toEqual([2, 3, 7, 8]);
});

it("takes the Enchantment Table's highest level when the page states no cap, and lists it as skipped", async () => {
  // The history can speak of combining, which says nothing of the cap now.
  const history = '{{History|2020|Can be combined in an [[Anvil]].}}';
  const anvil = await read(books('GROWTH', 5, table), history);
  expect(levelsOf(anvil)).toEqual([2, 3]);
  expect(anvil.skipped).toMatchObject([
    { kind: 'anvilCap', file: 'Growth (Enchantment)' },
  ]);
  await expect(
    read(books('GROWTH', 5, 'Bazaar (I-V)'), history),
  ).rejects.toThrow('states no Anvil cap');
});

it.each([
  '{{Ench|Growth}} books combine in the [[Anvil]] until level V.',
  '{{Item|Enchanted Book|enchant=Growth}} can be combined on an {{Item|Anvil}} up to {{Ench|Protection V}}.',
  '{{Item|Enchanted Book|enchant=Protection}} can be combined on an {{Item|Anvil}} up to {{Ench|Protection V}}.',
  '{{Item|Enchanted Book|enchant=Growth}} can be combined on an {{Item|Anvil}} up to {{Ench|Growth III}}. {{Item|Enchanted Book|enchant=Growth}} can be combined on an {{Item|Anvil}} up to {{Ench|Growth V}}.',
])('fails on words about combining it does not know: %s', async (text) => {
  await expect(read(books('GROWTH', 5, table), text)).rejects.toThrow(
    "doesn't state its Anvil cap",
  );
});

it("fails on a page that isn't an enchantment's", async () => {
  await expect(
    readAnvil(books('GROWTH', 2, table), async () => [
      { title: 'Growth', revision: 1, text: 'A disambiguation page.' },
    ]),
  ).rejects.toThrow("The wiki page Growth is not an enchantment's");
});
