import type { Icon } from './model.ts';

export const GENERATED_ICON_PATH_PREFIX = '/generated-icons/';

/** Selects a finished PNG for either supported tile picture size. */
export function generatedIconFile(
  icon: Extract<Icon, { kind: 'generated' }>,
  size: 32 | 48,
): string {
  return `${icon.assetId}-${icon.variant === 'native' ? 'native' : size}.png`;
}

/** Builds the same local URL consumed by tiles and served by the application. */
export function generatedIconPath(
  icon: Extract<Icon, { kind: 'generated' }>,
  size: 32 | 48,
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

/**
 * Accepts a single catalogue PNG filename, never a nested or redirected path.
 *
 * @param file - The requested name, without a directory.
 * @returns Whether it names an icon or glyph PNG.
 */
export function isGeneratedIconFile(file: string): boolean {
  return /^[0-9a-f]{64}-(native|32|48|glyph)\.png$/.test(file);
}
