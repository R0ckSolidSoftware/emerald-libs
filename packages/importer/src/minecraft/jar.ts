import { unzipSync } from 'fflate';
import type { Meta } from '@r0cksolid/emerald-core';
import type { JarJson } from './definitions.ts';
import {
  at,
  cachedDownload,
  checkSha1,
  fetchBytes,
  type FetchBytes,
} from './download.ts';
import { MINECRAFT_CACHE, versionJson } from './mojang.ts';

/** The client jar of one Minecraft release, as the snapshot's meta pins it. */
export type MinecraftRelease = Meta['minecraft'];

/**
 * Looks up a release's client jar in Mojang's version manifest.
 *
 * @param version - Such as `26.3`.
 * @param fetch - Fetches bytes.
 * @returns The jar's address and SHA-1.
 * @throws Error when the version is not listed, its version JSON is not Mojang's, or its
 * entry has no usable client jar.
 */
export async function resolveRelease(
  version: string,
  fetch: FetchBytes = fetchBytes,
): Promise<MinecraftRelease> {
  const client = at(await versionJson(version, fetch), 'downloads', 'client');
  const jarUrl = at(client, 'url');
  const jarSha1 = at(client, 'sha1');
  if (
    typeof jarUrl !== 'string' ||
    !jarUrl.startsWith('https://piston-data.mojang.com/') ||
    typeof jarSha1 !== 'string' ||
    !/^[0-9a-f]{40}$/.test(jarSha1)
  ) {
    throw new Error(`Minecraft ${version} lists no client jar from Mojang.`);
  }
  return { version, jarUrl, jarSha1 };
}

/**
 * Checks that a jar is the one a pin names.
 *
 * @param jar - The jar's bytes.
 * @param sha1 - The pinned SHA-1.
 * @throws Error when the bytes have another SHA-1.
 */
export function checkJar(jar: Uint8Array, sha1: string): void {
  checkSha1(jar, sha1, 'The Minecraft jar');
}

/**
 * Gets a release's client jar through a cache directory.
 *
 * @remarks
 * The jar comes only from Mojang, as the EULA asks of game downloads, and is checked
 * against the pin before it is kept or used; see {@link cachedDownload}.
 *
 * @param release - The pinned release.
 * @param cache - Where downloads are kept, named by SHA-1; the system's temporary
 * directory by default.
 * @returns The checked jar.
 * @throws Error when the download fails or the jar does not match the pin.
 */
export async function downloadJar(
  release: MinecraftRelease,
  cache = MINECRAFT_CACHE,
): Promise<Uint8Array> {
  return cachedDownload(
    {
      name: `minecraft-${release.jarSha1}.jar`,
      url: release.jarUrl,
      sha1: release.jarSha1,
    },
    cache,
    fetchBytes,
  );
}

/** Where the jar keeps the files Minecraft reads. */
const ASSETS = 'assets/minecraft/';

/**
 * Reads the item and model definitions of a client jar.
 *
 * @param jar - The jar's bytes.
 * @returns A reader for JSON under `assets/minecraft/`; each file is parsed on first use.
 */
export function jarJson(jar: Uint8Array): JarJson {
  const files = unzipSync(jar, {
    filter: (file) =>
      file.name.startsWith(`${ASSETS}items/`) ||
      file.name.startsWith(`${ASSETS}models/`),
  });
  const decoder = new TextDecoder();
  const parsed = new Map<string, unknown>();
  return (path) => {
    if (!parsed.has(path)) {
      const bytes = files[`${ASSETS}${path}`];
      parsed.set(path, bytes && JSON.parse(decoder.decode(bytes)));
    }
    return parsed.get(path);
  };
}
