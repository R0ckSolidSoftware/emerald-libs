import {
  MetaSchema,
  SnapshotSchema,
  createItemCatalog,
  itemDetails,
} from '@r0cksolid/emerald-core';
import type { CatalogData, Snapshot } from '@r0cksolid/emerald-core';
import { checked } from './checked.ts';
import { snapshotCounts } from './import.ts';
import { canonicalJson } from './manifest.ts';
import { LEADING_SYMBOL } from './stat-table.ts';

/**
 * Checks the data files' content against their schemas and against each other. The core
 * trusts its records, so this is what an import must pass before it writes them, and what
 * the committed files must still pass. In order: each file's schema; the rules
 * {@link createItemCatalog} enforces without glyph sizes, such as every stat glyph being in
 * the glyph table; the stat table's names, as {@link checkStatNames} checks them; then the
 * meta's counts against {@link snapshotCounts}.
 *
 * @param files - Each file's parsed content.
 * @returns The same content, now typed.
 * @throws Error naming the first check that fails; a misfit of a schema names the file's
 * records and the first thing that does not fit, and a catalog rule fails with the
 * catalog's own message.
 */
export function checkData(
  files: Readonly<Record<keyof CatalogData, unknown>>,
): CatalogData {
  const data: CatalogData = {
    snapshot: checked(SnapshotSchema, files.snapshot, 'Snapshot'),
    meta: checked(MetaSchema, files.meta, 'Meta'),
  };
  createItemCatalog(data);
  checkStatNames(data.snapshot);
  const [recorded, counted] = [
    data.meta.counts,
    snapshotCounts(data.snapshot),
  ].map(canonicalJson);
  if (recorded !== counted) {
    throw new Error(
      `The meta's counts ${recorded} disagree with the snapshot's ${counted}.`,
    );
  }
  return data;
}

/**
 * Checks that the stat table is keyed by bare names, as core reads them back: no key
 * keeps a lore symbol before its name, and every label {@link itemDetails} reads as a
 * stat from any item is a key. The importer strips a label's symbol by its own rule and
 * core by another (`styledStat`), so this is where a disagreement between them shows.
 *
 * @throws Error naming the first key or label that breaks either rule.
 */
function checkStatNames({ items, stats }: Snapshot): void {
  const symbolled = Object.keys(stats).find((name) =>
    LEADING_SYMBOL.test(name),
  );
  if (symbolled !== undefined) {
    throw new Error(`The stat ${symbolled} keeps its lore symbol in its name.`);
  }
  const missing = items
    .flatMap((item) => {
      const details = itemDetails(item, stats);
      return [
        ...details.stats,
        ...details.blocks.flatMap((block) =>
          block.kind === 'stats' ? block.stats : [],
        ),
      ];
    })
    .find(({ label }) => !Object.hasOwn(stats, label));
  if (missing) {
    throw new Error(
      `The lore reads a stat ${missing.label}, which the stat table lacks.`,
    );
  }
}
