import { Value } from 'typebox/value';
import {
  DigitTableSchema,
  type DigitTable,
  type GlyphTable,
  type Icon,
  type Snapshot,
} from '@r0cksolid/emerald-core';
import { canonicalJson, type IconManifest } from './manifest.ts';
import { planOutputs } from './output-plan.ts';

/** Projects validated build mappings into the geometry-free display contract. */
export function displayIcons(manifest: IconManifest): Map<string, Icon> {
  const recipes = new Map(manifest.recipes.map((entry) => [entry.id, entry]));
  return new Map(
    manifest.items.map(({ id, icon }): [string, Icon] => {
      if (icon.kind === 'none') return [id, { kind: 'none' }];
      if (icon.kind === 'head') return [id, { kind: 'head', skin: icon.skin }];
      const entry = recipes.get(icon.assetId);
      if (!entry) throw new Error(`Unknown generated asset for ${id}.`);
      const plans = planOutputs(entry, manifest.renderer);
      const variant = plans[0]?.kind === 'native' ? 'native' : 'sized';
      if (
        variant === 'sized' &&
        ![32, 48].every((size) =>
          plans.some((plan) => plan.kind === 'rendered' && plan.size === size),
        )
      )
        throw new Error(`Missing display output sizes for ${id}.`);
      return [id, { kind: 'generated', assetId: icon.assetId, variant }];
    }),
  );
}

/**
 * Projects the manifest's glyphs into the snapshot's glyph table.
 *
 * @param manifest - A validated manifest.
 * @returns Each glyph's asset id by its character.
 */
export function glyphTable(manifest: IconManifest): GlyphTable {
  return Object.fromEntries(manifest.glyphs.map(({ char, id }) => [char, id]));
}

/**
 * Projects the manifest's digits into the snapshot's digit table.
 *
 * @param manifest - A validated manifest.
 * @returns Each digit's asset id by the digit.
 * @throws Error unless the manifest lists every digit.
 */
export function digitTable(manifest: IconManifest): DigitTable {
  const table = Object.fromEntries(
    manifest.digits.map(({ char, id }) => [char, id]),
  );
  if (!Value.Check(DigitTableSchema, table))
    throw new Error('The icon manifest does not list every digit.');
  return table;
}

/**
 * Rejects snapshots that disagree with their manifest's exact display outcomes, glyphs and
 * digits.
 */
export function checkDisplayIcons(
  snapshot: Snapshot,
  manifest: IconManifest,
): void {
  const icons = displayIcons(manifest);
  for (const item of snapshot.items)
    if (canonicalJson(item.icon) !== canonicalJson(icons.get(item.id)))
      throw new Error(
        `Snapshot icon and manifest mapping disagree for ${item.id}.`,
      );
  if (canonicalJson(snapshot.glyphs) !== canonicalJson(glyphTable(manifest)))
    throw new Error('Snapshot glyphs and manifest glyphs disagree.');
  if (canonicalJson(snapshot.digits) !== canonicalJson(digitTable(manifest)))
    throw new Error('Snapshot digits and manifest digits disagree.');
}
