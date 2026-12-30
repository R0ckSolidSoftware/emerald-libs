// Chest loot, which only the wiki states whole: one page per floor and mode of the
// Catacombs, with a table per reward chest.
import { Type } from 'typebox';
import { Value } from 'typebox/value';
import {
  DUNGEON_CHESTS,
  bookName,
  itemCategory,
  toRoman,
} from '@r0cksolid/emerald-core';
import type { ChestLoot, Item } from '@r0cksolid/emerald-core';
import { misfit } from './checked.ts';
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

/** A chance, such as `{{Chance|0.7519%|1|133|runs}}` or `{{Green|100%}} (guaranteed)`. */
const CHANCE =
  /^\{\{(?:Chance|Green)\|(?<percent>\d+(?:\.\d+)?)%(?:\|[\d.,|]+\|runs)?\}\}(?: \((?<aside>.+)\))?$/;

/** Reads a chance, with what the page says beside it unless the percentage says it already. */
function chanceOf(text: string): Pick<ChestLoot, 'percent' | 'note'> {
  const { percent, aside } = CHANCE.exec(text)?.groups ?? {};
  if (percent === undefined) {
    throw new Error(`The chance ${text} is not in a known wording.`);
  }
  const note =
    aside === 'guaranteed' || aside === 'never'
      ? undefined
      : aside?.replaceAll(/\{\{Item\|([^{}|]+)\}\}/g, '$1');
  return { percent: Number(percent), ...(note !== undefined && { note }) };
}

/** What finds the item a loot table names, or throws. */
type ItemFinder = (name: string) => string;

/**
 * Binds a finder to the items. A loot table writes a book as `Enchanted Book &Bank 1&`, by
 * its in-game name and level, a pet as `$epic$ Spirit Pet`, by its rarity, and any other
 * item by its name.
 *
 * @throws Error, from the finder, when a name isn't exactly one item's.
 */
function itemFinder(items: readonly Item[]): ItemFinder {
  const named = (name: string): readonly Item[] => {
    const book = /^Enchanted Book &(.+) (\d+)&$/.exec(name);
    if (book) {
      return items.filter((item) => {
        const read = bookName(item);
        return read?.name === book[1] && read?.order === Number(book[2]);
      });
    }
    const pet = /^\$(\w+)\$ (.+) Pet$/.exec(name);
    if (pet) {
      return items.filter(
        (item) =>
          item.displayName === pet[2] &&
          item.rarity === pet[1]?.toUpperCase() &&
          itemCategory(item) === 'pet',
      );
    }
    return items.filter(({ displayName }) => displayName === name);
  };
  return (name) => {
    const [item, ...others] = named(name);
    if (!item || others.length > 0) {
      throw new Error(
        `Chest loot names ${name}, which ${item ? 'several items are' : 'no item is'}.`,
      );
    }
    return item.id;
  };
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
  itemId: ItemFinder,
): readonly ChestLoot[] {
  const [, ...entries] = text.split(ENTRY);
  if (entries.length === 0) {
    throw new Error(`The wiki page ${title} holds no chest loot.`);
  }
  return entries.map((entry): ChestLoot => {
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
      item: itemId(name),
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
export async function readChestLoot(
  items: readonly Item[],
  wiki: WikiReader,
): Promise<readonly ChestLoot[]> {
  const itemId = itemFinder(items);
  const pages = await wiki(FLOORS.map(({ title }) => [title]));
  return FLOORS.flatMap((floor, index) => {
    const page = pages[index];
    if (!page) {
      throw new Error(`No wiki page was read for ${floor.title}.`);
    }
    return dungeonRows(page, floor, itemId);
  });
}
