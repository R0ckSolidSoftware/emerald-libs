import { strToU8, zipSync } from 'fflate'
import { expect, it, vi } from 'vitest'
import { resourceArchive } from './minecraft/resources.ts'
import { resolveIcon } from './icons.ts'

/** A model of one cube whose element also holds `field`, which the renderer doesn't know. */
const cubeWith = (field: unknown) => ({
  textures: { all: 'hypixel_skyblock:item/custom' },
  elements: [{ from: [0, 0, 0], to: [16, 16, 16], faces: { north: { texture: '#all' } }, field }],
})

/** Only original synthetic model definitions and placeholder PNG bytes. */
function resources() {
  const files = {
    'assets/minecraft/atlases/items.json': {
      sources: [{ type: 'directory', source: 'item', prefix: 'item/' }],
    },
    'assets/minecraft/models/item/generated.json': {
      parent: 'builtin/generated',
      gui_light: 'front',
    },
    'assets/minecraft/items/paper.json': {
      model: { type: 'model', model: 'item/paper' },
    },
    'assets/minecraft/models/item/paper.json': {
      parent: 'item/generated',
      textures: { layer0: 'item/paper' },
    },
    'assets/hypixel_skyblock/items/item/custom.json': {
      model: {
        type: 'model',
        model: 'hypixel_skyblock:item/custom',
        tints: [{ type: 'dye', default: 0xff_ff_ff }],
      },
    },
    'assets/hypixel_skyblock/models/item/custom.json': {
      parent: 'item/generated',
      textures: { layer0: 'hypixel_skyblock:item/custom' },
    },
    'assets/hypixel_skyblock/items/item/unsupported.json': {
      model: { type: 'special' },
    },
    'assets/hypixel_skyblock/models/block/cube.json': {
      textures: { all: 'hypixel_skyblock:item/custom' },
      elements: [
        {
          from: [0, 0, 0],
          to: [16, 16, 16],
          faces: { north: { texture: '#all' } },
        },
      ],
    },
    'assets/hypixel_skyblock/items/item/posed.json': {
      model: { type: 'model', model: 'hypixel_skyblock:item/posed' },
    },
    'assets/hypixel_skyblock/models/item/posed.json': {
      parent: 'hypixel_skyblock:item/custom',
      display: { gui: { rotation: [0, 0, 15] } },
    },
    'assets/hypixel_skyblock/items/item/front_lit.json': {
      model: { type: 'model', model: 'hypixel_skyblock:block/front_lit' },
    },
    'assets/hypixel_skyblock/models/block/front_lit.json': {
      parent: 'hypixel_skyblock:block/cube',
      gui_light: 'front',
    },
    'assets/hypixel_skyblock/items/item/unknown.json': {
      model: { type: 'model', model: 'hypixel_skyblock:block/unknown' },
    },
    'assets/hypixel_skyblock/models/block/unknown.json': cubeWith(true),
    'assets/hypixel_skyblock/items/item/nested.json': {
      model: { type: 'model', model: 'hypixel_skyblock:block/nested' },
    },
    'assets/hypixel_skyblock/models/block/nested.json': cubeWith(JSON.parse('['.repeat(100) + ']'.repeat(100))),
    'assets/hypixel_skyblock/items/item/mixed.json': {
      model: {
        type: 'composite',
        models: [
          { type: 'model', model: 'hypixel_skyblock:item/custom' },
          { type: 'model', model: 'hypixel_skyblock:block/cube' },
        ],
      },
    },
  }
  return resourceArchive([
    zipSync({
      ...Object.fromEntries(Object.entries(files).map(([path, value]) => [path, strToU8(JSON.stringify(value))])),
      'assets/minecraft/textures/item/paper.png': new Uint8Array([1]),
      'assets/hypixel_skyblock/textures/item/custom.png': new Uint8Array([2]),
    }),
  ])
}

it('prefers supported custom models over paper and heads, preserves explicit fallbacks and leaves display icons unchanged', () => {
  const skin = 'a'.repeat(64)
  const texture = Buffer.from(
    JSON.stringify({
      textures: {
        SKIN: { url: `https://textures.minecraft.net/texture/${skin}` },
      },
    }),
  ).toString('base64')
  const paper = {
    itemid: 'minecraft:paper',
    nbttag: '{ItemModel:"hypixel_skyblock:item/custom",color:1193046}',
  }
  const head = {
    itemid: 'minecraft:skull',
    damage: 3,
    nbttag: `{ItemModel:"hypixel_skyblock:item/custom",Value:"${texture}"}`,
  }
  const read = resources()
  const network = vi.fn(() => {
    throw new Error('Skin acquisition is forbidden.')
  })
  vi.stubGlobal('fetch', network)
  try {
    expect(resolveIcon(paper, read)).toMatchObject({
      icon: {
        kind: 'generated',
        recipe: {
          parts: [
            {
              kind: 'sprite',
              layers: [
                {
                  texture: 'hypixel_skyblock:item/custom',
                  tint: { kind: 'fixed', color: '#123456' },
                },
              ],
            },
          ],
        },
      },
    })
    expect(resolveIcon(head, read)).toMatchObject({
      icon: { kind: 'generated' },
    })
    const unsupported = {
      ...head,
      nbttag: head.nbttag.replace('item/custom', 'item/unsupported'),
    }
    expect(resolveIcon(unsupported, read)).toMatchObject({
      icon: { kind: 'head', skin },
      fallbackReason: expect.stringMatching(/Unsupported/),
    })
    const missing = {
      ...paper,
      nbttag: '{ItemModel:"hypixel_skyblock:item/missing"}',
    }
    expect(resolveIcon(missing, read)).toMatchObject({
      icon: {
        kind: 'generated',
        recipe: { parts: [{ layers: [{ texture: 'minecraft:item/paper' }] }] },
      },
      fallbackReason: expect.stringMatching(/missing/),
    })
    expect(resolveIcon({ itemid: 'minecraft:not_present' }, read)).toMatchObject({
      icon: { kind: 'none' },
      fallbackReason: expect.any(String),
    })
    expect(resolveIcon(head, resourceArchive([])).icon).toEqual({
      kind: 'head',
      skin,
    })
    expect(network).not.toHaveBeenCalled()
  } finally {
    vi.unstubAllGlobals()
  }
})

it.each([
  ['posed', /Unsupported posed sprite hypixel_skyblock:item\/posed/],
  ['front_lit', /Unsupported front-lit model hypixel_skyblock:block\/front_lit/],
  ['unknown', /Invalid rendering recipe for hypixel_skyblock:item\/unknown/],
  ['nested', /Excessive rendering recipe depth/],
  ['mixed', /Unsupported mix of sprite and model parts in hypixel_skyblock:item\/mixed/],
])('falls back to the vanilla item for a %s custom model the renderer cannot draw', (model, reason) => {
  expect(
    resolveIcon(
      {
        itemid: 'minecraft:paper',
        nbttag: `{ItemModel:"hypixel_skyblock:item/${model}"}`,
      },
      resources(),
    ),
  ).toMatchObject({
    icon: {
      kind: 'generated',
      recipe: { parts: [{ layers: [{ texture: 'minecraft:item/paper' }] }] },
    },
    fallbackReason: expect.stringMatching(reason),
  })
})
