import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createManifest } from '../importer/src/manifest.ts';
import { FIXTURE_UNIFONT } from '../importer/src/minecraft/mojang-fixture.test-helper.ts';
import type { FontGlyph } from '../importer/src/minecraft/glyphs.ts';
import { resourceArchive } from '../importer/src/minecraft/resources.ts';
import { syntheticArchive } from '../importer/src/minecraft/archive-fixture.test-helper.ts';
import { writeGlyphs } from './glyphs.ts';
import { decodePng, encodePng } from './png.ts';

/** A manifest of only the given glyphs and digits, under fixed source pins. */
function glyphManifest(glyphs: FontGlyph[], digits: FontGlyph[] = []) {
  return createManifest(
    [],
    new Map(),
    {
      neuRevision: 'a'.repeat(40),
      minecraft: {
        version: '26.3',
        jarSha1: 'b'.repeat(40),
        jarUrl: `https://piston-data.mojang.com/v1/objects/${'b'.repeat(40)}/client.jar`,
      },
      hypixel: {
        deployId: 'b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b',
        packFormat: 97,
        url: 'https://resourcepacks.hypixel.net/SkyBlock/b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b/97.zip',
        sha1: 'c'.repeat(40),
      },
    },
    FIXTURE_UNIFONT,
    undefined,
    glyphs,
    digits,
  );
}

/** Encodes a sheet whose pixel at (x, y) is `rgba(x, y)`. */
function sheet(
  width: number,
  height: number,
  rgba: (x: number, y: number) => readonly number[],
): Uint8Array {
  return encodePng({
    width,
    height,
    pixels: new Uint8Array(
      Array.from({ length: width * height }, (_, i) =>
        rgba(i % width, Math.floor(i / width)),
      ).flat(),
    ),
  });
}

/**
 * Reads a written glyph's pixels.
 *
 * @param file - The PNG.
 * @returns Its size, and each pixel's RGBA and alpha.
 */
async function glyphPixels(file: string) {
  const { width, height, pixels } = decodePng(await readFile(file));
  const rgba = (x: number, y: number) =>
    [...pixels.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)].join();
  const alpha = (x: number, y: number) => pixels[(y * width + x) * 4 + 3];
  return { width, height, rgba, alpha };
}

test('slices a pack glyph as its whole cell, crisp at twice its size', async () => {
  // Two 7×7 cells: a red one, then a white lower triangle on transparency.
  const resources = resourceArchive([
    syntheticArchive({
      'assets/minecraft/textures/font/pack.png': sheet(14, 7, (x, y) =>
        x < 7
          ? [255, 0, 0, 255]
          : x - 7 <= y
            ? [255, 255, 255, 255]
            : [0, 0, 0, 0],
      ),
    }),
  ]);
  const manifest = glyphManifest([
    {
      source: 'pack',
      char: '✦',
      cell: {
        texture: 'minecraft:font/pack',
        columns: 2,
        rows: 1,
        column: 1,
        row: 0,
      },
    },
  ]);
  const out = await mkdtemp(join(tmpdir(), 'emerald-glyphs-'));
  try {
    const files = await writeGlyphs(manifest, resources, out);
    assert.deepEqual(await readdir(out), files);
    const [file] = files;
    assert(file);
    const glyph = await glyphPixels(join(out, file));
    assert.deepEqual([glyph.width, glyph.height], [14, 14]);
    // Each source pixel becomes one 2×2 block.
    for (let y = 0; y < 14; y++)
      for (let x = 0; x < 14; x++)
        assert.equal(
          glyph.rgba(x, y),
          Math.floor(x / 2) <= Math.floor(y / 2)
            ? '255,255,255,255'
            : '0,0,0,0',
          `${x},${y}`,
        );
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('trims and frames a tall Minecraft cell and a Unifont bitmap at two pixels per unit, hard-edged', async () => {
  // Two 9×12 cells, as on the accented sheet; the second inks columns 1 to 7, rows 2 to 10.
  const resources = resourceArchive([
    syntheticArchive({
      'assets/minecraft/textures/font/accented.png': sheet(18, 12, (x, y) =>
        x >= 10 && x < 17 && y >= 2 && y < 11
          ? [255, 255, 255, 255]
          : [0, 0, 0, 0],
      ),
    }),
  ]);
  const manifest = glyphManifest([
    {
      source: 'minecraft',
      char: '☯',
      cell: {
        texture: 'minecraft:font/accented',
        columns: 2,
        rows: 1,
        column: 1,
        row: 0,
      },
      ascent: 10,
      height: 12,
    },
    // 16 pixels wide, inking columns 2 to 13 of every row.
    { source: 'unifont', char: '☘', bits: '3FFC'.repeat(16) },
  ]);
  const out = await mkdtemp(join(tmpdir(), 'emerald-glyphs-'));
  try {
    const [accented, unifont] = await writeGlyphs(manifest, resources, out);
    if (!accented || !unifont) throw new Error('Two glyphs were expected.');

    // 7 inked columns doubled with a pixel each side; 12 rows doubled, and one unit below
    // so 10 up and 3 down centre on the line 3.5 units up.
    const cell = await glyphPixels(join(out, accented));
    assert.deepEqual([cell.width, cell.height], [16, 26]);
    for (let y = 0; y < 26; y++)
      for (let x = 0; x < 16; x++)
        assert.equal(
          cell.alpha(x, y),
          y >= 4 && y < 22 && x >= 1 && x < 15 ? 255 : 0,
          `${x},${y}`,
        );

    // 12 inked columns at Unifont's half-unit pixels with a pixel each side; one unit on
    // top so 8 up and 1 down centre on the same line.
    const bitmap = await glyphPixels(join(out, unifont));
    assert.deepEqual([bitmap.width, bitmap.height], [14, 18]);
    for (let y = 0; y < 18; y++)
      for (let x = 0; x < 14; x++)
        assert.equal(
          bitmap.alpha(x, y),
          y >= 2 && x >= 1 && x < 13 ? 255 : 0,
          `${x},${y}`,
        );
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('draws a digit as it draws a glyph', async () => {
  // Two 8×8 cells inking the same 5×7 block.
  const resources = resourceArchive([
    syntheticArchive({
      'assets/minecraft/textures/font/ascii.png': sheet(16, 8, (x, y) =>
        x % 8 < 5 && y < 7 ? [255, 255, 255, 255] : [0, 0, 0, 0],
      ),
    }),
  ]);
  const cell = (column: number) => ({
    texture: 'minecraft:font/ascii',
    columns: 2,
    rows: 1,
    column,
    row: 0,
  });
  const manifest = glyphManifest(
    [{ source: 'minecraft', char: '■', cell: cell(0), ascent: 7, height: 8 }],
    [{ source: 'minecraft', char: '7', cell: cell(1), ascent: 7, height: 8 }],
  );
  const out = await mkdtemp(join(tmpdir(), 'emerald-glyphs-'));
  try {
    const files = await writeGlyphs(manifest, resources, out);
    assert.deepEqual(
      files,
      [...manifest.glyphs, ...manifest.digits].map(
        ({ id }) => `${id}-glyph.png`,
      ),
    );
    const [glyph, digit] = await Promise.all(
      files.map((file) => readFile(join(out, file))),
    );
    assert(glyph && digit);
    assert.deepEqual(decodePng(digit), decodePng(glyph));
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('refuses a sheet cell that would scale beyond the cap', async () => {
  const resources = resourceArchive([
    syntheticArchive({
      'assets/minecraft/textures/font/ascii.png': sheet(8, 8, () => [
        255, 255, 255, 255,
      ]),
    }),
  ]);
  const manifest = glyphManifest([
    {
      source: 'minecraft',
      char: '■',
      cell: {
        texture: 'minecraft:font/ascii',
        columns: 1,
        rows: 1,
        column: 0,
        row: 0,
      },
      // An 8-pixel cell drawn 40 units tall would be scaled tenfold.
      ascent: 36,
      height: 40,
    },
  ]);
  const out = await mkdtemp(join(tmpdir(), 'emerald-glyphs-'));
  try {
    await assert.rejects(writeGlyphs(manifest, resources, out), /scale/);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});
