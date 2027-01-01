import { deepStrictEqual } from 'node:assert/strict'
import { hash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createItemCatalog } from './packages/core/src/catalog.ts'
import { openPrepared } from './packages/core/src/prepared.ts'
import type { PreparedSnapshot } from './packages/core/src/prepared.ts'
import { searchRecords } from './packages/core/src/search.ts'
import { groupBy } from './packages/core/src/shared/group-by.ts'
import { checkRecords } from './packages/core/src/validate.ts'

const read = (name: string) => readFileSync(new URL(`./packages/core/data/${name}`, import.meta.url))
const data = read('snapshot.json')
const metadata = read('snapshot.meta.json')
const greenhouse = read('greenhouse.json')
const levels = read('levels.json')
const loot = read('loot.json')
const shards = read('shards.json')
const npcs = read('npcs.json')
const pets = read('pets.json')
const records = checkRecords({
  snapshot: JSON.parse(data.toString()),
  meta: JSON.parse(metadata.toString()),
  greenhouse: JSON.parse(greenhouse.toString()),
  levels: JSON.parse(levels.toString()),
  loot: JSON.parse(loot.toString()),
  shards: JSON.parse(shards.toString()),
  npcs: JSON.parse(npcs.toString()),
  pets: JSON.parse(pets.toString()),
})
createItemCatalog(records)
const { snapshot } = records

/** Where each line of a list starts, then where the last ends. */
function linesOf(name: 'items' | 'recipes'): Array<number> {
  const lines = [data.indexOf('\n', data.indexOf(`\n"${name}":`) + 1) + 1]
  for (const _record of snapshot[name]) {
    lines.push(data.indexOf('\n', lines.at(-1)) + 1)
  }
  return lines
}

/**
 * Finds the snapshot's records in its bytes. The importer starts a line at each property,
 * item and recipe, and JSON text holds no other line breaks.
 */
function prepare(): PreparedSnapshot {
  const names = Object.keys(snapshot).filter((name) => name !== 'schemaVersion')
  const lines = names.map((name) => data.indexOf(`\n"${name}":`))
  return {
    sections: names.map((name, index) => [
      name,
      (lines[index] ?? 0) + `\n"${name}":`.length,
      // A comma ends every property but the last, which the snapshot's brace ends.
      (lines[index + 1] ?? data.lastIndexOf('}') + 1) - 1,
    ]),
    itemLines: linesOf('items'),
    recipeLines: linesOf('recipes'),
    recipesByOutput: [...groupBy([...snapshot.recipes.entries()], ([, { output }]) => [output])].map(
      ([output, recipes]) => [output, recipes.map(([line]) => line)],
    ),
    searchRecords: searchRecords(snapshot.items),
  }
}

const preparedSnapshot = prepare()

/**
 * The core's build ships this text as `dist/prepared.json`. It is kept to ASCII, which the
 * loader reads and parses in about half the time of text that needs two bytes a character.
 */
export const prepared = JSON.stringify(preparedSnapshot).replaceAll(
  /[\u0080-\uffff]/g,
  (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
)

// The loader trusts these positions, so prove them here on the bytes they are for.
deepStrictEqual(JSON.parse(prepared), preparedSnapshot)
const opened = openPrepared(data, preparedSnapshot)
const recipesOf = opened.recipesByOutput()
deepStrictEqual({ ...opened.snapshot }, snapshot)
for (const [position, item] of snapshot.items.entries()) {
  deepStrictEqual(opened.itemAt(position), item)
}
for (const [output, recipes] of groupBy(snapshot.recipes, (recipe) => [recipe.output])) {
  deepStrictEqual(recipesOf(output), recipes)
}

/** Both packages bundle the loader, so each build gives it the fingerprints of these files. */
export const snapshotDefines = {
  EMERALD_DATA: JSON.stringify({
    snapshot: hash('sha256', data),
    meta: hash('sha256', metadata),
    greenhouse: hash('sha256', greenhouse),
    levels: hash('sha256', levels),
    loot: hash('sha256', loot),
    shards: hash('sha256', shards),
    npcs: hash('sha256', npcs),
    pets: hash('sha256', pets),
    prepared: hash('sha256', prepared),
  }),
}
