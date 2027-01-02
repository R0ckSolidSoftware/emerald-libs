import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { syntheticArchive } from '../../importer/src/sources/minecraft/archive-fixture.test-helper.ts'
import { DATA_SOURCES } from '../../importer/src/data-sources.ts'
import type { SourceName } from '../../importer/src/data-sources.ts'
import { ICON_MANIFEST_FILE, RENDERER } from '../../importer/src/icons/manifest.ts'
import type { Renderer } from '../../importer/src/icons/manifest.ts'
import { FIXTURE_SOURCES, fixtureManifest } from '../../importer/src/icons/manifest-fixture.test-helper.ts'
import type { RenderingRecipe } from '../../importer/src/sources/minecraft/recipes.ts'
import type { ArchiveRequest } from './acquire.ts'

/**
 * The original notice the fixture commits for a data source. The synthetic jar and pack
 * embed the same text, so the export's archive check passes.
 */
export const fixtureNotice = (name: SourceName) => `Original ${name} fixture notice`

/**
 * Creates original synthetic archive/data inputs for public export and failed-package checks.
 *
 * @param renderer - The renderer descriptor the manifest's ids name.
 */
export async function exportFixture(root: string, missingTexture = false, renderer: Renderer = RENDERER) {
  const dataDirectories = { core: join(root, 'data/core'), icons: join(root, 'data/icons') }
  await mkdir(dataDirectories.core, { recursive: true })
  await mkdir(dataDirectories.icons)
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAGElEQVQImWP4LyL3X8PIpoEBBKJS8v4DADJYBXLV0CnmAAAAAElFTkSuQmCC',
    'base64',
  )
  const jar = syntheticArchive({
    'META-INF/LICENSE': fixtureNotice('Minecraft'),
    'assets/minecraft/textures/item/diamond.png': png,
  })
  const pack = syntheticArchive({ LICENSE: fixtureNotice('Hypixel') })
  const sha1 = (bytes: Uint8Array) => createHash('sha1').update(bytes).digest('hex')
  const sources = {
    ...FIXTURE_SOURCES,
    minecraft: {
      ...FIXTURE_SOURCES.minecraft,
      jarSha1: sha1(jar),
      jarUrl: `https://piston-data.mojang.com/v1/objects/${sha1(jar)}/client.jar`,
    },
    hypixel: { ...FIXTURE_SOURCES.hypixel, sha1: sha1(pack) },
  }
  const recipe: RenderingRecipe = {
    frame: 0,
    glint: false,
    parts: [
      {
        kind: 'sprite',
        model: 'minecraft:item/diamond',
        layers: [
          {
            texture: missingTexture ? 'minecraft:item/missing' : 'minecraft:item/diamond',
            atlas: 'minecraft:items',
          },
        ],
      },
    ],
  }
  const manifest = fixtureManifest({
    items: {
      DIAMOND: { icon: { kind: 'generated', recipe } },
      HEAD: { icon: { kind: 'head', skin: 'b'.repeat(64) } },
    },
    sources,
    renderer,
  })
  await writeFile(join(dataDirectories.icons, ICON_MANIFEST_FILE), JSON.stringify(manifest))
  for (const { name, noticeFile, packages } of DATA_SOURCES) {
    for (const to of packages) {
      await writeFile(join(dataDirectories[to], noticeFile), fixtureNotice(name))
    }
  }
  // Typed by name: the core's declaration build checks every file in the root tsconfig,
  // and an inferred `Response` from undici-types can't be named there.
  const request: ArchiveRequest = async (url) => {
    if (![sources.minecraft.jarUrl, sources.hypixel.url].includes(url)) {
      throw new Error(`Unexpected fixture acquisition: ${url}`)
    }
    return new Response(new Uint8Array(url === sources.minecraft.jarUrl ? jar : pack))
  }
  return {
    manifest,
    png,
    jar,
    pack,
    sources,
    locations: {
      dataDirectories,
      cacheRoot: join(root, 'cache'),
      publicationRoot: join(root, 'published'),
      outputRoot: join(root, 'export'),
    },
    request,
  }
}
