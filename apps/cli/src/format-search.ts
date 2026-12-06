import type { SearchPage } from '@r0cksolid/emerald-core';
import { rarityName } from './namer.ts';
import * as style from './style.ts';

/**
 * Prints a search page as text: an item row as its shown name, then its id, dimmed, then
 * its category unless it is a plain `item`; a family row as a heading with the family's
 * name and category, then one indented line per member with its shown name, id and
 * rarity as players write it, the member the query named marked with `>`. When more rows follow, a last line
 * gives the `--offset` that shows them. Every id printed can be passed straight to
 * `emerald ways`.
 *
 * @param page - A page the core's search answered.
 */
export function formatSearch({ rows, nextOffset }: SearchPage): string {
  const lines = rows.flatMap((row): string[] => {
    if (row.kind === 'item') {
      const { id, displayName, category } = row.item;
      const kind = category === 'item' ? '' : `  ${style.dim(category)}`;
      return [`${style.title(displayName)}  ${style.dim(id)}${kind}`];
    }
    const [first] = row.members;
    return [
      `${style.heading(first?.family.base ?? row.key)}  ${style.dim(`${first?.category ?? ''} family`)}`,
      ...row.members.map(
        ({ id, displayName, rarity }) =>
          `${id === row.target ? '>' : ' '} ${style.title(displayName)}  ${style.dim(id)}  ${style.dim(rarityName(rarity))}`,
      ),
    ];
  });
  if (nextOffset !== null) {
    lines.push(style.dim(`more: --offset ${nextOffset}`));
  }
  return lines.join('\n');
}
