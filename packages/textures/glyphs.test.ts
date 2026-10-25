import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { Value } from 'typebox/value';
import { HypixelReleaseSchema } from '../core/src/index.ts';
import { createManifest } from '../importer/src/manifest.ts';
import { FIXTURE_UNIFONT } from '../importer/src/minecraft/mojang-fixture.test-helper.ts';
import { fontGlyphs } from '../importer/src/minecraft/glyphs.ts';
import { resourceArchive } from '../importer/src/minecraft/resources.ts';
import { syntheticArchive } from '../importer/src/minecraft/archive-fixture.test-helper.ts';
import { acquireHypixel } from '../importer/src/minecraft/sources.ts';
import { writeGlyphs } from './glyphs.ts';

test('slices the pinned pack font into 93 crisp glyphs at twice their size', async () => {
  const meta: unknown = JSON.parse(
    await readFile(
      new URL('../../packages/core/data/snapshot.meta.json', import.meta.url),
      'utf8',
    ),
  );
  const pin =
    meta !== null && typeof meta === 'object' && 'hypixel' in meta
      ? meta.hypixel
      : undefined;
  if (!Value.Check(HypixelReleaseSchema, pin))
    throw new Error('The committed meta pins no Hypixel pack.');
  // Uses the archive cached by a source refresh, downloading it once when absent.
  const pack = await acquireHypixel(pin);
  const resources = resourceArchive([pack.archive]);
  const manifest = createManifest(
    [],
    new Map(),
    {
      neuRevision: 'a'.repeat(40),
      minecraft: {
        version: '26.3',
        jarSha1: 'b'.repeat(40),
        jarUrl: `https://piston-data.mojang.com/v1/objects/${'b'.repeat(40)}/client.jar`,
      },
      hypixel: pin,
    },
    FIXTURE_UNIFONT,
    undefined,
    // No item text, so only the pack's own glyphs.
    fontGlyphs(resources, new Map(), []),
  );
  const out = await mkdtemp(join(tmpdir(), 'grind-glyphs-'));
  try {
    const files = await writeGlyphs(manifest, resources, out);
    assert.equal(files.length, 93);
    assert.deepEqual((await readdir(out)).sort(), [...files].sort());
    for (const file of files) {
      assert.match(file, /^[0-9a-f]{64}-glyph\.png$/);
      const { data, info } = await sharp(join(out, file))
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      assert.equal(info.width, 14, file);
      assert.equal(info.height, 14, file);
      // Nearest-neighbour doubling repeats each source pixel as one 2×2 block.
      const pixel = (x: number, y: number) =>
        data.subarray((y * 14 + x) * 4, (y * 14 + x) * 4 + 4).join();
      for (let y = 0; y < 14; y += 2)
        for (let x = 0; x < 14; x += 2)
          for (const [dx, dy] of [
            [1, 0],
            [0, 1],
            [1, 1],
          ] as const)
            assert.equal(pixel(x + dx, y + dy), pixel(x, y), file);
    }
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

/**
 * Reads a written glyph's pixels.
 *
 * @param file - The PNG.
 * @returns Its size and each pixel's alpha, row by row.
 */
async function alphaOf(file: string) {
  const { data, info } = await sharp(file)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const alpha = (x: number, y: number) => data[(y * info.width + x) * 4 + 3];
  return { width: info.width, height: info.height, alpha };
}

test('trims and frames a tall Minecraft cell and a Unifont bitmap at two pixels per unit, hard-edged', async () => {
  // Two 9×12 cells, as on the accented sheet; the second inks columns 1 to 7, rows 2 to 10.
  const sheet = await sharp({
    create: {
      width: 18,
      height: 12,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  })
    .composite([
      {
        input: {
          create: { width: 7, height: 9, channels: 4, background: '#fff' },
        },
        left: 10,
        top: 2,
      },
    ])
    .png()
    .toBuffer();
  const resources = resourceArchive([
    syntheticArchive({ 'assets/minecraft/textures/font/accented.png': sheet }),
  ]);
  const manifest = createManifest(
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
    [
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
    ],
  );
  const out = await mkdtemp(join(tmpdir(), 'grind-glyphs-'));
  try {
    const [accented, unifont] = await writeGlyphs(manifest, resources, out);
    if (!accented || !unifont) throw new Error('Two glyphs were expected.');

    // 7 inked columns doubled with a pixel each side; 12 rows doubled, and one unit below
    // so 10 up and 3 down centre on the line 3.5 units up.
    const cell = await alphaOf(join(out, accented));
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
    const bitmap = await alphaOf(join(out, unifont));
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

test('refuses a sheet cell that would scale beyond the cap', async () => {
  const sheet = await sharp({
    create: { width: 8, height: 8, channels: 4, background: '#fff' },
  })
    .png()
    .toBuffer();
  const resources = resourceArchive([
    syntheticArchive({ 'assets/minecraft/textures/font/ascii.png': sheet }),
  ]);
  const manifest = createManifest(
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
    [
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
    ],
  );
  const out = await mkdtemp(join(tmpdir(), 'grind-glyphs-'));
  try {
    await assert.rejects(writeGlyphs(manifest, resources, out), /scale/);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});
