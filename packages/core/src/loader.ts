import { hash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createItemCatalog, indexCatalog, recordsOf } from './catalog.ts'
import type { CatalogData, CatalogOptions, CatalogRecords, ItemCatalog } from './catalog.ts'
import { once } from './shared/once.ts'
import { openPrepared } from './prepared.ts'
import type { PreparedSnapshot } from './prepared.ts'
import { parseVersioned } from './snapshot-file.ts'
import type { Versioned } from './snapshot-file.ts'

/**
 * Finds the committed snapshot's directory, `data/` in the `@r0cksolid/emerald-core`
 * package, for a caller that loads it with {@link loadItemCatalog}. An app reaches it only
 * through this entry, never by path. It is found through the package's name rather than
 * this file's location, so it stays right from the sources, from the built package, and
 * from a bundle that inlines this entry but installs the package beside it. It resolves
 * only when called, so a bundle that loads a snapshot of its own runs without the package
 * installed.
 *
 * @returns The directory's absolute path.
 * @throws Error when `@r0cksolid/emerald-core` is not installed where the caller runs.
 */
export function committedDataDirectory(): string {
  return fileURLToPath(new URL('data/', import.meta.resolve('@r0cksolid/emerald-core/package.json')))
}

/** What each file the build recorded holds, as the build checked it. */
type Shipped = CatalogData & { readonly prepared: PreparedSnapshot }

// Replaced by both package builds. The sources always run the full checks.
declare const EMERALD_DATA: Readonly<Record<keyof Shipped, string>>

/** A file's bytes, and its content, which is parsed on first use. */
type DataFile<Content> = { readonly bytes: Buffer; readonly parse: () => Content }

const dataFile = (directory: string, name: string): DataFile<Versioned> => {
  const bytes = readFileSync(join(directory, name))
  return { bytes, parse: once(() => parseVersioned(bytes.toString(), name)) }
}

/**
 * Whether these are the bytes of the file the build recorded, wherever they were read from.
 * The same bytes parse to the same content, so it has the type the build's checks gave it.
 */
const isShipped = <Name extends keyof Shipped>(name: Name, file: DataFile<unknown>): file is DataFile<Shipped[Name]> =>
  typeof EMERALD_DATA === 'object' && hash('sha256', file.bytes) === EMERALD_DATA[name]

/**
 * Reads what the build derived from the shipped snapshot, or `undefined` when that file is
 * missing or changed, since the snapshot can still be parsed whole.
 */
function readPrepared(): PreparedSnapshot | undefined {
  try {
    const bytes = readFileSync(
      new URL('dist/prepared.json', import.meta.resolve('@r0cksolid/emerald-core/package.json')),
    )
    // The build writes it as ASCII.
    const parse = () => {
      const content: unknown = JSON.parse(bytes.toString('latin1'))
      return content
    }
    const file: DataFile<unknown> = { bytes, parse }
    return isShipped('prepared', file) ? file.parse() : undefined
  } catch {
    return undefined
  }
}

/**
 * The content of a data directory, checked here unless every file is the shipped one. The
 * files are read synchronously, which takes the thread for less time than handling the
 * chunks of an asynchronous read does. A module's shipped file is parsed when its group of
 * lookups is first used.
 */
async function readData(directory: string): Promise<{ data: CatalogData; records?: CatalogRecords }> {
  const snapshot = dataFile(directory, 'snapshot.json')
  const shipped = isShipped('snapshot', snapshot)
  if (!shipped) {
    // Parsed before the other files are read, so a broken snapshot is reported first.
    snapshot.parse()
  }
  const meta = dataFile(directory, 'snapshot.meta.json')
  const greenhouse = dataFile(directory, 'greenhouse.json')
  const levels = dataFile(directory, 'levels.json')
  const loot = dataFile(directory, 'loot.json')
  const shards = dataFile(directory, 'shards.json')
  const npcs = dataFile(directory, 'npcs.json')
  const pets = dataFile(directory, 'pets.json')
  const recipes = dataFile(directory, 'recipes.json')
  const mobs = dataFile(directory, 'mobs.json')
  if (
    shipped &&
    isShipped('meta', meta) &&
    isShipped('greenhouse', greenhouse) &&
    isShipped('levels', levels) &&
    isShipped('loot', loot) &&
    isShipped('shards', shards) &&
    isShipped('npcs', npcs) &&
    isShipped('pets', pets) &&
    isShipped('recipes', recipes) &&
    isShipped('mobs', mobs)
  ) {
    // The build checked these exact files, and ran createItemCatalog on them.
    const prepared = readPrepared()
    const records = prepared ? openPrepared(snapshot.bytes, prepared) : recordsOf(snapshot.parse())
    return {
      data: {
        snapshot: records.snapshot,
        meta: meta.parse(),
        get greenhouse() {
          return greenhouse.parse()
        },
        get levels() {
          return levels.parse()
        },
        get loot() {
          return loot.parse()
        },
        get shards() {
          return shards.parse()
        },
        get npcs() {
          return npcs.parse()
        },
        get pets() {
          return pets.parse()
        },
        get recipes() {
          return recipes.parse()
        },
        get mobs() {
          return mobs.parse()
        },
      },
      records,
    }
  }
  const { checkRecords } = await import('./validate.ts')
  return {
    data: checkRecords({
      snapshot: snapshot.parse(),
      meta: meta.parse(),
      greenhouse: greenhouse.parse(),
      levels: levels.parse(),
      loot: loot.parse(),
      shards: shards.parse(),
      npcs: npcs.parse(),
      pets: pets.parse(),
      recipes: recipes.parse(),
      mobs: mobs.parse(),
    }),
  }
}

/**
 * Reads a directory's data files, `snapshot.json`, `snapshot.meta.json` and each module's,
 * such as `greenhouse.json`, and indexes them once.
 *
 * @remarks
 * The package build validates every file. A change to any of them runs the same schema checks
 * here, as does loading from the sources.
 *
 * @param directory - The directory holding the data files.
 * @param options - How to write levels; see `CatalogOptions`.
 * @returns Lookups that build the search index on first use for prevalidated data.
 * @throws The file system's error when a file cannot be read. Error naming the
 * file when it cannot be parsed, its `schemaVersion` is not `SCHEMA_VERSION`, or its
 * records are malformed. Any error `createItemCatalog` throws.
 */
export async function loadItemCatalog(directory: string, options: CatalogOptions = {}): Promise<ItemCatalog> {
  const { data, records } = await readData(directory)
  return records ? indexCatalog(records, data, options, once) : createItemCatalog(data, options)
}
