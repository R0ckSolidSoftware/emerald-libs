import type { BuildDependencies } from './build.ts';
import { copyFile, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import {
  DATA_SOURCES,
  type ArchiveSourceId,
} from '../importer/src/data-sources.ts';
import { canonicalJson, validateManifest } from '../importer/src/manifest.ts';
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
export type ExportLocations = {
  dataDirectory: string;
  cacheRoot: string;
  publicationRoot: string;
  outputRoot: string;
  rendererLicensePath: string;
  jarSeed?: string;
};

/**
 * Exports checked finished assets and notices for development and application packaging.
 *
 * @remarks
 * Reads only `icon-manifest.json` and the notice files from the data directory, never the
 * snapshot. The manifest is validated without the snapshot's items: its agreement with
 * the snapshot (item coverage, display icons, source pins) is checked by the import
 * before it writes either file, not here.
 */
export async function exportAssets(
  locations: ExportLocations,
  dependencies: BuildDependencies = {},
) {
  const manifest = validateManifest(
    JSON.parse(
      await readFile(
        join(locations.dataDirectory, 'icon-manifest.json'),
        'utf8',
      ),
    ),
  );
  const outputRoot = await managedRoot(locations.outputRoot);
  if ((await readdir(outputRoot)).length)
    throw new Error('Asset export requires an empty output directory.');
  const cache = await managedRoot(locations.cacheRoot);
  const sourceCache = await managedRoot(await managedPath(cache, 'sources'));
  const jarName = `minecraft-${manifest.sources.minecraft.jarSha1}.jar`;
  if (locations.jarSeed) {
    const seed = await regularBytes(
      await managedRoot(dirname(locations.jarSeed)),
      basename(locations.jarSeed),
      64 * 1024 * 1024,
    );
    if (!seed) throw new Error('Missing Minecraft jar seed.');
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
      )
        throw new Error(
          `The ${dataSource.name} notice differs from the acquired archive's; review notices during a source refresh.`,
        );
      if (!notice.trim()) throw new Error(`Missing ${dataSource.name} notice.`);
      return { heading: dataSource.heading, notice };
    }),
  );
  const rendererLicense = await readFile(locations.rendererLicensePath, 'utf8');
  if (!rendererLicense.trim()) throw new Error('Missing renderer notice.');
  const generated = await managedRoot(
    await managedPath(outputRoot, 'generated-icons'),
  );
  for (const output of result.outputs)
    await copyFile(
      await managedPath(result.directory, output.file),
      await managedPath(generated, output.file),
    );
  const checked = [];
  for (const recipe of manifest.recipes)
    checked.push(...(await checkOutputs(manifest, recipe, generated)));
  if (canonicalJson(checked) !== canonicalJson(result.outputs))
    throw new Error('Exported generated PNGs changed.');
  // Glyphs are only cropped and scaled, so they need neither the renderer nor its cache.
  const glyphs = manifest.glyphs.length
    ? await (
        await import('./glyphs.ts')
      ).writeGlyphs(manifest, source.resources, generated)
    : [];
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
      `Renderer: ${manifest.renderer.name} ${manifest.renderer.version}; MPL-2.0; unmodified upstream source: https://github.com/ewanhowell5195/block-model-renderer/tree/9a1c65bf69b4cf13c4154abb0b658930a665ef9b`,
      `Renderer package integrity: ${manifest.renderer.integrity}`,
      `Renderer lock SHA-256: ${manifest.renderer.dependencyLockSha256}; qualified image: ${manifest.renderer.imageSha256}`,
      ...sourceNotices.flatMap(({ heading, notice }) => [heading, notice]),
      'Renderer MPL-2.0 notice',
      rendererLicense,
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
