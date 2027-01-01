import { join } from 'node:path'
import type { CatalogData } from '@r0cksolid/emerald-core'
import type { IconsData } from '@r0cksolid/emerald-icons'

/** The published packages that hold data, by where the importer writes it, from the repository root. */
const DATA_DIRECTORIES = { core: 'packages/core/data', icons: 'packages/icons/data' } as const

/** A published package that holds data the importer writes. */
export type DataPackage = keyof typeof DATA_DIRECTORIES

/** Each data package's directory. */
export type DataDirectories = Readonly<Record<DataPackage, string>>

/** The directories the importer writes in a checkout. */
export const dataDirectoriesIn = (repository: string): DataDirectories => ({
  core: join(repository, DATA_DIRECTORIES.core),
  icons: join(repository, DATA_DIRECTORIES.icons),
})

/** Every record an import writes: the core's data, and the icons package's under `icons`. */
export type ImportData = CatalogData & { readonly icons: IconsData }

/** The icons package's data file. */
export const ICONS_FILE = 'icons.json'

/** The core's data file that holds each property of the catalog's data. */
export const DATA_FILES = {
  meta: 'meta.json',
  items: 'items.json',
  lore: 'lore.json',
  greenhouse: 'greenhouse.json',
  levels: 'levels.json',
  loot: 'loot.json',
  shards: 'shards.json',
  npcs: 'npcs.json',
  pets: 'pets.json',
  recipes: 'recipes.json',
  mobs: 'mobs.json',
} as const satisfies Record<keyof CatalogData, string>

/** An object's JSON with one property per line. */
const linedObject = (content: object) =>
  `{\n${Object.entries(content)
    .map(([name, value]) => `${JSON.stringify(name)}:${JSON.stringify(value)}`)
    .join(',\n')}}`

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
 * Writes the core's data files' text. The importer builds every record with a fixed key order, so
 * importing the same input gives the same text.
 *
 * @returns Each file's content by its name.
 */
export const dataTexts = (data: CatalogData): Record<(typeof DATA_FILES)[keyof CatalogData], string> => ({
  [DATA_FILES.items]: linedText(data.items),
  [DATA_FILES.lore]: linedText(data.lore),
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

/** Writes the text of {@link ICONS_FILE}, with one icon per line, as {@link dataTexts} writes the core's files. */
export const iconsText = ({ schemaVersion, icons, glyphs, digits }: IconsData): string =>
  `{"schemaVersion":${schemaVersion},\n"icons":${linedObject(icons)},\n"glyphs":${JSON.stringify(glyphs)},\n"digits":${JSON.stringify(digits)}}\n`
