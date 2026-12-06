import { strToU8, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import { resourceArchive } from './resources.ts';

it('rejects STORE entries whose size headers understate the retained texture bytes', () => {
  const archive = zipSync(
    {
      'assets/minecraft/textures/item/oversized.png': new Uint8Array(
        8 * 1024 * 1024 + 1,
      ),
    },
    { level: 0 },
  );
  const view = new DataView(
    archive.buffer,
    archive.byteOffset,
    archive.byteLength,
  );
  const central = view.getUint32(archive.length - 22 + 16, true);
  view.setUint32(22, 1, true);
  view.setUint32(central + 24, 1, true);
  expect(() => resourceArchive([archive])).toThrow(/resource limits/);
});

it('separates namespaces, applies exact pack overrides and rejects unsafe archive/resource paths', () => {
  const jar = zipSync({
    'assets/minecraft/items/shared.json': strToU8('{"value":"vanilla"}'),
    'assets/minecraft/textures/item/shared.png': new Uint8Array([1]),
  });
  const pack = zipSync({
    'assets/hypixel_skyblock/items/shared.json': strToU8('{"value":"custom"}'),
    'assets/minecraft/items/shared.json': strToU8('{"value":"override"}'),
  });
  const resources = resourceArchive([jar, pack]);
  expect(resources.json('items', 'shared')).toEqual({ value: 'override' });
  expect(resources.json('items', 'hypixel_skyblock:shared')).toEqual({
    value: 'custom',
  });
  expect(resources.texture('minecraft:item/shared')).toEqual(
    new Uint8Array([1]),
  );
  expect(resources.json('items', 'hypixel_skyblock:missing')).toBeUndefined();
  for (const id of [
    '../shared',
    'minecraft:../shared',
    '/shared',
    String.raw`minecraft:a\b`,
    'a:b:c',
    'minecraft:a//b',
  ]) {
    expect(() => resources.json('items', id), id).toThrow(/resource/i);
  }
  expect(() =>
    resourceArchive([
      zipSync({ 'assets/minecraft/../outside.json': strToU8('{}') }),
    ]),
  ).toThrow(/archive/i);
});
