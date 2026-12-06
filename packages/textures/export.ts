import type { BuildDependencies } from './build.ts';
import { copyFile, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { DATA_SOURCES } from '../importer/src/data-sources.ts';
import type { ArchiveSourceId } from '../importer/src/data-sources.ts';
import { ICON_MANIFEST_FILE, canonicalJson } from '../importer/src/manifest.ts';
import { resourceArchive } from '../importer/src/minecraft/resources.ts';
import { minecraftLicense } from '../importer/src/minecraft/sources.ts';
import { checkJar } from '../importer/src/minecraft/jar.ts';
import { acquireSources } from './acquire.ts';
import {
  atomicFile,
  checkOutputs,
  managedPath,
  managedRoot,
  regularBytes,
} from './assets.ts';
import { buildIcons } from './build.ts';
import { validateForRenderer } from './generate.ts';
import { writeGlyphs } from './glyphs.ts';
export type ExportLocations = {
  dataDirectory: string;
  cacheRoot: string;
  publicationRoot: string;
  outputRoot: string;
  jarSeed?: string;
};

/**
 * Exports checked finished assets and notices for development and application packaging.
 *
 * @remarks
 * Reads only `icon-manifest.json` and the notice files from the data directory, never the
 * snapshot. The manifest is validated without the snapshot's items: its agreement with
 * the snapshot (item coverage, display icons, source pins) is checked by the import
 * before it writes either file, not here. A manifest for another renderer descriptor is
 * refused before anything is written.
 */
export async function exportAssets(
  locations: ExportLocations,
  dependencies: BuildDependencies = {},
) {
  const manifest = validateForRenderer(
    JSON.parse(
      await readFile(join(locations.dataDirectory, ICON_MANIFEST_FILE), 'utf8'),
    ),
  );
  const outputRoot = await managedRoot(locations.outputRoot);
  if ((await readdir(outputRoot)).length) {
    throw new Error('Asset export requires an empty output directory.');
  }
  const cache = await managedRoot(locations.cacheRoot);
  const sourceCache = await managedRoot(await managedPath(cache, 'sources'));
  const jarName = `minecraft-${manifest.sources.minecraft.jarSha1}.jar`;
  if (locations.jarSeed) {
    const seed = await regularBytes(
      await managedRoot(dirname(locations.jarSeed)),
      basename(locations.jarSeed),
      64 * 1024 * 1024,
    );
    if (!seed) {
      throw new Error('Missing Minecraft jar seed.');
    }
    checkJar(seed, manifest.sources.minecraft.jarSha1);
    resourceArchive([seed]);
    minecraftLicense(seed);
    await atomicFile(sourceCache, jarName, seed);
  }
  const result = await buildIcons(manifest, locations, dependencies);
  // Empty generated manifests still need the official notices and glyph sheets.
  const source =
    result.source ??
    (await acquireSources(
      manifest.sources,
      sourceCache,
      dependencies.request,
      dependencies.downloadPolicy,
    ));
  // Annotated so that marking a source `archive` fails to compile until it is acquired.
  const archiveNotices: Readonly<Record<ArchiveSourceId, string>> =
    source.notices;
  const sourceNotices = await Promise.all(
    DATA_SOURCES.map(async (dataSource) => {
      const notice = await readFile(
        join(locations.dataDirectory, dataSource.noticeFile),
        'utf8',
      );
      if (
        dataSource.check === 'archive' &&
        notice !== archiveNotices[dataSource.id]
      ) {
        throw new Error(
          `The ${dataSource.name} notice differs from the acquired archive's; review notices during a source refresh.`,
        );
      }
      if (!notice.trim()) {
        throw new Error(`Missing ${dataSource.name} notice.`);
      }
      return { heading: dataSource.heading, notice };
    }),
  );
  const generated = await managedRoot(
    await managedPath(outputRoot, 'generated-icons'),
  );
  for (const output of result.outputs) {
    await copyFile(
      await managedPath(result.directory, output.file),
      await managedPath(generated, output.file),
    );
  }
  const checked = [];
  for (const recipe of manifest.recipes) {
    checked.push(...(await checkOutputs(manifest, recipe, generated)));
  }
  if (canonicalJson(checked) !== canonicalJson(result.outputs)) {
    throw new Error('Exported generated PNGs changed.');
  }
  // Glyphs are only cropped and scaled, so they skip the generated-icon cache.
  const glyphs = await writeGlyphs(manifest, source.resources, generated);
  const notices = await managedRoot(
    await managedPath(outputRoot, 'asset-notices'),
  );
  await writeFile(
    join(notices, 'index.txt'),
    [
      'Emerald asset notices',
      'NOT AN OFFICIAL MINECRAFT PRODUCT. NOT APPROVED BY OR ASSOCIATED WITH MOJANG OR MICROSOFT.',
      'Emerald is not endorsed by Hypixel. Official SkyBlock artwork is credited to Hypixel.',
      'Responsible maintainer: R0ckSolidSoftware',
      'Contact: https://github.com/R0ckSolidSoftware/Emerald/issues',
      ...DATA_SOURCES.flatMap((dataSource) => dataSource.credits(manifest)),
      'Legacy heads are loaded directly by the browser from textures.minecraft.net; no skin pixels are packaged.',
      `Renderer: Emerald icon renderer, revision ${manifest.renderer.revision}`,
      ...sourceNotices.flatMap(({ heading, notice }) => [heading, notice]),
    ].join('\n\n') + '\n',
  );
  return {
    generated: result.generated,
    reused: result.reused,
    pngs: result.outputs.length,
    glyphs: glyphs.length,
    remoteHeadsSkipped: manifest.coverage.remoteHeads,
  };
}
