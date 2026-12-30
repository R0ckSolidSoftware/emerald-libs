// The loot of Kuudra's chests, which only the wiki states: one page, with a tab per tier.
import { fromRoman, KUUDRA_TIERS } from '@r0cksolid/emerald-core';
import type {
  Item,
  KuudraChestLoot,
  KuudraTier,
} from '@r0cksolid/emerald-core';
import { chanceOf, itemFinder } from './loot-table.ts';
import type { ItemFinder } from './loot-table.ts';
import type { WikiReader } from './wiki.ts';

const LOOT_PAGE = 'Kuudra/Loot';

/** The key a tier's paid chest takes, by the wiki's `Kuudra Keys`. */
const keyName = (tier: KuudraTier) =>
  tier === 'Basic' ? 'Kuudra Key' : `${tier} Kuudra Key`;

/** What a row's first cell says: its item, how many, and whether the page doubts it. */
type Entry = Pick<
  KuudraChestLoot,
  'item' | 'minCount' | 'maxCount' | 'unconfirmed'
>;

/**
 * Reads the cell that names an item: `{{Item|Kuudra Teeth|amount=3-4}}`, a book as
 * `{{Item|Enchanted Book|enchant=Inferno I|amount=1}}`, or
 * `{{RD|14 Crimson Essence %Not Confirmed%}}`, which the page sometimes closes with a brace too
 * many. A book without a level is level I: the Infernal tier writes the same books as
 * `Inferno I`, and each tier's other books rise one level from I.
 */
function entryOf(cell: string, find: ItemFinder): Entry {
  const [, count, doubted] =
    /^\{\{RD\|(\d+) (.+) %Not Confirmed%\}{2,3}$/.exec(cell) ?? [];
  if (doubted !== undefined) {
    return {
      item: find.named(doubted),
      minCount: Number(count),
      maxCount: Number(count),
      unconfirmed: true,
    };
  }
  const [, name, enchant, min, max = min] =
    /^\{\{Item\|([^{}|]+)(?:\|enchant=([^{}|]+))?\|amount=(\d+)(?:-(\d+))?(?:\|image=\|noimgpad=y)?\}\}$/.exec(
      cell,
    ) ?? [];
  if (name === undefined) {
    throw new Error(`The cell ${cell} of ${LOOT_PAGE} names no item.`);
  }
  const [, book, level = 'I'] =
    /^(.+?)(?: ([IVX]+))?$/.exec(enchant ?? '') ?? [];
  return {
    item:
      book === undefined
        ? find.named(name)
        : find.book(book, fromRoman(level) ?? 0),
    minCount: Number(min),
    maxCount: Number(max),
  };
}

/** Reads the weight of a slot's row, such as `{{aqua|16.5}}`. */
function weightOf(cell: string): number {
  const [, weight] = /^\{\{aqua\|(\d+(?:\.\d+)?)\}\}$/.exec(cell) ?? [];
  if (weight === undefined) {
    throw new Error(`The cell ${cell} of ${LOOT_PAGE} is no weight.`);
  }
  return Number(weight);
}

/** What a row says apart from which chest it is of. */
type Row = Omit<KuudraChestLoot, 'kind' | 'tier' | 'chest' | 'costs'>;

/** Completes a row of a tier's paid chest, whose only cost is the tier's key. */
function paidRow(
  tier: KuudraTier,
  { item, minCount, maxCount, ...rest }: Row,
  find: ItemFinder,
): KuudraChestLoot {
  return {
    kind: 'kuudra',
    item,
    minCount,
    maxCount,
    costs: [{ kind: 'item', id: find.named(keyName(tier)), count: 1 }],
    ...rest,
    tier,
    chest: 'Paid',
  };
}

/**
 * Reads the rows of one table. The caption says which chest it is, and in the paid chest's
 * table a heading row starts each slot. A slot's rows can have a second chance, for the
 * Ananke Shard's attribute or a locked Kuudra Mandible, which is not read.
 */
function tableRows(
  table: string,
  tier: KuudraTier,
  find: ItemFinder,
): readonly KuudraChestLoot[] {
  const [, caption = ''] = /^\|\+ (.+)$/m.exec(table) ?? [];
  let slot: 1 | 2 | undefined;
  return table
    .split(/^\|-\s*$/m)
    .map((row) => row.trim())
    .flatMap((row): readonly KuudraChestLoot[] => {
      // The table's own line, its headings, or the empty row some tables end with.
      if (/^(\{\||!|$)/.test(row)) {
        const [, start] = /\| (First|Second) Slot$/m.exec(row) ?? [];
        if (start !== undefined) {
          slot = start === 'First' ? 1 : 2;
        }
        return [];
      }
      const cells = row.split('\n').map((cell) => cell.slice(1).trim());
      switch (caption) {
        case 'Free Chest': {
          const [item = '', , chance = ''] = cells;
          return [
            {
              kind: 'kuudra',
              ...entryOf(item, find),
              costs: [],
              ...chanceOf(chance),
              tier,
              chest: 'Free',
            },
          ];
        }
        case 'Paid Chest Guaranteed': {
          const [item = ''] = cells;
          return [
            paidRow(tier, { ...entryOf(item, find), percent: 100 }, find),
          ];
        }
        case 'Paid Chest (Slot 1 and 2)': {
          const [, item = '', weight = '', chance = ''] = cells;
          if (slot === undefined) {
            throw new Error(`A row of ${LOOT_PAGE} is in no slot: ${row}`);
          }
          return [
            paidRow(
              tier,
              {
                ...entryOf(item, find),
                weight: weightOf(weight),
                ...chanceOf(chance),
                slot,
              },
              find,
            ),
          ];
        }
        default:
          throw new Error(`${LOOT_PAGE} has a table called ${caption}.`);
      }
    });
}

/** What a tab says outside its tables: the one drop with a chance of its own. */
const LONE_DROP =
  /^\{\{Item\|(?<item>[^{}|]+)\}\} has a (?<chance>\{\{Chance\|.+\}\}) chance to appear\.$/;

/** Reads one tier's tab: its tables, then the drop its paid chest can hold beside them. */
function tierRows(
  tab: string,
  tier: KuudraTier,
  find: ItemFinder,
): readonly KuudraChestLoot[] {
  const table = /^\{\|[^]*?(?=^\|\}$)/gm;
  const outside = tab
    .replaceAll(table, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => !['', '|}', '</tabber>'].includes(line));
  return [
    ...(tab.match(table) ?? []).flatMap((each) => tableRows(each, tier, find)),
    ...outside.map((line): KuudraChestLoot => {
      const { item, chance } = LONE_DROP.exec(line)?.groups ?? {};
      if (item === undefined || chance === undefined) {
        throw new Error(`${LOOT_PAGE} has an unknown line: ${line}`);
      }
      const row = { item: find.named(item), minCount: 1, maxCount: 1 };
      return paidRow(tier, { ...row, ...chanceOf(chance) }, find);
    }),
  ];
}

/**
 * Reads the loot tables of Kuudra's free and paid chests from the wiki's `Kuudra/Loot`.
 *
 * @param items - Every item of the import.
 * @param wiki - Reads the page.
 * @returns One record per row, by tier and then as the page orders them.
 * @throws Error when the page lacks a tier or holds anything in an unknown form, or when a
 * row names what isn't exactly one item.
 */
export async function readKuudraLoot(
  items: readonly Item[],
  wiki: WikiReader,
): Promise<readonly KuudraChestLoot[]> {
  const find = itemFinder(items);
  const [page] = await wiki([[LOOT_PAGE]]);
  // The text before the first tab, then each tab's name and content.
  const [, ...tabs] = (page?.text ?? '').split(/^\|-\|(\w+)=\s*$/m);
  const names = tabs.filter((_, index) => index % 2 === 0);
  if (names.join() !== KUUDRA_TIERS.join()) {
    throw new Error(`${LOOT_PAGE} has the tabs ${names.join(', ')}.`);
  }
  return KUUDRA_TIERS.flatMap((tier, index) =>
    tierRows(tabs[index * 2 + 1] ?? '', tier, find),
  );
}
