import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createManifest } from '../importer/src/manifest.ts';
import { FIXTURE_UNIFONT } from '../importer/src/minecraft/mojang-fixture.test-helper.ts';
import { exportAssets } from './export.ts';
import { DATA_SOURCES } from '../importer/src/data-sources.ts';
import { exportFixture, fixtureNotice } from './export-fixture.test-helper.ts';
import { publishSet } from './assets.ts';

test('asset export agrees with the snapshot, retains original notices, and exports only the selected PNGs', async () => {
  const root = await mkdtemp(join(tmpdir(), 'grind-export-'));
  try {
    const fixture = await exportFixture(root);
    const { manifest, png, jar, pack, recipe, sources, locations } = fixture;
    const dataDirectory = locations.dataDirectory;
    const urls: string[] = [];
    await exportAssets(locations, {
      request: async (url) => {
        urls.push(url);
        return new Response(
          new Uint8Array(url === sources.minecraft.jarUrl ? jar : pack),
        );
      },
    });
    assert.deepEqual(
      urls.sort(),
      [sources.minecraft.jarUrl, sources.hypixel.url].sort(),
    );
    const file = `${manifest.recipes[0]?.id}-native.png`;
    assert.deepEqual(
      await readdir(join(locations.outputRoot, 'generated-icons')),
      [file],
    );
    assert.deepEqual(
      await readFile(join(locations.outputRoot, 'generated-icons', file)),
      png,
    );
    assert.deepEqual((await readdir(locations.outputRoot)).sort(), [
      'asset-notices',
      'generated-icons',
    ]);
    const notices = await readFile(
      join(locations.outputRoot, 'asset-notices/index.txt'),
      'utf8',
    );
    for (const text of [
      ...DATA_SOURCES.map(({ name }) => fixtureNotice(name)),
      'Original renderer fixture notice',
      'NOT AN OFFICIAL MINECRAFT PRODUCT',
      'R0ckSolidSoftware',
      sources.neuRevision,
    ])
      assert(notices.includes(text), text);
    await writeFile(
      join(dataDirectory, 'icon-manifest.json'),
      JSON.stringify(
        createManifest(
          ['DIAMOND', 'HEAD'],
          new Map([
            ['DIAMOND', { icon: { kind: 'generated' as const, recipe } }],
            ['HEAD', { icon: { kind: 'head' as const, skin: 'b'.repeat(64) } }],
          ]),
          { ...sources, neuRevision: 'c'.repeat(40) },
          FIXTURE_UNIFONT,
        ),
      ),
    );
    await assert.rejects(
      exportAssets(
        { ...locations, outputRoot: join(root, 'rejected') },
        {
          request: async () => {
            throw new Error('No acquisition allowed.');
          },
        },
      ),
      /manifest|snapshot/i,
    );
    await assert.rejects(
      readFile(join(root, 'rejected/asset-notices/index.txt')),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a notice that differs from its archive, or is blank, fails the export before any notice is written', async () => {
  const root = await mkdtemp(join(tmpdir(), 'grind-export-notices-'));
  try {
    for (const [file, text, expected] of [
      ['LICENSE.minecraft', 'Edited notice', /Minecraft notice differs/],
      ['LICENSE.skyshards', '  ', /Missing SkyShards notice/],
    ] as const) {
      const fixture = await exportFixture(join(root, file));
      await writeFile(join(fixture.locations.dataDirectory, file), text);
      await assert.rejects(
        exportAssets(fixture.locations, { request: fixture.request }),
        expected,
      );
      await assert.rejects(
        readFile(join(fixture.locations.outputRoot, 'asset-notices/index.txt')),
      );
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('failed acquisition and missing required outputs cannot export an incomplete replacement', async () => {
  const root = await mkdtemp(join(tmpdir(), 'grind-export-failure-'));
  try {
    const original = await exportFixture(join(root, 'original'));
    await exportAssets(original.locations, { request: original.request });
    const pointerPath = join(
      original.locations.publicationRoot,
      'current.json',
    );
    const pointer = await readFile(pointerPath);
    for (const scenario of ['transient', 'mismatch', 'missing'] as const) {
      const fixture = await exportFixture(
        join(root, scenario),
        scenario === 'missing',
      );
      const locations = {
        ...fixture.locations,
        publicationRoot: original.locations.publicationRoot,
      };
      let request = fixture.request;
      let expected = /missing|texture/i;
      if (scenario === 'transient') {
        request = async () => new Response(null, { status: 503 });
        expected = /503|source|attempt/i;
      } else if (scenario === 'mismatch') {
        request = async () => new Response('Wrong archive bytes');
        expected = /hash|sha|pin/i;
      }
      await assert.rejects(
        exportAssets(locations, {
          downloadPolicy: { retryDelays: [0, 0], timeoutMs: 100 },
          request,
        }),
        expected,
      );
      assert.deepEqual(await readdir(locations.outputRoot), []);
      assert.deepEqual(await readFile(pointerPath), pointer);
      assert.deepEqual(
        await readFile(
          join(
            original.locations.outputRoot,
            'generated-icons',
            `${original.manifest.recipes[0]?.id}-native.png`,
          ),
        ),
        original.png,
      );
    }
    await assert.rejects(
      publishSet(
        original.locations.publicationRoot,
        original.manifest,
        async () => [],
      ),
      /Incomplete or unexpected generated set/,
    );
    assert.deepEqual(await readFile(pointerPath), pointer);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
