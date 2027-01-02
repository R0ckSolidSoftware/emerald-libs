import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { downloadJar, resolveRelease } from './sources/minecraft/jar.ts'
import { resourceArchive } from './sources/minecraft/resources.ts'
import { acquireHypixel, minecraftLicense, resolveHypixelRelease, unifontLicense } from './sources/minecraft/sources.ts'
import { downloadUnifont, readUnifont, resolveUnifont } from './sources/minecraft/unifont.ts'
import { ItemsDataSchema } from '@r0cksolid/emerald-core/items'
import { LevelsDataSchema } from '@r0cksolid/emerald-core/levels'
import { MobsDataSchema } from '@r0cksolid/emerald-core/mobs'
import { fits } from './shared/checked.ts'
import { fetchCollections } from './sources/collections.ts'
import { fetchMobTables } from './sources/wiki/mob-health.ts'
import { fetchItemsResource } from './sources/skill-actions.ts'
import { dataDirectoriesIn, dataFile } from './data-files.ts'
import { byCheckout, CHECKOUT_SOURCES } from './data-sources.ts'
import type { CheckoutEntry } from './data-sources.ts'
import { isMissing } from './shared/errors.ts'
import { importDirectory } from './import.ts'
import type { Checkout, ImportSources } from './import.ts'
import { recordedPins } from './recorded-pins.ts'
import { WIKI_NOTICE, wikiReader } from './sources/wiki/wiki.ts'
import type { OfficialPins } from './recorded-pins.ts'
import { writeImport } from './write-import.ts'

const dataDirectories = dataDirectoriesIn(fileURLToPath(new URL('../../../', import.meta.url)))
const dataDirectory = dataDirectories.core

/**
 * The Minecraft release whose client jar pictures the items. When changing it, qualify
 * the compatible HYPIXEL_PACK_FORMAT and re-import; metadata records both source pins.
 * Coverage shows definitions that stop resolving, but not colours the game changed: check
 * the grass and default tints in `sources/minecraft/definitions.ts` and the potion colours in
 * `icons/icons.ts` against the new release, and the GUI lighting and translucency rules in
 * `packages/textures/src/pixels/raster.ts`, bumping `RENDERER.revision` in `icons/manifest.ts` if they change.
 */
const MINECRAFT_VERSION = '26.3'
/** The official pack format qualified against this Minecraft release. */
const HYPIXEL_PACK_FORMAT = 97

// The records of the sources that serve only their current version, in the committed data files.
const CommittedItemsSchema = ItemsDataSchema.pick({ collections: true }).strip()
const CommittedLevelsSchema = LevelsDataSchema.pick({ skillActions: true }).strip()
const CommittedMobsSchema = MobsDataSchema.pick({ variants: true }).strip()

/**
 * Where the records of the sources that serve only their current version come from,
 * Hypixel's collections and items resources and the wiki's tables of mobs: the sources as
 * served now, or, for a recorded import, the records the committed data files hold with the
 * pins the meta records. A meta that records no tables of mobs has them read now.
 *
 * @param recorded - The recorded inputs, for a recorded import.
 * @throws Error when a recorded import finds no usable records in the committed data files.
 */
async function currentOnlySources(
  recorded: ReturnType<typeof recordedPins> | undefined,
): Promise<Pick<ImportSources, 'collections' | 'skillActions' | 'mobHealth'>> {
  if (recorded === undefined) {
    return {
      collections: { kind: 'served', body: await fetchCollections() },
      skillActions: { kind: 'served', body: await fetchItemsResource() },
      mobHealth: { kind: 'served', tables: await fetchMobTables() },
    }
  }
  const items: unknown = JSON.parse(await readFile(join(dataDirectory, dataFile('items')), 'utf8'))
  const levels: unknown = JSON.parse(await readFile(join(dataDirectory, dataFile('levels')), 'utf8'))
  const mobs: unknown = JSON.parse(await readFile(join(dataDirectory, dataFile('mobs')), 'utf8'))
  if (!fits(CommittedItemsSchema, items) || !fits(CommittedLevelsSchema, levels) || !fits(CommittedMobsSchema, mobs)) {
    throw new Error('The committed data files hold no usable collection, skill action and mob variant records.')
  }
  return {
    collections: {
      kind: 'recorded',
      pin: recorded.collections,
      collections: items.collections,
    },
    skillActions: {
      kind: 'recorded',
      pin: recorded.itemsResource,
      skillActions: levels.skillActions,
    },
    mobHealth: recorded.wiki.mobs
      ? {
          kind: 'recorded',
          pin: recorded.wiki.mobs,
          variants: mobs.variants,
          skipped: recorded.skipped,
        }
      : { kind: 'served', tables: await fetchMobTables() },
  }
}

/**
 * Runs git and returns what it printed.
 *
 * @param args - The git arguments.
 * @returns Standard output without the trailing newline. Progress goes to the terminal.
 * @throws Error with a message fit for the operator when git is missing or fails.
 */
function git(args: ReadonlyArray<string>): string {
  try {
    // Files are checked out with the line endings they were committed with, whatever the
    // operator's git config says, so copied notices match upstream byte for byte.
    return execFileSync('git', ['-c', 'core.autocrlf=false', ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    }).trim()
  } catch (error) {
    if (isMissing(error)) {
      throw new Error('git was not found on PATH; the import needs it.', {
        cause: error,
      })
    }
    throw new Error(`git ${args[0]} failed; see its output above.`, {
      cause: error,
    })
  }
}

/**
 * Resolves every official pin afresh: the configured Minecraft release, the latest
 * compatible Hypixel pack and the release's Unifont.
 *
 * @returns The pins.
 */
async function latestPins(): Promise<OfficialPins> {
  const release = await resolveRelease(MINECRAFT_VERSION)
  return {
    release,
    hypixel: await resolveHypixelRelease(HYPIXEL_PACK_FORMAT),
    unifont: await resolveUnifont(release.version),
  }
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
function checkout(source: string, repository: string, clone: string, revision?: string) {
  // `--` so git reads the repository, and the revision, as operands even if one starts
  // with a dash.
  if (revision === undefined) {
    git(['clone', '--depth', '1', '--', repository, clone])
    return
  }
  git(['init', '--quiet', clone])
  try {
    // `--git-dir` rather than `-C`, so a relative repository path stays relative to
    // where the import was run.
    git(['--git-dir', join(clone, '.git'), 'fetch', '--quiet', '--depth', '1', '--', repository, revision])
  } catch (error) {
    throw new Error(`The recorded ${source} revision ${revision} could not be fetched from ${repository}.`, {
      cause: error,
    })
  }
  git(['-C', clone, 'checkout', '--quiet', 'FETCH_HEAD'])
}

/** A clone's HEAD revision and its commit date. */
const headOf = (clone: string) => ({
  revision: git(['-C', clone, 'rev-parse', 'HEAD']),
  commitDate: git(['-C', clone, 'log', '-1', '--format=%cI']),
})

/**
 * Imports each checkout source into the snapshot with official source pins, producing
 * finished display descriptors and the validated build-only manifest.
 *
 * @remarks
 * The clones are always fresh, shallow and removed afterwards. Nothing in the data
 * directories is touched until the import has been validated and the licences read, so a
 * failed clone or a rejected import leaves the old data.
 *
 * By default this is a deliberate refresh: each checkout source at its default branch's
 * HEAD, with the {@link latestPins}. With `recorded`, every input is the one the committed
 * meta records, each checkout source's revision included, so the import reproduces the
 * committed data; see {@link recordedPins}, and {@link wikiReader} for a wiki page the meta
 * doesn't record. Hypixel serves only its current collections and items resources, and the
 * wiki only its current tables, so a recorded import reuses the committed snapshot's
 * collection and skill action records and mob health.
 *
 * @param neuRepository - Where to fetch NEU from, in place of its registry repository.
 * @param recorded - Whether to reuse every input the committed meta records.
 */
async function run(neuRepository: string | undefined, recorded: boolean): Promise<void> {
  const clones: Array<string> = []
  // Registered before cloning, so a failed clone's directory is removed too.
  const temporary = async (prefix: string) => {
    const directory = await mkdtemp(join(tmpdir(), prefix))
    clones.push(directory)
    return directory
  }
  try {
    const recordedInputs = recorded
      ? recordedPins(JSON.parse(await readFile(join(dataDirectory, dataFile('meta')), 'utf8')))
      : undefined
    const { release, hypixel: pin, unifont: unifontPin } = recordedInputs ?? (await latestPins())

    const cloneStarted = performance.now()
    const checkouts: Array<{
      source: CheckoutEntry
      head: Checkout
      notice: Uint8Array
    }> = []
    for (const source of CHECKOUT_SOURCES) {
      const directory = await temporary(`emerald-${source.id}-`)
      checkout(
        source.name,
        (source.id === 'neu' ? neuRepository : undefined) ?? source.repository,
        directory,
        recordedInputs?.revisions[source.id],
      )
      checkouts.push({
        source,
        head: { directory, ...headOf(directory) },
        // Its MIT notice travels with the data derived from it.
        notice: await readFile(join(directory, 'LICENSE')),
      })
    }
    const cloneSeconds = (performance.now() - cloneStarted) / 1000
    const byCheckoutId = <T>(value: (entry: (typeof checkouts)[number]) => T) =>
      byCheckout(['id'], ({ id, name }) => {
        const entry = checkouts.find(({ source }) => source.id === id)
        if (!entry) {
          throw new Error(`${name} was not cloned.`)
        }
        return value(entry)
      })

    const jar = await downloadJar(release)
    const pack = await acquireHypixel(pin)
    const jarLicense = minecraftLicense(jar)
    const unifontZip = await downloadUnifont(unifontPin)
    const resources = await currentOnlySources(recordedInputs)

    const result = await importDirectory(
      {
        ...byCheckoutId(({ head }) => head),
        minecraft: {
          release,
          official: { pin, resources: resourceArchive([jar, pack.archive]) },
          unifont: { pin: unifontPin, bitmaps: readUnifont(unifontZip) },
        },
        ...resources,
        wiki: wikiReader(recordedInputs?.wiki.pages),
      },
      new Date().toISOString(),
    )
    // Publication validates every record and notice before staging any output.
    await writeImport(dataDirectories, result, {
      ...byCheckoutId(({ notice }) => notice),
      minecraft: jarLicense,
      hypixel: pack.license,
      unifont: unifontLicense(unifontZip),
      wiki: WIKI_NOTICE,
    })
    const { meta, resolvedIcons, iconManifest } = result

    const imported = new Intl.ListFormat('en-GB').format(
      checkouts.map(({ source, head: { revision, commitDate } }) => `${source.name} ${revision} (${commitDate})`),
    )
    console.log(`Imported ${imported}; the clones took ${cloneSeconds.toFixed(1)} s.`)
    console.log(JSON.stringify(meta.counts))
    if (iconManifest) {
      console.log(
        `Icon manifest: ${iconManifest.recipes.length} deduplicated assets; ${JSON.stringify(iconManifest.coverage)}.`,
      )
    }
    const resolutions = Array.from(resolvedIcons.values())
    console.log(
      `Official pack ${pin.deployId}, format ${pin.packFormat}, SHA-1 ${pin.sha1}: ${resolutions.filter(({ icon }) => icon.kind === 'generated').length} generated recipes, ${resolutions.filter(({ icon }) => icon.kind === 'head').length} remote heads, ${resolutions.filter(({ fallbackReason }) => fallbackReason !== undefined).length} recorded fallbacks. Finished display descriptors use those exact mappings.`,
    )
    const glyphs = iconManifest.glyphs
    console.log(
      `Glyphs: ${glyphs.length}, of which ${['pack', 'minecraft', 'unifont'].map((source) => `${glyphs.filter((glyph) => glyph.source === source).length} ${source}`).join(', ')}; Unifont ${unifontPin.sha1} from asset index ${unifontPin.assetIndexId}.`,
    )
    const { generated, head, none } = meta.counts.icons
    console.log(
      `Icons from Minecraft ${release.version}: ${(((generated + head) / meta.counts.items) * 100).toFixed(1)}% pictured, ${none} show the rarity glyph.`,
    )
    console.log(`${meta.skipped.length} skipped entries are listed in ${dataFile('meta')}.`)
    // Warnings quote NEU text, so control characters are replaced before they reach
    // the terminal.
    for (const { file, reason } of result.warnings) {
      console.warn(`Warning: ${file}: ${reason}`.replaceAll(/\p{Cc}/gu, '?'))
    }
  } finally {
    // Checked on Windows, where Git marks its pack files read-only. The retries cover
    // a scanner that still holds a file open.
    for (const clone of clones) {
      await rm(clone, { recursive: true, force: true, maxRetries: 3 })
    }
  }
}

try {
  const { values, positionals } = parseArgs({
    options: { recorded: { type: 'boolean', default: false } },
    allowPositionals: true,
  })
  await run(positionals[0], values.recorded)
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
}
