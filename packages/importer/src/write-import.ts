import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { Value } from 'typebox/value';
import {
  MetaSchema,
  SnapshotSchema,
  createItemCatalog,
} from '@r0cksolid/emerald-core';
import { snapshotCounts, type ImportResult } from './import.ts';
import { misfit } from './checked.ts';
import {
  ICON_MANIFEST_FILE,
  canonicalJson,
  checkManifestPins,
  validateManifest,
  type IconManifest,
} from './manifest.ts';
import { checkDisplayIcons } from './display-icons.ts';
import { DATA_SOURCES, type SourceNotices } from './data-sources.ts';

/**
 * Checks a snapshot, its meta and its icon manifest against their schemas and against
 * each other: what an import must pass before it writes them, and what the committed
 * files must still pass. In order: the snapshot's and the meta's schemas; the rules
 * {@link createItemCatalog} enforces without glyph sizes, such as every stat glyph being
 * in the glyph table;
 * the meta's counts against {@link snapshotCounts}; then the manifest, the snapshot's
 * display icons against it, and its pins against the meta. Glyph sizes and generated
 * images are the loader's to check, since they need the files.
 *
 * @returns The validated manifest.
 * @throws Error naming the first check that fails; a schema misfit names its path, and a
 * catalog rule fails with the catalog's own message.
 */
export function checkImportRecords({
  snapshot,
  meta,
  iconManifest,
}: {
  snapshot: unknown;
  meta: unknown;
  iconManifest: unknown;
}): IconManifest {
  if (!Value.Check(SnapshotSchema, snapshot))
    throw new Error(misfit(SnapshotSchema, snapshot, 'Snapshot'));
  if (!Value.Check(MetaSchema, meta))
    throw new Error(misfit(MetaSchema, meta, 'Meta'));
  createItemCatalog(snapshot, meta);
  const [recorded, counted] = [meta.counts, snapshotCounts(snapshot)].map(
    canonicalJson,
  );
  if (recorded !== counted)
    throw new Error(
      `The meta's counts ${recorded} disagree with the snapshot's ${counted}.`,
    );
  const manifest = validateManifest(
    iconManifest,
    snapshot.items.map(({ id }) => id),
  );
  checkDisplayIcons(snapshot, manifest);
  checkManifestPins(manifest, meta);
  return manifest;
}

/**
 * Validates and stages the import before changing published files. The manifest is
 * renamed last, so malformed input and failed staging preserve its previous version.
 * A later filesystem failure does not roll back already-renamed snapshot/notice files.
 *
 * @param notices - Each data source's original notice, already read from its verified
 * archive or checkout; each is written to the source's notice file.
 */
export async function writeImport(
  directory: string,
  result: ImportResult,
  notices: SourceNotices,
): Promise<void> {
  const manifest = checkImportRecords(result);
  if (
    canonicalJson(JSON.parse(result.snapshotJson)) !==
      canonicalJson(result.snapshot) ||
    canonicalJson(JSON.parse(result.metaJson)) !== canonicalJson(result.meta)
  )
    throw new Error('Import text and records disagree.');
  const text = (notice: string | Uint8Array) =>
    typeof notice === 'string'
      ? notice
      : new TextDecoder('utf-8', { fatal: true }).decode(notice);
  const noticeFiles = DATA_SOURCES.map(({ id, name, noticeFile }) => {
    if (!text(notices[id]).trim()) throw new Error(`Missing ${name} notice.`);
    return [noticeFile, notices[id]] as const;
  });
  const arrayText = (entries: unknown[]) =>
    '[\n' + entries.map((entry) => canonicalJson(entry)).join(',\n') + '\n]';
  const manifestJson =
    '{\n' +
    Object.entries(manifest)
      .map(
        ([key, value]) =>
          JSON.stringify(key) +
          ':' +
          (Array.isArray(value) ? arrayText(value) : canonicalJson(value)),
      )
      .join(',\n') +
    '\n}\n';
  const files: readonly (readonly [string, string | Uint8Array])[] = [
    ['snapshot.json', result.snapshotJson],
    ['snapshot.meta.json', result.metaJson],
    ...noticeFiles,
    [ICON_MANIFEST_FILE, manifestJson],
  ];
  await mkdir(directory, { recursive: true });
  const staging = await mkdtemp(join(resolve(directory), '.items-import-'));
  if (!resolve(staging).startsWith(resolve(directory) + sep))
    throw new Error('Unsafe import staging cleanup path.');
  try {
    for (const [name, content] of files)
      await writeFile(join(staging, name), content);
    for (const [name] of files)
      await rename(join(staging, name), join(directory, name));
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
