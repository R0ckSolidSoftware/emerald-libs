import { deepStrictEqual } from 'node:assert/strict';
import { hash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createItemCatalog } from './packages/core/src/catalog.ts';
import { GreenhouseDataSchema } from './packages/core/src/greenhouse/schema.ts';
import { openPrepared } from './packages/core/src/prepared.ts';
import type { PreparedSnapshot } from './packages/core/src/prepared.ts';
import { searchRecords } from './packages/core/src/search.ts';
import { groupBy } from './packages/core/src/shared/group-by.ts';
import { checkRecords } from './packages/core/src/validate.ts';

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
createItemCatalog({
  snapshot,
  meta,
  // The catalog trusts a module's records, so the build checks them here.
  greenhouse: GreenhouseDataSchema.parse(
    JSON.parse(
      readFileSync(
        new URL('./packages/core/data/greenhouse.json', import.meta.url),
        'utf8',
      ),
    ),
  ),
});

/** Where each line of a list starts, then where the last ends. */
function linesOf(name: 'items' | 'recipes'): number[] {
  const lines = [data.indexOf('\n', data.indexOf(`\n"${name}":`) + 1) + 1];
  for (const _record of snapshot[name]) {
    lines.push(data.indexOf('\n', lines.at(-1)) + 1);
  }
  return lines;
}

/**
 * Finds the snapshot's records in its bytes. The importer starts a line at each property,
 * item and recipe, and JSON text holds no other line breaks.
 */
function prepare(): PreparedSnapshot {
  const names = Object.keys(snapshot).filter(
    (name) => name !== 'schemaVersion',
  );
  const lines = names.map((name) => data.indexOf(`\n"${name}":`));
  return {
    sections: names.map((name, index) => [
      name,
      (lines[index] ?? 0) + `\n"${name}":`.length,
      // A comma ends every property but the last, which the snapshot's brace ends.
      (lines[index + 1] ?? data.lastIndexOf('}') + 1) - 1,
    ]),
    itemLines: linesOf('items'),
    recipeLines: linesOf('recipes'),
    recipesByOutput: [
      ...groupBy([...snapshot.recipes.entries()], ([, { output }]) => [output]),
    ].map(([output, recipes]) => [output, recipes.map(([line]) => line)]),
    searchRecords: searchRecords(snapshot.items),
  };
}

/**
 * The core's build ships this text as `dist/prepared.json`. It is kept to ASCII, which the
 * loader reads and parses in about half the time of text that needs two bytes a character.
 */
export const prepared = JSON.stringify(prepare()).replaceAll(
  /[\u0080-\uffff]/g,
  (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
);

// The loader trusts these positions, so prove them here on the bytes they are for.
const opened = openPrepared(data, JSON.parse(prepared));
const recipesOf = opened.recipesByOutput();
deepStrictEqual({ ...opened.snapshot }, snapshot);
for (const [position, item] of snapshot.items.entries()) {
  deepStrictEqual(opened.itemAt(position), item);
}
for (const [output, recipes] of groupBy(snapshot.recipes, (recipe) => [
  recipe.output,
])) {
  deepStrictEqual(recipesOf(output), recipes);
}

/** Both packages bundle the loader, so each build gives it the fingerprints of these files. */
export const snapshotDefines = {
  EMERALD_DATA: JSON.stringify({
    snapshot: hash('sha256', data),
    meta: hash('sha256', metadata),
    prepared: hash('sha256', prepared),
  }),
};
