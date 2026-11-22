import { readFile } from 'node:fs/promises';
import { expect, it } from 'vitest';
import { ICON_MANIFEST_FILE } from './manifest.ts';
import { checkImportRecords } from './write-import.ts';

const dataDirectory = new URL('../../core/data/', import.meta.url);

/** Parses one committed data file. */
async function readData(file: string): Promise<unknown> {
  return JSON.parse(await readFile(new URL(file, dataDirectory), 'utf8'));
}

it('keeps the committed snapshot, meta and icon manifest in agreement', async () => {
  const [snapshot, meta, iconManifest] = await Promise.all(
    ['snapshot.json', 'snapshot.meta.json', ICON_MANIFEST_FILE].map(readData),
  );
  expect(() =>
    checkImportRecords({ snapshot, meta, iconManifest }),
  ).not.toThrow();
});
