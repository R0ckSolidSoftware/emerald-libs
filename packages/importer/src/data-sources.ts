import type { Meta } from '@r0cksolid/emerald-core'
import type { DataPackage } from './data-files.ts'
import type { IconManifest } from './icons/manifest.ts'
import { assetObjectUrl } from './sources/minecraft/unifont.ts'

/** A meta field that holds text, such as a checkout's revision. */
type TextField = {
  [Field in keyof Meta]: Meta[Field] extends string ? Field : never
}[keyof Meta]

/**
 * A git checkout source: where the command clones it from, and the meta fields that record
 * the revision it cloned and that revision's commit date. Its `meta` keys name the matching
 * fields of the import's `Checkout`, which `describeData` reads them from. The fields
 * are named `<source>Revision` and `<source>CommitDate`, because the Refresh items workflow
 * (`.github/workflows/refresh-items.yml`) finds the revisions by that suffix.
 */
type CheckoutSource = {
  readonly repository: string
  readonly meta: {
    readonly revision: TextField
    readonly commitDate: TextField
  }
}

/**
 * One upstream source of the snapshot or its pictures, and how its notice travels.
 *
 * @remarks
 * The CLI reads a checkout source's notice from its checkout. How it obtains any other
 * source's notice is acquisition, which differs per source, so it is not recorded here:
 * the CLI supplies one notice per such source ID.
 */
type DataSource = {
  /** The key the importer's notices and the export's checks use. */
  readonly id: string
  /** The source as an error message names it. */
  readonly name: string
  /** The file that holds its original notice, beside the data of each package in `packages`. */
  readonly noticeFile: string
  /** The packages whose data comes from it, each of which ships its notice. */
  readonly packages: readonly [DataPackage, ...ReadonlyArray<DataPackage>]
  /** The line above its notice in the asset `index.txt`. */
  readonly heading: string
  /** Its credit lines in the asset `index.txt`, from the manifest's recorded pins. */
  readonly credits: (manifest: IconManifest) => ReadonlyArray<string>
  /**
   * How the asset export checks the committed notice: `archive` requires it to equal the
   * notice in the acquired archive, `present` only that it is not blank.
   */
  readonly check: 'archive' | 'present'
} & (CheckoutSource | { readonly repository?: never; readonly meta?: never })

/**
 * The sources whose notice travels with the data, in the order the asset `index.txt` lists
 * both their credit lines and their notices. Adding one makes the CLI and the export handle
 * it. The CLI reads a checkout source's notice from its checkout; for any other source it
 * fails to compile until it supplies the notice.
 *
 * @remarks
 * Hypixel's collections and items resources have a pin and no notice, so they have no
 * entry.
 */
export const DATA_SOURCES = [
  {
    id: 'neu',
    name: 'NEU',
    noticeFile: 'LICENSE',
    // The icons of player heads are skins its item files name.
    packages: ['core', 'icons'],
    heading: 'NEU MIT notice',
    credits: ({ sources }) => [
      `NEU source: https://github.com/NotEnoughUpdates/NotEnoughUpdates-REPO/tree/${sources.neuRevision}`,
    ],
    // The importer reads it from its clone; the export acquires nothing to compare with.
    check: 'present',
    repository: 'https://github.com/NotEnoughUpdates/NotEnoughUpdates-REPO.git',
    meta: { revision: 'neuRevision', commitDate: 'neuCommitDate' },
  },
  {
    id: 'skyshards',
    name: 'SkyShards',
    noticeFile: 'LICENSE.skyshards',
    packages: ['core'],
    heading:
      'SkyShards MIT notice, for the shard fusion data and Attribute Menu text from https://github.com/Campionnn/SkyShards',
    // SkyShards supplies the shard records, not pictures, so only its notice travels.
    credits: () => [],
    check: 'present',
    repository: 'https://github.com/Campionnn/SkyShards.git',
    meta: { revision: 'skyshardsRevision', commitDate: 'skyshardsCommitDate' },
  },
  {
    id: 'skyshards-greenhouse',
    name: 'SkyShards-Greenhouse',
    noticeFile: 'LICENSE.skyshards-greenhouse',
    packages: ['core'],
    heading:
      'SkyShards-Greenhouse MIT notice, for the Greenhouse plant data from https://github.com/Campionnn/SkyShards-Greenhouse',
    // Like SkyShards, it supplies records, not pictures.
    credits: () => [],
    check: 'present',
    repository: 'https://github.com/Campionnn/SkyShards-Greenhouse.git',
    meta: {
      revision: 'greenhouseRevision',
      commitDate: 'greenhouseCommitDate',
    },
  },
  {
    id: 'minecraft',
    name: 'Minecraft',
    noticeFile: 'LICENSE.minecraft',
    packages: ['icons'],
    heading: 'Original Minecraft notice',
    credits: ({ sources: { minecraft } }) => [
      `Minecraft ${minecraft.version}: ${minecraft.jarUrl} (SHA-1 ${minecraft.jarSha1})`,
      'Minecraft EULA: https://www.minecraft.net/en-us/eula',
      'Minecraft Usage Guidelines: https://www.minecraft.net/en-us/usage-guidelines',
    ],
    check: 'archive',
  },
  {
    id: 'hypixel',
    name: 'Hypixel',
    noticeFile: 'LICENSE.hypixel',
    packages: ['icons'],
    heading: 'Original Hypixel licence and credit',
    credits: ({ sources: { hypixel } }) => [`Hypixel SkyBlock pack: ${hypixel.url} (SHA-1 ${hypixel.sha1})`],
    check: 'archive',
  },
  {
    id: 'unifont',
    name: 'Unifont',
    noticeFile: 'LICENSE.unifont',
    packages: ['icons'],
    heading: 'Original GNU Unifont licence',
    credits: ({ sources, unifont }) => [
      `GNU Unifont, as Minecraft ${sources.minecraft.version} ships it in asset index ${unifont.assetIndexId} (SHA-1 ${unifont.assetIndexSha1}): ${assetObjectUrl(unifont.sha1)} (SHA-1 ${unifont.sha1}). Glyph PNGs drawn from its bitmaps stay under its font licence below: the SIL Open Font License 1.1, or the GNU GPL version 2 or later with the font embedding exception.`,
    ],
    // Glyphs are drawn from bitmaps the manifest holds, so the zip is never acquired by the
    // export: its notice is the one the importer read from the verified zip.
    check: 'present',
  },
  {
    id: 'wiki',
    name: 'Hypixel SkyBlock Wiki',
    noticeFile: 'LICENSE.wiki',
    packages: ['core'],
    heading: 'Hypixel SkyBlock Wiki notice, for the records adapted from https://hypixelskyblock.minecraft.wiki',
    // Like SkyShards, it supplies records, not pictures.
    credits: () => [],
    // Written by the importer (`WIKI_NOTICE` in `sources/wiki/wiki.ts`), since the wiki serves none.
    check: 'present',
  },
] as const satisfies ReadonlyArray<DataSource>

/** One entry of {@link DATA_SOURCES}. */
type Entry = (typeof DATA_SOURCES)[number]

/** The ID of one data source in {@link DATA_SOURCES}. */
export type SourceId = Entry['id']

/** The name of one data source in {@link DATA_SOURCES}. */
export type SourceName = Entry['name']

/**
 * The sources whose notice the asset export compares with an acquired archive's; the
 * export's acquisition must return a notice for each.
 */
export type ArchiveSourceId = Extract<Entry, { check: 'archive' }>['id']

/** A source the command clones from a git repository and records the revision of. */
export type CheckoutEntry = Extract<Entry, { repository: string }>

/** The ID of one source the command clones; see {@link CheckoutEntry}. */
export type CheckoutSourceId = CheckoutEntry['id']

/** The checkout sources, in registry order. */
export const CHECKOUT_SOURCES = DATA_SOURCES.filter((entry): entry is CheckoutEntry => 'repository' in entry)

/**
 * What {@link byCheckout} names a checkout source's property by: its ID, or the meta field
 * that records its revision or commit date.
 */
type CheckoutKey = 'id' | keyof CheckoutSource['meta']

/** The name of one checkout source's property for one key. */
type KeyName<Source extends CheckoutEntry, Key extends CheckoutKey> = (Source['meta'] & Pick<Source, 'id'>)[Key]

/** The name of one checkout source's property for one key. */
const nameOf = <Source extends CheckoutEntry, Key extends CheckoutKey>(
  { meta, id }: Source,
  key: Key,
): KeyName<Source, Key> => ({ ...meta, id })[key]

/** One property per checkout source and key, named as {@link byCheckout} names it. */
export type ByCheckout<Key extends CheckoutKey, Value> = {
  readonly [Source in CheckoutEntry as KeyName<Source, Key>]: Value
}

/** Whether a record holds every property {@link byCheckout} names for these keys. */
const holdsEach = <Key extends CheckoutKey, Value>(
  record: Readonly<Record<string, Value>>,
  keys: ReadonlyArray<Key>,
): record is ByCheckout<Key, Value> =>
  CHECKOUT_SOURCES.every((source) => keys.every((key) => Object.hasOwn(record, nameOf(source, key))))

/**
 * Builds an object with one property per checkout source and key, so the meta's fields and
 * the records keyed by source follow the registry: a new checkout source adds its entry to
 * `DATA_SOURCES` and its fields to `MetaSchema` and the fixture metas, and no code names
 * them.
 *
 * @param keys - What to name each source's properties by, in the order they are added. The
 * meta is written in insertion order, so `['revision', 'commitDate']` keeps each source's
 * revision beside its commit date in `meta.json`; two separate calls would reorder
 * the committed file.
 * @param value - The value of one source's property for one key.
 * @returns The properties of every checkout source, in registry order.
 */
export function byCheckout<Key extends CheckoutKey, Value>(
  keys: ReadonlyArray<Key>,
  value: (source: CheckoutEntry, key: Key) => Value,
): ByCheckout<Key, Value> {
  const record = Object.fromEntries(
    CHECKOUT_SOURCES.flatMap((source) => keys.map((key) => [nameOf(source, key), value(source, key)])),
  )
  // Object.fromEntries types its keys only as strings, so this gives the names back their types.
  if (!holdsEach(record, keys)) {
    throw new Error('A checkout source is missing from a record keyed by source.')
  }
  return record
}

/** One original notice per data source, as text or the bytes read from its source. */
export type SourceNotices = Readonly<Record<SourceId, string | Uint8Array>>
