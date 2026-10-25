import { validateManifest } from '../importer/src/manifest.ts';
import {
  cachedOutputs,
  checkOutputs,
  managedPath,
  managedRoot,
  publishSet,
  saveOutputs,
} from './assets.ts';
import {
  acquireSources,
  type ArchiveRequest,
  type DownloadPolicy,
} from './acquire.ts';
import { generateRecipe } from './generate.ts';
import type { rename } from 'node:fs/promises';

export type BuildLocations = { cacheRoot: string; publicationRoot: string };
/** External request/filesystem boundaries and shorter finite timings for qualification. */
export type BuildDependencies = {
  request?: ArchiveRequest;
  downloadPolicy?: Partial<DownloadPolicy>;
  replacePointer?: typeof rename;
};

/** Builds a complete selected set; remote-head-only inputs need neither archives nor native code. */
export async function buildIcons(
  input: unknown,
  locations: BuildLocations,
  dependencies: BuildDependencies = {},
) {
  const manifest = validateManifest(input);
  let reused = 0;
  let generated = 0;
  const cache = await managedRoot(locations.cacheRoot);
  const assets = await managedRoot(await managedPath(cache, 'assets'));
  const source = manifest.recipes.length
    ? await acquireSources(
        manifest.sources,
        await managedPath(cache, 'sources'),
        dependencies.request,
        dependencies.downloadPolicy,
      )
    : undefined;
  if (manifest.recipes.length) {
    const { checkEnvironment } = await import('./pixels.ts');
    await checkEnvironment(manifest.renderer);
  }
  const result = await publishSet(
    locations.publicationRoot,
    manifest,
    async (staging) => {
      const outputs = [];
      for (const entry of manifest.recipes) {
        const hit = await cachedOutputs(manifest, entry, assets, staging);
        if (hit) {
          reused++;
          outputs.push(...hit);
          continue;
        }
        if (!source) throw new Error('Missing required sources.');
        await generateRecipe(entry, manifest, source.resources, staging);
        const checked = await checkOutputs(manifest, entry, staging);
        await saveOutputs(entry, checked, assets, staging);
        generated++;
        outputs.push(...checked);
      }
      return outputs;
    },
    dependencies.replacePointer,
  );
  return { ...result, reused, generated, notices: source?.notices, source };
}
