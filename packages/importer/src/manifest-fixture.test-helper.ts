import type { IconResolution } from './icons.ts';
import { createManifest } from './manifest.ts';
import type { IconSources, ManifestOptions } from './manifest.ts';
import type { UnifontRelease } from './minecraft/unifont.ts';

/** Source pins whose hashes name no real archive; a test that serves archives overrides the hashes. */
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

/** A Unifont pin whose hashes name no real download. */
export const FIXTURE_UNIFONT: UnifontRelease = {
  assetIndexId: '34',
  assetIndexSha1: 'd'.repeat(40),
  sha1: 'e'.repeat(40),
};

/** What {@link fixtureManifest} builds a manifest from; the {@link ManifestOptions} pass through. */
type FixtureManifestInput = ManifestOptions & {
  /** Each item's resolved picture, keyed by item id; none by default. */
  readonly items?: Readonly<Record<string, IconResolution>>;
  /** The source pins; {@link FIXTURE_SOURCES} by default. */
  readonly sources?: IconSources;
  /** The Unifont pin; {@link FIXTURE_UNIFONT} by default. */
  readonly unifont?: UnifontRelease;
};

/**
 * Builds a manifest for a test that needs one, under the fixture pins unless it names others.
 * Tests of {@link createManifest}'s own error modes call it directly instead, so each failure
 * is pinned to the factory's own arguments; a record could not hold a duplicate or missing
 * item anyway.
 *
 * @param input - The items, any other pins and the options; see {@link FixtureManifestInput}.
 * @returns The validated manifest.
 */
export function fixtureManifest({
  items = {},
  sources = FIXTURE_SOURCES,
  unifont = FIXTURE_UNIFONT,
  ...options
}: FixtureManifestInput) {
  return createManifest(
    Object.keys(items),
    new Map(Object.entries(items)),
    sources,
    unifont,
    options,
  );
}
