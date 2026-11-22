import { readFileSync } from 'node:fs';
import { Value } from 'typebox/value';
import {
  MetaSchema,
  SCHEMA_VERSION,
  createItemCatalog,
  type CatalogOptions,
  type DigitTable,
  type Item,
  type ItemCatalog,
  type Meta,
  type Snapshot,
} from '../src/index.ts';

/**
 * Provenance for catalogs built in tests: the snapshot fixture's meta, so a schema change
 * edits that one file. It is checked strictly, as the loader checks a meta, so a stale
 * fixture fails rather than being converted. Nothing checks it against the records a test
 * names.
 */
function readFixtureMeta(): Meta {
  const meta: unknown = JSON.parse(
    readFileSync(
      new URL('snapshot/snapshot.meta.json', import.meta.url),
      'utf8',
    ),
  );
  Value.Assert(MetaSchema, meta);
  return meta;
}
const FIXTURE_META = readFixtureMeta();

/** The made-up asset every digit of a test catalog names. */
export const TEST_DIGIT_ASSET = 'b'.repeat(64);

/** The digit table of catalogs built in tests. */
const DIGIT_TABLE: DigitTable = {
  '0': TEST_DIGIT_ASSET,
  '1': TEST_DIGIT_ASSET,
  '2': TEST_DIGIT_ASSET,
  '3': TEST_DIGIT_ASSET,
  '4': TEST_DIGIT_ASSET,
  '5': TEST_DIGIT_ASSET,
  '6': TEST_DIGIT_ASSET,
  '7': TEST_DIGIT_ASSET,
  '8': TEST_DIGIT_ASSET,
  '9': TEST_DIGIT_ASSET,
};

/**
 * Builds a catalog in memory from the records a test names; every other list is empty.
 *
 * @param records - The snapshot records to index.
 * @param options - What to build the catalog with, as `createItemCatalog` takes it.
 */
export function testCatalog(
  records: Partial<Omit<Snapshot, 'schemaVersion'>> = {},
  options?: CatalogOptions,
): ItemCatalog {
  return createItemCatalog(
    {
      schemaVersion: SCHEMA_VERSION,
      items: [],
      recipes: [],
      dropSources: [],
      shards: [],
      collections: [],
      mutations: [],
      plants: [],
      glyphs: {},
      digits: DIGIT_TABLE,
      stats: {},
      ...records,
    },
    FIXTURE_META,
    options,
  );
}

/** An item with one line of lore, no wiki links and no icon. */
export const testItem = (
  id: string,
  displayName: string,
  rarity: Item['rarity'] = 'RARE',
): Item => ({
  id,
  displayName,
  rarity,
  lore: ['A line of lore.'],
  wikiLinks: [],
  icon: { kind: 'none' },
});
