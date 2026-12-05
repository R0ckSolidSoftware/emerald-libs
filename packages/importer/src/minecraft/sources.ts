import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { Value } from 'typebox/value';
import { HypixelReleaseSchema } from '@r0cksolid/emerald-core';
import type { HypixelRelease } from '@r0cksolid/emerald-core';
import { at, cachedDownload, fetchJson } from './download.ts';
import type { FetchBytes, FetchJson } from './download.ts';

/** Public metadata; only deliberate refreshes consult this endpoint. */
const PACK_API = 'https://api.hypixel.net/v2/resources/packs';
const PACK_CACHE = join(tmpdir(), 'emerald-hypixel');

/** Rejects malformed pins and URLs outside the exact deployment/format they name. */
function checkPin(pin: HypixelRelease): void {
  const expected = `https://resourcepacks.hypixel.net/SkyBlock/${pin.deployId}/${pin.packFormat}.zip`;
  if (!Value.Check(HypixelReleaseSchema, pin) || pin.url !== expected) {
    throw new Error('Invalid official Hypixel pack pin.');
  }
}

/** Selects the requested compatible SkyBlock format from public refresh metadata. */
export async function resolveHypixelRelease(
  packFormat: number,
  read: FetchJson = fetchJson,
): Promise<HypixelRelease> {
  const page = await read(PACK_API);
  const packs = at(page, 'packs');
  const pack = Array.isArray(packs)
    ? packs.find((entry) => at(entry, 'id') === 'SkyBlock')
    : undefined;
  const versions = at(pack, 'versions');
  const version = Array.isArray(versions)
    ? versions.find((entry) => at(entry, 'packFormat') === packFormat)
    : undefined;
  const pin = {
    deployId: at(pack, 'deployId'),
    packFormat,
    url: at(version, 'url'),
    sha1: at(version, 'hash'),
  };
  if (at(page, 'success') !== true || !Value.Check(HypixelReleaseSchema, pin)) {
    throw new Error(
      `Hypixel lists no usable SkyBlock pack for format ${packFormat}.`,
    );
  }
  checkPin(pin);
  return pin;
}

/** Downloads an official pack with a finite request lifetime and no redirects. */
const fetchArchive: FetchBytes = async (url) => {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(120_000),
    redirect: 'error',
  });
  if (!response.ok) {
    throw new Error(`${url} answered ${response.status}.`);
  }
  return new Uint8Array(await response.arrayBuffer());
};

/** Reads an exact original licence entry before a source is used. */
function archiveLicense(archive: Uint8Array, path: string): string {
  let found = false;
  const bytes = unzipSync(archive, {
    filter: (file) => {
      if (file.name !== path) {
        return false;
      }
      if (
        found ||
        file.size > 1024 * 1024 ||
        file.originalSize > 1024 * 1024 ||
        (file.compression === 0 && file.size !== file.originalSize)
      ) {
        throw new Error(`Invalid archive licence entry ${path}.`);
      }
      found = true;
      return true;
    },
  })[path];
  if (bytes && bytes.length > 1024 * 1024) {
    throw new Error(`Invalid archive licence entry ${path}.`);
  }
  const license =
    bytes && new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (!license?.trim()) {
    throw new Error(`The archive has no readable ${path}.`);
  }
  return license;
}

/** Retains the original embedded jar notice; Minecraft's EULA also applies separately. */
export function minecraftLicense(jar: Uint8Array): string {
  return archiveLicense(jar, 'META-INF/LICENSE');
}

/** Retains GNU Unifont's original licence, which its zip carries, after the caller verifies it. */
export function unifontLicense(zip: Uint8Array): string {
  return archiveLicense(zip, 'LICENSE.txt');
}

/** Retains the original Hypixel notice after the caller verifies the pinned archive. */
export function hypixelLicense(pack: Uint8Array): string {
  return archiveLicense(pack, 'LICENSE');
}

/**
 * Gets the pinned pack through its cache and reads its original licence.
 *
 * @param pin - The recorded pack.
 * @param read - Fetches the archive; tests supply synthetic bytes.
 * @param cache - Where downloads are kept, named by SHA-1.
 * @returns The pin, the checked archive and its licence.
 * @throws Error when the pin is malformed, the download fails or does not match the pin,
 * or the archive has no readable licence.
 */
export async function acquireHypixel(
  pin: HypixelRelease,
  read: FetchBytes = fetchArchive,
  cache = PACK_CACHE,
) {
  checkPin(pin);
  const archive = await cachedDownload(
    { name: `hypixel-${pin.sha1}.zip`, url: pin.url, sha1: pin.sha1 },
    cache,
    read,
  );
  return { pin, archive, license: hypixelLicense(archive) };
}
