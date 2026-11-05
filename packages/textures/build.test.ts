import assert from 'node:assert/strict';
import {
  mkdtemp,
  readFile,
  rm,
  writeFile,
  readdir,
  symlink,
  mkdir,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import { syntheticArchive } from '../importer/src/minecraft/archive-fixture.test-helper.ts';
import { createManifest } from '../importer/src/manifest.ts';
import { FIXTURE_UNIFONT } from '../importer/src/minecraft/mojang-fixture.test-helper.ts';
import { buildIcons } from './build.ts';
import type { RenderingRecipe } from '../importer/src/minecraft/recipes.ts';

const sources = {
  neuRevision: 'a'.repeat(40),
  minecraft: {
    version: '26.3',
    jarSha1: 'b'.repeat(40),
    jarUrl: `https://piston-data.mojang.com/v1/objects/${'b'.repeat(40)}/client.jar`,
  },
  hypixel: {
    deployId: 'b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b',
    packFormat: 97,
    sha1: 'c'.repeat(40),
    url: 'https://resourcepacks.hypixel.net/SkyBlock/b3749f35-aa7e-4e8e-8ffa-edd5fba20a5b/97.zip',
  },
};

test('a head/no-picture-only build publishes an empty complete set without requests or native imports', async () => {
  const manifest = createManifest(
    ['HEAD', 'NONE'],
    new Map([
      ['HEAD', { icon: { kind: 'head', skin: 'd'.repeat(64) } }],
      [
        'NONE',
        { icon: { kind: 'none' }, fallbackReason: 'Unsupported entity.' },
      ],
    ]),
    sources,
    FIXTURE_UNIFONT,
  );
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
    assert.deepEqual(result.outputs, []);
    assert.deepEqual(
      JSON.parse(await readFile(join(root, 'published/current.json'), 'utf8')),
      { generation: result.generation },
    );
    assert.deepEqual(
      JSON.parse(await readFile(join(result.directory, 'outputs.json'), 'utf8'))
        .outputs,
      [],
    );
    const second = await buildIcons(manifest, {
      cacheRoot: join(root, 'cache'),
      publicationRoot: join(root, 'published'),
    });
    assert.notEqual(result.generation, second.generation);
    const selected = await readFile(join(root, 'published/current.json'));
    await assert.rejects(
      buildIcons(
        manifest,
        {
          cacheRoot: join(root, 'cache'),
          publicationRoot: join(root, 'published'),
        },
        {
          replacePointer: async () => {
            throw new Error('Injected pointer rename failure.');
          },
        },
      ),
      /rename failure/,
    );
    assert.deepEqual(
      await readFile(join(root, 'published/current.json')),
      selected,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

const native = Boolean(process.env.EMERALD_RENDERER_IMAGE);

/** Supplies original PNG/ZIP bytes through the public request boundary. */
async function fixture() {
  // Original four-pixel RGBA control, shared with the native sprite qualification.
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAGElEQVQImWP4LyL3X8PIpoEBBKJS8v4DADJYBXLV0CnmAAAAAElFTkSuQmCC',
    'base64',
  );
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
    ...sources,
    minecraft: {
      ...sources.minecraft,
      jarSha1,
      jarUrl: `https://piston-data.mojang.com/v1/objects/${jarSha1}/client.jar`,
    },
    hypixel: { ...sources.hypixel, sha1: packSha1 },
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
  const manifest = createManifest(
    ['RED', 'SAME'],
    new Map(
      ['RED', 'SAME'].map((id) => [
        id,
        { icon: { kind: 'generated' as const, recipe } },
      ]),
    ),
    pins,
    FIXTURE_UNIFONT,
  );
  const request = async (url: string, init: RequestInit) => {
    assert.equal(init.redirect, 'error');
    assert(init.signal);
    assert([pins.minecraft.jarUrl, pins.hypixel.url].includes(url));
    return new Response(
      new Uint8Array(url === pins.minecraft.jarUrl ? jar : pack),
    );
  };
  return { manifest, pins, request, png, jar, pack, recipe };
}

test(
  'cold and warm builds deduplicate recipes and sources and preserve the PNG bytes',
  { skip: !native },
  async () => {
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
      assert.equal(calls, 2);
      assert.equal(cold.outputs.length, 1);
      assert.deepEqual(
        await readFile(
          join(cold.directory, cold.outputs[0]?.file ?? 'missing'),
        ),
        data.png,
      );
      assert.equal(cold.reused, 0);
      assert.equal(cold.generated, 1);
      const warm = await buildIcons(data.manifest, locations, {
        request: async () => {
          throw new Error('Warm build must not download.');
        },
      });
      assert.equal(warm.reused, 1);
      assert.equal(warm.generated, 0);
      assert.deepEqual(warm.outputs, cold.outputs);
      assert.equal(warm.notices?.hypixel, 'Original synthetic Hypixel notice');
      assert.deepEqual(
        await readFile(
          join(cold.directory, cold.outputs[0]?.file ?? 'missing'),
        ),
        data.png,
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test('timeouts cancel stalled streamed bodies and retry only a finite number of times', async () => {
  const data = await fixture();
  const root = await mkdtemp(join(tmpdir(), 'emerald-build-test-'));
  let calls = 0;
  let cancelled = 0;
  try {
    await assert.rejects(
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
      /timed out/,
    );
    assert.equal(calls, 6);
    assert.equal(cancelled, 6);
    await assert.rejects(readFile(join(root, 'published/current.json')), {
      code: 'ENOENT',
    });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test(
  'corrupt sources and PNGs repair once, changed pins miss, and cache repair cannot mutate published bytes',
  { skip: !native },
  async () => {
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
      assert(output);
      await writeFile(
        join(root, 'cache/assets', output.assetId, output.file),
        'corrupt PNG',
      );
      const repaired = await buildIcons(data.manifest, locations, {
        request: async () => {
          throw new Error('Source cache should be valid.');
        },
      });
      assert.equal(repaired.generated, 1);
      assert.equal(repaired.reused, 0);
      assert.deepEqual(
        await readFile(join(first.directory, output.file)),
        data.png,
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
          assert.equal(url, data.pins.minecraft.jarUrl);
          return data.request(url, init);
        },
      });
      assert.equal(requests, 1);
      assert.equal(sourceRepair.reused, 1);
      const changed = createManifest(
        ['RED'],
        new Map([
          ['RED', { icon: { kind: 'generated', recipe: data.recipe } }],
        ]),
        { ...data.pins, neuRevision: 'e'.repeat(40) },
        FIXTURE_UNIFONT,
      );
      const refresh = await buildIcons(changed, locations, {
        request: async () => {
          throw new Error('Archive pins did not change.');
        },
      });
      assert.equal(refresh.generated, 1);
      assert.notEqual(refresh.outputs[0]?.assetId, output.assetId);
      await writeFile(
        join(root, 'cache/assets', output.assetId, 'outputs.json'),
        '{}',
      );
      assert.equal(
        (await buildIcons(data.manifest, locations, { request: data.request }))
          .generated,
        1,
      );
      const selected = await readFile(
        join(locations.publicationRoot, 'current.json'),
      );
      const outside = join(root, 'outside.png');
      await writeFile(outside, data.png);
      const cachePng = join(root, 'cache/assets', output.assetId, output.file);
      await rm(cachePng);
      await symlink(outside, cachePng, 'file');
      await assert.rejects(
        buildIcons(data.manifest, locations),
        /Redirected managed path/,
      );
      assert.deepEqual(
        await readFile(join(locations.publicationRoot, 'current.json')),
        selected,
      );
      assert.deepEqual(await readFile(outside), data.png);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test(
  'a failure after one generated recipe and failed pointer replacement preserve the previous selected set',
  { skip: !native },
  async () => {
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
      const pointer = await readFile(join(root, 'published/current.json'));
      const pins = { ...data.pins, neuRevision: 'f'.repeat(40) };
      const good = createManifest(
        ['GOOD'],
        new Map([
          ['GOOD', { icon: { kind: 'generated', recipe: data.recipe } }],
        ]),
        pins,
        FIXTURE_UNIFONT,
      ).recipes[0];
      assert(good);
      let broken = data.manifest;
      for (let i = 0; i < 100; i++) {
        const bad = structuredClone(data.recipe);
        const part = bad.parts[0];
        assert(part);
        assert(part.kind === 'sprite');
        part.model = `probe:item/missing${i}`;
        part.layers[0] = { texture: 'probe:missing', atlas: 'minecraft:items' };
        broken = createManifest(
          ['GOOD', 'BAD'],
          new Map([
            ['GOOD', { icon: { kind: 'generated', recipe: data.recipe } }],
            ['BAD', { icon: { kind: 'generated', recipe: bad } }],
          ]),
          pins,
          FIXTURE_UNIFONT,
        );
        if (broken.recipes[0]?.id === good.id) break;
      }
      assert.equal(
        broken.recipes[0]?.id,
        good.id,
        'successful recipe executes before the controlled failure',
      );
      await assert.rejects(
        buildIcons(broken, locations, { request: data.request }),
        /Missing texture/,
      );
      assert.deepEqual(
        await readFile(join(root, 'published/current.json')),
        pointer,
      );
      assert.deepEqual(
        await readFile(
          join(original.directory, original.outputs[0]?.file ?? 'missing'),
        ),
        data.png,
      );
      assert.equal(
        (await readdir(join(root, 'cache/assets', good.id))).length,
        2,
        'first recipe completed and was cached before the second failed',
      );
      await assert.rejects(
        buildIcons(data.manifest, locations, {
          request: data.request,
          replacePointer: async () => {
            throw new Error('Injected filesystem rename failure.');
          },
        }),
        /rename failure/,
      );
      assert.deepEqual(
        await readFile(join(root, 'published/current.json')),
        pointer,
      );
      assert(
        !(await readdir(locations.publicationRoot)).some(
          (name) =>
            name.startsWith('.staging-') || name.startsWith('.temporary-'),
        ),
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);

test('managed directory redirects and invalid manifest paths fail before outside writes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'emerald-build-test-'));
  const manifest = createManifest(
    ['HEAD'],
    new Map([['HEAD', { icon: { kind: 'head', skin: 'd'.repeat(64) } }]]),
    sources,
    FIXTURE_UNIFONT,
  );
  try {
    await mkdir(join(root, 'outside'));
    await symlink(
      join(root, 'outside'),
      join(root, 'redirect'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    await assert.rejects(
      buildIcons(manifest, {
        cacheRoot: join(root, 'cache'),
        publicationRoot: join(root, 'redirect'),
      }),
      /Redirected managed path/,
    );
    assert.deepEqual(await readdir(join(root, 'outside')), []);
    const malformed = structuredClone(manifest);
    malformed.sources.minecraft.jarUrl = 'https://evil.example/../client.jar';
    await assert.rejects(
      buildIcons(malformed, {
        cacheRoot: join(root, 'untouched'),
        publicationRoot: join(root, 'never'),
      }),
      /manifest|source pin/,
    );
    await assert.rejects(readdir(join(root, 'untouched')), { code: 'ENOENT' });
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
      await assert.rejects(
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
        scenario.pattern,
      );
      assert.equal(requests, 2, scenario.name);
      assert.deepEqual(await readdir(join(cacheRoot, 'sources')), []);
      await assert.rejects(readFile(join(publicationRoot, 'current.json')), {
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
      await assert.rejects(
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
        /answered|transport/,
      );
      assert.equal(calls, 6);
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
      const manifest = createManifest(
        ['RED'],
        new Map([
          ['RED', { icon: { kind: 'generated', recipe: data.recipe } }],
        ]),
        pins,
        FIXTURE_UNIFONT,
      );
      let calls = 0;
      const locations = {
        cacheRoot: join(root, scenario.name, 'cache'),
        publicationRoot: join(root, scenario.name, 'published'),
      };
      await assert.rejects(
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
        scenario.pattern,
      );
      assert.equal(calls, 2);
      await assert.rejects(
        readFile(
          join(locations.cacheRoot, 'sources', `minecraft-${jarSha1}.jar`),
        ),
        { code: 'ENOENT' },
      );
      await assert.rejects(
        readFile(join(locations.publicationRoot, 'current.json')),
        { code: 'ENOENT' },
      );
      await assert.rejects(readFile(join(root, 'outside.png')), {
        code: 'ENOENT',
      });
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test(
  'successful retries and missing model sizes repair, while an invalid warm environment preserves selection',
  { skip: !native },
  async () => {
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
    const manifest = createManifest(
      ['MODEL'],
      new Map([['MODEL', { icon: { kind: 'generated', recipe } }]]),
      data.pins,
      FIXTURE_UNIFONT,
    );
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
      assert.deepEqual([...attempts.values()], [2, 2]);
      assert.deepEqual(
        cold.outputs.map((output) => output.width),
        [32, 48],
      );
      const missing = cold.outputs.find((output) => output.width === 48);
      assert(missing);
      await rm(
        join(locations.cacheRoot, 'assets', missing.assetId, missing.file),
      );
      const repaired = await buildIcons(manifest, locations, {
        request: async () => {
          throw new Error('No download expected.');
        },
      });
      assert.equal(repaired.generated, 1);
      assert.deepEqual(repaired.outputs, cold.outputs);
      const pointer = await readFile(
        join(locations.publicationRoot, 'current.json'),
      );
      const image = process.env.EMERALD_RENDERER_IMAGE;
      try {
        process.env.EMERALD_RENDERER_IMAGE = '0'.repeat(64);
        await assert.rejects(
          buildIcons(manifest, locations),
          /environment|image|pin/i,
        );
        assert.deepEqual(
          await readFile(join(locations.publicationRoot, 'current.json')),
          pointer,
        );
      } finally {
        process.env.EMERALD_RENDERER_IMAGE = image;
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
);
