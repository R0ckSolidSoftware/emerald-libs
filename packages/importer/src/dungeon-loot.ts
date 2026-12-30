// The loot of the Catacombs' reward chests, which only the wiki states whole: one page per
// floor and mode, with a table per chest.
import { Type } from 'typebox';
import { Value } from 'typebox/value';
import { DUNGEON_CHESTS, toRoman } from '@r0cksolid/emerald-core';
import type { DungeonChestLoot, Item } from '@r0cksolid/emerald-core';
import { misfit } from './checked.ts';
import { chanceOf, itemFinder } from './loot-table.ts';
import type { ItemFinder } from './loot-table.ts';
import type { WikiPage, WikiReader } from './wiki.ts';

/** One floor in one mode, and the title of its loot page. */
const FLOORS = [1, 2, 3, 4, 5, 6, 7].flatMap((floor) =>
  [false, true].map((masterMode) => ({
    floor,
    masterMode,
    title: `The Catacombs - Floor ${toRoman(floor)}/${masterMode ? 'Master Mode ' : ''}Loot`,
  })),
);
type Floor = (typeof FLOORS)[number];

/** The template each row of a dungeon chest's table is. */
const ENTRY = '{{Catacombs Chest Loot Table Entry';

const WHOLE = '^[0-9]+$';
const COINS = '^[0-9]{1,3}(,[0-9]{3})*$';
/** The parameters of {@link ENTRY}. No other is let in, so a change of the table is seen. */
const EntrySchema = Type.Object(
  {
    floor: Type.String({ pattern: '^[1-7]$' }),
    master_mode: Type.Optional(Type.Literal('yes')),
    chest: Type.Enum(DUNGEON_CHESTS),
    entry: Type.String({ minLength: 1 }),
    /** How the wiki shows the entry. */
    entry_display: Type.Optional(Type.String()),
    added_cost: Type.String({ pattern: COINS }),
    total_cost: Type.String({ pattern: COINS }),
    quality: Type.String({ pattern: WHOLE }),
    weight: Type.String({ pattern: WHOLE }),
    first_roll_chance: Type.String(),
    average_chance_no_bonuses: Type.String(),
    average_chance_max_bonuses: Type.String(),
  },
  { additionalProperties: false },
);

const coins = (text: string) => Number(text.replaceAll(',', ''));

/**
 * Finds the item an entry names: a book as `Enchanted Book &Bank 1&`, a pet as
 * `$epic$ Spirit Pet`, and any other item by its name.
 */
function entryItem(name: string, find: ItemFinder): string {
  const [, book, level] = /^Enchanted Book &(.+) (\d+)&$/.exec(name) ?? [];
  if (book !== undefined) {
    return find.book(book, Number(level));
  }
  const [, rarity, pet] = /^\$(\w+)\$ (.+) Pet$/.exec(name) ?? [];
  return rarity !== undefined && pet !== undefined
    ? find.pet(pet, rarity)
    : find.named(name);
}

/** Splits a template's parameters, one per line, into names and values. */
const parametersOf = (body: string) =>
  Object.fromEntries(
    body
      .trim()
      .split('\n')
      .map((line) => {
        const [, name, value] = /^\|\s*(\w+)\s*=\s*(.*?)\s*$/.exec(line) ?? [];
        if (name === undefined || value === undefined) {
          throw new Error(`The line ${line} is no parameter of a table row.`);
        }
        return [name, value];
      }),
  );

/** Reads the rows of one floor's page, in the page's order. */
function dungeonRows(
  { title, text }: WikiPage,
  { floor, masterMode }: Floor,
  find: ItemFinder,
): readonly DungeonChestLoot[] {
  const [, ...entries] = text.split(ENTRY);
  if (entries.length === 0) {
    throw new Error(`The wiki page ${title} holds no chest loot.`);
  }
  return entries.map((entry): DungeonChestLoot => {
    const row = parametersOf(entry.slice(0, entry.indexOf('\n}}')));
    if (!Value.Check(EntrySchema, row)) {
      throw new Error(misfit(EntrySchema, row, `A row of ${title}`));
    }
    if (
      Number(row.floor) !== floor ||
      (row.master_mode !== undefined) !== masterMode
    ) {
      throw new Error(`The wiki page ${title} has a row of another floor.`);
    }
    // An amount comes before the name, such as `10 Undead Essence`.
    const [, amount = '1', name = ''] =
      /^(?:(\d+) )?(.+)$/.exec(row.entry) ?? [];
    const cost = coins(row.total_cost);
    return {
      kind: 'dungeon',
      item: entryItem(name, find),
      minCount: Number(amount),
      maxCount: Number(amount),
      costs: cost > 0 ? [{ kind: 'coins', amount: cost }] : [],
      weight: Number(row.weight),
      ...chanceOf(row.average_chance_no_bonuses),
      floor,
      masterMode,
      chest: row.chest,
      addedCoins: coins(row.added_cost),
      quality: Number(row.quality),
    };
  });
}

/**
 * Reads the loot tables of every Catacombs reward chest from the wiki, one page per floor
 * and mode. The Entrance has no reward chests.
 *
 * @param items - Every item of the import.
 * @param wiki - Reads the pages.
 * @returns One record per table row, by floor, mode and then as the page orders them.
 * @throws Error when a row isn't in the known form, or names what isn't exactly one item.
 */
export async function readDungeonLoot(
  items: readonly Item[],
  wiki: WikiReader,
): Promise<readonly DungeonChestLoot[]> {
  const find = itemFinder(items);
  const pages = await wiki(FLOORS.map(({ title }) => [title]));
  return FLOORS.flatMap((floor, index) => {
    const page = pages[index];
    if (!page) {
      throw new Error(`No wiki page was read for ${floor.title}.`);
    }
    return dungeonRows(page, floor, find);
  });
}
