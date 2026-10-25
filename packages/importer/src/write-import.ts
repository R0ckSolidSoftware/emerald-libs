import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { Value } from 'typebox/value';
import { MetaSchema, SnapshotSchema } from '@grind/core';
import type { ImportResult } from './import.ts';
import {
  canonicalJson,
  checkManifestPins,
  validateManifest,
} from './manifest.ts';
import { checkDisplayIcons } from './display-icons.ts';

/**
 * Original notices already read from the verified source archives and the NEU and
 * SkyShards checkouts, by the file each is written to beside the snapshot.
 */
type Notices = Readonly<
  Record<
    | 'LICENSE'
    | 'LICENSE.hypixel'
    | 'LICENSE.minecraft'
    | 'LICENSE.unifont'
    | 'LICENSE.skyshards',
    string | Uint8Array
  >
>;

/**
 * Validates and stages the import before changing published files. The manifest is
 * renamed last, so malformed input and failed staging preserve its previous version.
 * A later filesystem failure does not roll back already-renamed snapshot/notice files.
 */
export async function writeImport(
  directory: string,
  result: ImportResult,
  notices: Notices,
): Promise<void> {
  if (
    !Value.Check(SnapshotSchema, result.snapshot) ||
    !Value.Check(MetaSchema, result.meta)
  )
    throw new Error('Invalid item import.');
  const manifest = validateManifest(
    result.iconManifest,
    result.snapshot.items.map(({ id }) => id),
  );
  checkDisplayIcons(result.snapshot, manifest);
  checkManifestPins(manifest, result.meta);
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
  if (Object.values(notices).some((notice) => !text(notice).trim()))
    throw new Error('Missing source notice.');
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
    ...Object.entries(notices),
    ['icon-manifest.json', manifestJson],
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
