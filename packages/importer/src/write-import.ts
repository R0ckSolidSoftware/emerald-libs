import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import type { CatalogData } from '@r0cksolid/emerald-core';
import { checkData } from './check-data.ts';
import { dataTexts } from './data-files.ts';
import type { ImportResult } from './import.ts';
import {
  ICON_MANIFEST_FILE,
  canonicalJson,
  checkManifestPins,
  validateManifest,
} from './manifest.ts';
import type { IconManifest } from './manifest.ts';
import { checkDisplayIcons } from './display-icons.ts';
import { DATA_SOURCES } from './data-sources.ts';
import type { SourceNotices } from './data-sources.ts';

/**
 * Checks an import's records as {@link checkData} does, then its icon manifest: on its own,
 * the snapshot's display icons against it, and its pins against the meta. Glyph sizes and
 * generated images are the loader's to check, since they need the files.
 *
 * @returns The checked data and the validated manifest.
 * @throws Error naming the first check that fails, a malformed manifest only that it is
 * invalid.
 */
export function checkImportRecords(
  records: Parameters<typeof checkData>[0] & { iconManifest: unknown },
): { data: CatalogData; manifest: IconManifest } {
  const data = checkData(records);
  const manifest = validateManifest(
    records.iconManifest,
    data.snapshot.items.map(({ id }) => id),
  );
  checkDisplayIcons(data.snapshot, manifest);
  checkManifestPins(manifest, data.meta);
  return { data, manifest };
}

/** A notice's text; a notice read as bytes must be valid UTF-8. */
const noticeText = (notice: string | Uint8Array) =>
  typeof notice === 'string'
    ? notice
    : new TextDecoder('utf-8', { fatal: true }).decode(notice);

/** An array as canonical JSON, one entry per line. */
const arrayText = (entries: unknown[]) =>
  '[\n' + entries.map((entry) => canonicalJson(entry)).join(',\n') + '\n]';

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
  const { data, manifest } = checkImportRecords(result);
  const noticeFiles = DATA_SOURCES.map(({ id, name, noticeFile }) => {
    if (!noticeText(notices[id]).trim()) {
      throw new Error(`Missing ${name} notice.`);
    }
    return [noticeFile, notices[id]] as const;
  });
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
    ...Object.entries(dataTexts(data)),
    ...noticeFiles,
    [ICON_MANIFEST_FILE, manifestJson],
  ];
  await mkdir(directory, { recursive: true });
  const staging = await mkdtemp(join(resolve(directory), '.items-import-'));
  if (!resolve(staging).startsWith(resolve(directory) + sep)) {
    throw new Error('Unsafe import staging cleanup path.');
  }
  try {
    for (const [name, content] of files) {
      await writeFile(join(staging, name), content);
    }
    for (const [name] of files) {
      await rename(join(staging, name), join(directory, name));
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}
