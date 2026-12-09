import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readCatacombs } from './leveling.ts';

/**
 * Reads the Catacombs curve from a checkout holding only the given `leveling.json`.
 *
 * @param steps - The XP each Catacombs level takes, from level 1.
 * @param cap - The level the curve is capped at.
 */
async function readWith(steps: readonly number[], cap: number) {
  const directory = await mkdtemp(join(tmpdir(), 'emerald-leveling-'));
  try {
    await mkdir(join(directory, 'constants'));
    await writeFile(
      join(directory, 'constants', 'leveling.json'),
      JSON.stringify({
        catacombs: steps,
        leveling_caps: { catacombs: cap },
      }),
    );
    return await readCatacombs(directory);
  } finally {
    await rm(directory, { recursive: true });
  }
}

describe('readCatacombs', () => {
  it('totals the steps up to the cap, and keeps one step past it', async () => {
    await expect(readWith([50, 75, 110, 1000, 1000], 3)).resolves.toEqual({
      totalXp: [50, 125, 235],
      overflowXp: 1000,
    });
  });

  it.each([
    ['differ', [50, 75, 110, 1000, 2000]],
    ['are missing', [50, 75, 110]],
  ])('rejects steps past the cap that %s', async (_, steps) => {
    await expect(readWith(steps, 3)).rejects.toThrow('constants/leveling.json');
  });
});
