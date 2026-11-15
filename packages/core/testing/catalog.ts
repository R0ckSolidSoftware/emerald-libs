import {
  SCHEMA_VERSION,
  createItemCatalog,
  type CatalogOptions,
  type DigitTable,
  type Item,
  type ItemCatalog,
  type Meta,
  type Snapshot,
} from '../src/index.ts';

/** Provenance for catalogs built in tests. Nothing checks it against their records. */
const META: Meta = {
  schemaVersion: SCHEMA_VERSION,
  neuRevision: 'f1x7ure0000000000000000000000000000000001',
  neuCommitDate: '2026-01-02T03:04:05Z',
  skyshardsRevision: '5ky5hard50000000000000000000000000000001',
  skyshardsCommitDate: '2026-01-01T12:00:00Z',
  greenhouseRevision: '9reen0000000000000000000000000000000000001',
  greenhouseCommitDate: '2026-01-01T13:00:00Z',
  importedAt: '2026-01-03T00:00:00Z',
  hypixel: {
    deployId: 'b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b',
    packFormat: 97,
    url: 'https://resourcepacks.hypixel.net/SkyBlock/b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b/97.zip',
    sha1: 'f'.repeat(40),
  },
  collections: { version: '0.27.2.17', sha1: 'f'.repeat(40) },
  minecraft: {
    version: '26.3',
    jarUrl: `https://piston-data.mojang.com/v1/objects/${'f'.repeat(40)}/client.jar`,
    jarSha1: 'f'.repeat(40),
  },
  unifont: {
    assetIndexId: '34',
    assetIndexSha1: 'f'.repeat(40),
    sha1: 'f'.repeat(40),
  },
  counts: {
    items: 0,
    dropSources: 0,
    shards: 0,
    collections: 0,
    mutations: 0,
    recipes: { craft: 0, forge: 0, kat: 0, npc: 0, trade: 0 },
    incompleteRecipes: 0,
    icons: { generated: 0, head: 0, none: 0 },
  },
  skipped: [],
};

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
    META,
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
