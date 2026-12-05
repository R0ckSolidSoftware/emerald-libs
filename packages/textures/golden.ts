import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { absent } from './assets.ts';
import { decodePng } from './png.ts';

/**
 * The golden list holds one line per exported PNG, sorted by name: its file name, its size
 * and the SHA-256 of its decoded RGBA pixels. Hashing pixels rather than bytes keeps the PNG
 * codec out of the guarantee. Entries map `file → "<width>x<height> <pixel sha256>"`.
 */
type Entries = Map<string, string>;

const ENTRY = /^(\S+) (\d+x\d+ [0-9a-f]{64})$/;

/** Reads the entries of every PNG in `directory`, sorted by name. */
async function readEntries(directory: string): Promise<Entries> {
  const files = (await readdir(directory)).sort();
  const entries: Entries = new Map();
  for (const file of files) {
    const { width, height, pixels } = decodePng(
      await readFile(join(directory, file)),
    );
    const sha256 = createHash('sha256').update(pixels).digest('hex');
    entries.set(file, `${width}x${height} ${sha256}`);
  }
  return entries;
}

/** Parses a list written by `formatList`, throwing on any other line. */
function parseList(text: string): Entries {
  const lines = text.split('\n');
  if (lines.pop() !== '') {
    throw new Error('The golden list is malformed.');
  }
  const entries: Entries = new Map();
  for (const line of lines) {
    const [, file, entry] = ENTRY.exec(line) ?? [];
    if (!file || !entry) {
      throw new Error(`Malformed golden list line: ${line}`);
    }
    entries.set(file, entry);
  }
  return entries;
}

/** Writes the list in the entries' order with LF line endings, so equal lists are equal bytes. */
function formatList(entries: Entries): string {
  return [...entries].map(([file, entry]) => `${file} ${entry}\n`).join('');
}

/** The files in both `recorded` and `actual` whose size or pixels differ. */
function changedFiles(recorded: Entries, actual: Entries): string[] {
  return [...recorded]
    .filter(([file, entry]) => actual.has(file) && actual.get(file) !== entry)
    .map(([file]) => file);
}

/** The files in `entries` that `other` lacks. */
function onlyIn(entries: Entries, other: Entries): string[] {
  return [...entries.keys()].filter((file) => !other.has(file));
}

/**
 * Checks the PNGs in `directory` against the list at `listFile`. Throws naming every changed,
 * missing and extra file; a renderer revision bump that wasn't re-recorded shows up as
 * missing and extra generated files.
 */
export async function checkGolden(
  directory: string,
  listFile: string,
): Promise<void> {
  const recorded = parseList(await readFile(listFile, 'utf8'));
  const actual = await readEntries(directory);
  const differences = [
    ...changedFiles(recorded, actual).map((file) => `changed: ${file}`),
    ...onlyIn(recorded, actual).map((file) => `missing: ${file}`),
    ...onlyIn(actual, recorded).map((file) => `extra: ${file}`),
  ];
  if (differences.length) {
    throw new Error(
      `The export differs from the golden list ${listFile}:\n  ${differences.join('\n  ')}`,
    );
  }
}

/**
 * Records the PNGs in `directory` as the list at `listFile`. Files may come and go, but a
 * file name already in the list must keep its size and pixels, because every id hashes what
 * draws it: a change is refused until a revision bump renames the file.
 */
export async function recordGolden(
  directory: string,
  listFile: string,
): Promise<void> {
  const entries = await readEntries(directory);
  const previous = await readFile(listFile, 'utf8').then(parseList, (error) => {
    if (absent(error)) {
      return undefined;
    }
    throw error;
  });
  const changed = previous ? changedFiles(previous, entries) : [];
  if (changed.length) {
    throw new Error(
      `The same file name must keep the same pixels, but these changed. Bump RENDERER.revision in packages/importer/src/manifest.ts, or GLYPH_REVISION there for glyphs, so that they get new names:\n  ${changed.join('\n  ')}`,
    );
  }
  await writeFile(listFile, formatList(entries));
}
