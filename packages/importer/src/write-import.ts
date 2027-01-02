import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve, sep } from 'node:path'
import { checkData } from './check-data.ts'
import { ICONS_FILE, dataTexts, iconsText } from './data-files.ts'
import type { DataDirectories, DataPackage, ImportData } from './data-files.ts'
import type { ImportResult } from './import.ts'
import { ICON_MANIFEST_FILE, canonicalJson, checkManifestPins, validateManifest } from './icons/manifest.ts'
import type { IconManifest } from './icons/manifest.ts'
import { checkDisplayIcons } from './icons/display-icons.ts'
import { DATA_SOURCES } from './data-sources.ts'
import type { SourceNotices } from './data-sources.ts'

/**
 * Checks an import's records as {@link checkData} does, then its icon manifest: on its own,
 * the icons against it, and its pins against the meta. Glyph sizes and generated images are
 * the icon loader's to check, since they need the files.
 *
 * @returns The validated manifest.
 * @throws Error naming the first check that fails, a malformed manifest only that it is
 * invalid.
 */
export function checkImportRecords({
  iconManifest,
  ...data
}: ImportData & { readonly iconManifest: unknown }): IconManifest {
  checkData(data)
  const manifest = validateManifest(
    iconManifest,
    data.items.items.map(({ id }) => id),
  )
  checkDisplayIcons(data.icons, manifest)
  checkManifestPins(manifest, data.meta)
  return manifest
}

/** A notice's text; a notice read as bytes must be valid UTF-8. */
const noticeText = (notice: string | Uint8Array) =>
  typeof notice === 'string' ? notice : new TextDecoder('utf-8', { fatal: true }).decode(notice)

/** An array as canonical JSON, one entry per line. */
const arrayText = (entries: Array<unknown>) => '[\n' + entries.map((entry) => canonicalJson(entry)).join(',\n') + '\n]'

/** A file an import writes, and the package whose data directory it goes to. */
type DataFile = { readonly to: DataPackage; readonly name: string; readonly content: string | Uint8Array }

/**
 * Validates and stages the import before changing published files. The manifest is
 * renamed last, so malformed input and failed staging preserve its previous version.
 * A later filesystem failure does not roll back already-renamed data/notice files.
 *
 * @param directories - Where each package's data goes.
 * @param notices - Each data source's original notice, already read from its verified
 * archive or checkout; each is written to the source's notice file, beside the data of every
 * package that source supplies.
 */
export async function writeImport(
  directories: DataDirectories,
  result: ImportResult,
  notices: SourceNotices,
): Promise<void> {
  const manifest = checkImportRecords(result)
  const noticeFiles = DATA_SOURCES.flatMap(({ id, name, noticeFile, packages }) => {
    if (!noticeText(notices[id]).trim()) {
      throw new Error(`Missing ${name} notice.`)
    }
    return packages.map((to): DataFile => ({ to, name: noticeFile, content: notices[id] }))
  })
  const manifestJson =
    '{\n' +
    Object.entries(manifest)
      .map(
        ([key, value]) => JSON.stringify(key) + ':' + (Array.isArray(value) ? arrayText(value) : canonicalJson(value)),
      )
      .join(',\n') +
    '\n}\n'
  const files: ReadonlyArray<DataFile> = [
    ...Object.entries(dataTexts(result)).map(([name, content]): DataFile => ({ to: 'core', name, content })),
    { to: 'icons', name: ICONS_FILE, content: iconsText(result.icons) },
    ...noticeFiles,
    { to: 'icons', name: ICON_MANIFEST_FILE, content: manifestJson },
  ]
  const stagings: Array<string> = []
  const stagingIn = async (directory: string) => {
    await mkdir(directory, { recursive: true })
    const staging = await mkdtemp(join(resolve(directory), '.items-import-'))
    if (!resolve(staging).startsWith(resolve(directory) + sep)) {
      throw new Error('Unsafe import staging cleanup path.')
    }
    stagings.push(staging)
    return staging
  }
  try {
    const staging: DataDirectories = {
      core: await stagingIn(directories.core),
      icons: await stagingIn(directories.icons),
    }
    for (const { to, name, content } of files) {
      await writeFile(join(staging[to], name), content)
    }
    for (const { to, name } of files) {
      await rename(join(staging[to], name), join(directories[to], name))
    }
  } finally {
    for (const staging of stagings) {
      await rm(staging, { recursive: true, force: true })
    }
  }
}
