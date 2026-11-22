import type { Icon } from './model.ts';

export const GENERATED_ICON_PATH_PREFIX = '/generated-icons/';

/** The tile picture sizes, in pixels, at which every model icon is rendered. */
export const MODEL_SIZES = [32, 48] as const;
/** One of {@link MODEL_SIZES}. */
export type ModelSize = (typeof MODEL_SIZES)[number];

/**
 * Selects a finished PNG for one tile picture size. A native picture is the same file at
 * every size.
 */
export function generatedIconFile(
  icon: Extract<Icon, { kind: 'generated' }>,
  size: ModelSize,
): string {
  return `${icon.assetId}-${icon.variant === 'native' ? 'native' : size}.png`;
}

/** Builds the same local URL consumed by tiles and served by the application. */
export function generatedIconPath(
  icon: Extract<Icon, { kind: 'generated' }>,
  size: ModelSize,
): string {
  return GENERATED_ICON_PATH_PREFIX + generatedIconFile(icon, size);
}

/**
 * Names the finished PNG of one game-font glyph.
 *
 * @param assetId - The glyph's asset id, from the snapshot's glyph table.
 * @returns Its filename under `generated-icons/`.
 */
export function generatedGlyphFile(assetId: string): string {
  return `${assetId}-glyph.png`;
}

const GENERATED_ICON_FILE = new RegExp(
  `^[0-9a-f]{64}-(native|${MODEL_SIZES.join('|')}|glyph)\\.png$`,
);

/**
 * Accepts a single catalogue PNG filename, never a nested or redirected path.
 *
 * @param file - The requested name, without a directory.
 * @returns Whether it names an icon or glyph PNG.
 */
export function isGeneratedIconFile(file: string): boolean {
  return GENERATED_ICON_FILE.test(file);
}
