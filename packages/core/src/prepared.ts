// Reading the shipped snapshot without parsing it whole. The package build derives
// `prepared.json` from the exact snapshot bytes it checked, and the loader uses it only
// for those bytes.
import type { CatalogRecords } from './catalog.ts'
import type { Item, StoredRecipe } from './model.ts'
import { once, onceEach } from './shared/once.ts'
import type { SearchRecord } from './search.ts'
import { SCHEMA_VERSION } from './shared/schema-version.ts'
import type { Snapshot } from './snapshot.ts'

/** What the build derives from `snapshot.json`: where its records are, and what search reads. */
export type PreparedSnapshot = {
  /** The bytes each property's value takes, from its start up to its end. */
  readonly sections: ReadonlyArray<readonly [name: string, start: number, end: number]>
  /** Where each item's line starts, then where the last ends. */
  readonly itemLines: ReadonlyArray<number>
  /** Where each recipe's line starts, then where the last ends. */
  readonly recipeLines: ReadonlyArray<number>
  /** Each output, then its recipes by their place in that list. */
  readonly recipesByOutput: ReadonlyArray<readonly [string, ReadonlyArray<number>]>
  /** Each item's search record. */
  readonly searchRecords: ReadonlyArray<SearchRecord>
}

/**
 * Reads single records of one list, each parsed on its first read and kept.
 *
 * @param data - The snapshot's bytes.
 * @param lines - Where each record's line starts, then where the last ends.
 */
function recordsAt<Value>(data: Buffer, lines: ReadonlyArray<number>) {
  return onceEach((line: number): Value => {
    // The line goes on to the list's punctuation after the record.
    const text = data.toString('utf8', lines[line], lines[line + 1])
    // The build checked every record of these bytes.
    return JSON.parse(text.slice(0, text.lastIndexOf('}') + 1)) as Value
  })
}

/**
 * Opens a prepared snapshot. Each property is parsed when it is first read, and an item or
 * recipe that is looked up is parsed alone.
 *
 * @param data - The bytes of the `snapshot.json` it was prepared from, unchanged.
 * @param prepared - What the build derived from them.
 */
export function openPrepared(
  data: Buffer,
  { sections, itemLines, recipeLines, recipesByOutput, searchRecords }: PreparedSnapshot,
): CatalogRecords {
  const snapshot = { schemaVersion: SCHEMA_VERSION }
  for (const [name, start, end] of sections) {
    Object.defineProperty(snapshot, name, {
      enumerable: true,
      get: once(() => {
        const value: unknown = JSON.parse(data.toString('utf8', start, end))
        return value
      }),
    })
  }
  return {
    // The build checks that these properties equal the parsed snapshot's.
    snapshot: snapshot as Snapshot,
    itemAt: recordsAt<Item>(data, itemLines),
    recipesByOutput: () => {
      const recipeAt = recordsAt<StoredRecipe>(data, recipeLines)
      const lines = new Map(recipesByOutput)
      return (id) => lines.get(id)?.map(recipeAt)
    },
    searchRecords: () => searchRecords,
  }
}
