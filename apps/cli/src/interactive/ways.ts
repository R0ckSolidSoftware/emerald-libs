// What the ways overlay holds for a checklist row, read from the catalog: every way to get its
// item, a shard's fusion options, and what uses it. The view draws these rows, and the
// reducer moves over them and opens what they name.
import { itemWays } from '@r0cksolid/emerald-core';
import type { ItemCatalog } from '@r0cksolid/emerald-core';
import { fusionOptionLines, NO_WAY, waySections } from '../format-ways.ts';
import type { Line, Target, WayNamer, WayStyles } from '../format-ways.ts';
import { namerOf } from '../namer.ts';
import { destinationOf } from './pages.ts';
import type { Row } from './quest.ts';

/** How many of the items a row's item is used in the overlay names. */
const USES_SHOWN = 6;

/** Rows of the overlay under one heading; only the row saying no way is known has none. */
export type WaysSection = {
  readonly heading?: string;
  /** Each with the things it names that have a screen of their own, once each. */
  readonly rows: readonly Line[];
};

/**
 * The overlay's sections, in the order its cursor moves through their rows. A row leads
 * nowhere when it names nothing, such as a collection, or only the item the overlay is of,
 * or when its drop table is neither a mob's nor an item with a way, such as Lapis Corpse,
 * whose page would say only that.
 *
 * @param row - The checklist row whose ways these are.
 * @param styles - How notes and tags are styled.
 * @param names - How items and an NPC offer's seller are named.
 */
export function waysSectionsOf(
  catalog: ItemCatalog,
  row: Row,
  styles: WayStyles,
  names: WayNamer,
): readonly WaysSection[] {
  const ways = waySections(
    itemWays(catalog, row.item),
    styles,
    names,
    catalog.shardOf(row.item)?.shard.recipe,
  );
  const options =
    row.kind === 'material'
      ? row.fusionOptions
      : row.kind === 'step'
        ? row.step.fusionOptions
        : undefined;
  const uses = [
    ...new Set(catalog.usesOf(row.item).map((recipe) => recipe.output)),
  ];
  const shown = uses.slice(0, USES_SHOWN);
  const more =
    uses.length > shown.length
      ? styles.dim(` +${uses.length - shown.length} more`)
      : '';
  const sections: WaysSection[] = [
    // Only a material can lack a way: a currency is earned, and a step is planned by one.
    ...(ways.length === 0 && row.kind === 'material'
      ? [{ rows: [{ text: NO_WAY, targets: [] }] }]
      : ways.map(({ heading, lines }) => ({ heading, rows: lines }))),
    ...(options
      ? [
          {
            heading: 'Fusion options',
            rows: fusionOptionLines(options, names.named),
          },
        ]
      : []),
    ...(shown.length > 0
      ? [
          {
            heading: 'Also used in',
            rows: [
              {
                text: shown.map(names.named).join(styles.dim(', ')) + more,
                targets: shown.map((id) => ({ id })),
              },
            ],
          },
        ]
      : []),
  ];
  const opens = (targets: readonly Target[]) =>
    targets.filter(
      ({ id, table }, index) =>
        id !== row.item &&
        catalog.summaryOf(id) !== undefined &&
        (table === undefined || destinationOf(catalog, id) !== 'noWay') &&
        targets.findIndex((each) => each.id === id) === index,
    );
  return sections.map((section) => ({
    ...section,
    rows: section.rows.map(({ text, targets }) => ({
      text,
      targets: opens(targets),
    })),
  }));
}

const plain = (text: string) => text;

/** What each of the overlay's rows leads to, in the cursor's order. */
export const rowTargets = (
  catalog: ItemCatalog,
  row: Row,
): readonly (readonly Target[])[] =>
  waysSectionsOf(
    catalog,
    row,
    { dim: plain, tag: plain },
    namerOf(catalog, { name: plain, aside: plain }),
  ).flatMap(({ rows }) => rows.map(({ targets }) => targets));
