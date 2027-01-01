import { spawnSync } from 'node:child_process';
import {
  cp,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GreenhouseDataSchema } from './greenhouse/schema.ts';
import { generatedGlyphFile } from './icon-path.ts';
import { committedDataDirectory, loadItemCatalog } from './loader.ts';
import type { Item } from './model.ts';
import { MetaSchema, SnapshotSchema } from './snapshot.ts';
import { SCHEMA_VERSION } from './shared/schema-version.ts';

const fixture = fileURLToPath(new URL('../testing/snapshot/', import.meta.url));

describe('loadItemCatalog', () => {
  it('rejects malformed descriptors and redirected image directories before indexing', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-invalid-icons-'));
    try {
      await cp(fixture, directory, { recursive: true });
      const path = join(directory, 'snapshot.json');
      const snapshot = JSON.parse(await readFile(path, 'utf8'));
      snapshot.items[0].icon.assetId = '../private';
      await writeFile(path, JSON.stringify(snapshot));
      await expect(
        loadItemCatalog(directory, join(fixture, 'generated-icons')),
      ).rejects.toThrow(/Invalid item-catalog records/);
      const redirected = join(directory, 'redirected');
      await symlink(join(fixture, 'generated-icons'), redirected, 'junction');
      await expect(loadItemCatalog(fixture, redirected)).rejects.toThrow(
        /generated image/,
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('rejects malformed metadata, naming the file and only the first problem in it', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-invalid-meta-'));
    try {
      await cp(fixture, directory, { recursive: true });
      const path = join(directory, 'snapshot.meta.json');
      const meta = JSON.parse(await readFile(path, 'utf8'));
      meta.counts.items = -1;
      meta.counts.shards = -1;
      await writeFile(path, JSON.stringify(meta));
      await expect(loadItemCatalog(directory, null)).rejects.toThrow(
        new Error(
          'Invalid item-catalog records in snapshot.meta.json.\n✖ Too small: expected number to be >=0\n  → at counts.items',
        ),
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  // Zod's records skip this key, so its value would reach the catalog unchecked.
  it('rejects a record with a `__proto__` key', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-proto-key-'));
    try {
      await cp(fixture, directory, { recursive: true });
      const path = join(directory, 'snapshot.json');
      const snapshot = JSON.parse(await readFile(path, 'utf8'));
      // Parsed, because an object literal would set the prototype instead.
      snapshot.islands = JSON.parse('{ "__proto__": 42 }');
      await writeFile(path, JSON.stringify(snapshot));
      await expect(loadItemCatalog(directory, null)).rejects.toThrow(
        'Invalid item-catalog records in snapshot.json.\n✖ It holds a `__proto__` key',
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('rejects a drop naming a mob variant that has no record', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-missing-variant-'));
    try {
      await cp(fixture, directory, { recursive: true });
      const path = join(directory, 'snapshot.json');
      const snapshot = JSON.parse(await readFile(path, 'utf8'));
      snapshot.mobVariants = snapshot.mobVariants.filter(
        ({ id }: { id: string }) => id !== 'DIAMOND_GOBLIN_MONSTER__0',
      );
      await writeFile(path, JSON.stringify(snapshot));
      await expect(loadItemCatalog(directory, null)).rejects.toThrow(
        'A drop of REFINED_DIAMOND names the mob variant DIAMOND_GOBLIN_MONSTER__0, which has no record.',
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('rejects a generated image reference whose file is missing', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-missing-icons-'));
    try {
      await expect(loadItemCatalog(fixture, directory)).rejects.toThrow(
        /generated image/,
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('rejects a redirected entry inside a regular image directory', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-linked-glyph-'));
    try {
      const source = join(fixture, 'generated-icons');
      await cp(source, directory, { recursive: true });
      const glyph = generatedGlyphFile('9'.repeat(64));
      await rm(join(directory, glyph));
      await symlink(source, join(directory, glyph), 'junction');
      await expect(loadItemCatalog(fixture, directory)).rejects.toThrow(
        expect.objectContaining({
          cause: expect.objectContaining({
            message: `Invalid generated image ${glyph}.`,
          }),
        }),
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('rejects a glyph whose file is missing, naming the file', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-missing-glyph-'));
    try {
      await cp(join(fixture, 'generated-icons'), directory, {
        recursive: true,
      });
      const glyph = generatedGlyphFile('9'.repeat(64));
      await rm(join(directory, glyph));
      await expect(loadItemCatalog(fixture, directory)).rejects.toThrow(
        expect.objectContaining({
          message: expect.stringMatching(/generated image/),
          cause: expect.objectContaining({
            message: expect.stringContaining(glyph),
          }),
        }),
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("reads each glyph's and digit's size from its PNG", async () => {
    const data = await loadItemCatalog(
      fixture,
      join(fixture, 'generated-icons'),
    );

    expect(data.glyphs['☯']).toEqual({
      assetId: 'a'.repeat(64),
      width: 20,
      height: 26,
    });
    expect(data.glyphs['']).toEqual({
      assetId: '9'.repeat(64),
      width: 14,
      height: 14,
    });
    expect(data.digits?.['0']).toEqual({
      assetId: 'b'.repeat(64),
      width: 12,
      height: 16,
    });
  });

  it('rejects a glyph whose file is not a PNG, naming the file', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-invalid-glyph-'));
    try {
      await cp(join(fixture, 'generated-icons'), directory, {
        recursive: true,
      });
      const glyph = generatedGlyphFile('9'.repeat(64));
      await writeFile(join(directory, glyph), '<svg/>');
      await expect(loadItemCatalog(fixture, directory)).rejects.toThrow(
        `Generated glyph ${glyph} is not a PNG.`,
      );
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it.each([
    ['an unknown colour code', { Strength: { colour: 'g' } }, /Invalid/],
    [
      'a pack glyph the glyph table lacks',
      { Strength: { glyph: '' } },
      /Strength.*U\+E0FF/,
    ],
    [
      'a font symbol the glyph table lacks',
      { Health: { glyph: '❤', colour: 'c' } },
      /Health.*U\+2764/,
    ],
  ])(
    'rejects a stat table with %s before reading images',
    async (_, stats, error) => {
      const directory = await mkdtemp(join(tmpdir(), 'emerald-stat-table-'));
      try {
        await cp(fixture, directory, { recursive: true });
        const path = join(directory, 'snapshot.json');
        const snapshot = JSON.parse(await readFile(path, 'utf8'));
        await writeFile(path, JSON.stringify({ ...snapshot, stats }));
        // The image directory does not exist, so an image check run first would fail instead.
        await expect(
          loadItemCatalog(directory, join(directory, 'missing-icons')),
        ).rejects.toThrow(error);
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
    },
  );

  it('rejects the retired layered-texture snapshot before indexing', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-old-snapshot-'));
    try {
      await cp(fixture, directory, { recursive: true });
      const path = join(directory, 'snapshot.json');
      const snapshot = JSON.parse(await readFile(path, 'utf8'));
      await writeFile(path, JSON.stringify({ ...snapshot, schemaVersion: 2 }));
      await expect(
        loadItemCatalog(directory, join(directory, 'generated-icons')),
      ).rejects.toThrow(/schema version/);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('answers meta and items from the fixture snapshot', async () => {
    const data = await loadItemCatalog(
      fixture,
      join(fixture, 'generated-icons'),
    );

    expect(data.meta.neuRevision).toBe(
      'f1x7ure0000000000000000000000000000000001',
    );
    expect(data.meta.importedAt).toBe('2026-01-03T00:00:00Z');
    // The annotation is a compile-time check: a contract that reuses the model
    // schemas must accept a lookup result as it is.
    const item: Item | undefined = data.item('REFINED_DIAMOND');
    expect(item).toMatchObject({
      displayName: 'Refined Diamond',
      rarity: 'EPIC',
    });
  });

  it("reads a module's file when its lookups are first used, refusing another schema version", async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-module-file-'));
    try {
      await cp(fixture, directory, { recursive: true });
      const catalog = await loadItemCatalog(directory, null);
      const path = join(directory, 'greenhouse.json');
      const content = JSON.parse(await readFile(path, 'utf8'));
      const write = (changed: object) =>
        writeFile(path, JSON.stringify({ ...content, ...changed }));
      await write({ schemaVersion: SCHEMA_VERSION - 1 });
      expect(() => catalog.greenhouse).toThrow(
        `Unsupported item-catalog schema version ${SCHEMA_VERSION - 1} in greenhouse.json`,
      );

      const mutations = content.mutations.slice(0, 1);
      await write({ mutations });
      expect(catalog.greenhouse.all()).toEqual(mutations);
      await rm(path);
      expect(catalog.greenhouse.all()).toEqual(mutations);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("answers a pet with its placeholders' values at both ends of its level range", async () => {
    const data = await loadItemCatalog(
      fixture,
      join(fixture, 'generated-icons'),
    );

    expect(data.item('ARMADILLO;2')?.petLevels).toEqual({
      min: 1,
      max: 100,
      values: {
        DEFENSE: { atMin: 2, atMax: 200 },
        '0': { atMin: 59.8, atMax: 40 },
      },
    });
    expect(data.item('GOLDEN_DRAGON;4')?.petLevels).toMatchObject({
      min: 101,
      max: 200,
      values: { STRENGTH: { atMin: 25, atMax: 50 } },
    });
  });

  it.each(['snapshot.json', 'snapshot.meta.json'])(
    'rejects %s written in an unsupported schema version',
    async (name) => {
      const directory = await mkdtemp(join(tmpdir(), 'emerald-items-'));
      try {
        await cp(fixture, directory, { recursive: true });
        const content: Record<string, unknown> = JSON.parse(
          await readFile(join(directory, name), 'utf8'),
        );
        await writeFile(
          join(directory, name),
          // The format before this build, such as a snapshot written before a model change.
          JSON.stringify({ ...content, schemaVersion: SCHEMA_VERSION - 1 }),
        );

        await expect(
          loadItemCatalog(directory, join(directory, 'generated-icons')),
        ).rejects.toThrow(
          `Unsupported item-catalog schema version ${SCHEMA_VERSION - 1} in ${name}; this build reads version ${SCHEMA_VERSION}.`,
        );
      } finally {
        await rm(directory, { recursive: true });
      }
    },
  );

  it.each(['snapshot.json', 'snapshot.meta.json'])(
    'names %s when it cannot be parsed',
    async (name) => {
      const directory = await mkdtemp(join(tmpdir(), 'emerald-items-'));
      try {
        await cp(fixture, directory, { recursive: true });
        const content = await readFile(join(directory, name), 'utf8');
        // A file cut short, as an interrupted write or a bad hand edit leaves it.
        await writeFile(join(directory, name), content.slice(0, 20));

        const failure = loadItemCatalog(
          directory,
          join(directory, 'generated-icons'),
        );
        await expect(failure).rejects.toThrow(
          `Item-catalog file ${name} could not be parsed`,
        );
        await expect(failure).rejects.toHaveProperty(
          'cause',
          expect.any(SyntaxError),
        );
      } finally {
        await rm(directory, { recursive: true });
      }
    },
  );
});

describe('committed snapshot', () => {
  const committed = fileURLToPath(new URL('../data/', import.meta.url));

  // Only facts that a data refresh keeps: an emerald is crafted from its block and
  // traded for by villagers, whatever else NEU adds. The snapshot's own glyph table is not empty, so an empty
  // catalog table shows no glyph was read. Reading the full snapshot takes seconds, more
  // under a full parallel test run.
  it('loads without generated images and answers lookups', async () => {
    const data = await loadItemCatalog(committed, null);

    expect(data.glyphs).toEqual({});
    expect(data.meta.neuRevision).toMatch(/^[0-9a-f]{40}$/);
    expect(data.meta.counts.items).toBeGreaterThan(0);
    expect(data.item('EMERALD')).toMatchObject({ displayName: 'Emerald' });
    expect(data.recipesFor('EMERALD').map((recipe) => recipe.kind)).toEqual(
      expect.arrayContaining(['craft', 'trade']),
    );
  }, 20_000);

  // The loader trusts the files, so a model change without a new import fails here.
  it.each([
    ['snapshot.json', SnapshotSchema],
    ['snapshot.meta.json', MetaSchema],
  ])('%s fits the model', async (name, schema) => {
    const content: unknown = JSON.parse(
      await readFile(join(committed, name), 'utf8'),
    );

    expect(schema.safeParse(content).error?.issues).toBeUndefined();
  });
});

describe('committedDataDirectory', () => {
  it('names the committed data directory', () => {
    expect(committedDataDirectory()).toBe(
      fileURLToPath(new URL('../data/', import.meta.url)),
    );
  });

  // A bundle that inlines the loader and reads a snapshot of its own may run where
  // `@r0cksolid/emerald-core` isn't installed, so importing the entry must not look the
  // package up.
  it('is not resolved while the loader entry is imported', () => {
    const hook = [
      "import { registerHooks } from 'node:module';",
      'registerHooks({ resolve(specifier, context, next) {',
      "  if (specifier === '@r0cksolid/emerald-core/package.json') throw new Error('resolved @r0cksolid/emerald-core');",
      '  return next(specifier, context);',
      '} });',
    ].join('\n');
    const loader = new URL('./loader.ts', import.meta.url).href;
    const result = spawnSync(
      process.execPath,
      [
        '--import',
        `data:text/javascript,${encodeURIComponent(hook)}`,
        '--input-type=module',
        '--eval',
        `await import(${JSON.stringify(loader)});`,
      ],
      { encoding: 'utf8' },
    );

    expect(result.stderr).not.toContain('resolved @r0cksolid/emerald-core');
    expect(result.status).toBe(0);
  });
});

describe('fixture snapshot', () => {
  it.each([
    ['snapshot.json', SnapshotSchema],
    ['snapshot.meta.json', MetaSchema],
    ['greenhouse.json', GreenhouseDataSchema],
  ])('%s validates against its schema', async (name, schema) => {
    const content: unknown = JSON.parse(
      await readFile(join(fixture, name), 'utf8'),
    );

    expect(schema.safeParse(content).error?.issues).toBeUndefined();
  });
});
