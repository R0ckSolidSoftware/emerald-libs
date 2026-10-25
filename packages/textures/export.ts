import type { BuildDependencies } from './build.ts';
import { copyFile, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { readIconBuildInput } from '../importer/src/build-input.ts';
import { canonicalJson } from '../importer/src/manifest.ts';
import { resourceArchive } from '../importer/src/minecraft/resources.ts';
import { minecraftLicense } from '../importer/src/minecraft/sources.ts';
import { checkJar } from '../importer/src/minecraft/jar.ts';
import { assetObjectUrl } from '../importer/src/minecraft/unifont.ts';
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

/** Exports checked finished assets and notices for development and application packaging. */
export async function exportAssets(
  locations: ExportLocations,
  dependencies: BuildDependencies = {},
) {
  const { manifest } = await readIconBuildInput(locations.dataDirectory);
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
  const recorded = await Promise.all(
    ['LICENSE', 'LICENSE.minecraft', 'LICENSE.hypixel'].map((name) =>
      readFile(join(locations.dataDirectory, name), 'utf8'),
    ),
  );
  const [neu, minecraft, hypixel] = recorded;
  if (
    !neu?.trim() ||
    minecraft !== source.notices.minecraft ||
    hypixel !== source.notices.hypixel
  )
    throw new Error(
      'Source notices differ from the reviewed snapshot; review notices during reference refresh.',
    );
  // Unifont glyphs are drawn from bitmaps the manifest holds, so the zip is never acquired
  // here: its original licence is the one the importer read from the verified zip.
  const unifontNotice = await readFile(
    join(locations.dataDirectory, 'LICENSE.unifont'),
    'utf8',
  );
  if (!unifontNotice.trim()) throw new Error('Missing Unifont notice.');
  // SkyShards supplies the shard records, not pictures, so only its notice travels here.
  const skyshardsNotice = await readFile(
    join(locations.dataDirectory, 'LICENSE.skyshards'),
    'utf8',
  );
  if (!skyshardsNotice.trim()) throw new Error('Missing SkyShards notice.');
  const { unifont } = manifest;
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
      `NEU source: https://github.com/NotEnoughUpdates/NotEnoughUpdates-REPO/tree/${manifest.sources.neuRevision}`,
      `Minecraft ${manifest.sources.minecraft.version}: ${manifest.sources.minecraft.jarUrl} (SHA-1 ${manifest.sources.minecraft.jarSha1})`,
      'Minecraft EULA: https://www.minecraft.net/en-us/eula',
      'Minecraft Usage Guidelines: https://www.minecraft.net/en-us/usage-guidelines',
      `Hypixel SkyBlock pack: ${manifest.sources.hypixel.url} (SHA-1 ${manifest.sources.hypixel.sha1})`,
      `GNU Unifont, as Minecraft ${manifest.sources.minecraft.version} ships it in asset index ${unifont.assetIndexId} (SHA-1 ${unifont.assetIndexSha1}): ${assetObjectUrl(unifont.sha1)} (SHA-1 ${unifont.sha1}). Glyph PNGs drawn from its bitmaps stay under its font licence below: the SIL Open Font License 1.1, or the GNU GPL version 2 or later with the font embedding exception.`,
      'Legacy heads are loaded directly by the browser from textures.minecraft.net; no skin pixels are packaged.',
      `Renderer: ${manifest.renderer.name} ${manifest.renderer.version}; MPL-2.0; unmodified upstream source: https://github.com/ewanhowell5195/block-model-renderer/tree/9a1c65bf69b4cf13c4154abb0b658930a665ef9b`,
      `Renderer package integrity: ${manifest.renderer.integrity}`,
      `Renderer lock SHA-256: ${manifest.renderer.dependencyLockSha256}; qualified image: ${manifest.renderer.imageSha256}`,
      'NEU MIT notice',
      neu,
      'SkyShards MIT notice, for the shard fusion data and Attribute Menu text from https://github.com/Campionnn/SkyShards',
      skyshardsNotice,
      'Original Minecraft notice',
      minecraft,
      'Original Hypixel licence and credit',
      hypixel,
      'Original GNU Unifont licence',
      unifontNotice,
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
