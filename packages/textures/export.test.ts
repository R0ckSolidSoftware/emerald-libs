import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { exportAssets } from './export.ts';
import { DATA_SOURCES } from '../importer/src/data-sources.ts';
import { exportFixture, fixtureNotice } from './export-fixture.test-helper.ts';
import { publishSet } from './assets.ts';
import { decodePng } from './png.ts';
import { RENDERER } from '../importer/src/manifest.ts';

/** The decoded pixels of a PNG file. */
async function pixelsOf(file: string): Promise<Uint8Array> {
  return decodePng(await readFile(file)).pixels;
}

test('asset export retains original notices and exports only the selected PNGs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'emerald-export-'));
  try {
    const fixture = await exportFixture(root);
    const { manifest, png, jar, pack, sources, locations } = fixture;
    const urls: string[] = [];
    await exportAssets(locations, {
      request: async (url) => {
        urls.push(url);
        return new Response(
          new Uint8Array(url === sources.minecraft.jarUrl ? jar : pack),
        );
      },
    });
    expect(urls.sort()).toStrictEqual(
      [sources.minecraft.jarUrl, sources.hypixel.url].sort(),
    );
    const file = `${manifest.recipes[0]?.id}-native.png`;
    expect(
      await readdir(join(locations.outputRoot, 'generated-icons')),
    ).toStrictEqual([file]);
    expect(
      await pixelsOf(join(locations.outputRoot, 'generated-icons', file)),
    ).toStrictEqual(decodePng(png).pixels);
    expect((await readdir(locations.outputRoot)).sort()).toStrictEqual([
      'asset-notices',
      'generated-icons',
    ]);
    const notices = await readFile(
      join(locations.outputRoot, 'asset-notices/index.txt'),
      'utf8',
    );
    for (const text of [
      ...DATA_SOURCES.map(({ name }) => fixtureNotice(name)),
      `Emerald icon renderer, revision ${manifest.renderer.revision}`,
      'NOT AN OFFICIAL MINECRAFT PRODUCT',
      'R0ckSolidSoftware',
      sources.neuRevision,
    ]) {
      expect(notices).toContain(text);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a manifest for another renderer revision is refused before any file is written', async () => {
  const root = await mkdtemp(join(tmpdir(), 'emerald-export-revision-'));
  try {
    const fixture = await exportFixture(root, false, {
      ...RENDERER,
      revision: RENDERER.revision + 1,
    });
    await expect(
      exportAssets(fixture.locations, { request: fixture.request }),
    ).rejects.toThrow(/renderer revision/);
    expect(await readdir(root)).toStrictEqual(['data']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a notice that differs from its archive, or is blank, fails the export before any notice is written', async () => {
  const root = await mkdtemp(join(tmpdir(), 'emerald-export-notices-'));
  try {
    for (const [file, text, expected] of [
      ['LICENSE.minecraft', 'Edited notice', /Minecraft notice differs/],
      ['LICENSE.skyshards', '  ', /Missing SkyShards notice/],
    ] as const) {
      const fixture = await exportFixture(join(root, file));
      await writeFile(join(fixture.locations.dataDirectory, file), text);
      await expect(
        exportAssets(fixture.locations, { request: fixture.request }),
      ).rejects.toThrow(expected);
      await expect(
        readFile(join(fixture.locations.outputRoot, 'asset-notices/index.txt')),
      ).rejects.toThrow();
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('failed acquisition and missing required outputs cannot export an incomplete replacement', async () => {
  const root = await mkdtemp(join(tmpdir(), 'emerald-export-failure-'));
  try {
    const original = await exportFixture(join(root, 'original'));
    await exportAssets(original.locations, { request: original.request });
    const publicationRoot = original.locations.publicationRoot;
    const [generation] = await readdir(publicationRoot);
    expect.assert(generation);
    const file = `${original.manifest.recipes[0]?.id}-native.png`;
    const earlier = await readFile(join(publicationRoot, generation, file));
    /** Asserts that the publication root holds only the earlier set, byte for byte. */
    const earlierSetIntact = async () => {
      expect(await readdir(publicationRoot)).toStrictEqual([generation]);
      expect(await readdir(join(publicationRoot, generation))).toStrictEqual([
        file,
      ]);
      expect(
        await readFile(join(publicationRoot, generation, file)),
      ).toStrictEqual(earlier);
    };
    for (const scenario of ['transient', 'mismatch', 'missing'] as const) {
      const fixture = await exportFixture(
        join(root, scenario),
        scenario === 'missing',
      );
      const locations = { ...fixture.locations, publicationRoot };
      let request = fixture.request;
      let expected = /missing|texture/i;
      if (scenario === 'transient') {
        request = async () => new Response(null, { status: 503 });
        expected = /503|source|attempt/i;
      } else if (scenario === 'mismatch') {
        request = async () => new Response('Wrong archive bytes');
        expected = /hash|sha|pin/i;
      }
      await expect(
        exportAssets(locations, {
          downloadPolicy: { retryDelays: [0, 0], timeoutMs: 100 },
          request,
        }),
      ).rejects.toThrow(expected);
      expect(await readdir(locations.outputRoot)).toStrictEqual([]);
      await earlierSetIntact();
      expect(
        await pixelsOf(
          join(original.locations.outputRoot, 'generated-icons', file),
        ),
      ).toStrictEqual(decodePng(original.png).pixels);
    }
    await expect(
      publishSet(publicationRoot, original.manifest, async () => []),
    ).rejects.toThrow(/Incomplete or unexpected generated set/);
    await earlierSetIntact();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
