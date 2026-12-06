// Every committed mutation's answer, checked against its own record: a refresh that adds a
// mutation no layout fits, or changes a requirement, fails here rather than for a player.
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { footprintProblems, ringCounts } from '../testing/greenhouse.ts';
import { greenhouseLayout } from './greenhouse-layout.ts';
import { committedDataDirectory, loadItemCatalog } from './loader.ts';
import type { Snapshot } from './snapshot.ts';

const catalog = await loadItemCatalog(committedDataDirectory(), null);
const { mutations }: Pick<Snapshot, 'mutations'> = JSON.parse(
  await readFile(`${committedDataDirectory()}snapshot.json`, 'utf8'),
);
const planned = mutations.flatMap((mutation) =>
  'requirements' in mutation ? [mutation] : [],
);

describe('greenhouseLayout on the committed snapshot', () => {
  it.each(planned.map((mutation) => [mutation.id, mutation] as const))(
    'spawns %s: its ring holds each required count of plants standing as their records say, on the grid',
    (id, { size, surface, requirements }) => {
      const answer = greenhouseLayout(catalog, id);
      if (answer.kind !== 'layout') {
        throw new Error(`${id} has no layout.`);
      }
      expect(answer.target).toMatchObject({ size, surface });
      for (const { plant, size, surface, mutation } of answer.plants) {
        expect({ size, surface, mutation }).toEqual({
          ...catalog.plantOf(plant),
          mutation:
            plant.kind === 'item' && catalog.mutationOf(plant.id) !== undefined,
        });
      }
      expect(footprintProblems(answer)).toEqual([]);
      const counts = ringCounts(answer);
      for (const { plant, count } of requirements) {
        expect(
          counts.get(plant.kind === 'fire' ? 'fire' : plant.id) ?? 0,
        ).toBeGreaterThanOrEqual(count);
      }
    },
  );

  it('answers the four special mutations with their rules', () => {
    expect(
      mutations.flatMap((mutation) =>
        'special' in mutation ? [greenhouseLayout(catalog, mutation.id)] : [],
      ),
    ).toEqual([
      { kind: 'special', id: 'LONELILY', rule: 'emptyRing' },
      { kind: 'special', id: 'SHELLFRUIT', rule: 'turtlelliniExplosion' },
      { kind: 'special', id: 'GODSEED', rule: 'everyPositiveEffect' },
      { kind: 'special', id: 'JERRYFLOWER', rule: 'jerryseedQuest' },
    ]);
  });
});
