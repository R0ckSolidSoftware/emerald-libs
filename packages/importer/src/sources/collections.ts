// Hypixel's collections resource: the items a player collects in bulk, by skill. It is the
// evidence for each item's Gathering way, except Combat's, whose items come from mobs.
import type { CoverageEntry, Meta } from '@r0cksolid/emerald-core'
import { SKILLS } from '@r0cksolid/emerald-core/items'
import type { Collection, Skill } from '@r0cksolid/emerald-core/items'
import { at, isJsonObject, parseJson } from '../shared/json.ts'
import type { Json } from '../shared/json.ts'
import { fetchBytes, sha1Of } from '../shared/download.ts'
import type { FetchBytes } from '../shared/download.ts'

/** Public and keyless; read on every import, since Hypixel serves only its current version. */
const COLLECTIONS_API = 'https://api.hypixel.net/v2/resources/skyblock/collections'

/**
 * Collection entries that stand for several items, not one: every gemstone, and both
 * mushroom colours. Each of those items has its own catalog id. NEU has an item file for
 * each aggregate too, which the import leaves out, since no player can hold one.
 */
export const COLLECTION_AGGREGATES: ReadonlySet<string> = new Set(['GEMSTONE_COLLECTION', 'MUSHROOM_COLLECTION'])

/** The resource's body, as bytes, so its SHA-1 is of the body as served. */
export const fetchCollections = (read: FetchBytes = fetchBytes) => read(COLLECTIONS_API)

const isSkill = (key: string): key is Skill => (SKILLS as ReadonlyArray<string>).includes(key)

/** The object of an object-valued field, or `undefined`. */
const objectAt = (value: Json | undefined, key: string) => {
  const found = at(value, key)
  return isJsonObject(found) ? found : undefined
}

/** The skipped entry for a collection item NEU has no item file for. */
const missing = (item: string, skill: Skill): CoverageEntry => ({
  kind: 'collection',
  file: 'collections',
  reason: `${skill[0]}${skill.slice(1).toLowerCase()} collection item ${item} has no item file.`,
})

const skillOrder = (collection: Collection) => SKILLS.indexOf(collection.skill)

/**
 * Reads the collections resource into one record per collection item.
 *
 * @remarks
 * Hypixel writes a damage value after a colon (`INK_SACK:4`) where NEU's id has a hyphen
 * (`INK_SACK-4`). The aggregate entries are left out, and an item NEU has no file for is
 * listed as skipped rather than dropped silently.
 *
 * @param body - The resource's body, as served.
 * @param hasItemFile - Whether an item id has an item file.
 * @returns The resource's version and SHA-1, the records by skill in `SKILLS` order and
 * then by item id, and the skipped entries.
 * @throws Error when the body is not a successful collections resource, or names a skill
 * the model does not know.
 */
export function readCollections(
  body: Uint8Array,
  hasItemFile: (id: string) => boolean,
): {
  pin: Meta['collections']
  collections: Array<Collection>
  skipped: Array<CoverageEntry>
} {
  let resource: Json
  try {
    resource = parseJson(body)
  } catch (error) {
    throw new Error('Hypixel served no readable collections resource.', {
      cause: error,
    })
  }
  const version = at(resource, 'version')
  const skills = objectAt(resource, 'collections')
  const sections = Object.entries(skills ?? {}).map(([key, section]) => ({
    key,
    items: objectAt(section, 'items'),
  }))
  if (
    at(resource, 'success') !== true ||
    typeof version !== 'string' ||
    sections.length === 0 ||
    sections.some(({ items }) => items === undefined)
  ) {
    throw new Error(
      'Hypixel served no usable collections resource: it must succeed and list each skill with its items.',
    )
  }

  const collections: Array<Collection> = []
  const skipped: Array<CoverageEntry> = []
  for (const { key, items } of sections) {
    if (!isSkill(key)) {
      throw new Error(`Hypixel's collections name the skill ${key}, which the model does not know.`)
    }
    for (const id of Object.keys(items ?? {})) {
      if (COLLECTION_AGGREGATES.has(id)) {
        continue
      }
      const item = id.replaceAll(':', '-')
      if (hasItemFile(item)) {
        collections.push({ item, skill: key })
      } else {
        skipped.push(missing(item, key))
      }
    }
  }
  collections.sort((a, b) => skillOrder(a) - skillOrder(b) || (a.item < b.item ? -1 : a.item > b.item ? 1 : 0))
  return { pin: { version, sha1: sha1Of(body) }, collections, skipped }
}

/**
 * Where an import's collection records come from: Hypixel's resource as served now, or,
 * for a recorded import, the records the committed snapshot holds and the pin its meta
 * records. Hypixel serves only its current version, so a recorded import reuses the
 * records it derived before rather than fetching what may have changed.
 */
export type CollectionsSource =
  | { readonly kind: 'served'; readonly body: Uint8Array }
  | {
      readonly kind: 'recorded'
      readonly pin: Meta['collections']
      readonly collections: ReadonlyArray<Collection>
    }

/**
 * The collection records of an import, with the pin they come from.
 *
 * @param source - The served resource, or the recorded records.
 * @param hasItemFile - Whether an item id has an item file.
 * @returns The records whose item has a file, and a skipped entry for each other one.
 * @throws As {@link readCollections} does, for a served resource.
 */
export function collectionsOf(
  source: CollectionsSource,
  hasItemFile: (id: string) => boolean,
): ReturnType<typeof readCollections> {
  if (source.kind === 'served') {
    return readCollections(source.body, hasItemFile)
  }
  return {
    pin: source.pin,
    collections: source.collections.filter(({ item }) => hasItemFile(item)),
    skipped: source.collections.filter(({ item }) => !hasItemFile(item)).map(({ item, skill }) => missing(item, skill)),
  }
}
