import { strToU8, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { resourceArchive } from './resources.ts';
import { resolveDefinition } from './recipes.ts';

/** Original model data and placeholder texture bytes, with no upstream artwork. */
function fixture(json: Record<string, unknown>, textures: string[] = []) {
  return resourceArchive([
    zipSync({
      'assets/minecraft/atlases/items.json': strToU8(
        JSON.stringify({
          sources: [{ type: 'directory', source: 'item', prefix: 'item/' }],
        }),
      ),
      'assets/minecraft/atlases/blocks.json': strToU8(
        JSON.stringify({
          sources: [{ type: 'directory', source: 'block', prefix: 'block/' }],
        }),
      ),
      ...Object.fromEntries(
        Object.entries(json).map(([path, value]) => [
          path,
          strToU8(JSON.stringify(value)),
        ]),
      ),
      ...Object.fromEntries(
        textures.map((path) => [path, new Uint8Array([1])]),
      ),
    }),
  ]);
}

it('supports bounded atlas filters and rejects expressions that can backtrack', () => {
  const filtered = (path: string) =>
    fixture(
      {
        'assets/minecraft/items/test.json': {
          model: { type: 'model', model: 'item/test' },
        },
        'assets/minecraft/models/item/test.json': {
          parent: 'builtin/generated',
          textures: { layer0: 'item/aaaaaaaab' },
        },
        'assets/minecraft/atlases/items.json': {
          sources: [
            { type: 'directory', source: 'item', prefix: 'item/' },
            { type: 'filter', pattern: { path } },
          ],
        },
      },
      ['assets/minecraft/textures/item/aaaaaaaab.png'],
    );
  expect(() => resolveDefinition('test', filtered('item/.*b'))).toThrow(
    /sprite/,
  );
  expect(() => resolveDefinition('test', filtered('item/(a+)+'))).toThrow(
    /Unsupported atlas filter/,
  );
});

it('inherits the vanilla sprite shape while preserving custom overrides, every layer, tints and GUI lighting', () => {
  const resources = fixture(
    {
      'assets/hypixel_skyblock/items/item/phone.json': {
        model: {
          type: 'model',
          model: 'hypixel_skyblock:item/phone',
          tints: [{ type: 'constant', value: 0xff0000 }],
        },
      },
      'assets/hypixel_skyblock/models/item/phone.json': {
        parent: 'item/paper',
        textures: {
          layer0: '#custom',
          custom: 'hypixel_skyblock:item/phone',
          layer1: 'minecraft:item/overlay',
          layer2: 'hypixel_skyblock:item/detail',
        },
        display: { gui: { rotation: [0, 0, 15], scale: [0.8, 0.8, 0.8] } },
      },
      'assets/minecraft/models/item/paper.json': {
        parent: 'item/generated',
        textures: { layer0: 'minecraft:item/paper' },
      },
      'assets/minecraft/models/item/generated.json': {
        parent: 'builtin/generated',
        gui_light: 'front',
      },
    },
    [
      'assets/hypixel_skyblock/textures/item/phone.png',
      'assets/minecraft/textures/item/overlay.png',
      'assets/hypixel_skyblock/textures/item/detail.png',
    ],
  );
  expect(resolveDefinition('hypixel_skyblock:item/phone', resources)).toEqual({
    frame: 0,
    glint: false,
    parts: [
      {
        kind: 'sprite',
        model: 'hypixel_skyblock:item/phone',
        layers: [
          {
            texture: 'hypixel_skyblock:item/phone',
            atlas: 'minecraft:items',
            tint: { kind: 'fixed', color: '#ff0000' },
          },
          { texture: 'minecraft:item/overlay', atlas: 'minecraft:items' },
          { texture: 'hypixel_skyblock:item/detail', atlas: 'minecraft:items' },
        ],
        gui: {
          rotation: [0, 0, 15],
          translation: [0, 0, 0],
          scale: [0.8, 0.8, 0.8],
        },
        lighting: 'front',
      },
    ],
  });
});

it('preserves layered atlas membership, explicit sprite mappings, filters and translucency', () => {
  const base = zipSync({
    'assets/minecraft/atlases/items.json': strToU8(
      '{"sources":[{"type":"directory","source":"item","prefix":"item/"}]}',
    ),
    'assets/minecraft/models/item/generated.json': strToU8(
      '{"parent":"builtin/generated"}',
    ),
    'assets/minecraft/items/normal.json': strToU8(
      '{"model":{"type":"model","model":"item/normal"}}',
    ),
    'assets/minecraft/items/blocked.json': strToU8(
      '{"model":{"type":"model","model":"item/blocked"}}',
    ),
    'assets/minecraft/models/item/normal.json': strToU8(
      '{"parent":"item/generated","textures":{"layer0":"item/normal"}}',
    ),
    'assets/minecraft/models/item/blocked.json': strToU8(
      '{"parent":"item/generated","textures":{"layer0":"item/blocked"}}',
    ),
    'assets/minecraft/textures/item/normal.png': new Uint8Array([1]),
    'assets/minecraft/textures/item/blocked.png': new Uint8Array([1]),
  });
  const pack = zipSync({
    'assets/minecraft/atlases/items.json': strToU8(
      '{"sources":[{"type":"single","resource":"hypixel_skyblock:odd/art","sprite":"hypixel_skyblock:item/special"},{"type":"filter","pattern":{"namespace":"minecraft","path":"item/blocked"}}]}',
    ),
    'assets/hypixel_skyblock/items/special.json': strToU8(
      '{"model":{"type":"model","model":"hypixel_skyblock:item/special"}}',
    ),
    'assets/hypixel_skyblock/models/item/special.json': strToU8(
      '{"parent":"item/generated","textures":{"layer0":{"sprite":"hypixel_skyblock:item/special","atlas":"minecraft:items","force_translucent":true}}}',
    ),
    'assets/hypixel_skyblock/textures/odd/art.png': new Uint8Array([2]),
  });
  const read = resourceArchive([base, pack]);
  expect(resolveDefinition('normal', read).parts[0]).toMatchObject({
    layers: [{ texture: 'minecraft:item/normal' }],
  });
  expect(
    resolveDefinition('hypixel_skyblock:special', read).parts[0],
  ).toMatchObject({
    layers: [
      {
        texture: 'hypixel_skyblock:odd/art',
        atlas: 'minecraft:items',
        forceTranslucent: true,
      },
    ],
  });
  expect(() => resolveDefinition('blocked', read)).toThrow(/sprite/);
});

it('rejects cyclic, missing, malformed and unsafe source references instead of accepting partial models', () => {
  const definition = {
    'assets/minecraft/items/bad.json': {
      model: { type: 'model', model: 'item/bad' },
    },
  };
  const cases = [
    { 'assets/minecraft/models/item/bad.json': { parent: 'item/bad' } },
    { 'assets/minecraft/models/item/bad.json': { parent: 'item/missing' } },
    { 'assets/minecraft/models/item/bad.json': { parent: '../outside' } },
    {
      'assets/minecraft/models/item/bad.json': {
        parent: 'builtin/generated',
        textures: { layer0: '#other', other: '#layer0' },
      },
    },
    {
      'assets/minecraft/models/item/bad.json': {
        parent: 'builtin/generated',
        textures: { layer0: '../outside' },
      },
    },
    {
      'assets/minecraft/models/item/bad.json': {
        parent: 'builtin/generated',
        textures: { layer0: 'item/missing' },
        display: { gui: { rotation: [1, 2] } },
      },
    },
  ];
  for (const json of cases)
    expect(() =>
      resolveDefinition('bad', fixture({ ...definition, ...json })),
    ).toThrow();
});

it('retains inherited stair and fence geometry, face UVs, rotations, lighting and child element overrides', () => {
  const lower = {
    from: [0, 0, 0],
    to: [16, 8, 16],
    faces: {
      north: {
        texture: '#side',
        uv: [1, 2, 15, 8],
        rotation: 90,
        tintindex: 0,
      },
    },
  };
  const upper = {
    from: [0, 8, 8],
    to: [16, 16, 16],
    rotation: { origin: [8, 8, 8], axis: 'y', angle: 22.5, rescale: true },
    shade: false,
    faces: { up: { texture: '#top' } },
  };
  const files = {
    'assets/minecraft/items/stairs.json': {
      model: {
        type: 'model',
        model: 'block/stairs',
        tints: [{ type: 'constant', value: 0xabcdef }],
      },
    },
    'assets/minecraft/models/block/stairs.json': {
      parent: 'block/base',
      textures: { side: 'block/stone', top: '#side' },
    },
    'assets/minecraft/models/block/base.json': {
      elements: [lower, upper],
      ambientocclusion: false,
      display: {
        gui: { rotation: [30, 225, 0], scale: [0.625, 0.625, 0.625] },
      },
      gui_light: 'side',
    },
    'assets/minecraft/items/fence.json': {
      model: { type: 'model', model: 'block/fence' },
    },
    'assets/minecraft/models/block/fence.json': {
      parent: 'block/base',
      textures: { side: 'block/stone' },
      elements: [
        {
          from: [6, 0, 6],
          to: [10, 16, 10],
          faces: { north: { texture: '#side' } },
        },
        {
          from: [0, 6, 7],
          to: [6, 9, 9],
          faces: { north: { texture: '#side' } },
        },
      ],
    },
  };
  const resources = fixture(files, [
    'assets/minecraft/textures/block/stone.png',
  ]);
  const stairs = resolveDefinition('stairs', resources).parts[0];
  expect(stairs).toMatchObject({
    kind: 'model',
    ambientOcclusion: false,
    lighting: 'side',
    gui: { rotation: [30, 225, 0], scale: [0.625, 0.625, 0.625] },
    tints: [{ kind: 'fixed', color: '#abcdef' }],
    elements: [
      {
        ...lower,
        faces: {
          north: {
            ...lower.faces.north,
            texture: 'minecraft:block/stone',
            atlas: 'minecraft:blocks',
          },
        },
      },
      {
        ...upper,
        faces: {
          up: { texture: 'minecraft:block/stone', atlas: 'minecraft:blocks' },
        },
      },
    ],
  });
  expect(resolveDefinition('fence', resources).parts[0]).toMatchObject({
    kind: 'model',
    elements: [
      { from: [6, 0, 6], to: [10, 16, 10] },
      { from: [0, 6, 7], to: [6, 9, 9] },
    ],
  });
});

it('resolves every composite part through false and fallback branches and refuses incomplete compositions', () => {
  const files = {
    'assets/minecraft/items/composed.json': {
      model: {
        type: 'composite',
        models: [
          {
            type: 'condition',
            on_true: { type: 'unsupported' },
            on_false: {
              type: 'select',
              cases: [{ model: { type: 'unsupported' } }],
              fallback: { type: 'model', model: 'item/red' },
            },
          },
          {
            type: 'range_dispatch',
            entries: [{ model: { type: 'unsupported' } }],
            fallback: {
              type: 'model',
              model: 'item/blue',
              tints: [{ type: 'dye', default: 0x123456 }],
            },
          },
        ],
      },
    },
    'assets/minecraft/models/item/generated.json': {
      parent: 'builtin/generated',
    },
    'assets/minecraft/models/item/red.json': {
      parent: 'item/generated',
      textures: { layer0: 'item/red' },
    },
    'assets/minecraft/models/item/blue.json': {
      parent: 'item/generated',
      textures: { layer0: 'item/blue' },
    },
  };
  const textures = [
    'assets/minecraft/textures/item/red.png',
    'assets/minecraft/textures/item/blue.png',
  ];
  const recipe = resolveDefinition('composed', fixture(files, textures));
  expect(
    recipe.parts.map((part) => (part.kind === 'sprite' ? part.layers : [])),
  ).toEqual([
    [{ texture: 'minecraft:item/red', atlas: 'minecraft:items' }],
    [
      {
        texture: 'minecraft:item/blue',
        atlas: 'minecraft:items',
        tint: { kind: 'dye', default: '#123456' },
      },
    ],
  ]);
  expect(() =>
    resolveDefinition('composed', fixture(files, textures.slice(0, 1))),
  ).toThrow(/sprite.*blue/);
  const noFallback = fixture({
    'assets/minecraft/items/missing.json': {
      model: {
        type: 'select',
        cases: [{ model: { type: 'model', model: 'item/red' } }],
      },
    },
  });
  expect(() => resolveDefinition('missing', noFallback)).toThrow(/fallback/i);
});
