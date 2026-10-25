import type { IconManifest, Renderer } from './manifest.ts';

export type RecipeEntry = IconManifest['recipes'][number];
export type OutputPlan =
  | { kind: 'native'; file: string }
  | { kind: 'rendered'; file: string; size: number };

/** Shares filename and pose rules between generation, cache validation and completeness checks. */
export function planOutputs(
  entry: RecipeEntry,
  renderer: Renderer,
): OutputPlan[] {
  const native = entry.recipe.parts.every(
    (part) =>
      part.kind === 'sprite' &&
      part.gui.rotation.every((value) => value === 0) &&
      part.gui.translation.every((value) => value === 0) &&
      part.gui.scale.every((value) => value === 1),
  );
  return native
    ? [{ kind: 'native', file: `${entry.id}-native.png` }]
    : renderer.settings.modelSizes.map((size) => ({
        kind: 'rendered',
        file: `${entry.id}-${size}.png`,
        size,
      }));
}
