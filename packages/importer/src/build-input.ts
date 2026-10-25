import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Value } from 'typebox/value';
import { MetaSchema, SnapshotSchema } from '@grind/core';
import { checkManifestPins, validateManifest } from './manifest.ts';
import { checkDisplayIcons } from './display-icons.ts';

/** Validates a pinned asset build against every snapshot item and its recorded source pins. */
export async function readIconBuildInput(directory: string) {
  const readJson = async (name: string): Promise<unknown> =>
    JSON.parse(await readFile(join(directory, name), 'utf8'));
  const snapshot = await readJson('snapshot.json');
  const meta = await readJson('snapshot.meta.json');
  if (!Value.Check(SnapshotSchema, snapshot) || !Value.Check(MetaSchema, meta))
    throw new Error('Invalid committed snapshot or metadata.');
  const manifest = validateManifest(
    await readJson('icon-manifest.json'),
    snapshot.items.map(({ id }) => id),
  );
  checkManifestPins(manifest, meta);
  checkDisplayIcons(snapshot, manifest);
  return { snapshot, meta, manifest };
}
