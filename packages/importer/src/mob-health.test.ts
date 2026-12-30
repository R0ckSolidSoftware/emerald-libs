import { describe, expect, it } from 'vitest';
import type { MobVariant } from '@r0cksolid/emerald-core';
import { fetchMobTables, mobHealthOf, readMobHealth } from './mob-health.ts';
import type { MobTables } from './mob-health.ts';

const pin: MobTables['pin'] = {
  newestRevision: 9,
  fetchedAt: '2026-01-02T00:00:00.000Z',
  variantsSha1: 'c'.repeat(40),
  statsSha1: 'd'.repeat(40),
};

/** A tier of a `{{Mob Variants}}`: its level, its health, and any other field. */
const tier = (level: string, health: string, more: object = {}) => ({
  level,
  stats: { health },
  ...more,
});

/** A `mob_variants` row, on the page of its mob's name. */
const variantsRow = (name: string, ...tiers: readonly object[]) => ({
  page_name: name.replace(/ \(.*/, ''),
  json: JSON.stringify({ name, variants: { ...tiers } }),
});

/** A `mob_stats` row, on the page of its mob's name. */
const statsRow = (mob: string, levels: string, health: string) => ({
  page_name: mob,
  mob,
  levels,
  stats_json: JSON.stringify({ health }),
});

/** A mob variant, whose id is its item's and its level. */
const variant = (
  itemId: string,
  displayName: string,
  level?: number,
  islandId?: string,
): MobVariant => ({
  id: `${itemId}:${displayName}:${level}`,
  itemId,
  displayName,
  ...(level !== undefined && { level }),
  ...(islandId !== undefined && { islandId }),
  requirements: [],
});

/** Joins the tables to variants whose items all link one page. */
function joined(
  page: string,
  tables: Partial<Pick<MobTables, 'variants' | 'stats'>>,
  ...variants: readonly MobVariant[]
) {
  const { health, skipped } = readMobHealth(
    { pin, variants: [], stats: [], ...tables },
    variants,
    variants.map(({ itemId }) => ({
      id: itemId,
      wikiLinks: [`https://hypixelskyblock.minecraft.wiki/w/${page}`],
    })),
  );
  return {
    health: variants.map(({ id }) => health.get(id)),
    skipped: skipped.map(({ file, reason }) => `${file}: ${reason}`),
  };
}

describe('readMobHealth', () => {
  it('takes the tier of a level, and never one of another level', () => {
    expect(
      joined(
        'enderman',
        {
          variants: [
            variantsRow(
              'Enderman',
              tier('45', '4,500'),
              tier('51', '6,000', { name: '<b>Enderman</b>' }),
            ),
          ],
        },
        variant('ENDERMAN', 'Enderman', 51),
        variant('ENDERMAN', 'Enderman', 59),
      ),
    ).toEqual({
      health: [[{ min: 6000, max: 6000 }], undefined],
      skipped: [
        'items/ENDERMAN.json: No health for Enderman [Lv 59]: the page has no mob of its level.',
        'Enderman: Health of no mob variant: Enderman [Lv 45] 4,500',
      ],
    });
  });

  it('tells mobs of one level apart by name, and joins none that stay in doubt', () => {
    const variants = [
      variantsRow(
        'Dragon',
        tier('367', '9,000,000', { name: 'Wise Dragon' }),
        tier('367', '12,000,000', { name: 'Superior Dragon' }),
      ),
    ];
    expect(
      joined(
        'Dragon',
        { variants },
        variant('WISE', 'Wise Ender Dragon', 367),
        variant('OTHER', 'Ender Dragon', 367),
      ).health,
    ).toEqual([[{ min: 9_000_000, max: 9_000_000 }], undefined]);
  });

  it.each([
    ['its name', 'Superior Dragon'],
    ['a shorter form of its name', 'Superior Ender Dragon'],
  ])(
    'joins no other mob of its level when the page has %s at another',
    (_, name) => {
      const row = variantsRow(
        'Dragon',
        tier('367', '9,000,000', { name: 'Wise Dragon' }),
        tier('368', '12,000,000', { name: 'Superior Dragon' }),
      );
      expect(
        joined('Dragon', { variants: [row] }, variant('SUPERIOR', name, 367)),
      ).toEqual({
        health: [undefined],
        skipped: [
          `items/SUPERIOR.json: No health for ${name} [Lv 367]: the page has its level only under other names.`,
          'Dragon: Health of no mob variant: Wise Dragon [Lv 367] 9,000,000; Superior Dragon [Lv 368] 12,000,000',
        ],
      });
    },
  );

  it("takes a slayer boss's tier by its number, and by level where a tier has two forms", () => {
    const row = variantsRow(
      'Horror',
      tier('7', '500', { slayer_tier: '1' }),
      tier('44', '10,000', { slayer_tier: '2' }),
      tier('60', '20,000', { slayer_tier: '2', name: 'Soul' }),
    );
    expect(
      joined(
        'Horror',
        { variants: [row] },
        variant('HORROR_1_BOSS', 'Horror I', 5),
        variant('HORROR_2_BOSS', 'Horror II', 44),
      ).health,
    ).toEqual([[{ min: 500, max: 500 }], [{ min: 10_000, max: 10_000 }]]);
  });

  it('reads an infobox where the page has no tiers: hits, a footnoted level, and an only mob without a level', () => {
    expect(
      joined(
        'Drake',
        {
          stats: [
            { ...statsRow('Drake', '186\u007F"`UNIQ--ref`"', '2,500 Hits') },
            { ...statsRow('Slug', '7-9', '80-100'), page_name: 'Drake' },
          ],
        },
        variant('DRAKE', 'Drake', 186),
        variant('SLUG', 'Slug'),
        variant('SLUG_7', 'Slug', 7),
      ).health,
    ).toEqual([
      [{ min: 2500, max: 2500, hits: true }],
      [{ min: 80, max: 100 }],
      undefined,
    ]);
  });

  const floor = (numeral: string, label = numeral) => ({
    spawn_location: `[[The Catacombs - Floor ${numeral}|The Catacombs - Floor ${label}]]`,
  });

  it('gives a dungeon mob its health by floor, without floors the page has wrong', () => {
    const row = variantsRow(
      'Lost Adventurer (Holy)',
      tier('96', '40,000', {
        spawn_location: '[[The Catacombs - Entrance]]',
      }),
      tier('147', '130,000', {
        spawn_location:
          '[[The Catacombs - Entrance]]<br>[[The Catacombs - Floor I]]',
      }),
      // Two tiers on one floor, and a link whose label names another.
      tier('200', '200,000', floor('IV')),
      tier('210', '210,000', floor('IV')),
      tier('220', '220,000', floor('VI', 'V')),
      tier('485', '8,000,000', { ...floor('I'), id: 'MASTER_ADVENTURER_85' }),
    );
    expect(
      joined(
        'Lost_Adventurer',
        { variants: [row] },
        variant('HOLY', 'Holy Lost Adventurer', undefined, 'dungeon'),
      ),
    ).toEqual({
      health: [
        [
          { min: 40_000, max: 130_000, floor: 0 },
          { min: 130_000, max: 130_000, floor: 1 },
          { min: 8_000_000, max: 8_000_000, floor: 1, masterMode: true },
        ],
      ],
      skipped: [
        'Lost Adventurer: Health of no mob variant: Lost Adventurer (Holy) [Lv 200] 200,000; Lost Adventurer (Holy) [Lv 210] 210,000; Lost Adventurer (Holy) [Lv 220] 220,000',
      ],
    });
  });

  it('gives each mode of a dungeon boss its own floors, and none from an infobox', () => {
    const bosses = [
      variant('BONZO', 'Bonzo', undefined, 'dungeon'),
      variant('BONZO', 'Bonzo (Master Mode)', undefined, 'dungeon'),
    ];
    const row = variantsRow(
      'Bonzo',
      tier('221', '250,000', floor('I')),
      tier('756', '200,000,000', { ...floor('I'), id: 'MASTER_BONZO_1' }),
    );
    expect(joined('Bonzo', { variants: [row] }, ...bosses).health).toEqual([
      [{ min: 250_000, max: 250_000, floor: 1 }],
      [{ min: 200_000_000, max: 200_000_000, floor: 1, masterMode: true }],
    ]);
    const stats = [statsRow('Bonzo', '221-756', '250,000-200,000,000')];
    expect(joined('Bonzo', { stats }, ...bosses).health).toEqual([
      undefined,
      undefined,
    ]);
  });
});

it('reuses the health and skipped entries a recorded import is given', () => {
  const zealot = variant('ZEALOT', 'Zealot', 73);
  const health = [{ min: 13_000, max: 13_000 }];
  const entry = { kind: 'mobHealth', file: 'Zealot', reason: '' } as const;
  expect(
    mobHealthOf(
      {
        kind: 'recorded',
        pin,
        mobVariants: [{ ...zealot, health }],
        skipped: [{ ...entry, kind: 'drop' }, entry],
      },
      [zealot],
      [],
    ),
  ).toEqual({ pin, mobVariants: [{ ...zealot, health }], skipped: [entry] });
});

it('reads both tables until an empty answer, with what pins them', async () => {
  const urls: URL[] = [];
  /** A wiki that caps every request at two rows, and has three in each table. */
  const read = async (address: string) => {
    const url = new URL(address);
    urls.push(url);
    const offset = Number(
      /offset\((\d+)\)/.exec(url.searchParams.get('query') ?? '')?.[1],
    );
    return Buffer.from(
      JSON.stringify(
        url.searchParams.get('action') === 'bucket'
          ? {
              bucket: [{ row: 0 }, { row: 1 }, { row: 2 }]
                .slice(offset)
                .slice(0, 2),
            }
          : { query: { recentchanges: [{ revid: 9 }] } },
      ),
    );
  };
  const tables = await fetchMobTables(read);
  expect(tables.variants).toEqual([{ row: 0 }, { row: 1 }, { row: 2 }]);
  expect(tables.stats).toHaveLength(3);
  expect(tables.pin).toMatchObject({
    newestRevision: 9,
    variantsSha1: expect.stringMatching(/^[0-9a-f]{40}$/),
  });
  // One for the newest revision, then two with rows and an empty one for each table.
  expect(urls).toHaveLength(7);
  await expect(
    fetchMobTables(async () => Buffer.from('{"error":"No such field"}')),
  ).rejects.toThrow("The wiki's newest change does not fit the model");
});
