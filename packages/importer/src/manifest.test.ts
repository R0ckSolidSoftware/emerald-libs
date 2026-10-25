import { describe, expect, it } from 'vitest';
import {
  assetIdentity,
  canonicalJson,
  createManifest,
  GLYPH_FRAME_REVISION,
  validateManifest,
  type IconSources,
} from './manifest.ts';
import type { FontGlyph } from './minecraft/glyphs.ts';
import type { UnifontRelease } from './minecraft/unifont.ts';
import type { IconResolution } from './icons.ts';
import { FIXTURE_UNIFONT } from './minecraft/mojang-fixture.test-helper.ts';
import type { ModelRecipe, RenderingRecipe } from './minecraft/recipes.ts';

it('retains the 26.3 geometry shade direction in the recipe and its identity', () => {
  const geometry: RenderingRecipe = {
    frame: 0,
    glint: false,
    parts: [
      {
        kind: 'model',
        model: 'minecraft:block/plant',
        gui: {
          rotation: [30, 225, 0],
          translation: [0, 0, 0],
          scale: [1, 1, 1],
        },
        lighting: 'side',
        ambientOcclusion: true,
        tints: [],
        elements: [
          {
            from: [0, 15, 0],
            to: [16, 15, 16],
            shade_direction_override: 'up',
            faces: {
              up: {
                texture: 'minecraft:block/plant',
                atlas: 'minecraft:blocks',
              },
            },
          },
        ],
      },
    ],
  };
  const manifest = createManifest(
    ['PLANT'],
    new Map([['PLANT', { icon: { kind: 'generated', recipe: geometry } }]]),
    sources,
    FIXTURE_UNIFONT,
  );
  expect(manifest.recipes[0]?.recipe).toEqual(geometry);
  const changed: RenderingRecipe = {
    ...geometry,
    parts: geometry.parts.map((part): ModelRecipe =>
      part.kind === 'model'
        ? {
            ...part,
            elements: part.elements.map((element) => ({
              ...element,
              shade_direction_override: 'down',
            })),
          }
        : part,
    ),
  };
  expect(
    createManifest(
      ['PLANT'],
      new Map([['PLANT', { icon: { kind: 'generated', recipe: changed } }]]),
      sources,
      FIXTURE_UNIFONT,
    ).recipes[0]?.id,
  ).not.toBe(manifest.recipes[0]?.id);
});

it('normalizes source comments out of geometry without changing render identity', () => {
  const geometry: RenderingRecipe = {
    frame: 0,
    glint: false,
    parts: [
      {
        kind: 'model',
        model: 'minecraft:block/fence',
        gui: {
          rotation: [30, 225, 0],
          translation: [0, 0, 0],
          scale: [1, 1, 1],
        },
        lighting: 'side',
        ambientOcclusion: true,
        tints: [],
        elements: [
          {
            from: [0, 0, 0],
            to: [4, 16, 4],
            faces: {
              north: {
                texture: 'minecraft:block/stone',
                atlas: 'minecraft:blocks',
              },
            },
          },
        ],
      },
    ],
  };
  const annotated = {
    ...geometry,
    parts: geometry.parts.map((part) =>
      part.kind === 'model'
        ? {
            ...part,
            elements: part.elements.map((element) => ({
              ...element,
              __comment: 'Left post',
            })),
          }
        : part,
    ),
  };
  const manifest = createManifest(
    ['PLAIN', 'ANNOTATED'],
    new Map([
      ['PLAIN', { icon: { kind: 'generated', recipe: geometry } }],
      ['ANNOTATED', { icon: { kind: 'generated', recipe: annotated } }],
    ]),
    sources,
    FIXTURE_UNIFONT,
  );
  expect(manifest.recipes).toHaveLength(1);
  expect(manifest.recipes[0]?.recipe).toEqual(geometry);
  expect(manifest.coverage.models).toBe(2);
});

it('rejects non-JSON identity inputs instead of silently collapsing them', () => {
  for (const input of [
    new Date('2026-10-01'),
    new Map([['a', 1]]),
    new Array(2),
    { a: undefined },
    { a: Number.NaN },
  ]) {
    expect(() => assetIdentity(input)).toThrow(/JSON/);
  }
});

const sources = {
  neuRevision: 'a'.repeat(40),
  minecraft: {
    version: '26.3',
    jarUrl:
      'https://piston-data.mojang.com/v1/objects/' +
      'b'.repeat(40) +
      '/client.jar',
    jarSha1: 'b'.repeat(40),
  },
  hypixel: {
    deployId: 'b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b',
    packFormat: 97,
    url: 'https://resourcepacks.hypixel.net/SkyBlock/b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b/97.zip',
    sha1: 'c'.repeat(40),
  },
};
const recipe: RenderingRecipe = {
  frame: 0,
  glint: false,
  parts: [
    {
      kind: 'sprite',
      model: 'minecraft:item/diamond',
      gui: { rotation: [0, 0, 0], translation: [0, 0, 0], scale: [1, 1, 1] },
      lighting: 'front',
      layers: [
        {
          texture: 'minecraft:item/diamond',
          atlas: 'minecraft:items',
          tint: { kind: 'fixed', color: '#abcdef' },
        },
      ],
    },
  ],
};
const generated: IconResolution = { icon: { kind: 'generated', recipe } };

it('emits one complete mapping per item and deduplicates equivalent recipes without generating heads', () => {
  const resolutions = new Map<string, IconResolution>([
    ['DIAMOND', generated],
    ['ENCHANTED_DIAMOND', generated],
    [
      'HEAD',
      {
        icon: { kind: 'head', skin: 'd'.repeat(64) },
        fallbackReason: 'Unsupported custom special model.',
      },
    ],
    [
      'MISSING',
      {
        icon: { kind: 'none' },
        fallbackReason: 'Missing model minecraft:item/missing.',
      },
    ],
  ]);
  const manifest = createManifest(
    [...resolutions.keys()],
    resolutions,
    sources,
    FIXTURE_UNIFONT,
  );
  expect(validateManifest(manifest, [...resolutions.keys()])).toEqual(manifest);
  expect(manifest.recipes).toHaveLength(1);
  expect(manifest.recipes[0]?.recipe).toEqual(recipe);
  const diamond = manifest.items.find(({ id }) => id === 'DIAMOND');
  expect(diamond?.icon).toMatchObject({
    kind: 'generated',
    assetId: expect.stringMatching(/^[a-f0-9]{64}$/),
    renderKind: 'sprite',
  });
  expect(
    manifest.items.find(({ id }) => id === 'ENCHANTED_DIAMOND')?.icon,
  ).toEqual(diamond?.icon);
  expect(manifest.items.find(({ id }) => id === 'HEAD')).toEqual({
    id: 'HEAD',
    icon: { kind: 'head', skin: 'd'.repeat(64) },
    fallbackReason: 'Unsupported custom special model.',
  });
  expect(manifest.items.find(({ id }) => id === 'MISSING')?.icon).toEqual({
    kind: 'none',
    reason: 'Missing model minecraft:item/missing.',
    missingSource: true,
  });
  expect(manifest.coverage).toEqual({
    sprites: 2,
    models: 0,
    remoteHeads: 1,
    none: 1,
    fallbacks: 1,
    missingSources: 1,
  });
});

it('keeps identity independent of object key and item order, but invalidates every input that can change pixels', () => {
  // SHA-256 of the independently specified UTF-8 JSON {"a":1,"b":2}.
  expect(assetIdentity({ b: 2, a: 1 })).toBe(
    '43258cff783fe7036d8a43033f830adfc60ec037382473548ac742b888292777',
  );
  const manifest = createManifest(
    ['B', 'A'],
    new Map([
      ['B', generated],
      ['A', generated],
    ]),
    sources,
    FIXTURE_UNIFONT,
  );
  const original = manifest.recipes[0]?.id;
  expect(original).toBeDefined();
  const reordered = {
    ...recipe,
    parts: recipe.parts.map((part) => {
      const { lighting, ...rest } = part;
      return { lighting, ...rest };
    }),
  };
  expect(
    canonicalJson(
      createManifest(
        ['A', 'B'],
        new Map([
          ['A', { icon: { kind: 'generated', recipe: reordered } }],
          ['B', generated],
        ]),
        sources,
        FIXTURE_UNIFONT,
      ),
    ),
  ).toBe(canonicalJson(manifest));
  const changedSources = [
    { ...sources, neuRevision: 'e'.repeat(40) },
    { ...sources, hypixel: { ...sources.hypixel, sha1: 'e'.repeat(40) } },
    {
      ...sources,
      minecraft: {
        ...sources.minecraft,
        jarSha1: 'e'.repeat(40),
        jarUrl:
          'https://piston-data.mojang.com/v1/objects/' +
          'e'.repeat(40) +
          '/client.jar',
      },
    },
  ];
  for (const changed of changedSources)
    expect(
      createManifest(
        ['A'],
        new Map([['A', generated]]),
        changed,
        FIXTURE_UNIFONT,
      ).recipes[0]?.id,
    ).not.toBe(original);
  const changedRenderers = [
    { ...manifest.renderer, version: '2.17.3' },
    { ...manifest.renderer, dependencyLockSha256: 'e'.repeat(64) },
    { ...manifest.renderer, imageSha256: 'e'.repeat(64) },
    {
      ...manifest.renderer,
      settings: { ...manifest.renderer.settings, modelSizes: [32, 64] },
    },
    {
      ...manifest.renderer,
      settings: {
        ...manifest.renderer.settings,
        composition: 'tint-rgb-source-over-v2',
      },
    },
  ];
  for (const changed of changedRenderers)
    expect(
      createManifest(
        ['A'],
        new Map([['A', generated]]),
        sources,
        FIXTURE_UNIFONT,
        changed,
      ).recipes[0]?.id,
    ).not.toBe(original);
  const rotation: [number, number, number] = [0, 0, 10];
  const changedRecipe = {
    ...recipe,
    parts: recipe.parts.map((part) => ({
      ...part,
      gui: { ...part.gui, rotation },
    })),
  };
  expect(
    createManifest(
      ['A'],
      new Map([['A', { icon: { kind: 'generated', recipe: changedRecipe } }]]),
      sources,
      FIXTURE_UNIFONT,
    ).recipes[0]?.id,
  ).not.toBe(original);
  const input = {
    sources: manifest.sources,
    renderer: manifest.renderer,
    catalogue: manifest.catalogue,
    recipe,
  };
  expect(
    assetIdentity({
      ...input,
      catalogue: { ...manifest.catalogue, conditions: true },
    }),
  ).not.toBe(original);
  expect(assetIdentity({ ...input, recipe: { ...recipe, frame: 1 } })).not.toBe(
    original,
  );
  expect(
    assetIdentity({ ...input, recipe: { ...recipe, glint: true } }),
  ).not.toBe(original);
});

it('refuses malformed identities, unsafe references, missing recipes, conflicts and misleading coverage', () => {
  const manifest = createManifest(
    ['DIAMOND'],
    new Map([['DIAMOND', generated]]),
    sources,
    FIXTURE_UNIFONT,
  );
  const entry = manifest.recipes[0];
  if (!entry) throw new Error('Fixture recipe is missing.');
  const unsafe = structuredClone(manifest);
  const unsafePart = unsafe.recipes[0]?.recipe.parts[0];
  if (unsafePart?.kind !== 'sprite')
    throw new Error('Fixture sprite is missing.');
  unsafePart.layers[0] = {
    texture: 'minecraft:../outside',
    atlas: 'minecraft:items',
  };
  const cases = [
    { ...manifest, recipes: [{ ...entry, id: 'e'.repeat(64) }] },
    { ...manifest, recipes: [] },
    { ...manifest, recipes: [entry, entry] },
    { ...manifest, items: [...manifest.items, ...manifest.items] },
    { ...manifest, items: [] },
    { ...manifest, coverage: { ...manifest.coverage, sprites: 100 } },
    { ...manifest, catalogue: { ...manifest.catalogue, conditions: true } },
    {
      ...manifest,
      items: [
        {
          id: 'DIAMOND',
          icon: { kind: 'head', skin: 'xyz', assetId: entry.id },
        },
      ],
    },
    {
      ...manifest,
      sources: {
        ...sources,
        hypixel: {
          ...sources.hypixel,
          url:
            'https://resourcepacks.hypixel.net/SkyBlock/' +
            sources.hypixel.deployId +
            '/98.zip',
        },
      },
    },
    unsafe,
  ];
  for (const invalid of cases)
    expect(() => validateManifest(invalid, ['DIAMOND'])).toThrow();
  expect(() =>
    createManifest(
      ['DIAMOND', 'DIAMOND'],
      new Map([['DIAMOND', generated]]),
      sources,
      FIXTURE_UNIFONT,
    ),
  ).toThrow(/mapping/);
  expect(() =>
    createManifest(
      ['DIAMOND'],
      new Map([['OTHER', generated]]),
      sources,
      FIXTURE_UNIFONT,
    ),
  ).toThrow(/resolution/);
  expect(() => validateManifest(manifest, ['OTHER'])).toThrow(/mapping/);
});

describe('glyphs', () => {
  const glyphs: FontGlyph[] = [
    {
      source: 'pack',
      char: '',
      cell: {
        texture: 'hypixel_skyblock:gui/mobs',
        columns: 2,
        rows: 1,
        column: 0,
        row: 0,
      },
    },
    {
      source: 'minecraft',
      char: '❤',
      cell: {
        texture: 'minecraft:font/nonlatin_european',
        columns: 16,
        rows: 16,
        column: 4,
        row: 2,
      },
      ascent: 7,
      height: 8,
    },
    { source: 'unifont', char: '☘', bits: '3'.repeat(32) },
  ];
  const glyphIds = (pins: IconSources, unifont: UnifontRelease) =>
    createManifest([], new Map(), pins, unifont, undefined, glyphs).glyphs.map(
      ({ id }) => id,
    );

  it('names a pack glyph by the pack, and the others by their pins and the frame revision', () => {
    const [pack, minecraft, unifont] = createManifest(
      [],
      new Map(),
      sources,
      FIXTURE_UNIFONT,
      undefined,
      glyphs,
    ).glyphs;
    expect(pack?.id).toBe(
      assetIdentity({ hypixel: sources.hypixel, glyph: pack?.recipe }),
    );
    expect(minecraft?.id).toBe(
      assetIdentity({
        minecraft: sources.minecraft,
        hypixel: sources.hypixel,
        frameRevision: GLYPH_FRAME_REVISION,
        glyph: minecraft?.recipe,
      }),
    );
    expect(unifont?.id).toBe(
      assetIdentity({
        unifont: FIXTURE_UNIFONT,
        frameRevision: GLYPH_FRAME_REVISION,
        glyph: unifont?.recipe,
      }),
    );
  });

  it('renames a Minecraft glyph with the Hypixel pin, and a Unifont glyph with its pin', () => {
    const [pack, minecraft, unifont] = glyphIds(sources, FIXTURE_UNIFONT);
    const otherPack = glyphIds(
      { ...sources, hypixel: { ...sources.hypixel, sha1: 'f'.repeat(40) } },
      FIXTURE_UNIFONT,
    );
    expect(otherPack[0]).not.toBe(pack);
    expect(otherPack[1]).not.toBe(minecraft);
    expect(otherPack[2]).toBe(unifont);
    const otherFont = glyphIds(sources, {
      ...FIXTURE_UNIFONT,
      sha1: 'f'.repeat(40),
    });
    expect(otherFont.slice(0, 2)).toEqual([pack, minecraft]);
    expect(otherFont[2]).not.toBe(unifont);
  });

  it('refuses a tampered glyph id, a cell outside its grid and a duplicate character', () => {
    const manifest = createManifest(
      [],
      new Map(),
      sources,
      FIXTURE_UNIFONT,
      undefined,
      glyphs,
    );
    const pack = manifest.glyphs[0];
    if (pack?.source !== 'pack') throw new Error('Fixture glyph is missing.');
    const outside = { ...pack.recipe, column: 2 };
    const cases = [
      [{ ...pack, id: 'e'.repeat(64) }],
      [
        {
          ...pack,
          recipe: outside,
          id: assetIdentity({ hypixel: sources.hypixel, glyph: outside }),
        },
      ],
      [pack, pack],
    ];
    for (const invalid of cases)
      expect(() =>
        validateManifest({ ...manifest, glyphs: invalid }, []),
      ).toThrow(/glyph/);
  });
});
