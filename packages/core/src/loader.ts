import { lstat, readFile, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Value } from 'typebox/value';
import {
  SCHEMA_VERSION,
  MetaSchema,
  SnapshotSchema,
  codePointLabel,
  generatedGlyphFile,
  generatedIconFile,
  type Glyph,
  type ItemCatalog,
  type Snapshot,
} from './index.ts';
import { createFusion } from './fusion.ts';
import { searchIndex, searchPage } from './search.ts';

/**
 * Indexes each value under every key it names.
 *
 * @param values - The values to index, in the order each group should keep.
 * @param keysOf - Names the keys one value belongs under. A key yielded twice indexes the value twice.
 * @returns The groups by key, each in input order.
 */
function groupBy<Value>(
  values: readonly Value[],
  keysOf: (value: Value) => Iterable<string>,
): Map<string, Value[]> {
  const groups = new Map<string, Value[]>();
  for (const value of values) {
    for (const key of keysOf(value)) {
      const group = groups.get(key);
      if (group) group.push(value);
      else groups.set(key, [value]);
    }
  }
  return groups;
}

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

/**
 * Checks that every stat glyph has an entry in the snapshot's glyph table, so a page can
 * draw it as the game does.
 *
 * @param snapshot - A snapshot that has passed its schema check.
 * @throws Error naming the first stat whose glyph the glyph table lacks, and the glyph's
 * code point.
 */
function checkStatGlyphs({
  stats,
  glyphs,
}: Pick<Snapshot, 'stats' | 'glyphs'>): void {
  for (const [name, { glyph }] of Object.entries(stats)) {
    if (glyph !== undefined && !Object.hasOwn(glyphs, glyph))
      throw new Error(
        `The stat ${name} has glyph ${codePointLabel(glyph)}, which the glyph table lacks.`,
      );
  }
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
async function glyphSize(
  directory: string,
  file: string,
): Promise<Pick<Glyph, 'width' | 'height'>> {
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
 * Records and every unique generated PNG reference, icons and glyphs alike, are checked
 * before indexing. Each glyph's size is then read from its PNG's header, so a page can lay
 * it out before the image loads.
 *
 * @param directory - The directory holding both files.
 * @param generatedDirectory - The trusted directory containing their finished PNGs.
 * @returns Lookups backed by maps built during this call.
 * @throws Error when either file is missing, cannot be parsed, or has an unsupported schema
 * version, malformed records, a stat glyph that the glyph table lacks, a
 * missing/redirected PNG, a glyph file that is not a PNG, or a family whose members fall
 * in different categories. A parse failure names the file.
 */
export async function loadItemCatalog(
  directory: string,
  generatedDirectory: string,
): Promise<ItemCatalog> {
  const snapshot = await readVersioned(directory, 'snapshot.json');
  const meta = await readVersioned(directory, 'snapshot.meta.json');
  if (!Value.Check(SnapshotSchema, snapshot))
    throw new Error('Invalid item-catalog records in snapshot.json.');
  if (!Value.Check(MetaSchema, meta))
    throw new Error('Invalid item-catalog records in snapshot.meta.json.');
  checkStatGlyphs(snapshot);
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

  const glyphs: Record<string, Glyph> = Object.fromEntries(
    await Promise.all(
      Object.entries(snapshot.glyphs).map(async ([char, assetId]) => [
        char,
        {
          assetId,
          ...(await glyphSize(generatedDirectory, generatedGlyphFile(assetId))),
        },
      ]),
    ),
  );

  const items = new Map(snapshot.items.map((item) => [item.id, item]));
  const recipes = groupBy(snapshot.recipes, (recipe) => [recipe.output]);
  // A set, so a recipe holding one item in several grid slots is a single use.
  const uses = groupBy(snapshot.recipes, (recipe) => {
    const ids = new Set<string>();
    for (const cost of recipe.costs) if (cost.kind === 'item') ids.add(cost.id);
    return ids;
  });
  const dropSources = groupBy(snapshot.dropSources, (source) => [source.item]);
  const dropsByMob = groupBy(snapshot.dropSources, (source) => [
    source.mob.itemId,
  ]);
  const index = searchIndex(snapshot.items);
  const fusion = createFusion(snapshot.shards);

  return {
    meta,
    glyphs,
    stats: snapshot.stats,
    item: (id) => items.get(id),
    recipesFor: (id) => recipes.get(id) ?? [],
    usesOf: (id) => uses.get(id) ?? [],
    dropSourcesFor: (id) => dropSources.get(id) ?? [],
    dropsOf: (id) => dropsByMob.get(id) ?? [],
    summaryOf: (id) => {
      const summary = index.summaries.get(id);
      if (!summary) return undefined;
      const family = index.families.get(id);
      return family ? { ...summary, family } : summary;
    },
    shardOf: fusion.originsOf,
    search: (query, limit, offset, filter) =>
      searchPage(index, query, limit, offset, filter),
  };
}
