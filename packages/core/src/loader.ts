import { lstat, readFile, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Compile } from 'typebox/compile';
import {
  checkStatGlyphs,
  createItemCatalog,
  type CatalogOptions,
  type GlyphSize,
  type ItemCatalog,
} from './catalog.ts';
import { generatedGlyphFile, generatedIconFile } from './icon-path.ts';
import { MetaSchema, SCHEMA_VERSION, SnapshotSchema } from './snapshot.ts';

/**
 * Finds the committed snapshot's directory, `data/` in the `@r0cksolid/emerald-core`
 * package, for a caller that loads it with {@link loadItemCatalog}. An app reaches it only
 * through this entry, never by path. It is found through the package's name rather than
 * this file's location, so it stays right from the sources, from the built package, and
 * from a bundle that inlines this entry but installs the package beside it. It resolves
 * only when called, so a bundle that loads a snapshot of its own runs without the package
 * installed.
 *
 * @returns The directory's absolute path.
 * @throws Error when `@r0cksolid/emerald-core` is not installed where the caller runs.
 */
export function committedDataDirectory(): string {
  return fileURLToPath(
    new URL(
      'data/',
      import.meta.resolve('@r0cksolid/emerald-core/package.json'),
    ),
  );
}

// Compiled once: `Value.Check` interprets the schema on every call, which took about
// 300 ms on the committed snapshot against 13 ms compiled.
const snapshotCheck = Compile(SnapshotSchema);
const metaCheck = Compile(MetaSchema);

/**
 * Parses one snapshot file and checks its schema version. Nothing else is checked.
 *
 * @param directory - The snapshot directory.
 * @param name - The file to read from it.
 * @returns The parsed content, known only to carry this build's schema version.
 * @throws Error naming the file when it cannot be parsed, or when its `schemaVersion` is not
 * {@link SCHEMA_VERSION}.
 */
async function readVersioned(
  directory: string,
  name: string,
): Promise<unknown> {
  const text = await readFile(join(directory, name), 'utf8');
  let content: unknown;
  try {
    content = JSON.parse(text);
  } catch (error) {
    // A bare SyntaxError does not say which of the two files is broken.
    throw new Error(
      `Item-catalog file ${name} could not be parsed: ${String(error)}`,
      { cause: error },
    );
  }
  const version =
    typeof content === 'object' &&
    content !== null &&
    'schemaVersion' in content
      ? content.schemaVersion
      : undefined;
  if (version !== SCHEMA_VERSION) {
    throw new Error(
      `Unsupported item-catalog schema version ${String(version)} in ${name}; this build reads version ${SCHEMA_VERSION}.`,
    );
  }
  return content;
}

/** The eight bytes every PNG starts with. */
const PNG_SIGNATURE = Buffer.from('89504e470d0a1a0a', 'hex');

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
  const bytes = await readFile(join(directory, file));
  const width = bytes.length >= 24 ? bytes.readUInt32BE(16) : 0;
  const height = bytes.length >= 24 ? bytes.readUInt32BE(20) : 0;
  if (
    !bytes.subarray(0, 8).equals(PNG_SIGNATURE) ||
    bytes.toString('latin1', 12, 16) !== 'IHDR' ||
    width === 0 ||
    height === 0
  )
    throw new Error(`Generated glyph ${file} is not a PNG.`);
  return { width, height };
}

/**
 * Reads `snapshot.json` and `snapshot.meta.json` and indexes them once.
 *
 * @remarks
 * Records, including each stat glyph's entry in the glyph table, are always checked
 * before any image is read and before indexing. With a generated-image directory, every
 * unique generated PNG reference, icons and glyphs alike, is checked too, and each glyph's
 * size is read from its PNG's header, so a page can lay it out before the image loads.
 * Without one, no image is read and the catalog's glyph table is empty, so item answers
 * carry no glyphs; generated icon references are returned unchecked.
 *
 * @param directory - The directory holding both files.
 * @param generatedDirectory - The trusted directory containing their finished PNGs, or
 * `null` to load without images. It is never optional, so a missing setting cannot skip
 * the image checks unnoticed.
 * @param options - How to write levels; see `CatalogOptions`. Glyph sizes come from the
 * generated images.
 * @returns Lookups backed by maps built during this call.
 * @throws The file system's error when either file cannot be read. Error naming the file
 * when it cannot be parsed, its `schemaVersion` is not {@link SCHEMA_VERSION}, or its
 * records are malformed. Error, as from {@link createItemCatalog}, naming the first stat
 * whose glyph the glyph table lacks, a family whose members fall in different categories,
 * or a Greenhouse mutation with a requirement on a plant that has no plant or mutation
 * record, or on a plant another of its requirements names. With a generated-image
 * directory, also Error when the directory or a PNG the snapshot names is missing, not a
 * directory or regular file, or reached through a symlink or junction, with the reason
 * as its cause, and Error naming a glyph file that is not a PNG.
 */
export async function loadItemCatalog(
  directory: string,
  generatedDirectory: string | null,
  options: Pick<CatalogOptions, 'levels'> = {},
): Promise<ItemCatalog> {
  const snapshot = await readVersioned(directory, 'snapshot.json');
  const meta = await readVersioned(directory, 'snapshot.meta.json');
  if (!snapshotCheck.Check(snapshot))
    throw new Error('Invalid item-catalog records in snapshot.json.');
  if (!metaCheck.Check(meta))
    throw new Error('Invalid item-catalog records in snapshot.meta.json.');
  checkStatGlyphs(snapshot);
  if (generatedDirectory === null)
    return createItemCatalog(snapshot, meta, options);

  const files = new Set([
    ...snapshot.items.flatMap(({ icon }) =>
      icon.kind === 'generated'
        ? [generatedIconFile(icon, 32), generatedIconFile(icon, 48)]
        : [],
    ),
    ...Object.values(snapshot.glyphs).map(generatedGlyphFile),
  ]);
  if (files.size) {
    try {
      const root = await lstat(generatedDirectory);
      if (!root.isDirectory() || root.isSymbolicLink())
        throw new Error(
          'Generated image directory is redirected or not a directory.',
        );
      const physicalRoot = await realpath(generatedDirectory);
      if (physicalRoot !== resolve(generatedDirectory))
        throw new Error('Generated image directory has a redirected ancestor.');
      for (const file of files) {
        const path = join(generatedDirectory, file);
        const stat = await lstat(path);
        if (
          !stat.isFile() ||
          stat.isSymbolicLink() ||
          (await realpath(path)) !== join(physicalRoot, file)
        )
          throw new Error(`Invalid generated image ${file}.`);
      }
    } catch (cause) {
      throw new Error('A required generated image is missing or redirected.', {
        cause,
      });
    }
  }

  const glyphSizes = new Map(
    await Promise.all(
      [...new Set(Object.values(snapshot.glyphs))].map(
        async (assetId): Promise<[string, GlyphSize]> => [
          assetId,
          await glyphSize(generatedDirectory, generatedGlyphFile(assetId)),
        ],
      ),
    ),
  );

  return createItemCatalog(snapshot, meta, { ...options, glyphSizes });
}
