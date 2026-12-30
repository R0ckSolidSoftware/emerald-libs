import { hash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createItemCatalog } from './packages/core/src/catalog.ts';
import { checkRecords } from './packages/core/src/validate.ts';

// Both packages bundle the loader. Give each the fingerprints of the exact files
// that passed its model's schema and catalog integrity checks.
const data = readFileSync(
  new URL('./packages/core/data/snapshot.json', import.meta.url),
);
const metadata = readFileSync(
  new URL('./packages/core/data/snapshot.meta.json', import.meta.url),
);
const { snapshot, meta } = checkRecords(
  JSON.parse(data.toString()),
  JSON.parse(metadata.toString()),
);
createItemCatalog(snapshot, meta);

export const snapshotDefines = {
  'import.meta.emerald': JSON.stringify({
    snapshot: hash('sha256', data),
    meta: hash('sha256', metadata),
  }),
};
