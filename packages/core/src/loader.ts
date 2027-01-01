import { hash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { lstat, readdir, readFile, realpath } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkStatGlyphs, createItemCatalog, indexCatalog, recordsOf } from './catalog.ts'
import type { CatalogData, CatalogOptions, CatalogRecords, GlyphSize, ItemCatalog } from './catalog.ts'
import { generatedGlyphFile, generatedIconFile, MODEL_SIZES } from './icon-path.ts'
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

/** The eight bytes every PNG starts with. */
const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex')

/**
 * Reads a glyph PNG's size from its header: the width and height of its `IHDR` chunk,
 * which every PNG holds first, at bytes 16 to 23.
 *
 * @param directory - The trusted directory holding the PNG, already checked.
 * @param file - The PNG's file name.
 * @returns Its width and height in pixels.
 * @throws Error naming the file when it is not a PNG.
 */
async function glyphSize(directory: string, file: string): Promise<GlyphSize> {
  const bytes = await readFile(join(directory, file))
  const width = bytes.length >= 24 ? bytes.readUInt32BE(16) : 0
  const height = bytes.length >= 24 ? bytes.readUInt32BE(20) : 0
  if (
    !bytes.subarray(0, 8).equals(PNG_SIGNATURE) ||
    bytes.toString('latin1', 12, 16) !== 'IHDR' ||
    width === 0 ||
    height === 0
  ) {
    throw new Error(`Generated glyph ${file} is not a PNG.`)
  }
  return { width, height }
}

/**
 * Reads a directory's data files, `snapshot.json`, `snapshot.meta.json` and each module's,
 * such as `greenhouse.json`, and indexes them once.
 *
 * @remarks
 * The package build validates every file. A change to any of them runs the same schema checks
 * here, as does loading from the sources. Stat glyphs are checked against the glyph table
 * before any image is read and before indexing. With a generated-image directory, every
 * unique generated PNG reference, icons, glyphs and digits alike, is checked too, and each
 * glyph's and digit's size is read from its PNG's header, so a page can lay it out before
 * the image loads. Without one, no image is read, the catalog's glyph table is empty and
 * it has no digits, so item answers carry no glyphs; generated icon references are
 * returned unchecked.
 *
 * @param directory - The directory holding the data files.
 * @param generatedDirectory - The trusted directory containing their finished PNGs, or
 * `null` to load without images. It is never optional, so a missing setting cannot skip
 * the image checks unnoticed.
 * @param options - How to write levels; see `CatalogOptions`. Glyph sizes come from the
 * generated images.
 * @returns Lookups that build the search index on first use for prevalidated data.
 * @throws The file system's error when a file cannot be read. Error naming the
 * file when it cannot be parsed, its `schemaVersion` is not `SCHEMA_VERSION`, or its
 * records are malformed. Any error `createItemCatalog` throws. With a generated-image
 * directory, also Error when the directory or a PNG the snapshot names is missing, not a
 * directory or regular file, or reached through a symlink or junction, with the reason
 * as its cause, and Error naming a glyph file that is not a PNG.
 */
export async function loadItemCatalog(
  directory: string,
  generatedDirectory: string | null,
  options: Pick<CatalogOptions, 'levels'> = {},
): Promise<ItemCatalog> {
  const { data, records } = await readData(directory)
  const { snapshot } = data
  const index = (all: CatalogOptions) =>
    records ? indexCatalog(records, data, all, once) : createItemCatalog(data, all)
  checkStatGlyphs(snapshot)
  if (generatedDirectory === null) {
    return index(options)
  }

  // Digits are glyphs too, in a table of their own.
  const glyphIds = new Set([...Object.values(snapshot.glyphs), ...Object.values(snapshot.digits)])
  const files = new Set([
    ...snapshot.items.flatMap(({ icon }) =>
      icon.kind === 'generated' ? MODEL_SIZES.map((size) => generatedIconFile(icon, size)) : [],
    ),
    ...[...glyphIds].map(generatedGlyphFile),
  ])
  try {
    const root = await lstat(generatedDirectory)
    if (!root.isDirectory() || root.isSymbolicLink()) {
      throw new Error('Generated image directory is redirected or not a directory.')
    }
    const physicalRoot = await realpath(generatedDirectory)
    if (physicalRoot !== resolve(generatedDirectory)) {
      throw new Error('Generated image directory has a redirected ancestor.')
    }
    // Every validated name is a direct child of this physical directory. Directory
    // entries distinguish regular files from links without following them. Fall
    // back to individual path checks for an unreadable listing or an absent
    // exact name, preserving filesystem errors and their order.
    const entries = await readdir(physicalRoot, { withFileTypes: true }).catch(() => [])
    const regular = new Set(entries.filter((entry) => entry.isFile()).map((entry) => entry.name))
    for (const file of files) {
      if (regular.has(file)) {
        continue
      }
      const path = join(generatedDirectory, file)
      const stat = await lstat(path)
      if (!stat.isFile() || stat.isSymbolicLink() || (await realpath(path)) !== join(physicalRoot, file)) {
        throw new Error(`Invalid generated image ${file}.`)
      }
    }
  } catch (error) {
    throw new Error('A required generated image is missing or redirected.', { cause: error })
  }

  const glyphSizes = new Map(
    await Promise.all(
      [...glyphIds].map(async (assetId): Promise<[string, GlyphSize]> => [
        assetId,
        await glyphSize(generatedDirectory, generatedGlyphFile(assetId)),
      ]),
    ),
  )

  return index({ ...options, glyphSizes })
}
