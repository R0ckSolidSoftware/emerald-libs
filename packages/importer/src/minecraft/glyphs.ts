import { Type } from 'typebox';
import type { Static } from 'typebox';
import { Value } from 'typebox/value';
import { DIGITS, isPrivateUse } from '@r0cksolid/emerald-core';
import { at } from './download.ts';
import { resourceId } from './resources.ts';
import type { Resources } from './resources.ts';
import type { UnifontBitmaps } from './unifont.ts';

/** The font the game draws chat and item text with; the pack's providers come first. */
const DEFAULT_FONT = 'minecraft:default';

/**
 * Minecraft's own bitmap sheets, which its `minecraft:default` references after the pack's
 * providers and before Unifont, its fallback.
 */
const MINECRAFT_SHEETS = 'minecraft:include/default';

/** A bitmap provider: a sheet of equal cells, one row of characters per row of cells. */
const BitmapProviderSchema = Type.Object({
  type: Type.Literal('bitmap'),
  file: Type.String({ pattern: String.raw`\.png$` }),
  /** How many game units tall a cell draws; 8 by default. */
  height: Type.Optional(Type.Integer({ minimum: 1, maximum: 256 })),
  /** How many game units of the cell stand above the baseline. */
  ascent: Type.Optional(Type.Integer({ minimum: -256, maximum: 256 })),
  chars: Type.Array(Type.String({ minLength: 1 }), { minItems: 1 }),
});
type BitmapProvider = Static<typeof BitmapProviderSchema>;

/** The font's provider list; providers other than bitmaps are read past. */
const FontSchema = Type.Object({ providers: Type.Array(Type.Unknown()) });

/** Where one character sits on its font sheet, in cells. */
export type GlyphCell = {
  /** The sheet's texture, such as `hypixel_skyblock:gui/stats`. */
  texture: string;
  columns: number;
  rows: number;
  column: number;
  row: number;
};

/** One character of the game's font and what draws it, by the provider it comes from. */
export type FontGlyph =
  | { source: 'pack'; char: string; cell: GlyphCell }
  | {
      source: 'minecraft';
      char: string;
      cell: GlyphCell;
      /** The provider's ascent and height, in game units, which place the cell on the line. */
      ascent: number;
      height: number;
    }
  | { source: 'unifont'; char: string; bits: string };

/**
 * Says whether a character is a symbol the page draws as the game does: a non-ASCII
 * symbol (`\p{S}`) or other punctuation (`\p{Po}`).
 *
 * @remarks
 * Letters, digits, marks, whitespace, quotes, dashes and brackets stay text: ’ (Pf) stays
 * text, while ´ (Sk) and ⸕ (Po) become glyphs.
 *
 * @param char - One code point.
 * @returns Whether it is such a symbol.
 */
function isGameSymbol(char: string): boolean {
  return (char.codePointAt(0) ?? 0) > 0x7f && /^[\p{S}\p{Po}]$/u.test(char);
}

/**
 * Reads a font's bitmap providers.
 *
 * @remarks
 * Providers of other kinds are skipped. A malformed bitmap provider is refused rather than
 * skipped: the font comes from pinned sources, so one the importer cannot read means the
 * font changed shape, and skipping it could hand its characters to a later provider.
 *
 * @param resources - The verified pack, layered over the jar.
 * @param font - The font's id.
 * @returns Its bitmap providers, in order.
 * @throws Error when the font is missing or malformed, or has a malformed bitmap provider.
 */
function bitmapProviders(resources: Resources, font: string): BitmapProvider[] {
  const value = resources.json('font', font);
  if (!Value.Check(FontSchema, value)) {
    throw new Error(`The resources have no readable font ${font}.`);
  }
  return value.providers.flatMap((provider, index) => {
    if (Value.Check(BitmapProviderSchema, provider)) {
      return [provider];
    }
    if (at(provider, 'type') === 'bitmap') {
      throw new Error(
        `Font ${font} has a malformed bitmap provider, #${index}.`,
      );
    }
    return [];
  });
}

/**
 * Lists the drawn cells of one bitmap provider.
 *
 * @param provider - The provider.
 * @param resources - Where its sheet must be.
 * @returns Each character with its cell, row by row; a `\u0000` cell is empty.
 * @throws Error when the sheet is missing or its rows differ in length.
 */
function sheetCells(
  provider: BitmapProvider,
  resources: Resources,
): { char: string; cell: GlyphCell }[] {
  const texture = resourceId(provider.file.slice(0, -'.png'.length));
  if (!resources.texture(texture)) {
    throw new Error(`The font sheet ${texture} is missing.`);
  }
  const grid = provider.chars.map((row) => [...row]);
  const columns = grid[0]?.length ?? 0;
  if (grid.some((row) => row.length !== columns)) {
    throw new Error(`The font sheet ${texture} has uneven rows.`);
  }
  return grid.flatMap((cells, row) =>
    cells.flatMap((char, column) =>
      char === '\u0000'
        ? []
        : [
            {
              char,
              cell: { texture, columns, rows: grid.length, column, row },
            },
          ],
    ),
  );
}

/**
 * One provider of the default font, as {@link defaultFontGlyphs} folds them.
 *
 * @param unclaimed - The wanted characters no earlier provider has claimed.
 * @returns The glyphs it gives, and the characters it claims from later providers: by
 * default, those of its glyphs.
 */
type GlyphSource = (unclaimed: ReadonlySet<string>) => {
  glyphs: FontGlyph[];
  claims?: readonly string[];
};

/**
 * Reads the glyphs the page draws in item text, following the game's provider order for
 * its default font: the pack's providers, then Minecraft's own bitmap sheets, then GNU
 * Unifont.
 *
 * @remarks
 * Every glyph of the pack's glyph sheets is included, and each other used
 * {@link isGameSymbol | symbol} that Minecraft's sheets or Unifont draw; see
 * {@link defaultFontGlyphs} for which provider gives each. A symbol none draws stays text.
 * A digit always stays text, even one a pack glyph sheet draws: {@link fontDigits} reads
 * the digits apart.
 *
 * @param resources - The verified pack, layered over the jar.
 * @param unifont - Unifont's bitmaps.
 * @param plainText - The imported items' names and lore, which must already be stripped of
 * formatting codes, or the code characters would count as symbols.
 * @returns The glyphs {@link defaultFontGlyphs} gives for the used symbols, in its order,
 * without the digits.
 * @throws Error for any reason {@link defaultFontGlyphs} throws.
 */
export function fontGlyphs(
  resources: Resources,
  unifont: UnifontBitmaps,
  plainText: readonly string[],
): FontGlyph[] {
  const digits = new Set<string>(DIGITS);
  return defaultFontGlyphs(
    resources,
    unifont,
    new Set(plainText.flatMap((line) => [...line]).filter(isGameSymbol)),
  ).filter(({ char }) => !digits.has(char));
}

/**
 * Reads the digits `0` to `9` as the game draws a stack count, following the same provider
 * order as {@link fontGlyphs}, so a pack bitmap provider that replaced a digit is followed
 * or refused, never passed over.
 *
 * @remarks
 * The first pack bitmap provider that names a digit decides it: a glyph sheet gives its
 * glyph, and any other sheet leaves the digit with no glyph, which fails the import rather
 * than drawing a digit the game would not. Providers other than bitmaps, such as `space`,
 * are not read, so one that names a digit does not stop a later provider from drawing it.
 *
 * @param resources - The verified pack, layered over the jar.
 * @param unifont - Unifont's bitmaps.
 * @returns One glyph per digit, in the order of `DIGITS`.
 * @throws Error when a digit has no glyph, or for any reason {@link defaultFontGlyphs}
 * throws.
 */
export function fontDigits(
  resources: Resources,
  unifont: UnifontBitmaps,
): FontGlyph[] {
  const glyphs = defaultFontGlyphs(resources, unifont, new Set(DIGITS));
  return DIGITS.map((digit) => {
    const glyph = glyphs.find(({ char }) => char === digit);
    if (!glyph) {
      throw new Error(
        `The game's default font draws no glyph for the digit ${digit}.`,
      );
    }
    return glyph;
  });
}

/**
 * Folds the default font's providers over the wanted characters, in the game's order.
 *
 * @remarks
 * The order is one list of sources, folded with one rule: each source sees the wanted
 * characters no earlier source claimed, and claims what it draws. The pack claims every
 * character of its bitmap providers, glyph or not, and gives its
 * {@link packGlyphs | glyph sheets}' glyphs, whether wanted or not; a sheet that replaces
 * an ordinary character is not a glyph sheet, but the character stays the pack's, so
 * neither a later glyph sheet nor a later source draws it. Minecraft's sheets and Unifont
 * give and claim only the unclaimed wanted characters they draw. Pixels are not read here:
 * the icon generator slices each cell and draws each bitmap.
 *
 * @param resources - The verified pack, layered over the jar.
 * @param unifont - Unifont's bitmaps.
 * @param wanted - The characters to draw beside the pack's glyphs.
 * @returns The pack's glyphs in font order, then Minecraft's in font order, then Unifont's
 * by code point.
 * @throws Error when a font is missing or malformed, a sheet is missing, a sheet's rows
 * differ in length, a pack glyph sheet draws one character twice, or a Minecraft sheet
 * that draws a wanted character has no ascent.
 */
function defaultFontGlyphs(
  resources: Resources,
  unifont: UnifontBitmaps,
  wanted: ReadonlySet<string>,
): FontGlyph[] {
  const sources: GlyphSource[] = [
    () => {
      const providers = bitmapProviders(resources, DEFAULT_FONT);
      return {
        glyphs: packGlyphs(providers, resources),
        claims: providers.flatMap(providerChars),
      };
    },
    // Read only when needed, so a pack read without the jar still gives its own glyphs.
    (unclaimed) => ({
      glyphs: unclaimed.size ? minecraftGlyphs(resources, unclaimed) : [],
    }),
    (unclaimed) => ({ glyphs: unifontGlyphs(unifont, unclaimed) }),
  ];
  return sources.reduce<{ glyphs: FontGlyph[]; unclaimed: Set<string> }>(
    ({ glyphs, unclaimed }, source) => {
      const drawn = source(unclaimed);
      const claims = new Set(
        drawn.claims ?? drawn.glyphs.map(({ char }) => char),
      );
      return {
        glyphs: [...glyphs, ...drawn.glyphs],
        unclaimed: new Set([...unclaimed].filter((char) => !claims.has(char))),
      };
    },
    { glyphs: [], unclaimed: new Set(wanted) },
  ).glyphs;
}

/**
 * Lists every character of a bitmap provider's grid, row by row, empty cells included.
 *
 * @param provider - The provider.
 * @returns Its characters.
 */
function providerChars(provider: BitmapProvider): string[] {
  return provider.chars.flatMap((row) => [...row]);
}

/**
 * Reads the pack's glyph sheets, those that hold a private-use character: every cell, the
 * tick and cross beside the symbols included.
 *
 * @remarks
 * As in the game, the first provider that names a character draws it, so a cell whose
 * character an earlier sheet that is not a glyph sheet names is not given.
 *
 * @param providers - The pack font's bitmap providers, in order.
 * @param resources - Where their sheets must be.
 * @returns The glyphs, in font order.
 * @throws Error when a glyph sheet is missing, its rows differ in length, or the glyph
 * sheets draw one character twice.
 */
function packGlyphs(
  providers: readonly BitmapProvider[],
  resources: Resources,
): FontGlyph[] {
  const given = new Set<string>();
  const ordinary = new Set<string>();
  return providers.flatMap((provider) => {
    const chars = providerChars(provider);
    if (!chars.some(isPrivateUse)) {
      chars.forEach((char) => ordinary.add(char));
      return [];
    }
    return sheetCells(provider, resources).flatMap(
      ({ char, cell }): FontGlyph[] => {
        if (given.has(char)) {
          throw new Error(
            `The font draws U+${(char.codePointAt(0) ?? 0).toString(16).toUpperCase()} twice.`,
          );
        }
        if (ordinary.has(char)) {
          return [];
        }
        given.add(char);
        return [{ source: 'pack', char, cell }];
      },
    );
  });
}

/**
 * Reads the characters Minecraft's own bitmap sheets draw.
 *
 * @param resources - The verified pack, layered over the jar.
 * @param chars - The characters to look for.
 * @returns Each character from the first sheet that draws it, in font order.
 * @throws Error when the sheets' font is missing or malformed, or a sheet that draws one of
 * the characters is missing, has uneven rows or has no ascent.
 */
function minecraftGlyphs(
  resources: Resources,
  chars: ReadonlySet<string>,
): FontGlyph[] {
  const remaining = new Set(chars);
  return bitmapProviders(resources, MINECRAFT_SHEETS).flatMap((provider) => {
    if (!providerChars(provider).some((char) => remaining.has(char))) {
      return [];
    }
    const { ascent, height = 8 } = provider;
    if (ascent === undefined) {
      throw new Error(`The font sheet ${provider.file} has no ascent.`);
    }
    return sheetCells(provider, resources).flatMap(
      ({ char, cell }): FontGlyph[] =>
        remaining.delete(char)
          ? [{ source: 'minecraft', char, cell, ascent, height }]
          : [],
    );
  });
}

/**
 * Reads the characters Unifont draws.
 *
 * @param unifont - Unifont's bitmaps.
 * @param chars - The characters to look for.
 * @returns Each character Unifont has a bitmap for, by code point.
 */
function unifontGlyphs(
  unifont: UnifontBitmaps,
  chars: ReadonlySet<string>,
): FontGlyph[] {
  return [...chars]
    .map((char) => ({ char, code: char.codePointAt(0) ?? 0 }))
    .sort((a, b) => a.code - b.code)
    .flatMap(({ char, code }): FontGlyph[] => {
      const bits = unifont.get(code);
      return bits === undefined ? [] : [{ source: 'unifont', char, bits }];
    });
}
