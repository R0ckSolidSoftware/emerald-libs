import { createHash, randomUUID } from 'node:crypto';
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { canonicalJson } from '../importer/src/manifest.ts';
import type { IconManifest } from '../importer/src/manifest.ts';
import { planOutputs } from './generate.ts';
import type { GeneratedOutput, RecipeEntry } from './generate.ts';
import { decodePng } from './png.ts';

export type CheckedOutput = GeneratedOutput & { sha256: string; bytes: number };

class ManagedPathError extends Error {}

/** Distinguishes absence from filesystem errors that a cache must report. */
export function absent(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}

/** Refuses redirected ancestors before any managed directory is created or accessed. */
async function noLinks(path: string): Promise<void> {
  const parents = [];
  for (let current = resolve(path); ; current = dirname(current)) {
    parents.push(current);
    if (dirname(current) === current) {
      break;
    }
  }
  for (const current of parents.reverse()) {
    const info = await lstat(current).catch((error) => {
      if (absent(error)) {
        return undefined;
      }
      throw error;
    });
    if (!info) {
      break;
    }
    if (info.isSymbolicLink()) {
      throw new ManagedPathError(`Redirected managed path: ${current}.`);
    }
  }
}

/** Canonicalizes a caller-selected managed root without following links. */
export async function managedRoot(path: string): Promise<string> {
  const root = resolve(path);
  await noLinks(root);
  await mkdir(root, { recursive: true });
  if (!(await lstat(root)).isDirectory()) {
    throw new Error('Managed root is not a directory.');
  }
  return realpath(root);
}

/** Checks hash-derived descendants and their existing ancestors within a managed root. */
export async function managedPath(root: string, name: string): Promise<string> {
  const path = resolve(root, name);
  if (!path.startsWith(root + sep)) {
    throw new ManagedPathError(`Unsafe managed path: ${name}.`);
  }
  await noLinks(path);
  return path;
}

/** Reads bounded regular files, preserving genuine I/O failures. */
export async function regularBytes(
  root: string,
  name: string,
  limit: number,
): Promise<Buffer | undefined> {
  const path = await managedPath(root, name);
  const info = await lstat(path).catch((error) => {
    if (absent(error)) {
      return undefined;
    }
    throw error;
  });
  if (!info) {
    return undefined;
  }
  if (!info.isFile()) {
    throw new Error(`Managed entry is not a regular file: ${name}.`);
  }
  if (info.size > limit) {
    throw new Error(`Managed file exceeds byte limit: ${name}.`);
  }
  const bytes = await readFile(path);
  if (bytes.length > limit) {
    throw new Error(`Managed file exceeds byte limit: ${name}.`);
  }
  return bytes;
}

/** Replaces one cache file only after its sibling temporary file is complete. */
export async function atomicFile(
  root: string,
  name: string,
  bytes: Uint8Array | string,
): Promise<void> {
  const destination = await managedPath(root, name);
  const existing = await lstat(destination).catch((error) => {
    if (absent(error)) {
      return undefined;
    }
    throw error;
  });
  if (existing && !existing.isFile()) {
    throw new Error(`Managed entry is not a regular file: ${name}.`);
  }
  const temporary = await managedPath(root, `.temporary-${randomUUID()}`);
  try {
    await writeFile(temporary, bytes, { flag: 'wx' });
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
}

/** Fully decodes finished PNGs; metadata and file existence alone do not qualify a cache hit. */
export async function checkOutputs(
  manifest: IconManifest,
  entry: RecipeEntry,
  root: string,
): Promise<CheckedOutput[]> {
  const outputs = [];
  for (const plan of planOutputs(entry, manifest.renderer)) {
    const bytes = await regularBytes(root, plan.file, 64 * 1024 * 1024);
    if (!bytes) {
      throw new Error(`Missing generated output ${plan.file}.`);
    }
    let width: number, height: number;
    try {
      ({ width, height } = decodePng(bytes));
    } catch (cause) {
      throw new Error(`Invalid generated PNG ${plan.file}.`, { cause });
    }
    if (
      plan.kind === 'rendered' &&
      (width !== plan.size || height !== plan.size)
    ) {
      throw new Error(`Invalid generated PNG ${plan.file}.`);
    }
    outputs.push({
      assetId: entry.id,
      file: plan.file,
      width,
      height,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      bytes: bytes.length,
    });
  }
  return outputs;
}

/** Copies a fully checked recipe cache into staging; descriptor mismatches become misses. */
export async function cachedOutputs(
  manifest: IconManifest,
  entry: RecipeEntry,
  cache: string,
  staging: string,
): Promise<CheckedOutput[] | undefined> {
  const directory = await managedPath(cache, entry.id);
  const info = await lstat(directory).catch((error) => {
    if (absent(error)) {
      return undefined;
    }
    throw error;
  });
  if (!info) {
    return undefined;
  }
  if (!info.isDirectory()) {
    throw new Error('Recipe cache is not a directory.');
  }
  const descriptor = await regularBytes(directory, 'outputs.json', 64 * 1024);
  if (!descriptor) {
    return undefined;
  }
  let outputs: CheckedOutput[];
  try {
    outputs = await checkOutputs(manifest, entry, directory);
    const recorded: unknown = JSON.parse(descriptor.toString('utf8'));
    if (canonicalJson(recorded) !== canonicalJson(outputs)) {
      return undefined;
    }
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code !== 'ENOENT') {
      throw error;
    }
    if (error instanceof ManagedPathError) {
      throw error;
    }
    return undefined;
  }
  for (const output of outputs) {
    await copyFile(
      await managedPath(directory, output.file),
      await managedPath(staging, output.file),
    );
  }
  return outputs;
}

/** Saves checked outputs before its descriptor; a partial cache never qualifies as complete. */
export async function saveOutputs(
  entry: RecipeEntry,
  outputs: CheckedOutput[],
  cache: string,
  staging: string,
): Promise<void> {
  const directory = await managedRoot(await managedPath(cache, entry.id));
  for (const output of outputs) {
    await atomicFile(
      directory,
      output.file,
      await readFile(await managedPath(staging, output.file)),
    );
  }
  await atomicFile(directory, 'outputs.json', JSON.stringify(outputs));
}

/**
 * Fills a staging directory under `root`, checks that it holds exactly the manifest's
 * outputs, unchanged since `fill` checked them, and renames it to a new uniquely named
 * directory, `generation`. A failed build therefore leaves earlier sets in `root` intact.
 */
export async function publishSet(
  root: string,
  manifest: IconManifest,
  fill: (staging: string) => Promise<CheckedOutput[]>,
) {
  const directoryRoot = await managedRoot(root);
  const generation = randomUUID();
  const staging = await mkdtemp(join(directoryRoot, '.staging-'));
  const directory = await managedPath(directoryRoot, generation);
  try {
    const outputs = await fill(staging);
    const expected = manifest.recipes
      .flatMap((entry) =>
        planOutputs(entry, manifest.renderer).map((plan) => plan.file),
      )
      .sort();
    if (
      canonicalJson((await readdir(staging)).sort()) !== canonicalJson(expected)
    ) {
      throw new Error('Incomplete or unexpected generated set.');
    }
    const checked: CheckedOutput[] = [];
    for (const entry of manifest.recipes) {
      checked.push(...(await checkOutputs(manifest, entry, staging)));
    }
    if (canonicalJson(checked) !== canonicalJson(outputs)) {
      throw new Error(
        'Staged outputs changed after generation or cache validation.',
      );
    }
    await rename(staging, directory);
    return { generation, directory, outputs };
  } finally {
    await managedPath(directoryRoot, staging);
    await rm(staging, { recursive: true, force: true });
  }
}
