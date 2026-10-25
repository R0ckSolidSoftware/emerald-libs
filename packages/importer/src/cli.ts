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
import { importDirectory } from './import.ts';
import { recordedPins, type OfficialPins } from './recorded-pins.ts';
import { writeImport } from './write-import.ts';

const NEU_REPOSITORY =
  'https://github.com/NotEnoughUpdates/NotEnoughUpdates-REPO.git';
/** The shard data, read at its default branch's HEAD like NEU. */
const SKYSHARDS_REPOSITORY = 'https://github.com/Campionnn/SkyShards.git';
const dataDirectory = fileURLToPath(
  new URL('../../core/data/', import.meta.url),
);

/**
 * The Minecraft release whose client jar pictures the items. When changing it, qualify
 * the compatible HYPIXEL_PACK_FORMAT and re-import; metadata records both source pins.
 * Coverage shows definitions that stop resolving, but not colours the game changed: check
 * the grass and default tints in `minecraft/definitions.ts` and the potion colours in
 * `icons.ts` against the new release.
 */
const MINECRAFT_VERSION = '26.3';
/** The official pack format qualified against this Minecraft release. */
const HYPIXEL_PACK_FORMAT = 97;

/**
 * Runs git and returns what it printed.
 *
 * @param args - The git arguments.
 * @returns Standard output without the trailing newline. Progress goes to the terminal.
 * @throws Error with a message fit for the operator when git is missing or fails.
 */
function git(args: readonly string[]): string {
  try {
    return execFileSync('git', args, {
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
 * Shallow-clones a repository's default branch into a directory.
 *
 * @param repository - The repository to clone.
 * @param clone - An empty directory, which the caller creates and removes.
 */
function shallowClone(repository: string, clone: string) {
  // `--` so git reads the repository as a location even if it starts with a dash.
  git(['clone', '--depth', '1', '--', repository, clone]);
}

/** A clone's HEAD revision and its commit date. */
const headOf = (clone: string) => ({
  revision: git(['-C', clone, 'rev-parse', 'HEAD']),
  commitDate: git(['-C', clone, 'log', '-1', '--format=%cI']),
});

/**
 * Imports NEU and SkyShards into the snapshot with official source pins, producing
 * finished display descriptors and the validated build-only manifest.
 *
 * @remarks
 * Both clones are always fresh, of the default branch's HEAD, and always removed. Nothing in the data
 * directory is touched until the import has been validated and the licences read, so a
 * failed clone or a rejected import leaves the old snapshot.
 *
 * By default this is a deliberate refresh, with the {@link latestPins}. With `recorded`, it
 * reuses the official pins the committed meta records; see {@link recordedPins}. SkyShards
 * is read at HEAD either way.
 *
 * @param repository - The NEU repository to clone.
 * @param recorded - Whether to reuse the committed meta's official pins.
 */
async function run(repository: string, recorded: boolean): Promise<void> {
  const clones: string[] = [];
  // Registered before cloning, so a failed clone's directory is removed too.
  const temporary = async (prefix: string) => {
    const directory = await mkdtemp(join(tmpdir(), prefix));
    clones.push(directory);
    return directory;
  };
  try {
    const cloneStarted = performance.now();
    const clone = await temporary('grind-neu-');
    shallowClone(repository, clone);
    const skyshards = await temporary('grind-skyshards-');
    shallowClone(SKYSHARDS_REPOSITORY, skyshards);
    const cloneSeconds = (performance.now() - cloneStarted) / 1000;

    const {
      release,
      hypixel: pin,
      unifont: unifontPin,
    } = recorded
      ? await recordedPins(
          JSON.parse(
            await readFile(join(dataDirectory, 'snapshot.meta.json'), 'utf8'),
          ),
          resolveUnifont,
        )
      : await latestPins();
    const jar = await downloadJar(release);
    const pack = await acquireHypixel(pin);
    const jarLicense = minecraftLicense(jar);
    const unifontZip = await downloadUnifont(unifontPin);

    const result = await importDirectory(
      clone,
      { ...headOf(clone), importedAt: new Date().toISOString() },
      {
        release,
        official: { pin, resources: resourceArchive([jar, pack.archive]) },
        unifont: { pin: unifontPin, bitmaps: readUnifont(unifontZip) },
      },
      { directory: skyshards, ...headOf(skyshards) },
    );
    // NEU's and SkyShards' MIT notices travel with the data derived from them.
    // Publication validates every record and notice before staging any output.
    await writeImport(dataDirectory, result, {
      LICENSE: await readFile(join(clone, 'LICENSE')),
      'LICENSE.hypixel': pack.license,
      'LICENSE.minecraft': jarLicense,
      'LICENSE.unifont': unifontLicense(unifontZip),
      'LICENSE.skyshards': await readFile(join(skyshards, 'LICENSE')),
    });
    const { meta, resolvedIcons, iconManifest } = result;

    console.log(
      `Imported NEU ${meta.neuRevision} (${meta.neuCommitDate}) and SkyShards ${meta.skyshardsRevision} (${meta.skyshardsCommitDate}); the clones took ${cloneSeconds.toFixed(1)} s.`,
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
  await run(positionals[0] ?? NEU_REPOSITORY, values.recorded);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
