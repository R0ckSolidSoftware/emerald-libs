import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, test, vi } from 'vitest';
import { MODEL_SIZES } from '../core/src/icon-path.ts';
import { RENDERER } from '../importer/src/manifest.ts';
import {
  FIXTURE_SOURCES,
  fixtureManifest,
} from '../importer/src/manifest-fixture.test-helper.ts';
import { generateIcons } from './generate.ts';
import { decodePng, encodePng } from './png.ts';
import type {
  GeometryRecipe,
  RenderingRecipe,
  SpriteRecipe,
} from '../importer/src/minecraft/recipes.ts';

beforeEach(() => {
  vi.stubGlobal('fetch', async () => {
    throw new Error('Network forbidden during generator tests.');
  });
});

/** Encodes RGBA pixels, `width` pixels to a row, as a PNG. */
function png(width: number, pixels: readonly number[]): Uint8Array {
  return encodePng({
    width,
    height: pixels.length / 4 / width,
    pixels: new Uint8Array(pixels),
  });
}

/** Decodes a written output. */
async function decoded(file: string) {
  return decodePng(await readFile(file));
}

test('heads and no-picture outcomes generate no files and read no resources', async () => {
  const manifest = fixtureManifest({
    items: {
      HEAD: { icon: { kind: 'head', skin: 'd'.repeat(64) } },
      NONE: {
        icon: { kind: 'none' },
        fallbackReason: 'Unsupported special entity.',
      },
    },
  });
  const out = await mkdtemp(join(tmpdir(), 'emerald-generator-test-'));
  const forbidden = () => {
    throw new Error('Unexpected resource read.');
  };
  try {
    expect(
      await generateIcons(
        manifest,
        { json: forbidden, texture: forbidden },
        out,
      ),
    ).toStrictEqual([]);
    expect(await readdir(out)).toStrictEqual([]);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('multi-part sprite recipes preserve their ordered overlays', async () => {
  const base = png(
    16,
    Array.from({ length: 256 }, (_, i) =>
      i % 16 >= 2 &&
      i % 16 < 14 &&
      Math.floor(i / 16) >= 2 &&
      Math.floor(i / 16) < 14
        ? [255, 255, 255, 128]
        : [0, 0, 0, 0],
    ).flat(),
  );
  const overlay = png(
    16,
    Array.from({ length: 256 }, (_, i) =>
      i % 16 >= 8 &&
      i % 16 < 12 &&
      Math.floor(i / 16) >= 8 &&
      Math.floor(i / 16) < 12
        ? [0, 255, 0, 255]
        : [0, 0, 0, 0],
    ).flat(),
  );
  const part: SpriteRecipe = {
    kind: 'sprite',
    model: 'probe:item/composite',
    layers: [{ texture: 'probe:base', atlas: 'minecraft:items' }],
  };
  const recipe: RenderingRecipe = {
    frame: 0,
    glint: false,
    parts: [
      part,
      {
        ...part,
        layers: [{ texture: 'probe:overlay', atlas: 'minecraft:items' }],
      },
    ],
  };
  const manifest = fixtureManifest({
    items: { COMPOSITE: { icon: { kind: 'generated', recipe } } },
  });
  const out = await mkdtemp(join(tmpdir(), 'emerald-generator-test-'));
  try {
    const outputs = await generateIcons(
      manifest,
      {
        json: () => undefined,
        texture: (id) => (id === 'probe:base' ? base : overlay),
      },
      out,
    );
    expect(outputs.length).toBe(1);
    const composite = outputs[0];
    expect.assert(composite);
    const { pixels } = await decoded(join(out, composite.file));
    expect([
      ...pixels.subarray((9 * 16 + 9) * 4, (9 * 16 + 9) * 4 + 4),
    ]).toStrictEqual([0, 255, 0, 255]);
    expect(pixels[(7 * 16 + 7) * 4 + 3]).toBe(128);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('geometry outputs preserve visible face orientation, UV markers, stair levels and fence gaps at both sizes', async () => {
  const colors = {
    north: [255, 40, 40, 255],
    south: [255, 140, 20, 255],
    east: [20, 220, 250, 255],
    west: [60, 60, 255, 255],
    up: [250, 220, 30, 255],
    down: [220, 40, 220, 255],
  };
  const textures = new Map<string, Uint8Array>();
  for (const [direction, color] of Object.entries(colors)) {
    textures.set(
      `probe:${direction}`,
      png(
        16,
        Array.from({ length: 256 }, (_, i) =>
          i % 16 < 4 && Math.floor(i / 16) < 4
            ? [255, 255, 255, 255]
            : i % 16 >= 12 && Math.floor(i / 16) >= 12
              ? [0, 0, 0, 255]
              : color,
        ).flat(),
      ),
    );
  }
  const faces: GeometryRecipe['elements'][number]['faces'] = Object.fromEntries(
    Object.keys(colors).map((direction) => [
      direction,
      {
        texture: `probe:${direction}`,
        atlas: 'minecraft:blocks',
        uv: [0, 0, 16, 16],
      },
    ]),
  );
  const element = (
    from: [number, number, number],
    to: [number, number, number],
  ) => ({ from, to, faces: structuredClone(faces) });
  const cube: GeometryRecipe = {
    kind: 'model',
    model: 'probe:block/cube',
    gui: {
      rotation: [30, 225, 0],
      translation: [0, 0, 0],
      scale: [0.625, 0.625, 0.625],
    },
    tints: [],
    elements: [element([0, 0, 0], [16, 16, 16])],
  };
  const reverse = structuredClone(cube);
  const north = reverse.elements[0]?.faces.north;
  expect.assert(north);
  north.uv = [16, 0, 0, 16];
  textures.set(
    'probe:transparent',
    png(16, Array.from({ length: 256 }, () => [255, 255, 255, 128]).flat()),
  );
  const tinted = structuredClone(cube);
  tinted.tints = [{ kind: 'fixed', color: '#40c080' }];
  for (const element of tinted.elements) {
    for (const face of Object.values(element.faces)) {
      if (!face) {
        continue;
      }
      face.texture = 'probe:transparent';
      face.tintindex = 0;
    }
  }
  const recipes = new Map<string, RenderingRecipe>([
    ['CUBE', { frame: 0, glint: false, parts: [cube] }],
    ['REVERSED', { frame: 0, glint: false, parts: [reverse] }],
    ['TINTED', { frame: 0, glint: false, parts: [tinted] }],
    [
      'STAIR',
      {
        frame: 0,
        glint: false,
        parts: [
          {
            ...cube,
            elements: [
              element([0, 0, 0], [16, 8, 16]),
              element([0, 8, 8], [16, 16, 16]),
            ],
          },
        ],
      },
    ],
    [
      'FENCE',
      {
        frame: 0,
        glint: false,
        parts: [
          {
            ...cube,
            elements: [
              element([6, 0, 6], [10, 16, 10]),
              element([0, 6, 7], [16, 9, 9]),
              element([0, 12, 7], [16, 15, 9]),
            ],
          },
        ],
      },
    ],
    [
      'SLAB',
      {
        frame: 0,
        glint: false,
        parts: [{ ...cube, elements: [element([0, 0, 0], [16, 8, 16])] }],
      },
    ],
  ]);
  const manifest = fixtureManifest({
    items: Object.fromEntries(
      [...recipes].map(([id, recipe]) => [
        id,
        { icon: { kind: 'generated', recipe } },
      ]),
    ),
  });
  const out = await mkdtemp(join(tmpdir(), 'emerald-generator-test-'));
  try {
    const outputs = await generateIcons(
      manifest,
      {
        json: () => undefined,
        texture: (id) => textures.get(id),
      },
      out,
    );
    expect(outputs.length).toBe(12);
    const image = async (id: string, size: number) => {
      const mapping = manifest.items.find((item) => item.id === id);
      expect.assert(mapping?.icon.kind === 'generated');
      const assetId = mapping.icon.assetId;
      const output = outputs.find(
        (output) => output.assetId === assetId && output.width === size,
      );
      expect.assert(output);
      expect(output.file).toBe(`${output.assetId}-${size}.png`);
      const { pixels: data, ...info } = await decoded(join(out, output.file));
      expect(info.width).toBe(size);
      expect(info.height).toBe(size);
      const pixels = Array.from({ length: size * size }, (_, i) => [
        ...data.subarray(i * 4, i * 4 + 4),
      ]);
      expect(
        pixels.filter((pixel) => (pixel[3] ?? 0) > 0).length,
      ).toBeGreaterThan(10);
      expect(
        pixels.every(
          (pixel, i) =>
            (i % size !== 0 &&
              i % size !== size - 1 &&
              i >= size &&
              i < size * (size - 1)) ||
            pixel[3] === 0,
        ),
        'clear outer border',
      ).toBe(true);
      return {
        data,
        pixels,
        occupied: pixels.filter((pixel) => (pixel[3] ?? 0) > 0).length,
      };
    };
    for (const size of MODEL_SIZES) {
      const full = await image('CUBE', size);
      const stair = await image('STAIR', size);
      const fence = await image('FENCE', size);
      const slab = await image('SLAB', size);
      const reversed = await image('REVERSED', size);
      const translucent = await image('TINTED', size);
      expect(
        translucent.pixels.some(
          ([r = 0, g = 0, b = 0, a = 0]) => a > 0 && a < 255 && g > b && b > r,
        ),
        'model face tint and partial alpha survive rendering',
      ).toBe(true);
      expect(
        full.data,
        'asymmetric UV reversal changes pixels',
      ).not.toStrictEqual(reversed.data);
      expect(
        stair.occupied < full.occupied &&
          slab.occupied < stair.occupied &&
          fence.occupied < stair.occupied,
      ).toBe(true);
      expect(
        full.pixels.some(
          ([r = 0, g = 0, b = 0, a = 0]) => a > 0 && r > g * 2 && r > b * 2,
        ),
        'north face is red',
      ).toBe(true);
      expect(
        full.pixels.some(
          ([r = 0, g = 0, b = 0, a = 0]) => a > 0 && g > r * 2 && b > r * 2,
        ),
        'east face is cyan',
      ).toBe(true);
      expect(
        full.pixels.some(
          ([r = 0, g = 0, b = 0, a = 0]) => a > 0 && r > b * 2 && g > b * 2,
        ),
        'top face is yellow',
      ).toBe(true);
      expect(
        full.pixels.some(
          ([r = 0, g = 0, b = 0, a = 0]) => a > 0 && b > r * 2 && b > g * 2,
        ),
        'hidden west face is absent',
      ).toBe(false);
      let gaps = 0;
      for (let x = 0; x < size; x++) {
        const rows = Array.from({ length: size }, (_, y) => y).filter(
          (y) => (fence.pixels[y * size + x]?.[3] ?? 0) > 0,
        );
        const first = rows[0];
        const last = rows.at(-1);
        if (first !== undefined && last !== undefined) {
          gaps += Array.from(
            { length: last - first + 1 },
            (_, i) => first + i,
          ).filter((y) => fence.pixels[y * size + x]?.[3] === 0).length;
        }
      }
      expect(
        gaps,
        'transparent pixels remain between fence rails',
      ).toBeGreaterThan(0);
    }
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('sprite composition selects the first animation entry and retains tint, overlay and fractional alpha', async () => {
  const base = png(
    2,
    [
      ...Array.from({ length: 4 }, () => [0, 0, 255, 255]),
      [255, 255, 255, 255],
      [255, 255, 255, 128],
      [255, 255, 255, 255],
      [0, 0, 0, 0],
    ].flat(),
  );
  const overlay = png(
    2,
    [[255, 0, 0, 255], ...Array.from({ length: 3 }, () => [0, 0, 0, 0])].flat(),
  );
  const recipe: RenderingRecipe = {
    frame: 0,
    glint: false,
    parts: [
      {
        kind: 'sprite',
        model: 'probe:item/composed',
        layers: [
          {
            texture: 'probe:animated',
            atlas: 'minecraft:items',
            tint: { kind: 'fixed', color: '#80ff40' },
          },
          { texture: 'probe:overlay', atlas: 'minecraft:items' },
        ],
      },
    ],
  };
  const manifest = fixtureManifest({
    items: { TINTED: { icon: { kind: 'generated', recipe } } },
  });
  const out = await mkdtemp(join(tmpdir(), 'emerald-generator-test-'));
  try {
    const outputs = await generateIcons(
      manifest,
      {
        json: () => undefined,
        texture: (id) => (id === 'probe:animated' ? base : overlay),
        animation: (id) =>
          id === 'probe:animated'
            ? { animation: { frames: [1, 0] } }
            : undefined,
      },
      out,
    );
    expect(outputs.length).toBe(1);
    const output = outputs[0];
    expect.assert(output);
    const { pixels } = await decoded(join(out, output.file));
    expect([...pixels]).toStrictEqual([
      255, 0, 0, 255, 128, 255, 64, 128, 128, 255, 64, 255, 0, 0, 0, 0,
    ]);
    expect(output.width).toBe(2);
    expect(output.height).toBe(2);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('native single sprites retain every source pixel and share one declared output', async () => {
  const source = [
    255, 20, 30, 255, 40, 50, 60, 128, 0, 0, 0, 0, 90, 100, 110, 255,
  ];
  const recipe: RenderingRecipe = {
    frame: 0,
    glint: false,
    parts: [
      {
        kind: 'sprite',
        model: 'probe:item/native',
        layers: [{ texture: 'probe:native', atlas: 'minecraft:items' }],
      },
    ],
  };
  const manifest = fixtureManifest({
    items: {
      A: { icon: { kind: 'generated', recipe } },
      B: { icon: { kind: 'generated', recipe } },
    },
  });
  const out = await mkdtemp(join(tmpdir(), 'emerald-generator-test-'));
  try {
    const outputs = await generateIcons(
      manifest,
      { json: () => undefined, texture: () => png(2, source) },
      out,
    );
    expect(outputs.length).toBe(1);
    const output = outputs[0];
    expect.assert(output);
    expect(output.assetId).toBe(manifest.recipes[0]?.id);
    expect(output.width).toBe(2);
    expect(output.height).toBe(2);
    expect(output.file).toBe(`${output.assetId}-native.png`);
    expect((await decoded(join(out, output.file))).pixels).toStrictEqual(
      new Uint8Array(source),
    );
    expect(await readdir(out)).toStrictEqual([output.file]);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('repeated generation reproduces bytes and changed pins select new identities while invalid inputs emit nothing', async () => {
  const input = png(
    2,
    Array.from({ length: 4 }, () => [40, 80, 120, 255]).flat(),
  );
  const recipe: RenderingRecipe = {
    frame: 0,
    glint: false,
    parts: [
      {
        kind: 'sprite',
        model: 'probe:item/repeat',
        layers: [{ texture: 'probe:repeat', atlas: 'minecraft:items' }],
      },
    ],
  };
  const items = {
    FALLBACK: {
      icon: { kind: 'generated' as const, recipe },
      fallbackReason: 'Unsupported special entity; supported sprite fallback.',
    },
  };
  const manifest = fixtureManifest({ items });
  const changed = fixtureManifest({
    items,
    sources: { ...FIXTURE_SOURCES, neuRevision: 'e'.repeat(40) },
  });
  const out = await mkdtemp(join(tmpdir(), 'emerald-generator-test-'));
  const resources = { json: () => undefined, texture: () => input };
  try {
    const first = await generateIcons(manifest, resources, join(out, 'first'));
    const repeat = await generateIcons(
      manifest,
      resources,
      join(out, 'repeat'),
    );
    expect(first).toStrictEqual(repeat);
    const a = first[0];
    const b = repeat[0];
    expect.assert(a && b);
    expect(await readFile(join(out, 'first', a.file))).toStrictEqual(
      await readFile(join(out, 'repeat', b.file)),
    );
    const changedOutputs = await generateIcons(
      changed,
      resources,
      join(out, 'changed'),
    );
    expect(changedOutputs[0]?.assetId).not.toBe(a.assetId);
    expect(changedOutputs[0]?.file).not.toBe(a.file);
    await expect(
      generateIcons(
        { ...manifest, items: [] },
        resources,
        join(out, 'invalid'),
      ),
    ).rejects.toThrow(/manifest/);
    // Its ids name another renderer revision, so they would mislabel this revision's pixels.
    await expect(
      generateIcons(
        fixtureManifest({
          items,
          renderer: { ...RENDERER, revision: RENDERER.revision + 1 },
        }),
        resources,
        join(out, 'revision'),
      ),
    ).rejects.toThrow(/renderer revision/);
    await expect(
      generateIcons(
        manifest,
        { json: () => undefined, texture: () => new Uint8Array([1, 2, 3]) },
        join(out, 'corrupt'),
      ),
    ).rejects.toThrow(/PNG/);
    expect(await readdir(join(out, 'corrupt'))).toStrictEqual([]);
    expect((await readdir(out)).sort()).toStrictEqual([
      'changed',
      'corrupt',
      'first',
      'repeat',
    ]);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});
