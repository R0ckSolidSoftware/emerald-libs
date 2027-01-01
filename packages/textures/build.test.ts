import {
  mkdtemp,
  readFile,
  rm,
  writeFile,
  readdir,
  rename,
  symlink,
  mkdir,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { createHash } from 'node:crypto';
import { syntheticArchive } from '../importer/src/minecraft/archive-fixture.test-helper.ts';
import { MODEL_SIZES } from '../core/src/icon-path.ts';
import { RENDERER } from '../importer/src/manifest.ts';
import {
  FIXTURE_SOURCES,
  fixtureManifest,
} from '../importer/src/manifest-fixture.test-helper.ts';
import { buildIcons } from './build.ts';
import { decodePng } from './png.ts';
import type { RenderingRecipe } from '../importer/src/minecraft/recipes.ts';

test('a head/no-picture-only build publishes an empty complete set without requests', async () => {
  const manifest = fixtureManifest({
    items: {
      HEAD: { icon: { kind: 'head', skin: 'd'.repeat(64) } },
      NONE: { icon: { kind: 'none' }, fallbackReason: 'Unsupported entity.' },
    },
  });
  const root = await mkdtemp(join(tmpdir(), 'emerald-build-test-'));
  try {
    const result = await buildIcons(
      manifest,
      {
        cacheRoot: join(root, 'cache'),
        publicationRoot: join(root, 'published'),
      },
      {
        request: async () => {
          throw new Error('No request allowed.');
        },
      },
    );
    expect(result.outputs).toStrictEqual([]);
    expect(await readdir(result.directory)).toStrictEqual([]);
    const second = await buildIcons(manifest, {
      cacheRoot: join(root, 'cache'),
      publicationRoot: join(root, 'published'),
    });
    expect(result.generation).not.toBe(second.generation);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

/** The decoded pixels of a PNG file. */
async function pixelsOf(file: string): Promise<Uint8Array> {
  return decodePng(await readFile(file)).pixels;
}

/** Supplies original PNG/ZIP bytes through the public request boundary. */
async function fixture() {
  // Original four-pixel RGBA control.
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAGElEQVQImWP4LyL3X8PIpoEBBKJS8v4DADJYBXLV0CnmAAAAAElFTkSuQmCC',
    'base64',
  );
  const pixels = decodePng(png).pixels;
  const jar = syntheticArchive({
    'META-INF/LICENSE': 'Original synthetic Minecraft notice',
    'assets/probe/textures/red.png': png,
  });
  const pack = syntheticArchive({
    LICENSE: 'Original synthetic Hypixel notice',
  });
  const jarSha1 = createHash('sha1').update(jar).digest('hex');
  const packSha1 = createHash('sha1').update(pack).digest('hex');
  const pins = {
    ...FIXTURE_SOURCES,
    minecraft: {
      ...FIXTURE_SOURCES.minecraft,
      jarSha1,
      jarUrl: `https://piston-data.mojang.com/v1/objects/${jarSha1}/client.jar`,
    },
    hypixel: { ...FIXTURE_SOURCES.hypixel, sha1: packSha1 },
  };
  const recipe: RenderingRecipe = {
    frame: 0,
    glint: false,
    parts: [
      {
        kind: 'sprite',
        model: 'probe:item/red',
        layers: [{ texture: 'probe:red', atlas: 'minecraft:items' }],
      },
    ],
  };
  const manifest = fixtureManifest({
    items: {
      RED: { icon: { kind: 'generated', recipe } },
      SAME: { icon: { kind: 'generated', recipe } },
    },
    sources: pins,
  });
  const request = async (url: string, init: RequestInit) => {
    expect(init.redirect).toBe('error');
    expect.assert(init.signal);
    expect([pins.minecraft.jarUrl, pins.hypixel.url]).toContain(url);
    return new Response(
      new Uint8Array(url === pins.minecraft.jarUrl ? jar : pack),
    );
  };
  return { manifest, pins, request, png, pixels, jar, pack, recipe };
}

test('cold and warm builds deduplicate recipes and sources and preserve the PNG bytes', async () => {
  const data = await fixture();
  const root = await mkdtemp(join(tmpdir(), 'emerald-build-test-'));
  const locations = {
    cacheRoot: join(root, 'cache'),
    publicationRoot: join(root, 'published'),
  };
  let calls = 0;
  try {
    const cold = await buildIcons(data.manifest, locations, {
      request: async (url, init) => {
        calls++;
        return data.request(url, init);
      },
    });
    expect(calls).toBe(2);
    expect(cold.outputs.length).toBe(1);
    const file = join(cold.directory, cold.outputs[0]?.file ?? 'missing');
    expect(await pixelsOf(file)).toStrictEqual(data.pixels);
    const bytes = await readFile(file);
    expect(cold.reused).toBe(0);
    expect(cold.generated).toBe(1);
    const warm = await buildIcons(data.manifest, locations, {
      request: async () => {
        throw new Error('Warm build must not download.');
      },
    });
    expect(warm.reused).toBe(1);
    expect(warm.generated).toBe(0);
    expect(warm.outputs).toStrictEqual(cold.outputs);
    expect(warm.notices?.hypixel).toBe('Original synthetic Hypixel notice');
    expect(
      await readFile(join(warm.directory, warm.outputs[0]?.file ?? 'missing')),
    ).toStrictEqual(bytes);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('timeouts cancel stalled streamed bodies and retry only a finite number of times', async () => {
  const data = await fixture();
  const root = await mkdtemp(join(tmpdir(), 'emerald-build-test-'));
  let calls = 0;
  let cancelled = 0;
  try {
    await expect(
      buildIcons(
        data.manifest,
        {
          cacheRoot: join(root, 'cache'),
          publicationRoot: join(root, 'published'),
        },
        {
          request: async () => {
            calls++;
            return new Response(
              new ReadableStream({
                cancel: () => {
                  cancelled++;
                },
              }),
            );
          },
          downloadPolicy: { timeoutMs: 10, retryDelays: [0, 0] },
        },
      ),
    ).rejects.toThrow(/timed out/);
    expect(calls).toBe(6);
    expect(cancelled).toBe(6);
    await expect(readdir(join(root, 'published'))).rejects.toMatchObject({
      code: 'ENOENT',
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('corrupt sources and PNGs repair once, changed pins miss, and cache repair cannot mutate published bytes', async () => {
  const data = await fixture();
  const root = await mkdtemp(join(tmpdir(), 'emerald-build-test-'));
  const locations = {
    cacheRoot: join(root, 'cache'),
    publicationRoot: join(root, 'published'),
  };
  try {
    const first = await buildIcons(data.manifest, locations, {
      request: data.request,
    });
    const output = first.outputs[0];
    expect.assert(output);
    const published = await readFile(join(first.directory, output.file));
    await writeFile(
      join(root, 'cache/assets', output.assetId, output.file),
      'corrupt PNG',
    );
    const repaired = await buildIcons(data.manifest, locations, {
      request: async () => {
        throw new Error('Source cache should be valid.');
      },
    });
    expect(repaired.generated).toBe(1);
    expect(repaired.reused).toBe(0);
    expect(await readFile(join(first.directory, output.file))).toStrictEqual(
      published,
    );
    await writeFile(
      join(
        root,
        'cache/sources',
        `minecraft-${data.pins.minecraft.jarSha1}.jar`,
      ),
      'corrupt jar',
    );
    let requests = 0;
    const sourceRepair = await buildIcons(data.manifest, locations, {
      request: async (url, init) => {
        requests++;
        expect(url).toBe(data.pins.minecraft.jarUrl);
        return data.request(url, init);
      },
    });
    expect(requests).toBe(1);
    expect(sourceRepair.reused).toBe(1);
    const changed = fixtureManifest({
      items: { RED: { icon: { kind: 'generated', recipe: data.recipe } } },
      sources: { ...data.pins, neuRevision: 'e'.repeat(40) },
    });
    const refresh = await buildIcons(changed, locations, {
      request: async () => {
        throw new Error('Archive pins did not change.');
      },
    });
    expect(refresh.generated).toBe(1);
    expect(refresh.outputs[0]?.assetId).not.toBe(output.assetId);
    await writeFile(
      join(root, 'cache/assets', output.assetId, 'outputs.json'),
      '{}',
    );
    expect(
      (await buildIcons(data.manifest, locations, { request: data.request }))
        .generated,
    ).toBe(1);
    // A directory link, because Windows lets only administrators link files.
    const outside = join(root, 'outside');
    const recipeCache = join(root, 'cache/assets', output.assetId);
    await rename(recipeCache, outside);
    await symlink(
      outside,
      recipeCache,
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    await expect(buildIcons(data.manifest, locations)).rejects.toThrow(
      /Redirected managed path/,
    );
    expect(await readFile(join(first.directory, output.file))).toStrictEqual(
      published,
    );
    expect(await readFile(join(outside, output.file))).toStrictEqual(published);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('a failure after one generated recipe leaves only the previous set in the publication root', async () => {
  const data = await fixture();
  const root = await mkdtemp(join(tmpdir(), 'emerald-build-test-'));
  const locations = {
    cacheRoot: join(root, 'cache'),
    publicationRoot: join(root, 'published'),
  };
  try {
    const original = await buildIcons(data.manifest, locations, {
      request: data.request,
    });
    const pins = { ...data.pins, neuRevision: 'f'.repeat(40) };
    const good = fixtureManifest({
      items: { GOOD: { icon: { kind: 'generated', recipe: data.recipe } } },
      sources: pins,
    }).recipes[0];
    expect.assert(good);
    let broken = data.manifest;
    for (let i = 0; i < 100; i++) {
      const bad = structuredClone(data.recipe);
      const part = bad.parts[0];
      expect.assert(part);
      expect.assert(part.kind === 'sprite');
      part.model = `probe:item/missing${i}`;
      part.layers[0] = { texture: 'probe:missing', atlas: 'minecraft:items' };
      broken = fixtureManifest({
        items: {
          GOOD: { icon: { kind: 'generated', recipe: data.recipe } },
          BAD: { icon: { kind: 'generated', recipe: bad } },
        },
        sources: pins,
      });
      if (broken.recipes[0]?.id === good.id) {
        break;
      }
    }
    expect(
      broken.recipes[0]?.id,
      'successful recipe executes before the controlled failure',
    ).toBe(good.id);
    await expect(
      buildIcons(broken, locations, { request: data.request }),
    ).rejects.toThrow(/Missing texture/);
    expect(await readdir(locations.publicationRoot)).toStrictEqual([
      original.generation,
    ]);
    expect(
      await pixelsOf(
        join(original.directory, original.outputs[0]?.file ?? 'missing'),
      ),
    ).toStrictEqual(data.pixels);
    expect(
      (await readdir(join(root, 'cache/assets', good.id))).length,
      'first recipe completed and was cached before the second failed',
    ).toBe(2);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('managed directory redirects and invalid manifest paths fail before outside writes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'emerald-build-test-'));
  const head = {
    HEAD: { icon: { kind: 'head' as const, skin: 'd'.repeat(64) } },
  };
  const manifest = fixtureManifest({ items: head });
  try {
    await mkdir(join(root, 'outside'));
    await symlink(
      join(root, 'outside'),
      join(root, 'redirect'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    await expect(
      buildIcons(manifest, {
        cacheRoot: join(root, 'cache'),
        publicationRoot: join(root, 'redirect'),
      }),
    ).rejects.toThrow(/Redirected managed path/);
    expect(await readdir(join(root, 'outside'))).toStrictEqual([]);
    const malformed = structuredClone(manifest);
    malformed.sources.minecraft.jarUrl = 'https://evil.example/../client.jar';
    await expect(
      buildIcons(malformed, {
        cacheRoot: join(root, 'untouched'),
        publicationRoot: join(root, 'never'),
      }),
    ).rejects.toThrow(/manifest|source pin/);
    await expect(
      buildIcons(
        fixtureManifest({
          items: head,
          renderer: { ...RENDERER, revision: RENDERER.revision + 1 },
        }),
        {
          cacheRoot: join(root, 'untouched'),
          publicationRoot: join(root, 'never'),
        },
      ),
    ).rejects.toThrow(/renderer revision/);
    await expect(readdir(join(root, 'untouched'))).rejects.toMatchObject({
      code: 'ENOENT',
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('streamed size limits, redirects, permanent HTTP failures and fresh hash mismatches cannot accept a source cache', async () => {
  const data = await fixture();
  const root = await mkdtemp(join(tmpdir(), 'emerald-build-test-'));
  const cases = [
    {
      name: 'stream-limit',
      pattern: /byte limit/,
      request: async () => new Response(new Uint8Array(33)),
      policy: { maxBytes: 32 },
    },
    {
      name: 'declared-limit',
      pattern: /byte limit/,
      request: async () =>
        new Response('tiny', { headers: { 'content-length': '100' } }),
      policy: { maxBytes: 32 },
    },
    {
      name: 'redirect',
      pattern: /302/,
      request: async () => new Response(null, { status: 302 }),
      policy: {},
    },
    {
      name: 'not-found',
      pattern: /404/,
      request: async () => new Response(null, { status: 404 }),
      policy: {},
    },
    {
      name: 'hash',
      pattern: /SHA-1 mismatch/,
      request: async () => new Response('untrusted bytes'),
      policy: {},
    },
  ];
  try {
    for (const scenario of cases) {
      const cacheRoot = join(root, scenario.name, 'cache');
      const publicationRoot = join(root, scenario.name, 'published');
      let requests = 0;
      await expect(
        buildIcons(
          data.manifest,
          { cacheRoot, publicationRoot },
          {
            request: async () => {
              requests++;
              return scenario.request();
            },
            downloadPolicy: scenario.policy,
          },
        ),
      ).rejects.toThrow(scenario.pattern);
      expect(requests, scenario.name).toBe(2);
      expect(await readdir(join(cacheRoot, 'sources'))).toStrictEqual([]);
      await expect(readdir(publicationRoot)).rejects.toMatchObject({
        code: 'ENOENT',
      });
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('transient HTTP and streamed transport failures exhaust three attempts per source', async () => {
  const data = await fixture();
  const root = await mkdtemp(join(tmpdir(), 'emerald-build-test-'));
  try {
    for (const status of [408, 429, 503, 'body'] as const) {
      let calls = 0;
      await expect(
        buildIcons(
          data.manifest,
          {
            cacheRoot: join(root, String(status), 'cache'),
            publicationRoot: join(root, String(status), 'published'),
          },
          {
            request: async () => {
              calls++;
              return status === 'body'
                ? new Response(
                    new ReadableStream({
                      start: (controller) =>
                        controller.error(new Error('Stream connection lost.')),
                    }),
                  )
                : new Response(null, { status });
            },
            downloadPolicy: { retryDelays: [0, 0] },
          },
        ),
      ).rejects.toThrow(/answered|transport/);
      expect(calls).toBe(6);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('matched hashes cannot qualify malformed archives, traversal entries or missing notices', async () => {
  const data = await fixture();
  const root = await mkdtemp(join(tmpdir(), 'emerald-build-test-'));
  const cases = [
    {
      name: 'malformed',
      bytes: Buffer.from('not a zip'),
      pattern: /zip|archive/i,
    },
    {
      name: 'traversal',
      bytes: syntheticArchive({
        '../outside.png': data.png,
        'META-INF/LICENSE': 'Notice',
      }),
      pattern: /Unsafe archive path/,
    },
    {
      name: 'notice',
      bytes: syntheticArchive({ 'assets/probe/textures/red.png': data.png }),
      pattern: /no readable/,
    },
  ];
  try {
    for (const scenario of cases) {
      const jarSha1 = createHash('sha1').update(scenario.bytes).digest('hex');
      const pins = {
        ...data.pins,
        minecraft: {
          ...data.pins.minecraft,
          jarSha1,
          jarUrl: `https://piston-data.mojang.com/v1/objects/${jarSha1}/client.jar`,
        },
      };
      const manifest = fixtureManifest({
        items: { RED: { icon: { kind: 'generated', recipe: data.recipe } } },
        sources: pins,
      });
      let calls = 0;
      const locations = {
        cacheRoot: join(root, scenario.name, 'cache'),
        publicationRoot: join(root, scenario.name, 'published'),
      };
      await expect(
        buildIcons(manifest, locations, {
          request: async (url) => {
            calls++;
            return new Response(
              new Uint8Array(
                url === pins.minecraft.jarUrl ? scenario.bytes : data.pack,
              ),
            );
          },
        }),
      ).rejects.toThrow(scenario.pattern);
      expect(calls).toBe(2);
      await expect(
        readFile(
          join(locations.cacheRoot, 'sources', `minecraft-${jarSha1}.jar`),
        ),
      ).rejects.toMatchObject({ code: 'ENOENT' });
      await expect(readdir(locations.publicationRoot)).rejects.toMatchObject({
        code: 'ENOENT',
      });
      await expect(readFile(join(root, 'outside.png'))).rejects.toMatchObject({
        code: 'ENOENT',
      });
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('successful retries and missing model sizes repair', async () => {
  const data = await fixture();
  const root = await mkdtemp(join(tmpdir(), 'emerald-build-test-'));
  const recipe: RenderingRecipe = {
    frame: 0,
    glint: false,
    parts: [
      {
        kind: 'model',
        model: 'probe:block/red',
        gui: {
          rotation: [30, 225, 0],
          translation: [0, 0, 0],
          scale: [0.625, 0.625, 0.625],
        },
        tints: [],
        elements: [
          {
            from: [0, 0, 0],
            to: [16, 16, 16],
            faces: {
              north: { texture: 'probe:red', atlas: 'minecraft:blocks' },
            },
          },
        ],
      },
    ],
  };
  const manifest = fixtureManifest({
    items: { MODEL: { icon: { kind: 'generated', recipe } } },
    sources: data.pins,
  });
  const locations = {
    cacheRoot: join(root, 'cache'),
    publicationRoot: join(root, 'published'),
  };
  const attempts = new Map<string, number>();
  try {
    const cold = await buildIcons(manifest, locations, {
      request: async (url, init) => {
        const count = (attempts.get(url) ?? 0) + 1;
        attempts.set(url, count);
        return count === 1
          ? new Response(null, { status: 503 })
          : data.request(url, init);
      },
      downloadPolicy: { retryDelays: [0, 0] },
    });
    expect([...attempts.values()]).toStrictEqual([2, 2]);
    expect(cold.outputs.map((output) => output.width)).toStrictEqual(
      MODEL_SIZES,
    );
    const missing = cold.outputs.at(-1);
    expect.assert(missing);
    await rm(
      join(locations.cacheRoot, 'assets', missing.assetId, missing.file),
    );
    const repaired = await buildIcons(manifest, locations, {
      request: async () => {
        throw new Error('No download expected.');
      },
    });
    expect(repaired.generated).toBe(1);
    expect(repaired.outputs).toStrictEqual(cold.outputs);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
