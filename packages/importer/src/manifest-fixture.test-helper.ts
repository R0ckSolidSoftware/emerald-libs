import type { IconResolution } from './icons.ts';
import { createManifest, type IconSources } from './manifest.ts';
import {
  FIXTURE_SOURCES,
  FIXTURE_UNIFONT,
} from './minecraft/mojang-fixture.test-helper.ts';
import type { UnifontRelease } from './minecraft/unifont.ts';

/** What {@link fixtureManifest} builds a manifest from; the renderer, glyphs and digits pass through. */
type FixtureManifestInput = NonNullable<
  Parameters<typeof createManifest>[4]
> & {
  /** Each item's resolved picture, keyed by item id; none by default. */
  readonly items?: Readonly<Record<string, IconResolution>>;
  /** The source pins; {@link FIXTURE_SOURCES} by default. */
  readonly sources?: IconSources;
  /** The Unifont pin; {@link FIXTURE_UNIFONT} by default. */
  readonly unifont?: UnifontRelease;
};

/**
 * Builds a manifest for a test that needs one, under the fixture pins unless it names others.
 * Tests of {@link createManifest}'s own error modes call it directly, since a record cannot
 * hold a duplicate or missing item.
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
