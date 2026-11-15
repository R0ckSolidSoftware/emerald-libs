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
import { Value } from 'typebox/value';
import { describe, expect, it } from 'vitest';
import { generatedGlyphFile } from './icon-path.ts';
import { committedDataDirectory, loadItemCatalog } from './loader.ts';
import type { Item } from './model.ts';
import { MetaSchema, SCHEMA_VERSION, SnapshotSchema } from './snapshot.ts';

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

  it('rejects malformed metadata, naming the file', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-invalid-meta-'));
    try {
      await cp(fixture, directory, { recursive: true });
      const path = join(directory, 'snapshot.meta.json');
      const meta = JSON.parse(await readFile(path, 'utf8'));
      meta.counts.items = -1;
      await writeFile(path, JSON.stringify(meta));
      await expect(loadItemCatalog(directory, null)).rejects.toThrow(
        'Invalid item-catalog records in snapshot.meta.json.',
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

  it('lists every recipe for an output with its own fields per kind', async () => {
    const data = await loadItemCatalog(
      fixture,
      join(fixture, 'generated-icons'),
    );

    expect(
      data.recipesFor('REFINED_DIAMOND').map((recipe) => recipe.id),
    ).toEqual(['REFINED_DIAMOND:craft:0', 'REFINED_DIAMOND:forge:0']);
    expect(data.recipesFor('ENCHANTED_DIAMOND_BLOCK')[0]).toMatchObject({
      kind: 'npc',
      seller: { displayName: 'Mine Merchant' },
    });
    expect(data.recipesFor('SHEEP;1')[0]).toMatchObject({
      kind: 'kat',
      costs: [
        { kind: 'item', id: 'SHEEP;0', count: 1 },
        { kind: 'coins', amount: 25000 },
      ],
    });
    expect(data.recipesFor('EMERALD')[0]).toMatchObject({
      kind: 'trade',
      costs: [{ id: 'LOG-1', count: 65, maxCount: 76 }],
    });
  });

  it('lists each recipe that consumes an item once, and never its drop sources', async () => {
    const data = await loadItemCatalog(
      fixture,
      join(fixture, 'generated-icons'),
    );
    const uses = (id: string) => data.usesOf(id).map((recipe) => recipe.id);

    expect(uses('REFINED_DIAMOND')).toEqual(['DIAMONITE:craft:0']);
    // The craft grid holds the block in two slots; the recipe is still one use.
    expect(uses('ENCHANTED_DIAMOND_BLOCK')).toEqual([
      'REFINED_DIAMOND:craft:0',
      'REFINED_DIAMOND:forge:0',
    ]);
    expect(uses('DIAMONITE')).toEqual([]);
  });

  it('lists drop sources for the dropped item in snapshot order', async () => {
    const data = await loadItemCatalog(
      fixture,
      join(fixture, 'generated-icons'),
    );

    // The fixture stores the unlevelled mob first, so any sorting would reorder these.
    expect(data.dropSourcesFor('REFINED_DIAMOND')).toMatchObject([
      {
        mob: { displayName: 'Crystal Sentry' },
        chance: { kind: 'raw', text: 'x1-2%' },
      },
      {
        mob: { displayName: 'Diamond Goblin', level: 50 },
        chance: { kind: 'parsed', percent: 2.5 },
      },
    ]);
  });

  it("lists a mob's drops by its item id, across its drop tables' tiers", async () => {
    const data = await loadItemCatalog(
      fixture,
      join(fixture, 'generated-icons'),
    );

    // The fixture's Crystal Sentry drops from its second table, `__1`.
    expect(data.dropsOf('CRYSTAL_SENTRY_MONSTER')).toMatchObject([
      { item: 'REFINED_DIAMOND', mob: { id: 'CRYSTAL_SENTRY_MONSTER__1' } },
    ]);
    expect(data.dropsOf('CRYSTAL_SENTRY_MONSTER__1')).toEqual([]);
    expect(data.dropsOf('REFINED_DIAMOND')).toEqual([]);
  });

  it('searches item names and answers summaries without lore', async () => {
    const data = await loadItemCatalog(
      fixture,
      join(fixture, 'generated-icons'),
    );

    // The fixture's sheep carry no pet evidence, so they stay individual.
    expect(data.search('sheep', 5, 0)).toEqual({
      rows: [
        {
          kind: 'item',
          item: {
            id: 'SHEEP;0',
            displayName: 'Sheep',
            rarity: 'COMMON',
            icon: {
              kind: 'head',
              skin: '8d1e3f7a2c5b9e0d4f6a1b3c5d7e9f0a2b4c6d8e0f1a3b5c7d9e1f3a5b7c9d1e',
            },
            category: 'item',
          },
        },
        {
          kind: 'item',
          item: {
            id: 'SHEEP;1',
            displayName: 'Sheep',
            rarity: 'UNCOMMON',
            icon: {
              kind: 'head',
              skin: '1f3a5b7c9d1e8d1e3f7a2c5b9e0d4f6a1b3c5d7e9f0a2b4c6d8e0f1a3b5c7d9e',
            },
            category: 'item',
          },
        },
      ],
      nextOffset: null,
    });
  });

  it('groups recognized families in search and answers each member with its family', async () => {
    const data = await loadItemCatalog(
      fixture,
      join(fixture, 'generated-icons'),
    );

    expect(data.search('eerie', 5, 0).rows[0]).toMatchObject({
      kind: 'family',
      key: 'pet:EERIE',
      members: [{ id: 'EERIE;0' }, { id: 'EERIE;2' }, { id: 'EERIE;4' }],
    });
    expect(data.summaryOf('ACACIA_GENERATOR_5')).toEqual({
      id: 'ACACIA_GENERATOR_5',
      displayName: 'Acacia Minion V',
      rarity: 'RARE',
      icon: { kind: 'none' },
      category: 'minion',
      family: {
        kind: 'minion',
        key: 'minion:ACACIA',
        base: 'Acacia Minion',
        order: 5,
      },
    });
    // A lone minion has no family, and an unknown id no summary.
    expect(data.summaryOf('COBBLESTONE_GENERATOR_1')).not.toHaveProperty(
      'family',
    );
    expect(data.summaryOf('MISSING')).toBeUndefined();
  });

  it('answers unknown ids without throwing', async () => {
    const data = await loadItemCatalog(
      fixture,
      join(fixture, 'generated-icons'),
    );

    expect(data.item('MISSING')).toBeUndefined();
    expect(data.recipesFor('MISSING')).toEqual([]);
    expect(data.usesOf('MISSING')).toEqual([]);
    expect(data.dropSourcesFor('MISSING')).toEqual([]);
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
  // traded for by villagers. The snapshot's own glyph table is not empty, so an empty
  // catalog table shows no glyph was read. Reading the full snapshot takes seconds, more
  // under a full parallel test run.
  it('loads without generated images and answers lookups', async () => {
    const data = await loadItemCatalog(committed, null);

    expect(data.glyphs).toEqual({});
    expect(data.meta.neuRevision).toMatch(/^[0-9a-f]{40}$/);
    expect(data.meta.counts.items).toBeGreaterThan(0);
    expect(data.item('EMERALD')).toMatchObject({ displayName: 'Emerald' });
    expect(
      new Set(data.recipesFor('EMERALD').map((recipe) => recipe.kind)),
    ).toEqual(new Set(['craft', 'trade']));
  }, 20_000);

  // The loader trusts the files, so a model change without a new import fails here.
  it.each([
    ['snapshot.json', SnapshotSchema],
    ['snapshot.meta.json', MetaSchema],
  ])('%s fits the model', async (name, schema) => {
    const content: unknown = JSON.parse(
      await readFile(join(committed, name), 'utf8'),
    );

    expect([...Value.Errors(schema, content)]).toEqual([]);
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
  ])('%s validates against its schema', async (name, schema) => {
    const content: unknown = JSON.parse(
      await readFile(join(fixture, name), 'utf8'),
    );

    expect([...Value.Errors(schema, content)]).toEqual([]);
  });
});
