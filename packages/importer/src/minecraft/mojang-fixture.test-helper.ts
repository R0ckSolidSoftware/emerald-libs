import { createHash } from 'node:crypto';
import { strToU8 } from 'fflate';
import type { IconSources } from '../manifest.ts';
import type { FetchBytes } from './download.ts';
import type { UnifontRelease } from './unifont.ts';

/** Source pins for manifests whose archives are never downloaded. */
export const FIXTURE_SOURCES: IconSources = {
  neuRevision: 'a'.repeat(40),
  minecraft: {
    version: '26.3',
    jarUrl: `https://piston-data.mojang.com/v1/objects/${'b'.repeat(40)}/client.jar`,
    jarSha1: 'b'.repeat(40),
  },
  hypixel: {
    deployId: 'b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b',
    packFormat: 97,
    url: 'https://resourcepacks.hypixel.net/SkyBlock/b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b/97.zip',
    sha1: 'c'.repeat(40),
  },
};

/** A Unifont pin for manifests whose Unifont is never downloaded. */
export const FIXTURE_UNIFONT: UnifontRelease = {
  assetIndexId: '34',
  assetIndexSha1: 'd'.repeat(40),
  sha1: 'e'.repeat(40),
};

/** Where {@link mojangFetch}'s manifest says Minecraft 26.3's version JSON is. */
export const VERSION_URL =
  'https://piston-meta.mojang.com/v1/packages/x/26.3.json';

/**
 * Serves Mojang's version manifest, listing 26.3 at {@link VERSION_URL} with its SHA-1,
 * that version's JSON, and any further pages.
 *
 * @param version - The version JSON.
 * @param entry - Overrides for the manifest's entry, such as another address or SHA-1.
 * @param pages - Further bodies by address, such as an asset index.
 * @returns A fetch that answers only those addresses.
 */
export function mojangFetch(
  version: unknown,
  entry: object = {},
  pages: Readonly<Record<string, Uint8Array>> = {},
): FetchBytes {
  const versionBytes = strToU8(JSON.stringify(version));
  const sha1 = createHash('sha1').update(versionBytes).digest('hex');
  const served: Record<string, Uint8Array> = {
    'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json': strToU8(
      JSON.stringify({
        versions: [{ id: '26.3', url: VERSION_URL, sha1, ...entry }],
      }),
    ),
    [VERSION_URL]: versionBytes,
    ...pages,
  };
  return async (url) => {
    const page = served[url];
    if (!page) throw new Error(`Unexpected request for ${url}.`);
    return page;
  };
}
