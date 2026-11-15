import type { IconManifest } from './manifest.ts';
import { assetObjectUrl } from './minecraft/unifont.ts';

/**
 * One upstream source of the snapshot or its pictures, and how its notice travels.
 *
 * @remarks
 * The CLI reads a checkout source's notice from its checkout. How it obtains any other
 * source's notice is acquisition, which differs per source, so it is not recorded here:
 * the CLI supplies one notice per such source ID.
 */
type DataSource = {
  /** The key the importer's notices and the export's checks use. */
  readonly id: string;
  /** The source as an error message names it. */
  readonly name: string;
  /** The file beside the snapshot that holds its original notice. */
  readonly noticeFile: string;
  /** The line above its notice in the asset `index.txt`. */
  readonly heading: string;
  /** Its credit lines in the asset `index.txt`, from the manifest's recorded pins. */
  readonly credits: (manifest: IconManifest) => readonly string[];
  /**
   * How the asset export checks the committed notice: `archive` requires it to equal the
   * notice in the acquired archive, `present` only that it is not blank.
   */
  readonly check: 'archive' | 'present';
  /** A git checkout source: where the command clones it from. */
  readonly repository?: string;
};

/**
 * The sources whose notice travels with the data, in the order the asset `index.txt` lists
 * both their credit lines and their notices. Adding one makes the CLI and the export handle
 * it. The CLI reads a checkout source's notice from its checkout; for any other source it
 * fails to compile until it supplies the notice.
 *
 * @remarks
 * The collections resource has a pin and no notice, so it has no entry.
 */
export const DATA_SOURCES = [
  {
    id: 'neu',
    name: 'NEU',
    noticeFile: 'LICENSE',
    heading: 'NEU MIT notice',
    credits: ({ sources }) => [
      `NEU source: https://github.com/NotEnoughUpdates/NotEnoughUpdates-REPO/tree/${sources.neuRevision}`,
    ],
    // The importer reads it from its clone; the export acquires nothing to compare with.
    check: 'present',
    repository: 'https://github.com/NotEnoughUpdates/NotEnoughUpdates-REPO.git',
  },
  {
    id: 'skyshards',
    name: 'SkyShards',
    noticeFile: 'LICENSE.skyshards',
    heading:
      'SkyShards MIT notice, for the shard fusion data and Attribute Menu text from https://github.com/Campionnn/SkyShards',
    // SkyShards supplies the shard records, not pictures, so only its notice travels.
    credits: () => [],
    check: 'present',
    repository: 'https://github.com/Campionnn/SkyShards.git',
  },
  {
    id: 'skyshards-greenhouse',
    name: 'SkyShards-Greenhouse',
    noticeFile: 'LICENSE.skyshards-greenhouse',
    heading:
      'SkyShards-Greenhouse MIT notice, for the Greenhouse plant data from https://github.com/Campionnn/SkyShards-Greenhouse',
    // Like SkyShards, it supplies records, not pictures.
    credits: () => [],
    check: 'present',
    repository: 'https://github.com/Campionnn/SkyShards-Greenhouse.git',
  },
  {
    id: 'minecraft',
    name: 'Minecraft',
    noticeFile: 'LICENSE.minecraft',
    heading: 'Original Minecraft notice',
    credits: ({ sources: { minecraft } }) => [
      `Minecraft ${minecraft.version}: ${minecraft.jarUrl} (SHA-1 ${minecraft.jarSha1})`,
      'Minecraft EULA: https://www.minecraft.net/en-us/eula',
      'Minecraft Usage Guidelines: https://www.minecraft.net/en-us/usage-guidelines',
    ],
    check: 'archive',
  },
  {
    id: 'hypixel',
    name: 'Hypixel',
    noticeFile: 'LICENSE.hypixel',
    heading: 'Original Hypixel licence and credit',
    credits: ({ sources: { hypixel } }) => [
      `Hypixel SkyBlock pack: ${hypixel.url} (SHA-1 ${hypixel.sha1})`,
    ],
    check: 'archive',
  },
  {
    id: 'unifont',
    name: 'Unifont',
    noticeFile: 'LICENSE.unifont',
    heading: 'Original GNU Unifont licence',
    credits: ({ sources, unifont }) => [
      `GNU Unifont, as Minecraft ${sources.minecraft.version} ships it in asset index ${unifont.assetIndexId} (SHA-1 ${unifont.assetIndexSha1}): ${assetObjectUrl(unifont.sha1)} (SHA-1 ${unifont.sha1}). Glyph PNGs drawn from its bitmaps stay under its font licence below: the SIL Open Font License 1.1, or the GNU GPL version 2 or later with the font embedding exception.`,
    ],
    // Glyphs are drawn from bitmaps the manifest holds, so the zip is never acquired by the
    // export: its notice is the one the importer read from the verified zip.
    check: 'present',
  },
] as const satisfies readonly DataSource[];

/** One entry of {@link DATA_SOURCES}. */
type Entry = (typeof DATA_SOURCES)[number];

/** The ID of one data source in {@link DATA_SOURCES}. */
export type SourceId = Entry['id'];

/** The name of one data source in {@link DATA_SOURCES}. */
export type SourceName = Entry['name'];

/**
 * The sources whose notice the asset export compares with an acquired archive's; the
 * export's acquisition must return a notice for each.
 */
export type ArchiveSourceId = Extract<Entry, { check: 'archive' }>['id'];

/** The sources the command clones from a git repository and records the revision of. */
export type CheckoutSourceId = Extract<Entry, { repository: string }>['id'];

/** One original notice per data source, as text or the bytes read from its source. */
export type SourceNotices = Readonly<Record<SourceId, string | Uint8Array>>;
