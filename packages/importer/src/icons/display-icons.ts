import { DigitTableSchema } from '@r0cksolid/emerald-icons'
import type { DigitTable, GlyphTable, Icon, IconsData } from '@r0cksolid/emerald-icons'
import { fits } from '../shared/checked.ts'
import { canonicalJson } from './manifest.ts'
import type { IconManifest } from './manifest.ts'
import { planOutputs } from './output-plan.ts'

/** Projects validated build mappings into the geometry-free display contract. */
export function displayIcons(manifest: IconManifest): Map<string, Icon> {
  const recipes = new Map(manifest.recipes.map((entry) => [entry.id, entry]))
  return new Map(
    manifest.items.map(({ id, icon }): [string, Icon] => {
      if (icon.kind === 'none') {
        return [id, { kind: 'none' }]
      }
      if (icon.kind === 'head') {
        return [id, { kind: 'head', skin: icon.skin }]
      }
      const entry = recipes.get(icon.assetId)
      if (!entry) {
        throw new Error(`Unknown generated asset for ${id}.`)
      }
      const variant = planOutputs(entry, manifest.renderer)[0]?.kind === 'native' ? 'native' : 'sized'
      return [id, { kind: 'generated', assetId: icon.assetId, variant }]
    }),
  )
}

/**
 * Projects the manifest's glyphs into the icons' glyph table.
 *
 * @param manifest - A validated manifest.
 * @returns Each glyph's asset id by its character.
 */
export function glyphTable(manifest: IconManifest): GlyphTable {
  return Object.fromEntries(manifest.glyphs.map(({ char, id }) => [char, id]))
}

/**
 * Projects the manifest's digits into the icons' digit table.
 *
 * @param manifest - A validated manifest.
 * @returns Each digit's asset id by the digit.
 * @throws Error unless the manifest lists every digit.
 */
export function digitTable(manifest: IconManifest): DigitTable {
  const table = Object.fromEntries(manifest.digits.map(({ char, id }) => [char, id]))
  if (!fits(DigitTableSchema, table)) {
    throw new Error('The icon manifest does not list every digit.')
  }
  return table
}

/**
 * Rejects icons that disagree with their manifest's exact display outcomes, glyphs and
 * digits, and a set of icons that isn't the manifest's items'.
 */
export function checkDisplayIcons({ icons, glyphs, digits }: IconsData, manifest: IconManifest): void {
  const mapped = displayIcons(manifest)
  for (const id of new Set([...Object.keys(icons), ...mapped.keys()])) {
    const [icon, mapping] = [icons[id], mapped.get(id)]
    if (!icon || !mapping || canonicalJson(icon) !== canonicalJson(mapping)) {
      throw new Error(`The icon and the manifest mapping disagree for ${id}.`)
    }
  }
  if (canonicalJson(glyphs) !== canonicalJson(glyphTable(manifest))) {
    throw new Error('The glyph table and the manifest glyphs disagree.')
  }
  if (canonicalJson(digits) !== canonicalJson(digitTable(manifest))) {
    throw new Error('The digit table and the manifest digits disagree.')
  }
}
