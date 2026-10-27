import type { SearchPage, SearchRow } from '@grind/core';
import * as style from './style.ts';

/** One printed line of search rows, and the item id it offers when it offers one. */
export type SearchLine = { readonly text: string; readonly entry?: string };

/**
 * Words search rows as lines: an item row as its id, shown name and category on one
 * line; a family row as a heading with the family's name and category, then one
 * indented line per member with its id, shown name and rarity, the member the query
 * named marked with `>`. Every line but a family heading offers an item id. `grind
 * search` and the interactive search screen both print these lines.
 *
 * @param rows - Rows the core's search answered.
 */
export function searchLines(rows: readonly SearchRow[]): SearchLine[] {
  return rows.flatMap((row): SearchLine[] => {
    if (row.kind === 'item') {
      const { id, displayName, category } = row.item;
      return [
        {
          text: `${style.title(id)}  ${displayName}  ${style.dim(category)}`,
          entry: id,
        },
      ];
    }
    const [first] = row.members;
    return [
      {
        text: `${style.heading(first?.family.base ?? row.key)}  ${style.dim(`${first?.category ?? ''} family`)}`,
      },
      ...row.members.map(({ id, displayName, rarity }) => ({
        text: `${id === row.target ? '>' : ' '} ${style.title(id)}  ${displayName}  ${style.dim(rarity)}`,
        entry: id,
      })),
    ];
  });
}

/**
 * Prints a search page as text, one {@link searchLines} line each. When more rows
 * follow, a last line gives the `--offset` that shows them. Every id printed can be
 * passed straight to `grind ways`.
 *
 * @param page - A page the core's search answered.
 */
export function formatSearch({ rows, nextOffset }: SearchPage): string {
  const lines = searchLines(rows).map(({ text }) => text);
  if (nextOffset !== null)
    lines.push(style.dim(`more: --offset ${nextOffset}`));
  return lines.join('\n');
}
