// The public API: re-exports only, listing every public name.
export { DIGITS, codePointLabel } from './characters.ts'
export type { ItemText } from './glyphs.ts'
export {
  GENERATED_ICON_PATH_PREFIX,
  generatedGlyphFile,
  generatedIconFile,
  generatedIconPath,
  isGeneratedIconFile,
  MODEL_SIZES,
  type ModelSize,
} from './icon-path.ts'
export { createIcons, type GlyphSize, type Icons } from './icons.ts'
export {
  DigitGlyphsSchema,
  DigitTableSchema,
  GlyphSchema,
  GlyphTableSchema,
  IconSchema,
  IconsDataSchema,
  ItemGlyphSchema,
  ItemGlyphsSchema,
  type DigitGlyphs,
  type DigitTable,
  type Glyph,
  type GlyphTable,
  type Icon,
  type IconsData,
  type ItemGlyphs,
} from './schema.ts'
