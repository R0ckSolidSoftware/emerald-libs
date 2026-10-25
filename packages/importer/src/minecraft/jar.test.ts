import { createHash } from 'node:crypto';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { checkJar, jarJson, resolveRelease } from './jar.ts';
import { mojangFetch } from './mojang-fixture.test-helper.ts';

/** A tiny jar, built here so no Mojang file is ever part of the repository. */
const jar = zipSync({
  'assets/minecraft/items/diamond.json': strToU8('{"model":{"type":"model"}}'),
  'assets/minecraft/textures/item/diamond.png': new Uint8Array([
    137, 80, 78, 71,
  ]),
});
const sha1 = (bytes: Uint8Array) =>
  createHash('sha1').update(bytes).digest('hex');

describe('resolveRelease', () => {
  const jarUrl = `https://piston-data.mojang.com/v1/objects/${sha1(jar)}/client.jar`;
  const version = { downloads: { client: { url: jarUrl, sha1: sha1(jar) } } };

  it('finds a release through the version manifest', async () => {
    await expect(resolveRelease('26.3', mojangFetch(version))).resolves.toEqual(
      {
        version: '26.3',
        jarUrl,
        jarSha1: sha1(jar),
      },
    );
    await expect(resolveRelease('1.0', mojangFetch(version))).rejects.toThrow(
      'Minecraft 1.0 is not in the version manifest.',
    );
    // A jar from anywhere but Mojang is refused, whatever the manifest says.
    await expect(
      resolveRelease(
        '26.3',
        mojangFetch({
          downloads: { client: { url: 'https://example.com/client.jar' } },
        }),
      ),
    ).rejects.toThrow('Minecraft 26.3 lists no client jar from Mojang.');
  });

  it('trusts a version JSON only from Mojang and only with the SHA-1 the manifest names', async () => {
    await expect(
      resolveRelease(
        '26.3',
        mojangFetch(version, { url: 'https://example.com/26.3.json' }),
      ),
    ).rejects.toThrow(/26\.3.*Mojang/);
    await expect(
      resolveRelease('26.3', mojangFetch(version, { sha1: '0'.repeat(40) })),
    ).rejects.toThrow(/SHA-1/);
  });
});

describe('checkJar', () => {
  it('accepts only the jar the pin names', () => {
    expect(() => checkJar(jar, sha1(jar))).not.toThrow();
    expect(() => checkJar(jar, '0'.repeat(40))).toThrow(/SHA-1/);
  });
});

describe('jarJson', () => {
  it('reads JSON under assets/minecraft/', () => {
    const read = jarJson(jar);
    expect(read('items/diamond.json')).toEqual({ model: { type: 'model' } });
    expect(read('items/emerald.json')).toBeUndefined();
  });
});
