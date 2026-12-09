import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readSlayers } from './slayers.ts';

const neu = fileURLToPath(new URL('../testing/neu/', import.meta.url));
const LEVELING = 'constants/leveling.json';

/** The fields of the leveling file these tests break. */
type Leveling = {
  slayer_xp: { spider: number[]; zombie: number[]; [slayer: string]: number[] };
  slayer_to_highest_tier: Record<string, number>;
  slayer_boss_xp_type: Record<string, number[]>;
};

/**
 * Copies the NEU fixture, rewrites its leveling file, and reads the copy.
 *
 * @param rewrite - Changes the parsed leveling file in place.
 * @returns What reading the copy gives.
 */
async function readWith(rewrite: (leveling: Leveling) => void) {
  const directory = await mkdtemp(join(tmpdir(), 'emerald-slayers-'));
  try {
    await cp(neu, directory, { recursive: true });
    const leveling: Leveling = JSON.parse(
      await readFile(join(directory, LEVELING), 'utf8'),
    );
    rewrite(leveling);
    await writeFile(join(directory, LEVELING), JSON.stringify(leveling));
    return await readSlayers(directory, new Set());
  } finally {
    await rm(directory, { recursive: true });
  }
}

describe('readSlayers', () => {
  it("reads each slayer's name, levels and tiers, with Blaze's own coins and the Rift's boss in Motes", async () => {
    const slayers = await readSlayers(neu, new Set());

    expect(slayers.map(({ id, name }) => [id, name])).toEqual([
      ['zombie', 'Revenant Horror'],
      ['spider', 'Tarantula Broodfather'],
      ['wolf', 'Sven Packmaster'],
      ['enderman', 'Voidgloom Seraph'],
      ['blaze', 'Inferno Demonlord'],
      ['vampire', 'Riftstalker Bloodfiend'],
    ]);
    expect(slayers[2]).toEqual({
      id: 'wolf',
      name: 'Sven Packmaster',
      levels: [10, 30, 250, 1500, 5000, 20_000, 100_000, 400_000, 1_000_000],
      tiers: [
        { tier: 1, xp: 5, cost: { kind: 'coins', amount: 2000 } },
        { tier: 2, xp: 25, cost: { kind: 'coins', amount: 7500 } },
        { tier: 3, xp: 100, cost: { kind: 'coins', amount: 20_000 } },
        { tier: 4, xp: 500, cost: { kind: 'coins', amount: 50_000 } },
      ],
    });
    expect(slayers[4]?.tiers[0]?.cost).toEqual({
      kind: 'coins',
      amount: 10_000,
    });
    expect(slayers[5]?.tiers[4]).toEqual({
      tier: 5,
      xp: 150,
      cost: { kind: 'item', id: 'SKYBLOCK_MOTE', count: 10_000 },
    });
  });

  it("corrects Tarantula's first two level totals while NEU gives Revenant's, and only then", async () => {
    const [, spider] = await readSlayers(neu, new Set());
    expect(spider?.levels.slice(0, 3)).toEqual([10, 25, 200]);

    const [, longer] = await readWith((leveling) => {
      leveling.slayer_xp.spider.push(2_000_000);
    });
    expect(longer?.levels.slice(0, 3)).toEqual([10, 25, 200]);

    const [, fixed] = await readWith((leveling) => {
      leveling.slayer_xp.spider[0] = 7;
    });
    expect(fixed?.levels.slice(0, 3)).toEqual([7, 15, 200]);
  });

  it("takes a slayer's highest tier from NEU's highest boss item file when it goes past its constants", async () => {
    // Only Tier V's file: the import can leave out a lower tier's file it can't read.
    const [, , wolf] = await readSlayers(
      neu,
      new Set(['SVEN_PACKMASTER_5_BOSS']),
    );

    expect(wolf?.tiers.at(-1)).toEqual({
      tier: 5,
      xp: 1500,
      cost: { kind: 'coins', amount: 100_000 },
    });
  });

  describe('rejects the import', () => {
    it('when NEU gives a slayer SLAYERS does not list', async () => {
      await expect(
        readWith((leveling) => {
          leveling.slayer_xp.golem = [1, 2];
        }),
      ).rejects.toThrow(
        `${LEVELING} gives slayer golem, which SLAYERS in packages/core/src/slayer.ts doesn't list.`,
      );
    });

    it('when a boss XP list names a slayer SLAYERS does not list', async () => {
      await expect(
        readWith((leveling) => {
          leveling.slayer_boss_xp_type.vampier = [1, 2];
        }),
      ).rejects.toThrow(
        `${LEVELING} gives slayer vampier, which SLAYERS in packages/core/src/slayer.ts doesn't list.`,
      );
    });

    it('when a tier has no boss XP', async () => {
      await expect(
        readWith((leveling) => {
          leveling.slayer_to_highest_tier.zombie = 6;
        }),
      ).rejects.toThrow(
        'Slayer zombie has 6 tiers, but boss XP and a cost for only 5.',
      );
    });
  });
});
