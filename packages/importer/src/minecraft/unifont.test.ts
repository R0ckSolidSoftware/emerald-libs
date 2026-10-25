import { createHash } from 'node:crypto';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { mojangFetch } from './mojang-fixture.test-helper.ts';
import { MAX_HEX_BYTES, readUnifont, resolveUnifont } from './unifont.ts';

const sha1 = (bytes: Uint8Array) =>
  createHash('sha1').update(bytes).digest('hex');

describe('resolveUnifont', () => {
  const fontHash = 'c'.repeat(40);
  const index = strToU8(
    JSON.stringify({
      objects: { 'minecraft/font/unifont.zip': { hash: fontHash, size: 1 } },
    }),
  );
  const indexUrl = `https://piston-meta.mojang.com/v1/packages/${sha1(index)}/34.json`;
  const version = (url: string) => ({
    assetIndex: { id: '34', sha1: sha1(index), url },
  });

  it('finds Unifont through the version JSON and an asset index that matches its SHA-1', async () => {
    await expect(
      resolveUnifont(
        '26.3',
        mojangFetch(version(indexUrl), {}, { [indexUrl]: index }),
      ),
    ).resolves.toEqual({
      assetIndexId: '34',
      assetIndexSha1: sha1(index),
      sha1: fontHash,
    });
    // An index that is not the one the version names is refused before it is read.
    await expect(
      resolveUnifont(
        '26.3',
        mojangFetch(
          version(indexUrl),
          {},
          { [indexUrl]: strToU8('{"objects":{}}') },
        ),
      ),
    ).rejects.toThrow(/SHA-1/);
  });

  it('refuses an asset index from anywhere but Mojang', async () => {
    await expect(
      resolveUnifont(
        '26.3',
        mojangFetch(
          version('https://example.com/34.json'),
          {},
          {
            'https://example.com/34.json': index,
          },
        ),
      ),
    ).rejects.toThrow('Minecraft 26.3 lists no asset index from Mojang.');
  });
});

describe('readUnifont', () => {
  const row = (digit: string) => digit.repeat(32);

  it('reads lower-case digits as upper case, and takes each code point from the first file', () => {
    const bitmaps = readUnifont(
      zipSync({
        'b.hex': strToU8(`2618:${row('2')}\n2764:${row('2')}\n`),
        'a.hex': strToU8(`2618:${row('a')}\n`),
      }),
    );
    expect(bitmaps).toEqual(
      new Map([
        [0x2618, row('A')],
        [0x2764, row('2')],
      ]),
    );
  });

  it('refuses a malformed line, naming its file and line', () => {
    expect(() =>
      readUnifont(
        zipSync({ 'a.hex': strToU8(`2618:${row('A')}\n2764:${row('G')}`) }),
      ),
    ).toThrow("Unifont's a.hex line 2 is malformed.");
  });

  it('refuses a .hex file above the size cap before inflating it', () => {
    // Stored, not deflated, so the zip records the file's full size.
    const zip = zipSync(
      { 'a.hex': new Uint8Array(MAX_HEX_BYTES + 1) },
      { level: 0 },
    );
    expect(() => readUnifont(zip)).toThrow("Unifont's a.hex is too large.");
  });
});
