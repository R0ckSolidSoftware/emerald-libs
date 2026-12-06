import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { generatedGlyphFile } from '../core/src/icon-path.ts';
import type { IconManifest } from '../importer/src/manifest.ts';
import type { Resources } from '../importer/src/minecraft/resources.ts';
import { crop, pad, resize, trimToInk } from './image-ops.ts';
import type { Region } from './image-ops.ts';
import { decodePng, encodePng } from './png.ts';
import type { DecodedImage } from './png.ts';

/** One glyph of the manifest, by the provider that draws it in game. */
type Glyph = IconManifest['glyphs'][number];
/** A glyph drawn from a cell of a font sheet. */
type SheetGlyph = Extract<Glyph, { source: 'pack' | 'minecraft' }>;

/** How many PNG pixels draw one game unit, the size of one pixel of the ASCII sheet. */
const PIXELS_PER_UNIT = 2;

/**
 * The line, in game units above the baseline, that every framed glyph is centred on: the
 * middle of the pack's glyphs, which stand 7 units tall on the baseline.
 */
const CENTRE_LINE = 3.5;

/** Where a framed glyph sits: PNG pixels per source pixel, and game units about the baseline. */
type Placement = { scale: number; ascent: number; descent: number };

/** Unifont draws 16 rows in 8 game units, ascending 7 above the baseline. */
const UNIFONT_ROWS = 16;
/** Unifont's placement: a pixel is half a unit, one PNG pixel. */
const UNIFONT: Placement = { scale: 1, ascent: 7, descent: 1 };

/**
 * The largest scale a sheet cell is drawn at. The pinned sheets need 2; a provider that
 * asks for more than this is far outside any font the game ships, so it fails loudly
 * rather than writing an outsized PNG.
 */
const MAX_SCALE = 8;

/**
 * Slices every glyph and digit the manifest lists and writes it as
 * `<asset id>-glyph.png`, scaled by nearest neighbour so its pixels stay hard-edged.
 *
 * @remarks
 * Every glyph is drawn at two PNG pixels per game unit, so glyphs keep the sizes they have
 * beside each other in game. A sheet cell is scaled by twice its provider's height over the
 * cell's pixel height, which must be a whole number: the pack's 7-pixel cells drawn 7 units
 * tall and Minecraft's 8- and 12-pixel cells are all doubled. A Unifont pixel is half a unit,
 * so a bitmap keeps its size.
 *
 * A pack glyph is its whole cell, as it always was: 14×14. A Minecraft or Unifont glyph is
 * trimmed to the columns it inks and given half a unit of space on each side, as the game
 * advances one unit past a glyph's ink, and padded with transparent rows until its middle
 * is the {@link CENTRE_LINE}, so the page can place every glyph from its image's size alone.
 * This step only crops and scales, so it ignores the renderer revision. Bump
 * `GLYPH_REVISION` in `packages/importer/src/manifest.ts` whenever a change here, or in
 * the decoding, cropping or scaling it calls, changes a glyph's pixels, so every glyph is
 * renamed.
 *
 * @param manifest - A validated manifest; its glyphs and digits name their sheet cell or
 * bitmap. Digits are drawn exactly as glyphs are.
 * @param resources - The verified pack layered over the jar, where the sheets are.
 * @param out - The directory to write into.
 * @returns The written filenames, in manifest order: the glyphs, then the digits.
 * @throws Error when a sheet is missing, is not a valid PNG, does not divide into the
 * recorded grid of whole cells, or its cells do not scale to whole pixels or scale by more
 * than {@link MAX_SCALE}.
 */
export async function writeGlyphs(
  manifest: IconManifest,
  resources: Resources,
  out: string,
): Promise<string[]> {
  await mkdir(out, { recursive: true });
  const files: string[] = [];
  for (const glyph of [...manifest.glyphs, ...manifest.digits]) {
    const file = generatedGlyphFile(glyph.id);
    await writeFile(join(out, file), encodePng(drawGlyph(glyph, resources)));
    files.push(file);
  }
  return files;
}

/**
 * Draws one glyph.
 *
 * @param glyph - The glyph.
 * @param resources - Where its sheet is.
 * @returns The glyph's pixels.
 */
function drawGlyph(glyph: Glyph, resources: Resources): DecodedImage {
  switch (glyph.source) {
    case 'pack': {
      const { sheet, region } = sheetCell(glyph, resources);
      return resize(
        crop(sheet, region),
        region.width * glyph.recipe.scale,
        region.height * glyph.recipe.scale,
      );
    }
    case 'minecraft': {
      const { sheet, region } = sheetCell(glyph, resources);
      const { ascent, height, texture } = glyph.recipe;
      const scale = (PIXELS_PER_UNIT * height) / region.height;
      if (!Number.isInteger(scale) || scale > MAX_SCALE) {
        throw new Error(
          `Glyph sheet ${texture} draws ${region.height}-pixel cells ${height} units tall, which is no whole scale from 1 to ${MAX_SCALE}.`,
        );
      }
      return framed(crop(sheet, region), {
        scale,
        ascent,
        descent: height - ascent,
      });
    }
    case 'unifont':
      return framed(unifontPixels(glyph.recipe.bits), UNIFONT);
  }
}

/**
 * Finds a glyph's cell on its validated sheet.
 *
 * @param glyph - A glyph from a sheet.
 * @param resources - Where the sheet is.
 * @returns The decoded sheet and the cell's region in pixels.
 * @throws Error when the sheet is missing, is not a valid PNG, or is not a grid of whole
 * cells.
 */
function sheetCell(
  glyph: SheetGlyph,
  resources: Resources,
): { sheet: DecodedImage; region: Region } {
  const { texture, columns, rows, column, row } = glyph.recipe;
  const bytes = resources.texture(texture);
  if (!bytes) {
    throw new Error(`Missing glyph sheet ${texture}.`);
  }
  const sheet = decodePng(bytes);
  const width = sheet.width / columns;
  const height = sheet.height / rows;
  if (!Number.isInteger(width) || !Number.isInteger(height)) {
    throw new Error(`Glyph sheet ${texture} is not a ${columns}×${rows} grid.`);
  }
  return {
    sheet,
    region: { left: column * width, top: row * height, width, height },
  };
}

/**
 * Decodes a Unifont bitmap into white pixels on transparency, as the game's texture is.
 *
 * @param bits - 16 rows of hex digits, row after row, most significant bit leftmost.
 * @returns The bitmap's pixels.
 */
function unifontPixels(bits: string): DecodedImage {
  const pixels = [...bits].flatMap((digit) => [
    ...Number.parseInt(digit, 16).toString(2).padStart(4, '0'),
  ]);
  return {
    pixels: new Uint8Array(
      pixels.flatMap((bit) =>
        bit === '1' ? [255, 255, 255, 255] : [0, 0, 0, 0],
      ),
    ),
    width: pixels.length / UNIFONT_ROWS,
    height: UNIFONT_ROWS,
  };
}

/**
 * Trims a glyph to its inked columns, scales it by nearest neighbour, and pads it with half
 * a unit on each side and rows enough that its middle sits on the {@link CENTRE_LINE}.
 *
 * @param image - The glyph's cell or bitmap.
 * @param placement - Whole PNG pixels per source pixel, and the game units of the glyph
 * above and below the baseline.
 * @returns The framed glyph. A glyph with no ink keeps all its columns.
 */
function framed(
  image: DecodedImage,
  { scale, ascent, descent }: Placement,
): DecodedImage {
  const inked = trimToInk(image);
  const middle = (ascent - descent) / 2;
  /**
   * PNG pixels the glyph's middle sits below the centre line, negative when above. Rows
   * added to one edge move the image's middle by half as many, so the padding is twice
   * this: on top to raise the middle to the line, or below to lower it.
   */
  const centreShift = (CENTRE_LINE - middle) * PIXELS_PER_UNIT;
  return pad(resize(inked, inked.width * scale, inked.height * scale), {
    top: Math.max(0, 2 * centreShift),
    bottom: Math.max(0, -2 * centreShift),
    left: PIXELS_PER_UNIT / 2,
    right: PIXELS_PER_UNIT / 2,
  });
}
