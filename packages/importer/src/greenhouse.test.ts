import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DATA_FILE, readGreenhouse } from './greenhouse.ts';

const fixture = fileURLToPath(
  new URL('../testing/skyshards-greenhouse/', import.meta.url),
);

const MUTATION_LORE = ['Analyze this crop!', '', 'COMMON MUTATION'];
/** The lore of every item the fixture names, by id, as the NEU fixture holds them. */
const LORE = new Map([
  ['NETHER_STALK', ['Collection Item', '', 'COMMON']],
  ['DEAD_PLANT', ['Grows when a crop decays.', '', 'COMMON']],
  ['ASHWREATH', MUTATION_LORE],
  ['WITHERBLOOM', MUTATION_LORE],
  ['LONELILY', MUTATION_LORE],
  ['CINDERSHADE', MUTATION_LORE],
  ['GODSEED', MUTATION_LORE],
]);

/**
 * Copies the fixture, rewrites its data, and reads the copy.
 *
 * @param rewrite - Changes the parsed data in place.
 * @param lore - The items' lore by id.
 * @returns What reading the copy gives.
 */
async function readWith(
  rewrite: (data: {
    crops: Record<string, unknown>;
    mutations: Record<string, unknown> & {
      witherbloom: { requirements: unknown[] };
      lonelily: { special: string; requirements: unknown[] };
    };
  }) => void,
  lore = LORE,
) {
  const directory = await mkdtemp(join(tmpdir(), 'emerald-greenhouse-'));
  try {
    await cp(fixture, directory, { recursive: true });
    const path = join(directory, DATA_FILE);
    const data = JSON.parse(await readFile(path, 'utf8'));
    rewrite(data);
    await writeFile(path, JSON.stringify(data));
    return await readGreenhouse(directory, lore);
  } finally {
    await rm(directory, { recursive: true });
  }
}

describe('readGreenhouse', () => {
  it('builds a plant record per crop and a mutation record per mutation, in source order', async () => {
    expect(await readGreenhouse(fixture, LORE)).toEqual({
      plants: [
        {
          plant: { kind: 'item', id: 'NETHER_STALK' },
          size: 1,
          surface: 'soul_sand',
        },
        {
          plant: { kind: 'item', id: 'DEAD_PLANT' },
          size: 1,
          surface: 'farmland',
        },
        { plant: { kind: 'fire' }, size: 1, surface: 'netherrack' },
      ],
      mutations: [
        {
          id: 'ASHWREATH',
          size: 1,
          surface: 'soul_sand',
          requirements: [
            { plant: { kind: 'item', id: 'NETHER_STALK' }, count: 2 },
            { plant: { kind: 'fire' }, count: 2 },
          ],
        },
        {
          id: 'WITHERBLOOM',
          size: 1,
          surface: 'soul_sand',
          requirements: [
            { plant: { kind: 'item', id: 'DEAD_PLANT' }, count: 4 },
          ],
        },
        { id: 'LONELILY', size: 1, surface: 'farmland', special: 'emptyRing' },
        {
          id: 'CINDERSHADE',
          size: 1,
          surface: 'soul_sand',
          requirements: [
            { plant: { kind: 'item', id: 'ASHWREATH' }, count: 4 },
            { plant: { kind: 'item', id: 'WITHERBLOOM' }, count: 4 },
          ],
        },
        {
          id: 'GODSEED',
          size: 3,
          surface: 'farmland',
          special: 'everyPositiveEffect',
        },
      ],
    });
  });

  it('rejects a plant key the map lacks, naming it', async () => {
    await expect(
      readWith(({ crops }) => {
        crops.turnip = { size: 1, ground: 'farmland' };
      }),
    ).rejects.toThrow(/turnip/);
  });

  it('rejects a mapped plant that is not a NEU item, naming its key', async () => {
    const lore = new Map(LORE);
    lore.delete('DEAD_PLANT');
    await expect(readWith(() => {}, lore)).rejects.toThrow(/dead_plant/);
  });

  it('rejects a mutation key that is not a NEU mutation item, naming it', async () => {
    await expect(
      readWith(({ mutations }) => {
        mutations.nether_stalk = { ...mutations.witherbloom };
      }),
    ).rejects.toThrow(/nether_stalk/);
    const lore = new Map(LORE);
    lore.delete('GODSEED');
    await expect(readWith(() => {}, lore)).rejects.toThrow(/godseed/);
  });

  it('rejects two mutation keys with one id, naming both', async () => {
    await expect(
      readWith(({ mutations }) => {
        mutations.ASHWREATH = { ...mutations.witherbloom };
      }),
    ).rejects.toThrow(/ashwreath and ASHWREATH/);
  });

  it('rejects a NEU mutation item the source lacks, naming it', async () => {
    await expect(
      readWith(({ mutations }) => {
        delete mutations.godseed;
      }),
    ).rejects.toThrow(/GODSEED/);
  });

  it('rejects a requirement on a key that is neither a crop nor a mutation, naming both', async () => {
    await expect(
      readWith(({ mutations }) => {
        mutations.witherbloom.requirements.push({ crop: 'wheat', count: 1 });
      }),
    ).rejects.toThrow(/witherbloom.*wheat/);
  });

  it('rejects an unknown special label, naming the mutation and the label', async () => {
    await expect(
      readWith(({ mutations }) => {
        mutations.lonelily.special = 'grow_a_beanstalk';
      }),
    ).rejects.toThrow(/lonelily.*grow_a_beanstalk/);
  });

  it('rejects a mutation with both a special label and requirements, naming it', async () => {
    await expect(
      readWith(({ mutations }) => {
        mutations.lonelily.requirements.push({ crop: 'dead_plant', count: 1 });
      }),
    ).rejects.toThrow(/lonelily has both a special rule and requirements/);
  });

  it('rejects a mutation that requires one key twice, naming both', async () => {
    await expect(
      readWith(({ mutations }) => {
        const { requirements } = mutations.witherbloom;
        requirements.push(...requirements);
      }),
    ).rejects.toThrow(/witherbloom requires dead_plant twice/);
  });
});
