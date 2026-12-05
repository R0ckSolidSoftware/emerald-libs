import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  canonicalJson,
  RENDERER,
  validateManifest,
} from '../importer/src/manifest.ts';
import type { IconManifest } from '../importer/src/manifest.ts';
import type {
  GeometryRecipe,
  SpriteRecipe,
} from '../importer/src/minecraft/recipes.ts';
import type { Resources } from '../importer/src/minecraft/resources.ts';
import { planOutputs } from '../importer/src/output-plan.ts';
import type { RecipeEntry } from '../importer/src/output-plan.ts';
import { animationFrames, composite, tint } from './image-ops.ts';
import type { Frames } from './image-ops.ts';
import { decodePng, encodePng } from './png.ts';
import type { DecodedImage } from './png.ts';
import { rasterise } from './raster.ts';

export type GeneratedOutput = {
  assetId: string;
  file: string;
  width: number;
  height: number;
};
export {
  planOutputs,
  type RecipeEntry,
  type OutputPlan,
} from '../importer/src/output-plan.ts';

/**
 * Validates a manifest that this code is to draw. Generation, the build and the export use
 * it in place of `validateManifest`.
 *
 * @throws Error when the manifest is invalid, or its renderer descriptor differs from
 * {@link RENDERER}: its ids would then name another revision's pixels.
 */
export function validateForRenderer(input: unknown): IconManifest {
  const manifest = validateManifest(input);
  if (canonicalJson(manifest.renderer) !== canonicalJson(RENDERER)) {
    throw new Error(
      `The icon manifest names renderer ${canonicalJson(manifest.renderer)}, but this code is renderer revision ${RENDERER.revision} with ${canonicalJson(RENDERER.settings)}; re-run the import.`,
    );
  }
  return manifest;
}

/** Decodes a texture into its animation frames. */
function frames(resources: Resources, id: string): Frames {
  const bytes = resources.texture(id);
  if (!bytes) {
    throw new Error(`Missing texture ${id}.`);
  }
  return animationFrames(decodePng(bytes), resources.animation?.(id));
}

/** Stacks a sprite's layers, each its first animation frame under any fixed tint. */
function drawSprite(part: SpriteRecipe, resources: Resources): DecodedImage {
  return composite(
    part.layers.map((layer) => {
      const image = frames(resources, layer.texture).drawn;
      return layer.tint?.kind === 'fixed'
        ? tint(image, layer.tint.color)
        : image;
    }),
  );
}

/** Rasterises a model with every texture its faces draw. */
function drawModel(
  part: GeometryRecipe,
  resources: Resources,
  size: number,
): DecodedImage {
  const ids = new Set(
    part.elements.flatMap((element) =>
      Object.values(element.faces).flatMap((face) =>
        face ? [face.texture] : [],
      ),
    ),
  );
  return rasterise(
    part,
    new Map([...ids].map((id) => [id, frames(resources, id)])),
    size,
  );
}

/**
 * Writes one entry's PNGs from a manifest checked by {@link validateForRenderer}. Each
 * image stays decoded until it is encoded, once, as its file.
 */
export async function generateRecipe(
  entry: RecipeEntry,
  manifest: IconManifest,
  resources: Resources,
  out: string,
): Promise<GeneratedOutput[]> {
  await mkdir(out, { recursive: true });
  const outputs: GeneratedOutput[] = [];
  for (const plan of planOutputs(entry, manifest.renderer)) {
    const image = composite(
      plan.kind === 'native'
        ? plan.parts.map((part) => drawSprite(part, resources))
        : plan.parts.map((part) => drawModel(part, resources, plan.size)),
    );
    await writeFile(join(out, plan.file), encodePng(image));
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
  const manifest = validateForRenderer(input);
  const outputs: GeneratedOutput[] = [];
  for (const entry of manifest.recipes) {
    outputs.push(...(await generateRecipe(entry, manifest, resources, out)));
  }
  return outputs;
}
