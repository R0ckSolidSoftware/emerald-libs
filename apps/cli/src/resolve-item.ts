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

/**
 * Finds the item a command's argument names, by the first of these rules that applies:
 *
 * 1. an id, ignoring case (`hyperion`);
 * 2. the shown name, in the catalog's level style and ignoring case, of exactly one item
 *    (`sharpness vii`);
 * 3. the one family member the catalog's search targets, which takes the start of a
 *    family's name and a variant word (`sharp 7`, `bat leg`).
 *
 * A misspelling or a bare prefix (`termin`) never resolves, since a plan for the wrong item
 * looks just like one for the right item.
 *
 * @param catalog - The catalog to search.
 * @param query - The argument, its words joined with spaces.
 * @returns The item's summary.
 * @throws Error listing, each by name and id, up to five items a shared name names or the
 * search targets, else up to five of the search's best matches as suggestions.
 */
export function resolveItem(
  catalog: Pick<ItemCatalog, 'search' | 'summaryOf'>,
  query: string,
): RelatedItem {
  const wanted = query.trim().replace(/\s+/g, ' ').toLowerCase();
  const { rows } = catalog.search(query, Number.MAX_SAFE_INTEGER, 0);
  const matches = rows.flatMap((row): readonly ItemSummary[] =>
    row.kind === 'item' ? [row.item] : row.members,
  );
  const named = matches.filter(
    ({ displayName }) => displayName.toLowerCase() === wanted,
  );
  const targets = rows.flatMap((row) =>
    row.kind === 'family' && row.target !== undefined
      ? row.members.filter(({ id }) => id === row.target)
      : [],
  );
  const byId = matches.filter(({ id }) => id.toLowerCase() === wanted);
  const found = [byId, named, targets].find((items) => items.length === 1)?.[0];
  const item = found && catalog.summaryOf(found.id);
  if (item) return item;

  const several = named.length > 1 ? named : targets;
  if (several.length > 1)
    throw new Error(
      `"${query}" names ${several.length} items:${candidates(several)}`,
    );
  const missing = `no item is named "${query}".`;
  if (matches.length === 0) throw new Error(missing);
  throw new Error(
    `${missing} Did you mean:${candidates(matches.slice(0, SHOWN))}`,
  );
}
