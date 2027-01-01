import { lstat, readdir, readFile, realpath } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { generatedGlyphFile, generatedIconFile, MODEL_SIZES } from './icon-path.ts'
import type { GlyphSize } from './icons.ts'
import type { IconsData } from './schema.ts'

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
 * Checks every generated PNG the records name, icons, glyphs and digits alike, and reads each
 * glyph's and digit's size from its PNG's header, so a page can lay it out before the image
 * loads.
 *
 * @param records - The records of `icons.json`.
 * @param directory - The trusted directory holding the finished PNGs.
 * @returns Each glyph's and digit's size, by asset id.
 * @throws Error when the directory or a PNG the records name is missing, not a directory or
 * regular file, or reached through a symlink or junction, with the reason as its cause, and
 * Error naming a glyph file that is not a PNG.
 */
export async function checkedImageSizes(
  { icons, glyphs, digits }: Pick<IconsData, 'icons' | 'glyphs' | 'digits'>,
  directory: string,
): Promise<Map<string, GlyphSize>> {
  // Digits are glyphs too, in a table of their own.
  const glyphIds = new Set([...Object.values(glyphs), ...Object.values(digits)])
  const files = new Set([
    ...Object.values(icons).flatMap((icon) =>
      icon.kind === 'generated' ? MODEL_SIZES.map((size) => generatedIconFile(icon, size)) : [],
    ),
    ...[...glyphIds].map(generatedGlyphFile),
  ])
  try {
    const root = await lstat(directory)
    if (!root.isDirectory() || root.isSymbolicLink()) {
      throw new Error('Generated image directory is redirected or not a directory.')
    }
    const physicalRoot = await realpath(directory)
    if (physicalRoot !== resolve(directory)) {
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
      const path = join(directory, file)
      const stat = await lstat(path)
      if (!stat.isFile() || stat.isSymbolicLink() || (await realpath(path)) !== join(physicalRoot, file)) {
        throw new Error(`Invalid generated image ${file}.`)
      }
    }
  } catch (error) {
    throw new Error('A required generated image is missing or redirected.', { cause: error })
  }

  return new Map(
    await Promise.all(
      [...glyphIds].map(async (assetId): Promise<[string, GlyphSize]> => [
        assetId,
        await glyphSize(directory, generatedGlyphFile(assetId)),
      ]),
    ),
  )
}
