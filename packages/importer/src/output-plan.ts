import type { IconManifest, Renderer } from './manifest.ts';

export type RecipeEntry = IconManifest['recipes'][number];
type Parts = RecipeEntry['recipe']['parts'];
/** One output file, with the recipe parts that draw it: sprites natively, models at a size. */
export type OutputPlan =
  | {
      kind: 'native';
      file: string;
      parts: Extract<Parts, { kind: 'sprite' }[]>;
    }
  | {
      kind: 'rendered';
      file: string;
      size: number;
      parts: Extract<Parts, { kind: 'model' }[]>;
    };

/** Shares filename rules between generation, cache validation and completeness checks. */
export function planOutputs(
  entry: RecipeEntry,
  renderer: Renderer,
): OutputPlan[] {
  const { parts } = entry.recipe;
  return parts.every((part) => part.kind === 'sprite')
    ? [{ kind: 'native', file: `${entry.id}-native.png`, parts }]
    : renderer.settings.modelSizes.map((size) => ({
        kind: 'rendered',
        file: `${entry.id}-${size}.png`,
        size,
        parts,
      }));
}
