import assert from 'node:assert/strict';
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createManifest, type IconManifest } from '../importer/src/manifest.ts';
import { FIXTURE_UNIFONT } from '../importer/src/minecraft/mojang-fixture.test-helper.ts';
import { generateIcons, type GeneratedOutput } from './generate.ts';
import sharp from 'sharp';
import type {
  GeometryRecipe,
  RenderingRecipe,
} from '../importer/src/minecraft/recipes.ts';

globalThis.fetch = async () => {
  throw new Error('Network forbidden during generator tests.');
};

const sources = {
  neuRevision: 'a'.repeat(40),
  minecraft: {
    version: '26.3',
    jarSha1: 'b'.repeat(40),
    jarUrl: `https://piston-data.mojang.com/v1/objects/${'b'.repeat(40)}/client.jar`,
  },
  hypixel: {
    deployId: 'b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b',
    packFormat: 97,
    sha1: 'c'.repeat(40),
    url: 'https://resourcepacks.hypixel.net/SkyBlock/b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b/97.zip',
  },
};

/** Retains only original synthetic outputs when the qualification runner requests evidence. */
async function retain(
  manifest: IconManifest,
  outputs: GeneratedOutput[],
  out: string,
  name: string,
) {
  const root = process.env.EMERALD_ICON_TEST_OUTPUT;
  if (!root) return;
  const destination = join(root, name);
  await mkdir(destination, { recursive: true });
  for (const output of outputs)
    await copyFile(join(out, output.file), join(destination, output.file));
  await writeFile(join(destination, 'manifest.json'), JSON.stringify(manifest));
  await writeFile(join(destination, 'outputs.json'), JSON.stringify(outputs));
}

test('heads and no-picture outcomes generate no files and read no resources', async () => {
  const manifest = createManifest(
    ['HEAD', 'NONE'],
    new Map([
      ['HEAD', { icon: { kind: 'head', skin: 'd'.repeat(64) } }],
      [
        'NONE',
        {
          icon: { kind: 'none' },
          fallbackReason: 'Unsupported special entity.',
        },
      ],
    ]),
    sources,
    FIXTURE_UNIFONT,
  );
  const out = await mkdtemp(join(tmpdir(), 'emerald-generator-test-'));
  const forbidden = () => {
    throw new Error('Unexpected resource read.');
  };
  try {
    assert.deepEqual(
      await generateIcons(
        manifest,
        { json: forbidden, texture: forbidden },
        out,
      ),
      [],
    );
    assert.deepEqual(await readdir(out), []);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('authored sprite poses render at both sizes and multi-part recipes preserve their ordered overlays', async () => {
  const base = await sharp(
    Buffer.from(
      Array.from({ length: 256 }, (_, i) =>
        i % 16 >= 2 &&
        i % 16 < 14 &&
        Math.floor(i / 16) >= 2 &&
        Math.floor(i / 16) < 14
          ? i % 16 < 6 && Math.floor(i / 16) < 6
            ? [255, 0, 0, 255]
            : [255, 255, 255, 128]
          : [0, 0, 0, 0],
      ).flat(),
    ),
    { raw: { width: 16, height: 16, channels: 4 } },
  )
    .png()
    .toBuffer();
  const overlay = await sharp(
    Buffer.from(
      Array.from({ length: 256 }, (_, i) =>
        i % 16 >= 8 &&
        i % 16 < 12 &&
        Math.floor(i / 16) >= 8 &&
        Math.floor(i / 16) < 12
          ? [0, 255, 0, 255]
          : [0, 0, 0, 0],
      ).flat(),
    ),
    { raw: { width: 16, height: 16, channels: 4 } },
  )
    .png()
    .toBuffer();
  const part: RenderingRecipe['parts'][number] = {
    kind: 'sprite',
    model: 'probe:item/pose',
    gui: { rotation: [0, 0, 0], translation: [0, 0, 0], scale: [1, 1, 1] },
    lighting: 'front',
    layers: [{ texture: 'probe:base', atlas: 'minecraft:items' }],
  };
  const recipes = new Map<string, RenderingRecipe>([
    ['FLAT', { frame: 0, glint: false, parts: [part] }],
    [
      'ROTATED',
      {
        frame: 0,
        glint: false,
        parts: [{ ...part, gui: { ...part.gui, rotation: [0, 0, 90] } }],
      },
    ],
    [
      'COMPOSITE',
      {
        frame: 0,
        glint: false,
        parts: [
          part,
          {
            ...part,
            layers: [{ texture: 'probe:overlay', atlas: 'minecraft:items' }],
          },
        ],
      },
    ],
  ]);
  const manifest = createManifest(
    [...recipes.keys()],
    new Map(
      [...recipes].map(([id, recipe]) => [
        id,
        { icon: { kind: 'generated', recipe } },
      ]),
    ),
    sources,
    FIXTURE_UNIFONT,
  );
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
    assert.equal(outputs.length, 4);
    const mapping = (id: string) => {
      const item = manifest.items.find((item) => item.id === id);
      assert(item?.icon.kind === 'generated');
      return item.icon.assetId;
    };
    for (const size of [32, 48]) {
      const output = outputs.find(
        (output) =>
          output.assetId === mapping('ROTATED') && output.width === size,
      );
      assert(output);
      const rotated = await sharp(await readFile(join(out, output.file)))
        .ensureAlpha()
        .raw()
        .toBuffer();
      const flat = await sharp(base)
        .resize(size, size, { kernel: 'nearest' })
        .raw()
        .toBuffer();
      assert.notDeepEqual(rotated, flat, 'authored rotation is applied');
      const marker = Array.from({ length: size * size }, (_, i) => i).filter(
        (i) =>
          (rotated[i * 4] ?? 0) > 200 &&
          (rotated[i * 4 + 1] ?? 0) < 30 &&
          (rotated[i * 4 + 2] ?? 0) < 30 &&
          (rotated[i * 4 + 3] ?? 0) > 200,
      );
      assert(marker.length > 0, 'the red orientation marker remains visible');
      assert(
        marker.every((i) => i % size < size / 2 && i / size >= size / 2),
        'positive 90-degree rotation moves the upper-left marker to the lower-left',
      );
      assert(
        Array.from(rotated).filter(
          (value, index) => index % 4 === 3 && value > 0 && value < 255,
        ).length > 0,
        'partial alpha survives sprite rendering',
      );
    }
    const composite = outputs.find(
      (output) => output.assetId === mapping('COMPOSITE'),
    );
    assert(composite);
    const pixels = await sharp(await readFile(join(out, composite.file)))
      .ensureAlpha()
      .raw()
      .toBuffer();
    assert.deepEqual(
      [...pixels.subarray((9 * 16 + 9) * 4, (9 * 16 + 9) * 4 + 4)],
      [0, 255, 0, 255],
    );
    assert.equal(pixels[(7 * 16 + 7) * 4 + 3], 128);
    await retain(manifest, outputs, out, 'poses');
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
    const pixels = Buffer.from(
      Array.from({ length: 256 }, (_, i) =>
        i % 16 < 4 && Math.floor(i / 16) < 4
          ? [255, 255, 255, 255]
          : i % 16 >= 12 && Math.floor(i / 16) >= 12
            ? [0, 0, 0, 255]
            : color,
      ).flat(),
    );
    textures.set(
      `probe:${direction}`,
      await sharp(pixels, { raw: { width: 16, height: 16, channels: 4 } })
        .png()
        .toBuffer(),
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
    lighting: 'side',
    ambientOcclusion: true,
    tints: [],
    elements: [element([0, 0, 0], [16, 16, 16])],
  };
  const reverse = structuredClone(cube);
  const north = reverse.elements[0]?.faces.north;
  assert(north);
  north.uv = [16, 0, 0, 16];
  textures.set(
    'probe:transparent',
    await sharp({
      create: {
        width: 16,
        height: 16,
        channels: 4,
        background: { r: 255, g: 255, b: 255, alpha: 0.5 },
      },
    })
      .png()
      .toBuffer(),
  );
  const tinted = structuredClone(cube);
  tinted.tints = [{ kind: 'fixed', color: '#40c080' }];
  for (const element of tinted.elements)
    for (const face of Object.values(element.faces)) {
      if (!face) continue;
      face.texture = 'probe:transparent';
      face.tintindex = 0;
    }
  const recipes = new Map<string, RenderingRecipe>([
    ['CUBE', { frame: 0, glint: false, parts: [cube] }],
    ['REVERSED', { frame: 0, glint: false, parts: [reverse] }],
    [
      'FRONT',
      { frame: 0, glint: false, parts: [{ ...cube, lighting: 'front' }] },
    ],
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
  const manifest = createManifest(
    [...recipes.keys()],
    new Map(
      [...recipes].map(([id, recipe]) => [
        id,
        { icon: { kind: 'generated', recipe } },
      ]),
    ),
    sources,
    FIXTURE_UNIFONT,
  );
  const out = await mkdtemp(join(tmpdir(), 'emerald-generator-test-'));
  try {
    const outputs = await generateIcons(
      manifest,
      {
        json: () => undefined,
        texture: (id) => {
          const bytes = textures.get(id);
          return bytes && new Uint8Array(bytes);
        },
      },
      out,
    );
    assert.equal(outputs.length, 14);
    const image = async (id: string, size: number) => {
      const mapping = manifest.items.find((item) => item.id === id);
      assert(mapping?.icon.kind === 'generated');
      const assetId = mapping.icon.assetId;
      const output = outputs.find(
        (output) => output.assetId === assetId && output.width === size,
      );
      assert(output);
      assert.equal(output.file, `${output.assetId}-${size}.png`);
      const { data, info } = await sharp(await readFile(join(out, output.file)))
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });
      assert.equal(info.width, size);
      assert.equal(info.height, size);
      const pixels = Array.from({ length: size * size }, (_, i) => [
        ...data.subarray(i * 4, i * 4 + 4),
      ]);
      assert(pixels.filter((pixel) => (pixel[3] ?? 0) > 0).length > 10);
      assert(
        pixels.every(
          (pixel, i) =>
            (i % size !== 0 &&
              i % size !== size - 1 &&
              i >= size &&
              i < size * (size - 1)) ||
            pixel[3] === 0,
        ),
        'clear outer border',
      );
      return {
        data,
        pixels,
        occupied: pixels.filter((pixel) => (pixel[3] ?? 0) > 0).length,
      };
    };
    for (const size of [32, 48]) {
      const full = await image('CUBE', size);
      const stair = await image('STAIR', size);
      const fence = await image('FENCE', size);
      const slab = await image('SLAB', size);
      const reversed = await image('REVERSED', size);
      const front = await image('FRONT', size);
      const translucent = await image('TINTED', size);
      assert.notDeepEqual(
        full.data,
        front.data,
        'resolved GUI lighting changes pixels',
      );
      assert(
        translucent.pixels.some(
          ([r = 0, g = 0, b = 0, a = 0]) => a > 0 && a < 255 && g > b && b > r,
        ),
        'model face tint and partial alpha survive rendering',
      );
      assert.notDeepEqual(
        full.data,
        reversed.data,
        'asymmetric UV reversal changes pixels',
      );
      assert(
        stair.occupied < full.occupied &&
          slab.occupied < stair.occupied &&
          fence.occupied < stair.occupied,
      );
      assert(
        full.pixels.some(
          ([r = 0, g = 0, b = 0, a = 0]) => a > 0 && r > g * 2 && r > b * 2,
        ),
        'north face is red',
      );
      assert(
        full.pixels.some(
          ([r = 0, g = 0, b = 0, a = 0]) => a > 0 && g > r * 2 && b > r * 2,
        ),
        'east face is cyan',
      );
      assert(
        full.pixels.some(
          ([r = 0, g = 0, b = 0, a = 0]) => a > 0 && r > b * 2 && g > b * 2,
        ),
        'top face is yellow',
      );
      assert(
        !full.pixels.some(
          ([r = 0, g = 0, b = 0, a = 0]) => a > 0 && b > r * 2 && b > g * 2,
        ),
        'hidden west face is absent',
      );
      let gaps = 0;
      for (let x = 0; x < size; x++) {
        const rows = Array.from({ length: size }, (_, y) => y).filter(
          (y) => (fence.pixels[y * size + x]?.[3] ?? 0) > 0,
        );
        const first = rows[0];
        const last = rows.at(-1);
        if (first !== undefined && last !== undefined)
          gaps += Array.from(
            { length: last - first + 1 },
            (_, i) => first + i,
          ).filter((y) => fence.pixels[y * size + x]?.[3] === 0).length;
      }
      assert(gaps > 0, 'transparent pixels remain between fence rails');
    }
    await retain(manifest, outputs, out, 'geometry');
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('sprite composition selects the first animation entry and retains tint, overlay and fractional alpha', async () => {
  const base = await sharp(
    Buffer.from([
      ...Array.from({ length: 4 }, () => [0, 0, 255, 255]).flat(),
      255,
      255,
      255,
      255,
      255,
      255,
      255,
      128,
      255,
      255,
      255,
      255,
      0,
      0,
      0,
      0,
    ]),
    { raw: { width: 2, height: 4, channels: 4 } },
  )
    .png()
    .toBuffer();
  const overlay = await sharp(
    Buffer.from([255, 0, 0, 255, ...new Array(12).fill(0)]),
    { raw: { width: 2, height: 2, channels: 4 } },
  )
    .png()
    .toBuffer();
  const recipe: RenderingRecipe = {
    frame: 0,
    glint: false,
    parts: [
      {
        kind: 'sprite',
        model: 'probe:item/composed',
        gui: { rotation: [0, 0, 0], translation: [0, 0, 0], scale: [1, 1, 1] },
        lighting: 'front',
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
  const manifest = createManifest(
    ['TINTED'],
    new Map([['TINTED', { icon: { kind: 'generated', recipe } }]]),
    sources,
    FIXTURE_UNIFONT,
  );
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
    assert.equal(outputs.length, 1);
    const output = outputs[0];
    assert(output);
    const pixels = await sharp(await readFile(join(out, output.file)))
      .ensureAlpha()
      .raw()
      .toBuffer();
    assert.deepEqual(
      [...pixels],
      [255, 0, 0, 255, 128, 255, 64, 128, 128, 255, 64, 255, 0, 0, 0, 0],
    );
    assert.equal(output.width, 2);
    assert.equal(output.height, 2);
    await retain(manifest, outputs, out, 'tint');
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('native single sprites retain every source pixel and share one declared output', async () => {
  const input = await sharp(
    Buffer.from([
      255, 20, 30, 255, 40, 50, 60, 128, 0, 0, 0, 0, 90, 100, 110, 255,
    ]),
    { raw: { width: 2, height: 2, channels: 4 } },
  )
    .png()
    .toBuffer();
  const recipe: RenderingRecipe = {
    frame: 0,
    glint: false,
    parts: [
      {
        kind: 'sprite',
        model: 'probe:item/native',
        gui: { rotation: [0, 0, 0], translation: [0, 0, 0], scale: [1, 1, 1] },
        lighting: 'front',
        layers: [{ texture: 'probe:native', atlas: 'minecraft:items' }],
      },
    ],
  };
  const manifest = createManifest(
    ['A', 'B'],
    new Map(
      ['A', 'B'].map((id) => [id, { icon: { kind: 'generated', recipe } }]),
    ),
    sources,
    FIXTURE_UNIFONT,
  );
  const out = await mkdtemp(join(tmpdir(), 'emerald-generator-test-'));
  try {
    const outputs = await generateIcons(
      manifest,
      { json: () => undefined, texture: () => new Uint8Array(input) },
      out,
    );
    assert.equal(outputs.length, 1);
    const output = outputs[0];
    assert(output);
    assert.equal(output.assetId, manifest.recipes[0]?.id);
    assert.equal(output.width, 2);
    assert.equal(output.height, 2);
    assert.equal(output.file, `${output.assetId}-native.png`);
    assert.deepEqual(await readFile(join(out, output.file)), input);
    assert.deepEqual(await readdir(out), [output.file]);
    await retain(manifest, outputs, out, 'native');
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('repeated generation reproduces bytes and changed pins select new identities while invalid inputs emit nothing', async () => {
  const input = await sharp({
    create: {
      width: 2,
      height: 2,
      channels: 4,
      background: { r: 40, g: 80, b: 120, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
  const recipe: RenderingRecipe = {
    frame: 0,
    glint: false,
    parts: [
      {
        kind: 'sprite',
        model: 'probe:item/repeat',
        gui: { rotation: [0, 0, 0], translation: [0, 0, 0], scale: [1, 1, 1] },
        lighting: 'front',
        layers: [{ texture: 'probe:repeat', atlas: 'minecraft:items' }],
      },
    ],
  };
  const resolutions = new Map([
    [
      'FALLBACK',
      {
        icon: { kind: 'generated' as const, recipe },
        fallbackReason:
          'Unsupported special entity; supported sprite fallback.',
      },
    ],
  ]);
  const manifest = createManifest(
    ['FALLBACK'],
    resolutions,
    sources,
    FIXTURE_UNIFONT,
  );
  const changed = createManifest(
    ['FALLBACK'],
    resolutions,
    {
      ...sources,
      neuRevision: 'e'.repeat(40),
    },
    FIXTURE_UNIFONT,
  );
  const out = await mkdtemp(join(tmpdir(), 'emerald-generator-test-'));
  const resources = { json: () => undefined, texture: () => input };
  try {
    const first = await generateIcons(manifest, resources, join(out, 'first'));
    const repeat = await generateIcons(
      manifest,
      resources,
      join(out, 'repeat'),
    );
    assert.deepEqual(first, repeat);
    const a = first[0];
    const b = repeat[0];
    assert(a && b);
    assert.deepEqual(
      await readFile(join(out, 'first', a.file)),
      await readFile(join(out, 'repeat', b.file)),
    );
    const changedOutputs = await generateIcons(
      changed,
      resources,
      join(out, 'changed'),
    );
    assert.notEqual(changedOutputs[0]?.assetId, a.assetId);
    assert.notEqual(changedOutputs[0]?.file, a.file);
    await assert.rejects(
      generateIcons(
        { ...manifest, items: [] },
        resources,
        join(out, 'invalid'),
      ),
      /manifest/,
    );
    const oldImage = process.env.EMERALD_RENDERER_IMAGE;
    process.env.EMERALD_RENDERER_IMAGE = '0'.repeat(64);
    try {
      await assert.rejects(
        generateIcons(manifest, resources, join(out, 'environment')),
        /Unqualified/,
      );
    } finally {
      if (oldImage === undefined) delete process.env.EMERALD_RENDERER_IMAGE;
      else process.env.EMERALD_RENDERER_IMAGE = oldImage;
    }
    await assert.rejects(
      generateIcons(
        manifest,
        { json: () => undefined, texture: () => new Uint8Array([1, 2, 3]) },
        join(out, 'corrupt'),
      ),
      /unsupported|corrupt|Input buffer/i,
    );
    assert.deepEqual(await readdir(join(out, 'corrupt')), []);
    assert.deepEqual((await readdir(out)).sort(), [
      'changed',
      'corrupt',
      'first',
      'repeat',
    ]);
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});
