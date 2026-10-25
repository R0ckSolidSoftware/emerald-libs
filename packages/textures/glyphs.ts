import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { generatedGlyphFile } from '../core/src/icon-path.ts';
import type { IconManifest } from '../importer/src/manifest.ts';
import type { Resources } from '../importer/src/minecraft/resources.ts';
import { sourceImage } from './pixels.ts';

/** One glyph of the manifest, by the provider that draws it in game. */
type Glyph = IconManifest['glyphs'][number];
/** A glyph drawn from a cell of a font sheet. */
type SheetGlyph = Extract<Glyph, { source: 'pack' | 'minecraft' }>;

/** Raw RGBA pixels of one glyph before it is framed. */
type Pixels = { data: Buffer; width: number; height: number };

/** A region of a sheet, in pixels, as sharp extracts it. */
type Region = { left: number; top: number; width: number; height: number };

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
 * Slices every glyph the manifest lists and writes it as `<asset id>-glyph.png`, scaled by
 * nearest neighbour so its pixels stay hard-edged.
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
 * This step only crops and scales, so it runs without the qualified renderer and its
 * environment check. Bump `GLYPH_FRAME_REVISION` in `packages/importer/src/manifest.ts`
 * whenever these trimming, padding, scale or centre-line rules change, so the framed
 * glyphs are renamed.
 *
 * @param manifest - A validated manifest; its glyphs name their sheet cell or bitmap.
 * @param resources - The verified pack layered over the jar, where the sheets are.
 * @param out - The directory to write into.
 * @returns The written filenames, in manifest order.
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
  for (const glyph of manifest.glyphs) {
    const file = generatedGlyphFile(glyph.id);
    await writeFile(join(out, file), await drawGlyph(glyph, resources));
    files.push(file);
  }
  return files;
}

/**
 * Draws one glyph's PNG.
 *
 * @param glyph - The glyph.
 * @param resources - Where its sheet is.
 * @returns The PNG's bytes.
 */
async function drawGlyph(glyph: Glyph, resources: Resources): Promise<Buffer> {
  switch (glyph.source) {
    case 'pack': {
      const { sheet, region } = await sheetCell(glyph, resources);
      return sharp(sheet)
        .extract(region)
        .resize(
          region.width * glyph.recipe.scale,
          region.height * glyph.recipe.scale,
          { kernel: 'nearest' },
        )
        .png()
        .toBuffer();
    }
    case 'minecraft': {
      const { sheet, region } = await sheetCell(glyph, resources);
      const { ascent, height, texture } = glyph.recipe;
      const scale = (PIXELS_PER_UNIT * height) / region.height;
      if (!Number.isInteger(scale) || scale > MAX_SCALE)
        throw new Error(
          `Glyph sheet ${texture} draws ${region.height}-pixel cells ${height} units tall, which is no whole scale from 1 to ${MAX_SCALE}.`,
        );
      const { data, info } = await sharp(sheet)
        .extract(region)
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      return framed(
        { data, width: info.width, height: info.height },
        { scale, ascent, descent: height - ascent },
      );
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
 * @returns The sheet's bytes and the cell's region in pixels.
 * @throws Error when the sheet is missing, is not a valid PNG, or is not a grid of whole
 * cells.
 */
async function sheetCell(
  glyph: SheetGlyph,
  resources: Resources,
): Promise<{ sheet: Uint8Array; region: Region }> {
  const { texture, columns, rows, column, row } = glyph.recipe;
  const bytes = resources.texture(texture);
  if (!bytes) throw new Error(`Missing glyph sheet ${texture}.`);
  const sheet = await sourceImage(bytes, undefined);
  const width = sheet.width / columns;
  const height = sheet.height / rows;
  if (!Number.isInteger(width) || !Number.isInteger(height))
    throw new Error(`Glyph sheet ${texture} is not a ${columns}×${rows} grid.`);
  return {
    sheet: sheet.bytes,
    region: { left: column * width, top: row * height, width, height },
  };
}

/**
 * Decodes a Unifont bitmap into white pixels on transparency, as the game's texture is.
 *
 * @param bits - 16 rows of hex digits, row after row, most significant bit leftmost.
 * @returns The bitmap's pixels.
 */
function unifontPixels(bits: string): Pixels {
  const pixels = [...bits].flatMap((digit) => [
    ...Number.parseInt(digit, 16).toString(2).padStart(4, '0'),
  ]);
  return {
    data: Buffer.from(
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
 * @param pixels - The glyph's cell or bitmap.
 * @param placement - Whole PNG pixels per source pixel, and the game units of the glyph
 * above and below the baseline.
 * @returns The PNG's bytes. A glyph with no ink keeps all its columns.
 */
async function framed(
  pixels: Pixels,
  { scale, ascent, descent }: Placement,
): Promise<Buffer> {
  const inked = Array.from({ length: pixels.width }, (_, x) => x).filter((x) =>
    Array.from(
      { length: pixels.height },
      (_, y) => pixels.data[(y * pixels.width + x) * 4 + 3],
    ).some((alpha) => alpha !== 0),
  );
  const left = inked[0] ?? 0;
  const right = inked.at(-1) ?? pixels.width - 1;
  const middle = (ascent - descent) / 2;
  /**
   * PNG pixels the glyph's middle sits below the centre line, negative when above. Rows
   * added to one edge move the image's middle by half as many, so the padding is twice
   * this: on top to raise the middle to the line, or below to lower it.
   */
  const centreShift = (CENTRE_LINE - middle) * PIXELS_PER_UNIT;
  return sharp(pixels.data, {
    raw: { width: pixels.width, height: pixels.height, channels: 4 },
  })
    .extract({ left, top: 0, width: right - left + 1, height: pixels.height })
    .resize((right - left + 1) * scale, pixels.height * scale, {
      kernel: 'nearest',
    })
    .extend({
      top: Math.max(0, 2 * centreShift),
      bottom: Math.max(0, -2 * centreShift),
      left: PIXELS_PER_UNIT / 2,
      right: PIXELS_PER_UNIT / 2,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .png()
    .toBuffer();
}
