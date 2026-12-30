// What the ways overlay holds for a checklist row, read from the catalog: every way to get its
// item, a shard's fusion options, and what uses it. The view draws these rows, and the
// reducer moves over them and opens what they name.
import { givesItem, itemWays } from '@r0cksolid/emerald-core';
import type { ItemCatalog } from '@r0cksolid/emerald-core';
import { fusionOptionLines, NO_WAY, waySections } from '../format-ways.ts';
import type {
  Among,
  Line,
  Target,
  WayNamer,
  WayStyles,
} from '../format-ways.ts';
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

/** A slayer boss's id at a tier, as NEU writes it, such as `VOIDGLOOM_SERAPH_4_BOSS`. */
export const bossId = (name: string, tier: number) =>
  `${name.toUpperCase().replaceAll(' ', '_')}_${tier}_BOSS`;

/**
 * The only one `among` these that goes by a name, else the only mob with a drop table of
 * that name, on that table, such as `Exalted Sphinx`. A slayer boss, whose tiers each have a
 * page, is its highest tier: that one drops the most, and no way says which tier it means.
 */
function whoIs(
  catalog: ItemCatalog,
  name: string,
  among: Among,
): Target | undefined {
  const slayer = catalog.slayers.find((each) => each.name === name);
  if (slayer) {
    return { id: bossId(name, slayer.tiers.length) };
  }
  // The search reads names that differ only in case alike, so no cut-off is sure to keep
  // every exact match.
  const [only, ...others] = catalog
    .search(name, Infinity, 0, { categories: among })
    .rows.flatMap((row) =>
      row.kind === 'item' && row.item.displayName === name ? [row.item.id] : [],
    );
  if (only !== undefined) {
    return others.length === 0 ? { id: only } : undefined;
  }
  const [variant, ...rest] = catalog.mobVariants.filter(
    ({ displayName }) => displayName === name,
  );
  return variant && rest.every(({ itemId }) => itemId === variant.itemId)
    ? { id: variant.itemId, table: variant.id }
    : undefined;
}

/**
 * Whether what a row names has a page or quest worth opening: not a mob without drops, nor a
 * drop table that is an item with no way, such as Lapis Corpse.
 */
function leads(catalog: ItemCatalog, { id, table }: Target): boolean {
  if (catalog.summaryOf(id) === undefined) {
    return false;
  }
  switch (destinationOf(catalog, id)) {
    case 'mob':
      return catalog.dropsOf(id).length > 0;
    case 'noWay':
      return table === undefined;
    default:
      return true;
  }
}

/**
 * The overlay's sections, in the order its cursor moves through their rows. A row leads
 * nowhere when it names nothing, such as a collection, or only the item the overlay is of,
 * or something whose page would say only that nothing is known.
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
  const ways = itemWays(catalog, row.item);
  const listed = waySections(ways, styles, names, {
    special: catalog.shardOf(row.item)?.shard.recipe,
    whoIs: (name, among) => whoIs(catalog, name, among),
  });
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
    ...(row.kind === 'material' && !ways.some(givesItem)
      ? [{ rows: [{ text: NO_WAY, targets: [] }] }]
      : []),
    ...listed.map(({ heading, lines }) => ({ heading, rows: lines })),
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
      (target, index) =>
        target.id !== row.item &&
        leads(catalog, target) &&
        // A fusion can take two of one shard.
        targets.findIndex((each) => each.id === target.id) === index,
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
