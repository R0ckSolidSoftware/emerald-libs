import { mkdtemp, rename, rm, lstat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, basename, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { absent, managedPath, managedRoot } from './assets.ts';
import { exportAssets } from './export.ts';
import { checkGolden, recordGolden } from './golden.ts';

/** Where source archives and generated icons are kept between runs, beside the importer's caches. */
const ICON_CACHE = join(tmpdir(), 'emerald-icons');
/** The committed golden list, relative to the repository root. */
const GOLDEN_LIST = 'packages/textures/golden-pixels.txt';

/** The directories the export writes and installs into the public root, which owns nothing else. */
const OWNED_DIRECTORIES = ['generated-icons', 'asset-notices'];

/** Writes a complete export into `outputRoot`; `exportAssets` outside tests. */
export type Exporter = typeof exportAssets;

/** Replaces only pipeline-owned directories, rolling back an interrupted installation. */
async function installPublicAssets(
  exportRoot: string,
  publicRoot: string,
  work: string,
): Promise<void> {
  const changes: {
    destination: string;
    backup: string;
    existed: boolean;
    installed: boolean;
  }[] = [];
  try {
    for (const name of OWNED_DIRECTORIES) {
      const destination = await managedPath(publicRoot, name);
      const backup = join(work, `previous-${name}`);
      const info = await lstat(destination).catch((error) => {
        if (absent(error)) {
          return undefined;
        }
        throw error;
      });
      if (info && !info.isDirectory()) {
        throw new Error(
          `Asset destination is not a directory: ${destination}.`,
        );
      }
      const change = { destination, backup, existed: false, installed: false };
      changes.push(change);
      if (info) {
        await rename(destination, backup);
        change.existed = true;
      }
      await rename(join(exportRoot, name), destination);
      change.installed = true;
    }
  } catch (error) {
    for (const change of changes.reverse()) {
      if (change.installed) {
        await rename(
          change.destination,
          join(work, `failed-${basename(change.destination)}`),
        );
      }
      if (change.existed) {
        await rename(change.backup, change.destination);
      }
    }
    throw error;
  }
}

/**
 * Runs `pnpm textures`: exports the icons from the committed manifest in `root`, then
 * installs them into the public root (`--out`, `public/` by default). `--jar` seeds the
 * cache with a local copy of the pinned client jar. Before installing, `--check` compares
 * the PNGs with the golden list and `--record` re-records it; see `golden.ts`.
 */
export async function runAssets(
  args: string[],
  root: string,
  exporter: Exporter = exportAssets,
): Promise<void> {
  const parsed = parseArgs({
    args,
    options: {
      out: { type: 'string', default: join(root, 'public') },
      jar: { type: 'string' },
      check: { type: 'boolean', default: false },
      record: { type: 'boolean', default: false },
    },
  }).values;
  const publicOut = resolve(parsed.out);
  if (
    OWNED_DIRECTORIES.includes(basename(publicOut)) ||
    dirname(publicOut) === publicOut
  ) {
    throw new Error(
      `Choose the public asset root for --out, such as public, rather than the filesystem root or a directory it owns (${OWNED_DIRECTORIES.join(', ')}).`,
    );
  }
  const publicRoot = await managedRoot(publicOut);
  // Inside the public root, because installing renames the export and a rename can't cross
  // file systems.
  const work = await mkdtemp(join(publicRoot, '.emerald-assets-'));
  let preserveWork = false;
  try {
    const output = join(work, 'export');
    const result = await exporter({
      dataDirectory: join(root, 'packages/core/data'),
      cacheRoot: ICON_CACHE,
      publicationRoot: join(work, 'publication'),
      outputRoot: output,
      ...(parsed.jar ? { jarSeed: resolve(parsed.jar) } : {}),
    });
    console.log(
      `Exported ${result.pngs} icons and ${result.glyphs} glyphs: generated ${result.generated} recipes and reused ${result.reused} from ${ICON_CACHE}.`,
    );
    const icons = join(output, 'generated-icons');
    const list = join(root, GOLDEN_LIST);
    if (parsed.check) {
      await checkGolden(icons, list);
      console.log(`Every exported PNG matches ${GOLDEN_LIST}.`);
    }
    if (parsed.record) {
      await recordGolden(icons, list);
      console.log(`Recorded the exported PNGs in ${GOLDEN_LIST}.`);
    }
    try {
      await installPublicAssets(output, publicRoot, work);
    } catch (error) {
      preserveWork = true;
      throw new Error(
        `Asset installation failed. Recovery files remain in ${work}.`,
        { cause: error },
      );
    }
    console.log(`Installed checked icons and notices in ${publicRoot}.`);
  } finally {
    if (!preserveWork) {
      await rm(work, { recursive: true, force: true });
    }
  }
}
