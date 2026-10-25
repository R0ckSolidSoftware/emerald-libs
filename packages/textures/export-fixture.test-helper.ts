import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { syntheticArchive } from '../importer/src/minecraft/archive-fixture.test-helper.ts';
import { DATA_SOURCES, type SourceName } from '../importer/src/data-sources.ts';
import { displayIcons } from '../importer/src/display-icons.ts';
import { createManifest } from '../importer/src/manifest.ts';
import { FIXTURE_UNIFONT } from '../importer/src/minecraft/mojang-fixture.test-helper.ts';
import { SCHEMA_VERSION, type Meta, type Snapshot } from '../core/src/index.ts';
import type { RenderingRecipe } from '../importer/src/minecraft/recipes.ts';

/**
 * The original notice the fixture commits for a data source. The synthetic jar and pack
 * embed the same text, so the export's archive check passes.
 */
export const fixtureNotice = (name: SourceName) =>
  `Original ${name} fixture notice`;

/** Creates original synthetic archive/data inputs for public export and failed-package checks. */
export async function exportFixture(root: string, missingTexture = false) {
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
        gui: { rotation: [0, 0, 0], translation: [0, 0, 0], scale: [1, 1, 1] },
        lighting: 'front',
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
  );
  const icons = displayIcons(manifest);
  const snapshot: Snapshot = {
    schemaVersion: SCHEMA_VERSION,
    items: ['DIAMOND', 'HEAD'].map((id) => {
      const icon = icons.get(id);
      if (!icon) throw new Error(`Missing fixture mapping: ${id}`);
      return {
        id,
        displayName: id,
        rarity: 'COMMON',
        lore: [],
        wikiLinks: [],
        icon,
      };
    }),
    recipes: [],
    dropSources: [],
    shards: [],
    glyphs: {},
    stats: {},
  };
  const meta: Meta = {
    schemaVersion: SCHEMA_VERSION,
    ...sources,
    unifont: FIXTURE_UNIFONT,
    importedAt: '2026-10-03T00:00:00Z',
    neuCommitDate: '2026-10-01T00:00:00Z',
    skyshardsRevision: '5ky5hard50000000000000000000000000000001',
    skyshardsCommitDate: '2026-09-30T00:00:00Z',
    counts: {
      items: 2,
      dropSources: 0,
      shards: 0,
      recipes: { craft: 0, forge: 0, kat: 0, npc: 0, trade: 0 },
      incompleteRecipes: 0,
      icons: { generated: 1, head: 1, none: 0 },
    },
    skipped: [],
  };
  for (const [name, value] of [
    ['snapshot.json', snapshot],
    ['snapshot.meta.json', meta],
    ['icon-manifest.json', manifest],
  ] as const)
    await writeFile(join(dataDirectory, name), JSON.stringify(value));
  for (const { name, noticeFile } of DATA_SOURCES)
    await writeFile(join(dataDirectory, noticeFile), fixtureNotice(name));
  await writeFile(
    join(dataDirectory, 'renderer.txt'),
    'Original renderer fixture notice',
  );
  return {
    manifest,
    png,
    jar,
    pack,
    recipe,
    sources,
    locations: {
      dataDirectory,
      cacheRoot: join(root, 'cache'),
      publicationRoot: join(root, 'published'),
      outputRoot: join(root, 'export'),
      rendererLicensePath: join(dataDirectory, 'renderer.txt'),
    },
    request: async (url: string) => {
      if (![sources.minecraft.jarUrl, sources.hypixel.url].includes(url))
        throw new Error(`Unexpected fixture acquisition: ${url}`);
      return new Response(
        new Uint8Array(url === sources.minecraft.jarUrl ? jar : pack),
      );
    },
  };
}
