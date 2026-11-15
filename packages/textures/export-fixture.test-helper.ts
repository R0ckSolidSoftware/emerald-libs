import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { syntheticArchive } from '../importer/src/minecraft/archive-fixture.test-helper.ts';
import { DATA_SOURCES, type SourceName } from '../importer/src/data-sources.ts';
import {
  ICON_MANIFEST_FILE,
  RENDERER,
  createManifest,
  type Renderer,
} from '../importer/src/manifest.ts';
import { FIXTURE_UNIFONT } from '../importer/src/minecraft/mojang-fixture.test-helper.ts';
import type { RenderingRecipe } from '../importer/src/minecraft/recipes.ts';
import type { ArchiveRequest } from './acquire.ts';

/**
 * The original notice the fixture commits for a data source. The synthetic jar and pack
 * embed the same text, so the export's archive check passes.
 */
export const fixtureNotice = (name: SourceName) =>
  `Original ${name} fixture notice`;

/**
 * Creates original synthetic archive/data inputs for public export and failed-package checks.
 *
 * @param renderer - The renderer descriptor the manifest's ids name.
 */
export async function exportFixture(
  root: string,
  missingTexture = false,
  renderer: Renderer = RENDERER,
) {
  const dataDirectory = join(root, 'data');
  await mkdir(dataDirectory, { recursive: true });
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAGElEQVQImWP4LyL3X8PIpoEBBKJS8v4DADJYBXLV0CnmAAAAAElFTkSuQmCC',
    'base64',
  );
  const jar = syntheticArchive({
    'META-INF/LICENSE': fixtureNotice('Minecraft'),
    'assets/minecraft/textures/item/diamond.png': png,
  });
  const pack = syntheticArchive({ LICENSE: fixtureNotice('Hypixel') });
  const sha1 = (bytes: Uint8Array) =>
    createHash('sha1').update(bytes).digest('hex');
  const sources = {
    neuRevision: 'a'.repeat(40),
    minecraft: {
      version: '26.3',
      jarSha1: sha1(jar),
      jarUrl: `https://piston-data.mojang.com/v1/objects/${sha1(jar)}/client.jar`,
    },
    hypixel: {
      deployId: 'b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b',
      packFormat: 97,
      sha1: sha1(pack),
      url: 'https://resourcepacks.hypixel.net/SkyBlock/b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b/97.zip',
    },
  };
  const recipe: RenderingRecipe = {
    frame: 0,
    glint: false,
    parts: [
      {
        kind: 'sprite',
        model: 'minecraft:item/diamond',
        layers: [
          {
            texture: missingTexture
              ? 'minecraft:item/missing'
              : 'minecraft:item/diamond',
            atlas: 'minecraft:items',
          },
        ],
      },
    ],
  };
  const manifest = createManifest(
    ['DIAMOND', 'HEAD'],
    new Map([
      ['DIAMOND', { icon: { kind: 'generated' as const, recipe } }],
      ['HEAD', { icon: { kind: 'head' as const, skin: 'b'.repeat(64) } }],
    ]),
    sources,
    FIXTURE_UNIFONT,
    { renderer },
  );
  await writeFile(
    join(dataDirectory, ICON_MANIFEST_FILE),
    JSON.stringify(manifest),
  );
  for (const { name, noticeFile } of DATA_SOURCES)
    await writeFile(join(dataDirectory, noticeFile), fixtureNotice(name));
  // Typed by name: the core's declaration build checks every file in the root tsconfig,
  // and an inferred `Response` from undici-types can't be named there.
  const request: ArchiveRequest = async (url) => {
    if (![sources.minecraft.jarUrl, sources.hypixel.url].includes(url))
      throw new Error(`Unexpected fixture acquisition: ${url}`);
    return new Response(
      new Uint8Array(url === sources.minecraft.jarUrl ? jar : pack),
    );
  };
  return {
    manifest,
    png,
    jar,
    pack,
    sources,
    locations: {
      dataDirectory,
      cacheRoot: join(root, 'cache'),
      publicationRoot: join(root, 'published'),
      outputRoot: join(root, 'export'),
    },
    request,
  };
}
