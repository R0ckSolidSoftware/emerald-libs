import { strToU8, zipSync } from 'fflate';
import { expect, it, vi } from 'vitest';
import { resourceArchive } from './minecraft/resources.ts';
import { resolveIcon } from './icons.ts';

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
        tints: [{ type: 'dye', default: 0xffffff }],
      },
    },
    'assets/hypixel_skyblock/models/item/custom.json': {
      parent: 'item/generated',
      textures: { layer0: 'hypixel_skyblock:item/custom' },
    },
    'assets/hypixel_skyblock/items/item/unsupported.json': {
      model: { type: 'special' },
    },
  };
  return resourceArchive([
    zipSync({
      ...Object.fromEntries(
        Object.entries(files).map(([path, value]) => [
          path,
          strToU8(JSON.stringify(value)),
        ]),
      ),
      'assets/minecraft/textures/item/paper.png': new Uint8Array([1]),
      'assets/hypixel_skyblock/textures/item/custom.png': new Uint8Array([2]),
    }),
  ]);
}

it('prefers supported custom models over paper and heads, preserves explicit fallbacks and leaves display icons unchanged', () => {
  const skin = 'a'.repeat(64);
  const texture = Buffer.from(
    JSON.stringify({
      textures: {
        SKIN: { url: `https://textures.minecraft.net/texture/${skin}` },
      },
    }),
  ).toString('base64');
  const paper = {
    itemid: 'minecraft:paper',
    nbttag: '{ItemModel:"hypixel_skyblock:item/custom",color:1193046}',
  };
  const head = {
    itemid: 'minecraft:skull',
    damage: 3,
    nbttag: `{ItemModel:"hypixel_skyblock:item/custom",Value:"${texture}"}`,
  };
  const read = resources();
  const network = vi.fn(() => {
    throw new Error('Skin acquisition is forbidden.');
  });
  vi.stubGlobal('fetch', network);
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
    });
    expect(resolveIcon(head, read)).toMatchObject({
      icon: { kind: 'generated' },
    });
    const unsupported = {
      ...head,
      nbttag: head.nbttag.replace('item/custom', 'item/unsupported'),
    };
    expect(resolveIcon(unsupported, read)).toMatchObject({
      icon: { kind: 'head', skin },
      fallbackReason: expect.stringMatching(/Unsupported/),
    });
    const missing = {
      ...paper,
      nbttag: '{ItemModel:"hypixel_skyblock:item/missing"}',
    };
    expect(resolveIcon(missing, read)).toMatchObject({
      icon: {
        kind: 'generated',
        recipe: { parts: [{ layers: [{ texture: 'minecraft:item/paper' }] }] },
      },
      fallbackReason: expect.stringMatching(/missing/),
    });
    expect(
      resolveIcon({ itemid: 'minecraft:not_present' }, read),
    ).toMatchObject({
      icon: { kind: 'none' },
      fallbackReason: expect.any(String),
    });
    expect(resolveIcon(head, resourceArchive([])).icon).toEqual({
      kind: 'head',
      skin,
    });
    expect(network).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
