import { generatedIconFile, MODEL_SIZES } from '@r0cksolid/emerald-core';
import type { ModelSize } from '@r0cksolid/emerald-core';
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
      size: ModelSize;
      parts: Extract<Parts, { kind: 'model' }[]>;
    };

/**
 * Plans a recipe's output files, named as core names them, for generation, cache validation
 * and completeness checks.
 */
export function planOutputs(
  entry: RecipeEntry,
  renderer: Renderer,
): OutputPlan[] {
  const { parts } = entry.recipe;
  if (parts.every((part) => part.kind === 'sprite')) {
    // A native picture is one file at every model size, so any size names it.
    const file = generatedIconFile(
      { kind: 'generated', assetId: entry.id, variant: 'native' },
      MODEL_SIZES[0],
    );
    return [{ kind: 'native', file, parts }];
  }
  return renderer.settings.modelSizes.map((size) => ({
    kind: 'rendered',
    file: generatedIconFile(
      { kind: 'generated', assetId: entry.id, variant: 'sized' },
      size,
    ),
    size,
    parts,
  }));
}
