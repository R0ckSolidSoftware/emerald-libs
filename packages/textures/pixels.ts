import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import {
  canonicalJson,
  QUALIFIED_RENDERER,
  type Renderer,
} from '../importer/src/manifest.ts';
import type { SpriteRecipe } from '../importer/src/minecraft/recipes.ts';
import type { Resources } from '../importer/src/minecraft/resources.ts';

export type PixelImage = { bytes: Uint8Array; width: number; height: number };

/** Narrows optional image metadata without accepting arrays as records. */
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Refuses to emit pixels under an unqualified native environment or identity descriptor. */
export async function checkEnvironment(renderer: Renderer): Promise<void> {
  const lockPath = process.env.EMERALD_RENDERER_LOCK;
  if (
    canonicalJson(renderer) !== canonicalJson(QUALIFIED_RENDERER) ||
    process.versions.node !== renderer.nodeVersion ||
    sharp.versions.sharp !== renderer.sharpVersion ||
    process.env.EMERALD_RENDERER_IMAGE !== renderer.imageSha256 ||
    process.env.LIBGL_ALWAYS_SOFTWARE !== '1' ||
    !lockPath
  )
    throw new Error('Unqualified icon renderer environment.');
  if (
    createHash('sha256')
      .update(await readFile(lockPath))
      .digest('hex') !== renderer.dependencyLockSha256
  )
    throw new Error('Renderer dependency lock mismatch.');
  const entry = createRequire(import.meta.url).resolve('block-model-renderer');
  const installed: unknown = JSON.parse(
    await readFile(join(dirname(entry), '../package.json'), 'utf8'),
  );
  if (
    installed === null ||
    typeof installed !== 'object' ||
    !('version' in installed) ||
    installed.version !== renderer.version
  )
    throw new Error('Renderer version mismatch.');
}

/** Validates a source PNG while keeping a simple native sprite byte-for-byte. */
export async function sourceImage(
  bytes: Uint8Array,
  metadata: unknown,
): Promise<PixelImage> {
  const image = sharp(bytes, { limitInputPixels: 4096 * 4096 });
  const { width, height, format } = await image.metadata();
  if (format !== 'png' || !width || !height)
    throw new Error('Invalid source PNG.');
  await image.raw().toBuffer();
  if (!record(metadata) || !('animation' in metadata))
    return { bytes, width, height };
  const animation = metadata.animation;
  if (!record(animation)) throw new Error('Invalid animation metadata.');
  const dimension = (value: unknown, fallback: number) => {
    if (value === undefined) return fallback;
    if (
      typeof value !== 'number' ||
      !Number.isInteger(value) ||
      value < 1 ||
      value > 4096
    )
      throw new Error('Invalid animation frame dimension.');
    return value;
  };
  const square = Math.min(width, height);
  const frameWidth = dimension(
    animation.width,
    animation.height === undefined ? square : width,
  );
  const frameHeight = dimension(
    animation.height,
    animation.width === undefined ? square : height,
  );
  const frames = animation.frames;
  if (frames !== undefined && !Array.isArray(frames))
    throw new Error('Invalid animation frames.');
  const first: unknown = Array.isArray(frames) && frames.length ? frames[0] : 0;
  const index = record(first) ? first.index : first;
  const columns = width / frameWidth;
  const rows = height / frameHeight;
  if (
    typeof index !== 'number' ||
    !Number.isInteger(index) ||
    index < 0 ||
    !Number.isInteger(columns) ||
    !Number.isInteger(rows) ||
    index >= columns * rows
  )
    throw new Error('Invalid first animation frame.');
  const cropped = await image
    .extract({
      left: (index % columns) * frameWidth,
      top: Math.floor(index / columns) * frameHeight,
      width: frameWidth,
      height: frameHeight,
    })
    .png()
    .toBuffer();
  return { bytes: cropped, width: frameWidth, height: frameHeight };
}

/** Composites decoded layers in source order, multiplying RGB while retaining source alpha. */
export async function spriteImage(
  part: SpriteRecipe,
  resources: Resources,
): Promise<PixelImage> {
  const layers: PixelImage[] = [];
  for (const layer of part.layers) {
    const bytes = resources.texture(layer.texture);
    if (!bytes) throw new Error(`Missing texture ${layer.texture}.`);
    const source = await sourceImage(
      bytes,
      resources.animation?.(layer.texture),
    );
    if (layer.tint?.kind === 'fixed') {
      const color = layer.tint.color;
      const rgb = [1, 3, 5].map(
        (offset) => Number.parseInt(color.slice(offset, offset + 2), 16) / 255,
      );
      source.bytes = await sharp(source.bytes)
        .recomb([
          [rgb[0] ?? 1, 0, 0],
          [0, rgb[1] ?? 1, 0],
          [0, 0, rgb[2] ?? 1],
        ])
        .png()
        .toBuffer();
    }
    layers.push(source);
  }
  return composeImages(layers);
}

/** Combines complete images on a shared canvas; native sprites keep their source detail. */
export async function composeImages(
  images: readonly PixelImage[],
): Promise<PixelImage> {
  const first = images[0];
  if (!first) throw new Error('Missing image layers.');
  if (images.length === 1) return first;
  const width = Math.max(...images.map((image) => image.width));
  const height = Math.max(...images.map((image) => image.height));
  const overlays = await Promise.all(
    images.map(async (image) => ({
      input: await sharp(image.bytes)
        .resize(width, height, { kernel: 'nearest', fit: 'fill' })
        .png()
        .toBuffer(),
      blend: 'over' as const,
    })),
  );
  const bytes = await sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite(overlays)
    .png()
    .toBuffer();
  return { bytes, width, height };
}
