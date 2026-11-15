import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { downloadJar, resolveRelease } from './minecraft/jar.ts';
import { resourceArchive } from './minecraft/resources.ts';
import {
  acquireHypixel,
  minecraftLicense,
  resolveHypixelRelease,
  unifontLicense,
} from './minecraft/sources.ts';
import {
  downloadUnifont,
  readUnifont,
  resolveUnifont,
} from './minecraft/unifont.ts';
import { SnapshotSchema } from '@r0cksolid/emerald-core';
import { Value } from 'typebox/value';
import { fetchCollections, type CollectionsSource } from './collections.ts';
import { at } from './minecraft/download.ts';
import { DATA_SOURCES, type CheckoutSourceId } from './data-sources.ts';
import { importDirectory, type Checkout } from './import.ts';
import { recordedPins, type OfficialPins } from './recorded-pins.ts';
import { writeImport } from './write-import.ts';

/** One entry of the source registry. */
type Source = (typeof DATA_SOURCES)[number];
/** A registry entry the command clones from its repository. */
type CheckoutSource = Extract<Source, { repository: string }>;
const isCheckoutSource = (source: Source): source is CheckoutSource =>
  'repository' in source;

const dataDirectory = fileURLToPath(
  new URL('../../core/data/', import.meta.url),
);

/**
 * The Minecraft release whose client jar pictures the items. When changing it, qualify
 * the compatible HYPIXEL_PACK_FORMAT and re-import; metadata records both source pins.
 * Coverage shows definitions that stop resolving, but not colours the game changed: check
 * the grass and default tints in `minecraft/definitions.ts` and the potion colours in
 * `icons.ts` against the new release, and the GUI lighting and translucency rules in
 * `packages/textures/raster.ts`, bumping `RENDERER.revision` in `manifest.ts` if they change.
 */
const MINECRAFT_VERSION = '26.3';
/** The official pack format qualified against this Minecraft release. */
const HYPIXEL_PACK_FORMAT = 97;

/**
 * The collection records the committed snapshot holds, which a recorded import reuses.
 *
 * @throws Error when the committed snapshot holds none it can use.
 */
async function committedCollections() {
  const records = at(
    JSON.parse(await readFile(join(dataDirectory, 'snapshot.json'), 'utf8')),
    'collections',
  );
  if (!Value.Check(SnapshotSchema.properties.collections, records))
    throw new Error(
      'The committed snapshot.json holds no usable collection records.',
    );
  return records;
}

/**
 * Runs git and returns what it printed.
 *
 * @param args - The git arguments.
 * @returns Standard output without the trailing newline. Progress goes to the terminal.
 * @throws Error with a message fit for the operator when git is missing or fails.
 */
function git(args: readonly string[]): string {
  try {
    // Files are checked out with the line endings they were committed with, whatever the
    // operator's git config says, so copied notices match upstream byte for byte.
    return execFileSync('git', ['-c', 'core.autocrlf=false', ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    }).trim();
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      throw new Error('git was not found on PATH; the import needs it.', {
        cause: error,
      });
    }
    throw new Error(`git ${args[0]} failed; see its output above.`, {
      cause: error,
    });
  }
}

/**
 * Resolves every official pin afresh: the configured Minecraft release, the latest
 * compatible Hypixel pack and the release's Unifont.
 *
 * @returns The pins.
 */
async function latestPins(): Promise<OfficialPins> {
  const release = await resolveRelease(MINECRAFT_VERSION);
  return {
    release,
    hypixel: await resolveHypixelRelease(HYPIXEL_PACK_FORMAT),
    unifont: await resolveUnifont(release.version),
  };
}

/**
 * Fetches one revision of a repository, shallowly, into a directory.
 *
 * @param source - The source's name, for the error.
 * @param repository - The repository: a URL or a local path.
 * @param clone - An empty directory, which the caller creates and removes.
 * @param revision - The full commit ID to fetch; without it, the default branch's HEAD.
 * @throws Error naming the source and revision when the repository doesn't serve it.
 */
function checkout(
  source: string,
  repository: string,
  clone: string,
  revision?: string,
) {
  // `--` so git reads the repository, and the revision, as operands even if one starts
  // with a dash.
  if (revision === undefined) {
    git(['clone', '--depth', '1', '--', repository, clone]);
    return;
  }
  git(['init', '--quiet', clone]);
  try {
    // `--git-dir` rather than `-C`, so a relative repository path stays relative to
    // where the import was run.
    git([
      '--git-dir',
      join(clone, '.git'),
      'fetch',
      '--quiet',
      '--depth',
      '1',
      '--',
      repository,
      revision,
    ]);
  } catch (error) {
    throw new Error(
      `The recorded ${source} revision ${revision} could not be fetched from ${repository}.`,
      { cause: error },
    );
  }
  git(['-C', clone, 'checkout', '--quiet', 'FETCH_HEAD']);
}

/** A clone's HEAD revision and its commit date. */
const headOf = (clone: string) => ({
  revision: git(['-C', clone, 'rev-parse', 'HEAD']),
  commitDate: git(['-C', clone, 'log', '-1', '--format=%cI']),
});

/**
 * Imports each checkout source into the snapshot with official source pins, producing
 * finished display descriptors and the validated build-only manifest.
 *
 * @remarks
 * The clones are always fresh, shallow and removed afterwards. Nothing in the data
 * directory is touched until the import has been validated and the licences read, so a
 * failed clone or a rejected import leaves the old snapshot.
 *
 * By default this is a deliberate refresh: each checkout source at its default branch's
 * HEAD, with the {@link latestPins}. With `recorded`, every input is the one the committed
 * meta records, each checkout source's revision included, so the import reproduces the
 * committed data; see {@link recordedPins}. Hypixel serves only its current collections
 * resource, so a recorded import reuses the committed snapshot's collection records.
 *
 * @param neuRepository - Where to fetch NEU from, in place of its registry repository.
 * @param recorded - Whether to reuse every input the committed meta records.
 */
async function run(
  neuRepository: string | undefined,
  recorded: boolean,
): Promise<void> {
  const clones: string[] = [];
  // Registered before cloning, so a failed clone's directory is removed too.
  const temporary = async (prefix: string) => {
    const directory = await mkdtemp(join(tmpdir(), prefix));
    clones.push(directory);
    return directory;
  };
  try {
    const recordedInputs = recorded
      ? await recordedPins(
          JSON.parse(
            await readFile(join(dataDirectory, 'snapshot.meta.json'), 'utf8'),
          ),
          resolveUnifont,
        )
      : undefined;
    const {
      release,
      hypixel: pin,
      unifont: unifontPin,
    } = recordedInputs ?? (await latestPins());

    const cloneStarted = performance.now();
    const checkouts: {
      source: CheckoutSource;
      head: Checkout;
      notice: Uint8Array;
    }[] = [];
    for (const source of DATA_SOURCES.filter(isCheckoutSource)) {
      const directory = await temporary(`emerald-${source.id}-`);
      checkout(
        source.name,
        (source.id === 'neu' ? neuRepository : undefined) ?? source.repository,
        directory,
        recordedInputs?.revisions[source.id],
      );
      checkouts.push({
        source,
        head: { directory, ...headOf(directory) },
        // Its MIT notice travels with the data derived from it.
        notice: await readFile(join(directory, 'LICENSE')),
      });
    }
    const cloneSeconds = (performance.now() - cloneStarted) / 1000;
    const byCheckoutId = <T>(
      value: (entry: (typeof checkouts)[number]) => T,
    ): Record<CheckoutSourceId, T> =>
      // The loop pushed one entry per checkout source, selected by the same `repository`
      // that CheckoutSourceId is derived from, so every key is present; Object.fromEntries
      // types its keys only as strings.
      Object.fromEntries(
        checkouts.map((entry) => [entry.source.id, value(entry)]),
      ) as Record<CheckoutSourceId, T>;

    const jar = await downloadJar(release);
    const pack = await acquireHypixel(pin);
    const jarLicense = minecraftLicense(jar);
    const unifontZip = await downloadUnifont(unifontPin);
    // A meta written before collections records none, so that import fetches them.
    const collections: CollectionsSource = recordedInputs?.collections
      ? {
          kind: 'recorded',
          pin: recordedInputs.collections,
          collections: await committedCollections(),
        }
      : { kind: 'served', body: await fetchCollections() };

    const result = await importDirectory(
      {
        ...byCheckoutId(({ head }) => head),
        minecraft: {
          release,
          official: { pin, resources: resourceArchive([jar, pack.archive]) },
          unifont: { pin: unifontPin, bitmaps: readUnifont(unifontZip) },
        },
        collections,
      },
      new Date().toISOString(),
    );
    // Publication validates every record and notice before staging any output.
    await writeImport(dataDirectory, result, {
      ...byCheckoutId(({ notice }) => notice),
      minecraft: jarLicense,
      hypixel: pack.license,
      unifont: unifontLicense(unifontZip),
    });
    const { meta, resolvedIcons, iconManifest } = result;

    const imported = new Intl.ListFormat('en-GB').format(
      checkouts.map(
        ({ source, head: { revision, commitDate } }) =>
          `${source.name} ${revision} (${commitDate})`,
      ),
    );
    console.log(
      `Imported ${imported}; the clones took ${cloneSeconds.toFixed(1)} s.`,
    );
    console.log(JSON.stringify(meta.counts));
    if (iconManifest)
      console.log(
        `Icon manifest: ${iconManifest.recipes.length} deduplicated assets; ${JSON.stringify(iconManifest.coverage)}.`,
      );
    const resolutions = Array.from(resolvedIcons.values());
    console.log(
      `Official pack ${pin.deployId}, format ${pin.packFormat}, SHA-1 ${pin.sha1}: ${resolutions.filter(({ icon }) => icon.kind === 'generated').length} generated recipes, ${resolutions.filter(({ icon }) => icon.kind === 'head').length} remote heads, ${resolutions.filter(({ fallbackReason }) => fallbackReason !== undefined).length} recorded fallbacks. Finished display descriptors use those exact mappings.`,
    );
    const glyphs = iconManifest.glyphs;
    console.log(
      `Glyphs: ${glyphs.length}, of which ${['pack', 'minecraft', 'unifont'].map((source) => `${glyphs.filter((glyph) => glyph.source === source).length} ${source}`).join(', ')}; Unifont ${unifontPin.sha1} from asset index ${unifontPin.assetIndexId}.`,
    );
    const { generated, head, none } = meta.counts.icons;
    console.log(
      `Icons from Minecraft ${release.version}: ${(((generated + head) / meta.counts.items) * 100).toFixed(1)}% pictured, ${none} show the rarity glyph.`,
    );
    console.log(
      `${meta.skipped.length} skipped entries are listed in snapshot.meta.json.`,
    );
    // Warnings quote NEU text, so control characters are replaced before they reach
    // the terminal.
    for (const { file, reason } of result.warnings)
      console.warn(`Warning: ${file}: ${reason}`.replace(/\p{Cc}/gu, '?'));
  } finally {
    // Checked on Windows, where Git marks its pack files read-only. The retries cover
    // a scanner that still holds a file open.
    for (const clone of clones)
      await rm(clone, { recursive: true, force: true, maxRetries: 3 });
  }
}

try {
  const { values, positionals } = parseArgs({
    options: { recorded: { type: 'boolean', default: false } },
    allowPositionals: true,
  });
  await run(positionals[0], values.recorded);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
