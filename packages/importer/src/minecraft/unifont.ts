import { unzipSync } from 'fflate';
import type { Meta } from '@r0cksolid/emerald-core';
import {
  at,
  cachedDownload,
  checkSha1,
  fetchBytes,
  parseJson,
} from './download.ts';
import type { FetchBytes } from './download.ts';
import { MINECRAFT_CACHE, PISTON_META, versionJson } from './mojang.ts';

/** GNU Unifont as a Minecraft release ships it, as the snapshot's meta pins it. */
export type UnifontRelease = Meta['unifont'];

/** Unifont's bitmaps by code point: 16 rows of hex digits, 8 to 32 pixels wide. */
export type UnifontBitmaps = ReadonlyMap<number, string>;

/** The asset index object the game's `minecraft:include/unifont` font reads by default. */
const UNIFONT_OBJECT = 'minecraft/font/unifont.zip';

/** The largest `.hex` file read from the zip; Unifont 17's is about 7.7 MB. */
export const MAX_HEX_BYTES = 32 * 1024 * 1024;

/**
 * One line of a `.hex` file, upper-cased: a code point, then 16 rows of 2, 4, 6 or 8 hex
 * digits, so 8 to 32 pixels wide.
 */
const HEX_LINE = /^([0-9A-F]{4,6}):((?:[0-9A-F]{32}){1,4})$/;

/**
 * Names where Mojang serves an asset object, such as the Unifont zip.
 *
 * @param sha1 - The object's hash.
 * @returns Its download address.
 */
export function assetObjectUrl(sha1: string): string {
  return `https://resources.download.minecraft.net/${sha1.slice(0, 2)}/${sha1}`;
}

/**
 * Names where Mojang serves an asset index.
 *
 * @param sha1 - The index's SHA-1.
 * @param id - The index's id, such as `34`.
 * @returns Its download address.
 */
function assetIndexUrl(sha1: string, id: string): string {
  return `${PISTON_META}v1/packages/${sha1}/${id}.json`;
}

/**
 * Finds a release's Unifont through its version JSON and asset index.
 *
 * @param version - Such as `26.3`.
 * @param fetch - Fetches bytes; the asset index's SHA-1 is checked before it is read.
 * @returns The asset index's id and SHA-1, and the zip's object hash.
 * @throws Error when the version is not listed, its version JSON is not Mojang's, it lists
 * no asset index from Mojang, the index does not match its SHA-1, or it lists no Unifont.
 */
export async function resolveUnifont(
  version: string,
  fetch: FetchBytes = fetchBytes,
): Promise<UnifontRelease> {
  const index = at(await versionJson(version, fetch), 'assetIndex');
  const assetIndexId = at(index, 'id');
  const assetIndexSha1 = at(index, 'sha1');
  if (
    typeof assetIndexId !== 'string' ||
    !/^[0-9A-Za-z._-]+$/.test(assetIndexId) ||
    typeof assetIndexSha1 !== 'string' ||
    !/^[0-9a-f]{40}$/.test(assetIndexSha1) ||
    at(index, 'url') !== assetIndexUrl(assetIndexSha1, assetIndexId)
  ) {
    throw new Error(`Minecraft ${version} lists no asset index from Mojang.`);
  }
  const indexBytes = await fetch(assetIndexUrl(assetIndexSha1, assetIndexId));
  checkSha1(indexBytes, assetIndexSha1, `Asset index ${assetIndexId}`);
  const sha1 = at(parseJson(indexBytes), 'objects', UNIFONT_OBJECT, 'hash');
  if (typeof sha1 !== 'string' || !/^[0-9a-f]{40}$/.test(sha1)) {
    throw new Error(`Asset index ${assetIndexId} lists no ${UNIFONT_OBJECT}.`);
  }
  return { assetIndexId, assetIndexSha1, sha1 };
}

/**
 * Gets a release's Unifont zip from Mojang through a cache directory.
 *
 * @param release - The pinned Unifont.
 * @param cache - Where downloads are kept, named by SHA-1; beside the client jars by default.
 * @returns The zip, checked against the pin, cached or not; see {@link cachedDownload}.
 * @throws Error when the download fails or the zip does not match the pin.
 */
export async function downloadUnifont(
  release: UnifontRelease,
  cache = MINECRAFT_CACHE,
): Promise<Uint8Array> {
  return cachedDownload(
    {
      name: `unifont-${release.sha1}.zip`,
      url: assetObjectUrl(release.sha1),
      sha1: release.sha1,
    },
    cache,
    fetchBytes,
  );
}

/**
 * Reads every bitmap of the zip's `.hex` files, as the game's `unihex` provider does.
 *
 * @param zip - The verified Unifont zip.
 * @returns Each code point's bitmap, in upper-case hex; of the files, in name order, the
 * first to define a code point wins.
 * @throws Error when the zip has no `.hex` file, one is too large, or a line is malformed.
 */
export function readUnifont(zip: Uint8Array): UnifontBitmaps {
  const files = unzipSync(zip, {
    filter: (file) => {
      if (!file.name.endsWith('.hex')) {
        return false;
      }
      if (file.originalSize > MAX_HEX_BYTES) {
        throw new Error(`Unifont's ${file.name} is too large.`);
      }
      return true;
    },
  });
  const entries = Object.entries(files).sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  if (!entries.length) {
    throw new Error('The Unifont zip has no .hex file.');
  }
  const decoder = new TextDecoder('utf-8', { fatal: true });
  return entries
    .flatMap(([name, bytes]) =>
      decoder
        .decode(bytes)
        .split('\n')
        .flatMap((raw, index): [number, string][] => {
          const line = raw.trim().toUpperCase();
          if (!line) {
            return [];
          }
          const match = HEX_LINE.exec(line);
          if (!match?.[1] || !match[2]) {
            throw new Error(
              `Unifont's ${name} line ${index + 1} is malformed.`,
            );
          }
          return [[Number.parseInt(match[1], 16), match[2]]];
        }),
    )
    .reduce(
      (bitmaps, [code, bits]) =>
        bitmaps.has(code) ? bitmaps : bitmaps.set(code, bits),
      new Map<number, string>(),
    );
}
