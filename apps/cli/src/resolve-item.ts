import type {
  ItemCatalog,
  ItemSummary,
  RelatedItem,
} from '@r0cksolid/emerald-core';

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

/** The ` · ` the namer puts before a pet's rarity, so a name as printed can be typed back. */
const PRINTED_SEPARATOR = /\s+·\s+/g;

/**
 * A name in the form rule 2 compares: lower case, without apostrophes, every run of
 * whitespace, `_` and `-` made one space. It folds as the core's search normalises names,
 * so `divans drill` names Divan's Drill; the core keeps its normaliser private, and this
 * fold is too small to widen its API for.
 */
const folded = (text: string) =>
  text
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[\s_-]+/g, ' ')
    .trim();

/**
 * Finds the item a command's argument names, by the first of these rules that matches
 * anything:
 *
 * 1. an id, written exactly (`CARROT`);
 * 2. a shown name, in the catalog's level style, ignoring case, apostrophes, and how words
 *    are separated (`sharpness vii`, `divans drill`). Several items of that name fail;
 * 3. an id, ignoring case (`hyperion`);
 * 4. the one family member the catalog's search targets, which takes the start of a
 *    family's name and a variant word (`sharp 7`, `bat leg`). Several targets fail.
 *
 * A ` · ` in the argument reads as a space, so a pet named as text prints it (`Bat ·
 * Common`) names that pet. A misspelling or a bare prefix (`termin`) never resolves, since
 * a plan for the wrong item looks just like one for the right item.
 *
 * @param catalog - The catalog to search.
 * @param query - The argument, its words joined with spaces.
 * @returns The item's summary.
 * @throws Error listing, each by name and id, up to {@link SHOWN} items a shared name names
 * or the search targets, else up to {@link SHOWN} of the search's best matches as
 * suggestions.
 */
export function resolveItem(
  catalog: Pick<ItemCatalog, 'search' | 'summaryOf'>,
  query: string,
): RelatedItem {
  const exact = catalog.summaryOf(query.trim());
  if (exact) return exact;

  const words = query
    .replace(PRINTED_SEPARATOR, ' ')
    .trim()
    .replace(/\s+/g, ' ');
  const { rows } = catalog.search(words, Number.MAX_SAFE_INTEGER, 0);
  const matches = rows.flatMap((row): readonly ItemSummary[] =>
    row.kind === 'item' ? [row.item] : row.members,
  );
  const name = folded(words);
  const id = words.toLowerCase();
  // Rules 2 to 4, in order.
  const rules = [
    matches.filter(({ displayName }) => folded(displayName) === name),
    matches.filter((item) => item.id.toLowerCase() === id),
    rows.flatMap((row) =>
      row.kind === 'family' && row.target !== undefined
        ? row.members.filter((member) => member.id === row.target)
        : [],
    ),
  ];
  const items = rules.find((rule) => rule.length > 0) ?? [];
  if (items.length > 1)
    throw new Error(
      `"${query}" names ${items.length} items:${candidates(items)}`,
    );
  const item = items[0] && catalog.summaryOf(items[0].id);
  if (item) return item;

  const missing = `no item is named "${query}".`;
  if (matches.length === 0) throw new Error(missing);
  throw new Error(
    `${missing} Did you mean:${candidates(matches.slice(0, SHOWN))}`,
  );
}
