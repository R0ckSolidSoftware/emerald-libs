import { hash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createItemCatalog } from './catalog.ts'
import type { CatalogData, CatalogOptions, ItemCatalog } from './catalog.ts'
import { DATA_SCHEMAS } from './data-schemas.ts'

// The SHA-256 of each shipped file, which a build that bundles this entry records once it has
// checked the file. The sources have none.
declare const EMERALD_HASHES: Readonly<Record<keyof CatalogData, string>> | undefined

/** A file's bytes, and what they parse to. */
type DataFile<Content> = { readonly bytes: Buffer; readonly parse: () => Content }

/**
 * Whether a file holds what this package ships under its name, which gives its content the
 * type. A build compares its bytes with the ones it checked. The sources check it against its
 * schema, which a build leaves out with the rest of that branch.
 */
const isShipped = <Name extends keyof CatalogData>(
  name: Name,
  file: DataFile<unknown>,
): file is DataFile<CatalogData[Name]> =>
  typeof EMERALD_HASHES === 'object'
    ? hash('sha256', file.bytes) === EMERALD_HASHES[name]
    : DATA_SCHEMAS[name].safeParse(file.parse()).success

/**
 * Reads a data file this package ships. It is found through the package's name rather than
 * this file's location, so a bundle that inlines this entry finds it too, as long as the
 * package is installed beside it.
 *
 * @throws The file system's error when the file cannot be read, and Error naming a file that is
 * not the shipped one.
 */
function readShipped<Name extends keyof CatalogData>(name: Name): CatalogData[Name] {
  const bytes = readFileSync(new URL(`data/${name}.json`, import.meta.resolve('@r0cksolid/emerald-core/package.json')))
  const parse = () => {
    const content: unknown = JSON.parse(bytes.toString())
    return content
  }
  const file: DataFile<unknown> = { bytes, parse }
  if (!isShipped(name, file)) {
    throw new Error(`The data file ${name}.json of @r0cksolid/emerald-core is not the one this version ships.`)
  }
  return file.parse()
}

/**
 * Opens the data this package ships.
 *
 * @remarks
 * Nothing is read here. Each data file is read, checked and parsed when its group of lookups is
 * first used, so that use throws what goes wrong: the file system's error when the file cannot
 * be read, or an Error naming a file that is not the one this version ships.
 *
 * @param options - How to write levels; see `CatalogOptions`.
 */
export function loadItemCatalog(options: CatalogOptions = {}): ItemCatalog {
  return createItemCatalog(
    {
      get meta() {
        return readShipped('meta')
      },
      get items() {
        return readShipped('items')
      },
      get lore() {
        return readShipped('lore')
      },
      get greenhouse() {
        return readShipped('greenhouse')
      },
      get levels() {
        return readShipped('levels')
      },
      get loot() {
        return readShipped('loot')
      },
      get shards() {
        return readShipped('shards')
      },
      get npcs() {
        return readShipped('npcs')
      },
      get pets() {
        return readShipped('pets')
      },
      get recipes() {
        return readShipped('recipes')
      },
      get mobs() {
        return readShipped('mobs')
      },
    },
    options,
  )
}
