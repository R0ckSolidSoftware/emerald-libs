import { hash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createIcons } from './icons.ts'
import type { Icons } from './icons.ts'
import { checkedImageSizes } from './images.ts'
import { IconsDataSchema } from './schema.ts'
import type { IconsData } from './schema.ts'

/** What each shipped data file holds. */
type Shipped = { readonly 'icons.json': IconsData }

// The SHA-256 of each shipped file, which the package build records once it has checked the
// file. The sources have none.
declare const ICONS_HASHES: Readonly<Record<keyof Shipped, string>> | undefined

/** A file's bytes, and what they parse to. */
type DataFile<Content> = { readonly bytes: Buffer; readonly parse: () => Content }

/**
 * Whether a file holds what this package ships under its name, which gives its content the
 * type. The built package compares its bytes with the ones the build checked. The sources check
 * it against its schema, which the build leaves out with the rest of that branch.
 */
const isShipped = <Name extends keyof Shipped>(name: Name, file: DataFile<unknown>): file is DataFile<Shipped[Name]> =>
  typeof ICONS_HASHES === 'object'
    ? hash('sha256', file.bytes) === ICONS_HASHES[name]
    : { 'icons.json': IconsDataSchema }[name].safeParse(file.parse()).success

/**
 * Reads a data file this package ships. It is found through the package's name rather than
 * this file's location, so a bundle that inlines this entry finds it too, as long as the
 * package is installed beside it.
 *
 * @throws The file system's error when the file cannot be read, and Error naming a file that is
 * not the shipped one.
 */
function readShipped<Name extends keyof Shipped>(name: Name): Shipped[Name] {
  const bytes = readFileSync(new URL(`data/${name}`, import.meta.resolve('@r0cksolid/emerald-icons/package.json')))
  const parse = () => {
    const content: unknown = JSON.parse(bytes.toString())
    return content
  }
  const file: DataFile<unknown> = { bytes, parse }
  if (!isShipped(name, file)) {
    throw new Error(`The data file ${name} of @r0cksolid/emerald-icons is not the one this version ships.`)
  }
  return file.parse()
}

/**
 * Loads the icons this package ships.
 *
 * @param imageDirectory - The trusted directory holding the finished PNGs, every one of which
 * the icons name is then checked, or `null` to load without images: no image is read, there
 * are no glyphs or digits, and generated icons are answered unchecked. It is never optional, so
 * a missing setting cannot skip the image checks unnoticed.
 * @returns The icons' lookups; see {@link Icons}.
 * @throws Error naming the data file when it is not the shipped one, and the errors
 * {@link checkedImageSizes} throws for the images.
 */
export async function loadIcons(imageDirectory: string | null): Promise<Icons> {
  const records = readShipped('icons.json')
  return createIcons(records, imageDirectory === null ? undefined : await checkedImageSizes(records, imageDirectory))
}
