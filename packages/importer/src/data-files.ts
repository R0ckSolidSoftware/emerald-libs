import type { CatalogData } from '@r0cksolid/emerald-core'

/** The file in `packages/core/data/` that holds each property of the catalog's data. */
export const DATA_FILES = {
  snapshot: 'snapshot.json',
  meta: 'snapshot.meta.json',
  greenhouse: 'greenhouse.json',
  levels: 'levels.json',
  loot: 'loot.json',
  shards: 'shards.json',
  npcs: 'npcs.json',
  pets: 'pets.json',
  recipes: 'recipes.json',
  mobs: 'mobs.json',
} as const satisfies Record<keyof CatalogData, string>

/** A file's content with one record per line, so a data refresh is a reviewable diff at close to minified size. */
const linedText = (content: object) =>
  `{${Object.entries(content)
    .map(([name, value]) => {
      const text = Array.isArray(value)
        ? `[\n${value.map((record) => JSON.stringify(record)).join(',\n')}]`
        : JSON.stringify(value)
      return `${JSON.stringify(name)}:${text}`
    })
    .join(',\n')}}\n`

/**
 * Writes the data files' text. The importer builds every record with a fixed key order, so
 * importing the same input gives the same text.
 *
 * @returns Each file's content by its name.
 */
export const dataTexts = (data: CatalogData): Record<(typeof DATA_FILES)[keyof CatalogData], string> => ({
  [DATA_FILES.snapshot]: linedText(data.snapshot),
  [DATA_FILES.greenhouse]: linedText(data.greenhouse),
  [DATA_FILES.levels]: linedText(data.levels),
  [DATA_FILES.loot]: linedText(data.loot),
  [DATA_FILES.shards]: linedText(data.shards),
  [DATA_FILES.npcs]: linedText(data.npcs),
  [DATA_FILES.pets]: linedText(data.pets),
  [DATA_FILES.recipes]: linedText(data.recipes),
  [DATA_FILES.mobs]: linedText(data.mobs),
  [DATA_FILES.meta]: `${JSON.stringify(data.meta, null, 2)}\n`,
})
