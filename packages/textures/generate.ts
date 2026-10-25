import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  validateManifest,
  type IconManifest,
} from '../importer/src/manifest.ts';
import type { Resources } from '../importer/src/minecraft/resources.ts';

export type GeneratedOutput = {
  assetId: string;
  file: string;
  width: number;
  height: number;
};
import { planOutputs, type RecipeEntry } from '../importer/src/output-plan.ts';
export {
  planOutputs,
  type RecipeEntry,
  type OutputPlan,
} from '../importer/src/output-plan.ts';

/** Emits one entry from an already validated manifest under a checked native environment. */
export async function generateRecipe(
  entry: RecipeEntry,
  manifest: IconManifest,
  resources: Resources,
  out: string,
): Promise<GeneratedOutput[]> {
  const { spriteImage, composeImages } = await import('./pixels.ts');
  await mkdir(out, { recursive: true });
  const outputs: GeneratedOutput[] = [];
  for (const plan of planOutputs(entry, manifest.renderer)) {
    const images = [];
    for (const part of entry.recipe.parts) {
      if (plan.kind === 'native') {
        if (part.kind !== 'sprite')
          throw new Error('Expected a native sprite.');
        images.push(await spriteImage(part, resources));
      } else {
        const { renderGeometry, renderSprite } = await import('./render.ts');
        images.push(
          part.kind === 'model'
            ? await renderGeometry(
                part,
                resources,
                plan.size,
                manifest.sources.minecraft.version,
              )
            : await renderSprite(
                part,
                await spriteImage(part, resources),
                plan.size,
                manifest.sources.minecraft.version,
              ),
        );
      }
    }
    const image = await composeImages(images);
    await writeFile(join(out, plan.file), image.bytes);
    outputs.push({
      assetId: entry.id,
      file: plan.file,
      width: image.width,
      height: image.height,
    });
  }
  return outputs;
}

/** Generates only local recipes; remote heads and no-picture mappings never read pixels. */
export async function generateIcons(
  input: unknown,
  resources: Resources,
  out: string,
): Promise<GeneratedOutput[]> {
  const manifest = validateManifest(input);
  if (!manifest.recipes.length) return [];
  const { checkEnvironment } = await import('./pixels.ts');
  await checkEnvironment(manifest.renderer);
  const outputs: GeneratedOutput[] = [];
  for (const entry of manifest.recipes)
    outputs.push(...(await generateRecipe(entry, manifest, resources, out)));
  return outputs;
}
