import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { CatalogData } from '@r0cksolid/emerald-core';

/** Every data file in a directory, for a test that builds a catalog over changed records. */
export async function readData(directory: string): Promise<CatalogData> {
  const read = async (name: string) =>
    JSON.parse(await readFile(join(directory, name), 'utf8'));
  return {
    snapshot: await read('snapshot.json'),
    meta: await read('snapshot.meta.json'),
    greenhouse: await read('greenhouse.json'),
  };
}
