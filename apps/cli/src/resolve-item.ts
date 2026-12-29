import { isStarred } from '@r0cksolid/emerald-core';
import type {
  ItemCatalog,
  ItemSummary,
  RelatedItem,
  SearchRow,
} from '@r0cksolid/emerald-core';
import { rarityName } from './namer.ts';

/** The most items a failed lookup lists. */
const SHOWN = 5;

/**
 * The lines a failed lookup lists, each after a line break: an item's name and id, then
 * `+N more` past {@link SHOWN}.
 */
const candidates = (items: readonly ItemSummary[]) =>
  [
    ...items
      .slice(0, SHOWN)
      .map(({ id, displayName }) => `${displayName}  ${id}`),
    ...(items.length > SHOWN ? [`+${items.length - SHOWN} more`] : []),
  ]
    .map((line) => `\n  ${line}`)
    .join('');

/** The ` · ` the namer puts before a pet's rarity, which rules 3 to 5 read as a space. */
const PRINTED_SEPARATOR = /\s+·\s+/g;

/**
 * A name in the form rules 2 and 3 compare: lower case, without apostrophes, every run of
 * whitespace, `_` and `-` made one space. It folds as the core's search normalises names,
 * so `divans drill` names Divan's Drill; the core keeps its normaliser private, and this
 * fold is too small to widen its API for.
 */
const folded = (text: string) =>
  text
    .toLowerCase()
    .replaceAll(/['’]/g, '')
    .replaceAll(/[\s_-]+/g, ' ')
    .trim();

/** The items a search row holds: its item, or a family's members. */
const itemsIn = (row: SearchRow): readonly ItemSummary[] =>
  row.kind === 'item' ? [row.item] : row.members;

/**
 * The pets a `<name> · <rarity>` argument names, as the namer prints a pet whose name
 * another item shares: those whose shown name folds to `<name>` and whose rarity, as
 * {@link rarityName} writes it, is `<rarity>`, ignoring case. Only pets, since only a pet
 * prints its rarity, and a mob of its name, such as the Uncommon `BAT_MONSTER`, may share
 * it. Any other argument names none.
 */
function labelled(
  catalog: Pick<ItemCatalog, 'search'>,
  query: string,
): ItemSummary[] {
  const [name = '', rarity, ...rest] = query.split('·').map(folded);
  if (rarity === undefined || rest.length > 0 || name === '') {
    return [];
  }
  return catalog
    .search(name, Number.MAX_SAFE_INTEGER, 0)
    .rows.flatMap(itemsIn)
    .filter(
      (item) =>
        item.category === 'pet' &&
        folded(item.displayName) === name &&
        folded(rarityName(item.rarity)) === rarity,
    );
}

/**
 * The item a `<name>  <ID>` argument names, as the namer prints an item whose name another
 * item shares: its last word is an id, written exactly, and the words before it fold to that
 * item's shown name. Any other argument names none.
 */
function withId(
  catalog: Pick<ItemCatalog, 'summaryOf'>,
  query: string,
): RelatedItem | undefined {
  const words = query.trim().split(/\s+/);
  const id = words.pop();
  const item = id === undefined ? undefined : catalog.summaryOf(id);
  return item && folded(item.displayName) === folded(words.join(' '))
    ? item
    : undefined;
}

/**
 * Finds the item a command's argument names, by the first of these rules that matches
 * anything:
 *
 * 1. an id, written exactly, alone (`CARROT`) or after its item's shown name, as the namer
 *    prints an item whose name another item shares (`Adaptive Belt  ADAPTIVE_BELT`);
 * 2. a pet's shown name, then ` · ` and its rarity, as the namer prints a pet whose name
 *    another item shares (`Golem · Epic`), each part ignoring case as rule 3 does. Several
 *    pets of that name and rarity fail;
 * 3. a shown name, in the catalog's level style, ignoring case, apostrophes, and how words
 *    are separated (`sharpness vii`, `divans drill`). A starred item gives way to the
 *    unstarred one it is made from (`terminator`). Several other items of that name fail;
 * 4. an id, ignoring case (`hyperion`);
 * 5. the one family member the catalog's search targets, which takes the start of a
 *    family's name and a variant word (`sharp 7`, `bat leg`). Several targets fail.
 *
 * For rules 3 to 5, a ` · ` in the argument reads as a space, so `bat · leg` still names
 * the Legendary Bat. A misspelling or a bare prefix (`termin`) never resolves, since a plan
 * for the wrong item looks just like one for the right item.
 *
 * @param catalog - The catalog to search.
 * @param query - The argument, its words joined with spaces.
 * @returns The item's summary.
 * @throws Error listing, each by name and id, up to {@link SHOWN} items a label or a shared
 * name names or the search targets, else up to {@link SHOWN} of the search's best matches
 * as suggestions.
 */
export function resolveItem(
  catalog: Pick<ItemCatalog, 'search' | 'summaryOf'>,
  query: string,
): RelatedItem {
  const exact = catalog.summaryOf(query.trim()) ?? withId(catalog, query);
  if (exact) {
    return exact;
  }
  const label = labelled(catalog, query);

  const words = query
    .replaceAll(PRINTED_SEPARATOR, ' ')
    .trim()
    .replaceAll(/\s+/g, ' ');
  const { rows } = catalog.search(words, Number.MAX_SAFE_INTEGER, 0);
  const matches = rows.flatMap(itemsIn);
  const name = folded(words);
  const id = words.toLowerCase();
  const named = matches.filter(
    ({ displayName }) => folded(displayName) === name,
  );
  const unstarred = named.filter((item) => !isStarred(item.id));
  // Rules 2 to 5, in order.
  const rules = [
    label,
    unstarred.length > 0 ? unstarred : named,
    matches.filter((item) => item.id.toLowerCase() === id),
    rows.flatMap((row) =>
      row.kind === 'family' && row.target !== undefined
        ? row.members.filter((member) => member.id === row.target)
        : [],
    ),
  ];
  const items = rules.find((rule) => rule.length > 0) ?? [];
  if (items.length > 1) {
    throw new Error(
      `"${query}" names ${items.length} items:${candidates(items)}`,
    );
  }
  const item = items[0] && catalog.summaryOf(items[0].id);
  if (item) {
    return item;
  }

  const missing = `no item is named "${query}".`;
  if (matches.length === 0) {
    throw new Error(missing);
  }
  throw new Error(
    `${missing} Did you mean:${candidates(matches.slice(0, SHOWN))}`,
  );
}
