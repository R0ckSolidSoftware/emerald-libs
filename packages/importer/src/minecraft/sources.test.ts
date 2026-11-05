import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { expect, it } from 'vitest';
import {
  resolveHypixelRelease,
  acquireHypixel,
  minecraftLicense,
} from './sources.ts';

it('refreshes a compatible official pack pin and verifies its archive and licence', async () => {
  const archive = zipSync({ LICENSE: strToU8('Synthetic pack permission.') });
  const sha1 = createHash('sha1').update(archive).digest('hex');
  const deployId = 'b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b';
  const url = `https://resourcepacks.hypixel.net/SkyBlock/${deployId}/97.zip`;
  const pin = await resolveHypixelRelease(97, async () => ({
    success: true,
    packs: [
      {
        id: 'SkyBlock',
        deployId,
        versions: [{ packFormat: 97, hash: sha1, url }],
      },
    ],
  }));
  expect(pin).toEqual({ deployId, packFormat: 97, url, sha1 });
  const cache = await mkdtemp(join(tmpdir(), 'emerald-pack-test-'));
  try {
    let requests = 0;
    const source = await acquireHypixel(
      pin,
      async (requested) => {
        expect(requested).toBe(url);
        requests++;
        return archive;
      },
      cache,
    );
    expect(requests).toBe(1);
    expect(source.license).toBe('Synthetic pack permission.');
    await expect(
      acquireHypixel(
        { ...pin, sha1: '0'.repeat(40) },
        async () => archive,
        cache,
      ),
    ).rejects.toThrow(/SHA-1/);
  } finally {
    await rm(cache, { recursive: true, force: true });
  }
});

it('retains the licence embedded in a Minecraft archive and refuses absent notices', () => {
  expect(
    minecraftLicense(
      zipSync({
        'META-INF/LICENSE': strToU8('Synthetic Minecraft archive notice.'),
      }),
    ),
  ).toBe('Synthetic Minecraft archive notice.');
  expect(() => minecraftLicense(zipSync({}))).toThrow(/LICENSE/);
});

it('uses recorded pins offline, replaces corrupt caches, and refuses foreign URLs and missing licences', async () => {
  const cache = await mkdtemp(join(tmpdir(), 'emerald-pack-test-'));
  const archive = zipSync({ LICENSE: strToU8('Synthetic permission.') });
  const sha1 = createHash('sha1').update(archive).digest('hex');
  const pin = {
    deployId: 'b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b',
    packFormat: 97,
    url: 'https://resourcepacks.hypixel.net/SkyBlock/b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b/97.zip',
    sha1,
  };
  try {
    await acquireHypixel(pin, async () => archive, cache);
    const offline = async () => {
      throw new Error('Network access is forbidden.');
    };
    expect((await acquireHypixel(pin, offline, cache)).license).toBe(
      'Synthetic permission.',
    );
    const cachedFile = join(cache, `hypixel-${sha1}.zip`);
    expect(await readFile(cachedFile)).toEqual(Buffer.from(archive));
    // A tampered cache is downloaded again, not trusted.
    await writeFile(cachedFile, new Uint8Array([1, 2, 3]));
    expect(
      (await acquireHypixel(pin, async () => archive, cache)).archive,
    ).toEqual(archive);
    expect(await readFile(cachedFile)).toEqual(Buffer.from(archive));
    await expect(
      acquireHypixel(
        { ...pin, url: 'https://example.com/97.zip' },
        offline,
        cache,
      ),
    ).rejects.toThrow(/pin/);
    const noLicense = zipSync({ 'pack.mcmeta': strToU8('{}') });
    await expect(
      acquireHypixel(
        { ...pin, sha1: createHash('sha1').update(noLicense).digest('hex') },
        async () => noLicense,
        cache,
      ),
    ).rejects.toThrow(/LICENSE/);
  } finally {
    await rm(cache, { recursive: true, force: true });
  }
});
