import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readShards } from './shards.ts';

const skyshards = fileURLToPath(
  new URL('../testing/skyshards/', import.meta.url),
);
const neu = fileURLToPath(new URL('../testing/neu/', import.meta.url));

/** The item id of every shard in the fixture. */
const ITEM_IDS = new Set([
  'ATTRIBUTE_SHARD_NATURE_ELEMENTAL;1',
  'ATTRIBUTE_SHARD_NOCTURNAL_ANIMAL;1',
  'ATTRIBUTE_SHARD_MOONGLADE_MASTERY;1',
  'ATTRIBUTE_SHARD_FORTUNATE_FARMER;1',
  'ATTRIBUTE_SHARD_INFILTRATION;1',
  'ATTRIBUTE_SHARD_FOREST_ESSENCE;1',
  'ATTRIBUTE_SHARD_ELITE;1',
  'ATTRIBUTE_SHARD_VETERAN;1',
  'ATTRIBUTE_SHARD_MIRACLE_CHANCE;1',
]);

/**
 * Copies both fixtures, rewrites the text of one file, and reads the copy.
 *
 * @param file - The file, under `skyshards/` or `neu/`.
 * @param rewrite - Gives the new text, or `undefined` to delete the file.
 * @returns What reading the copy gives.
 */
async function readWith(
  file: string,
  rewrite: (text: string) => string | undefined,
) {
  const directory = await mkdtemp(join(tmpdir(), 'emerald-shards-'));
  try {
    await cp(skyshards, join(directory, 'skyshards'), { recursive: true });
    await cp(neu, join(directory, 'neu'), { recursive: true });
    const path = join(directory, file);
    const text = await readFile(path, 'utf8');
    const rewritten = rewrite(text);
    if (rewritten === text) {
      throw new Error(`The rewrite left ${file} as it was.`);
    }
    if (rewritten === undefined) {
      await rm(path);
    } else {
      await writeFile(path, rewritten);
    }
    return await readShards(
      join(directory, 'skyshards'),
      join(directory, 'neu'),
      ITEM_IDS,
    );
  } finally {
    await rm(directory, { recursive: true });
  }
}

describe('readShards', () => {
  it('builds a record per shard, lowest rarity and number first', async () => {
    const shards = await readShards(skyshards, neu, ITEM_IDS);

    expect(shards.map(({ code }) => code)).toEqual([
      'C1',
      'C4',
      'C7',
      'C13',
      'U40',
      'R49',
      'L30',
      'L33',
      'L49',
    ]);
    // A family with a skill tab, and every menu line but "Fusing" is a hunting line.
    expect(shards.find(({ code }) => code === 'U40')).toEqual({
      id: 'ATTRIBUTE_SHARD_INFILTRATION;1',
      code: 'U40',
      rarity: 'UNCOMMON',
      number: 40,
      category: 'Forest',
      families: ['Trash Lover'],
      skillTab: 'Farming',
      inputAmount: 5,
      synthesizable: true,
      chameleonable: true,
      recipe: {
        inputs: [
          { join: 'and', tokens: [{ kind: 'family', family: 'Bug' }] },
          { join: 'and', tokens: [{ kind: 'skillTab', skillTab: 'Mining' }] },
        ],
        genericPlus: false,
      },
      huntingLines: [
        'Catch with Pocket Black Hole.',
        'Catch with Lasso.',
        'Charm Earthworm.',
      ],
      fusingLines: ['Fusing Bug Family with Mining Attribute Category.'],
    });
    // Shard tokens joined by OR, a rarity or higher, and GENERIC_PLUS.
    expect(shards.find(({ code }) => code === 'R49')?.recipe).toEqual({
      inputs: [
        {
          join: 'or',
          tokens: [
            { kind: 'shard', id: 'ATTRIBUTE_SHARD_NOCTURNAL_ANIMAL;1' },
            { kind: 'shard', id: 'ATTRIBUTE_SHARD_MOONGLADE_MASTERY;1' },
          ],
        },
        { join: 'and', tokens: [{ kind: 'rarityOrHigher', rarity: 'RARE' }] },
      ],
      genericPlus: true,
    });
    // The menu scrambles text before "Critter Safari." with an obfuscated segment.
    expect(shards.find(({ code }) => code === 'L49')?.huntingLines).toEqual([
      'Critter Safari.',
    ]);
  });

  it('keeps every "Fusing" line, as Fire Eel has two for one recipe', async () => {
    const shards = await readWith('skyshards/src/desc.json', (text) =>
      text.replace(
        '"how_to_hunt": [',
        '"how_to_hunt": [[{ "t": " - Fusing Grove Shard with Fly Shard." }],',
      ),
    );

    expect(shards.find(({ code }) => code === 'C1')?.fusingLines).toEqual([
      'Fusing Grove Shard with Fly Shard.',
      'Fusing Forest Category and Common with Uncommon or higher.',
    ]);
  });

  describe('rejects the import', () => {
    const PROPERTIES = 'skyshards/public/fusion-properties.json';
    const NEU = 'neu/constants/attribute_shards.json';

    it('when a file is missing', async () => {
      await expect(
        readWith('skyshards/src/desc.json', () => undefined),
      ).rejects.toThrow('desc.json');
    });

    it('when a file has an unexpected shape, naming the shard', async () => {
      await expect(
        readWith(PROPERTIES, (text) =>
          text.replace('"GENERIC_PLUS"', '"SPECIAL"'),
        ),
      ).rejects.toThrow(
        `public/fusion-properties.json does not fit the shape the importer reads:\n✖ Invalid input: expected "GENERIC_PLUS"\n  → at R49.recipe_type`,
      );
    });

    // Zod's records skip this key, so its value would be read unchecked.
    it('when a file holds a `__proto__` key', async () => {
      await expect(
        readWith(PROPERTIES, (text) => text.replace('{', '{ "__proto__": 42,')),
      ).rejects.toThrow(
        'public/fusion-properties.json does not fit the shape the importer reads:\n✖ It holds a `__proto__` key',
      );
    });

    it('when the files do not hold the same shard codes', async () => {
      await expect(
        readWith('skyshards/src/desc.json', (text) =>
          text.replace('"L49": {', '"L50": {'),
        ),
      ).rejects.toThrow('Shard L49 is missing from src/desc.json.');
    });

    it("when a title differs from NEU's ability name", async () => {
      await expect(
        readWith('skyshards/src/desc.json', (text) =>
          text.replace('"Nature Elemental"', '"Nature Elementals"'),
        ),
      ).rejects.toThrow(
        'Shard C1 (Grove) has the title "Nature Elementals", but NEU names its ability "Nature Elemental".',
      );
    });

    it('when a skill tab is not one of the ten tabs', async () => {
      await expect(
        readWith('skyshards/public/fusion-data.json', (text) =>
          text.replace('"type": "Global"', '"type": "Gardening"'),
        ),
      ).rejects.toThrow(
        /^Shard C1 \(Grove\) does not fit the model:\n✖ Invalid option: .*\n {2}→ at skillTab$/,
      );
    });

    it.each([
      [
        'a shard name',
        PROPERTIES,
        '"name": "Phanflare"',
        '"name": "Phanpyre"',
        'The shard name "Phanpyre" in public/fusion-properties.json appears twice.',
      ],
      [
        'a code in NEU',
        NEU,
        '"shardId": "C4"',
        '"shardId": "C1"',
        'Shard C1 in constants/attribute_shards.json appears twice.',
      ],
      [
        'an item id in NEU',
        NEU,
        '"ATTRIBUTE_SHARD_MOONGLADE_MASTERY;1"',
        '"ATTRIBUTE_SHARD_NOCTURNAL_ANIMAL;1"',
        'The item id ATTRIBUTE_SHARD_NOCTURNAL_ANIMAL;1 in constants/attribute_shards.json appears twice.',
      ],
    ])('when %s appears twice', async (_, file, from, to, message) => {
      await expect(
        readWith(file, (text) => text.replace(from, to)),
      ).rejects.toThrow(message);
    });

    it("when a shard's item is not in the import", async () => {
      const rainbug = 'ATTRIBUTE_SHARD_MIRACLE_CHANCE;1';
      const itemIds = new Set([...ITEM_IDS].filter((id) => id !== rainbug));

      await expect(readShards(skyshards, neu, itemIds)).rejects.toThrow(
        `Shard L49 (Rainbug) has the item id ${rainbug}, which no item file holds.`,
      );
    });

    it('when a recipe mixes & and |', async () => {
      await expect(
        readWith(PROPERTIES, (text) =>
          text.replace('"Common&Forest"', '"Common&Forest|Water"'),
        ),
      ).rejects.toThrow(
        'Shard C1 (Grove) mixes & and | in the recipe "Common&Forest|Water".',
      );
    });

    it('when a recipe token resolves to nothing', async () => {
      await expect(
        readWith(PROPERTIES, (text) =>
          text.replace('"Common&Forest"', '"Common&Jungle"'),
        ),
      ).rejects.toThrow(
        'Shard C1 (Grove) has the recipe token "Jungle", which names no shard, rarity, category, skill tab or family.',
      );
    });

    it.each([
      [
        'a recipe but no "Fusing" line',
        (text: string) =>
          text.replace(/("C4": \{[^}]*"input1": )""/, '$1"Forest"'),
        'Shard C4 (Phanpyre) has a recipe but no "Fusing" line.',
      ],
      [
        'a "Fusing" line but no recipe',
        (text: string) =>
          text.replace('"Common&Forest"', '""').replace('"Uncommon+"', '""'),
        'Shard C1 (Grove) has a "Fusing" line but no recipe.',
      ],
    ])('when a shard has %s', async (_, rewrite, message) => {
      await expect(readWith(PROPERTIES, rewrite)).rejects.toThrow(message);
    });

    it('when a recipe type is set on a shard with no recipe', async () => {
      await expect(
        readWith(PROPERTIES, (text) =>
          text.replace(
            /("C4": \{[^}]*"recipe_type": )null/,
            '$1"GENERIC_PLUS"',
          ),
        ),
      ).rejects.toThrow(
        'Shard C4 (Phanpyre) has the recipe type GENERIC_PLUS but no recipe.',
      );
    });
  });
});
