import { describe, expect, it } from 'vitest'
import { resolveIcon } from './icons.ts'
import type { Json } from '../shared/json.ts'
import { resourceArchive } from '../sources/minecraft/resources.ts'
import { zipSync, strToU8 } from 'fflate'

/** Original sprite definitions with leather and potion tint defaults. */
function read(path: string): Json | undefined {
  const sprite = /^items\/(coal|diamond|diamond_sword|poppy|lapis_lazuli|oak_boat|enchanted_book)\.json$/.exec(path)
  if (sprite) {
    return { model: { type: 'model', model: `item/${sprite[1]}` } }
  }
  const model = /^models\/item\/(coal|diamond|diamond_sword|poppy|lapis_lazuli|oak_boat|enchanted_book)\.json$/.exec(
    path,
  )
  if (model) {
    return {
      parent: 'item/generated',
      textures: { layer0: `item/${model[1]}` },
    }
  }
  switch (path) {
    case 'models/item/generated.json':
      return {}
    case 'items/leather_helmet.json':
      return {
        model: {
          type: 'model',
          model: 'item/leather_helmet',
          tints: [{ type: 'dye', default: -6_265_536 }],
        },
      }
    case 'models/item/leather_helmet.json':
      return {
        parent: 'item/generated',
        textures: {
          layer0: 'item/leather_helmet',
          layer1: 'item/leather_helmet_overlay',
        },
      }
    case 'items/potion.json':
      return {
        model: {
          type: 'model',
          model: 'item/potion',
          tints: [{ type: 'potion', default: -13_083_194 }],
        },
      }
    case 'models/item/potion.json':
      return {
        parent: 'item/generated',
        textures: { layer0: 'item/potion_overlay', layer1: 'item/potion' },
      }
    default:
      return undefined
  }
}

/** A skull's texture property, base64-encoded as the game stores it. */
const skin = (json: string) =>
  `{SkullOwner:{Properties:{textures:[0:{Value:"${Buffer.from(json).toString('base64')}"}]}}}`

const names = [
  'coal',
  'diamond',
  'diamond_sword',
  'poppy',
  'lapis_lazuli',
  'oak_boat',
  'enchanted_book',
  'leather_helmet',
  'potion',
]
const definitions = Object.fromEntries(
  names
    .flatMap((name) => ['items/' + name + '.json', 'models/item/' + name + '.json'])
    .map((path) => ['assets/minecraft/' + path, strToU8(JSON.stringify(read(path)))]),
)
const resources = resourceArchive([
  zipSync({
    ...definitions,
    'assets/minecraft/models/item/generated.json': strToU8('{"parent":"builtin/generated"}'),
    'assets/minecraft/atlases/items.json': strToU8(
      '{"sources":[{"type":"directory","source":"item","prefix":"item/"}]}',
    ),
    ...Object.fromEntries(
      [...names, 'leather_helmet_overlay', 'potion_overlay'].map((name) => [
        'assets/minecraft/textures/item/' + name + '.png',
        new Uint8Array([1]),
      ]),
    ),
  }),
])

describe('resolveIcon retained item data', () => {
  it('names valid player heads and rejects arbitrary skin hosts', () => {
    const head = (url: string) =>
      resolveIcon(
        {
          itemid: 'minecraft:skull',
          damage: 3,
          nbttag: skin(JSON.stringify({ textures: { SKIN: { url } } })),
        },
        resources,
      ).icon
    expect(head('http://textures.minecraft.net/texture/a1b2c3')).toEqual({
      kind: 'head',
      skin: 'a1b2c3',
    })
    expect(head('https://other.example/texture/a1b2c3')).toMatchObject({
      kind: 'none',
    })
    expect(resolveIcon({ itemid: 'minecraft:skull', damage: 3 }, resources).icon).toMatchObject({ kind: 'none' })
  })

  it('retains legacy id and damage remapping and records custom-model fallbacks', () => {
    expect(resolveIcon({ itemid: 'minecraft:red_flower', damage: 0 }, resources).icon).toMatchObject({
      kind: 'generated',
      recipe: { parts: [{ layers: [{ texture: 'minecraft:item/poppy' }] }] },
    })
    expect(resolveIcon({ itemid: 'minecraft:dye', damage: 4 }, resources).icon).toMatchObject({
      recipe: {
        parts: [{ layers: [{ texture: 'minecraft:item/lapis_lazuli' }] }],
      },
    })
    expect(resolveIcon({ itemid: 'minecraft:boat' }, resources).icon).toMatchObject({
      recipe: { parts: [{ layers: [{ texture: 'minecraft:item/oak_boat' }] }] },
    })
    expect(
      resolveIcon(
        {
          itemid: 'minecraft:diamond_sword',
          nbttag: '{ItemModel:"hypixel_skyblock:item/missing"}',
        },
        resources,
      ),
    ).toMatchObject({
      icon: { kind: 'generated' },
      fallbackReason: expect.any(String),
    })
  })

  it('draws the plain item for a damage that names no variant', () => {
    for (const damage of [99, 'length']) {
      expect(resolveIcon({ itemid: 'minecraft:coal', damage }, resources).icon).toMatchObject({
        recipe: { parts: [{ layers: [{ texture: 'minecraft:item/coal' }] }] },
      })
    }
  })

  it('retains leather dyes, default tints and legacy potion colours in build recipes', () => {
    const icon = (itemid: string, damage = 0, nbttag = '') => resolveIcon({ itemid, damage, nbttag }, resources).icon
    expect(icon('minecraft:leather_helmet', 0, '{display:{color:16711680}}')).toMatchObject({
      recipe: {
        parts: [
          {
            layers: [
              { tint: { kind: 'fixed', color: '#ff0000' } },
              { texture: 'minecraft:item/leather_helmet_overlay' },
            ],
          },
        ],
      },
    })
    expect(icon('minecraft:leather_helmet')).toMatchObject({
      recipe: { parts: [{ layers: [{ tint: { color: '#a06540' } }, {}] }] },
    })
    expect(icon('minecraft:potion', 2)).toMatchObject({
      recipe: { parts: [{ layers: [{ tint: { color: '#33ebff' } }, {}] }] },
    })
    expect(icon('minecraft:potion')).toMatchObject({
      recipe: { parts: [{ layers: [{ tint: { color: '#385dc6' } }, {}] }] },
    })
  })
})
