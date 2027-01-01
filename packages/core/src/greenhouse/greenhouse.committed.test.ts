// Every committed mutation's answer, checked against its own record: a refresh that adds a
// mutation no layout fits, or changes a requirement, fails here rather than for a player.
import data from '@r0cksolid/emerald-core/data/greenhouse.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { footprintProblems, ringCounts } from '../../testing/greenhouse.ts';
import { createGreenhouse } from './greenhouse.ts';

const { all, get, siteOf, layoutFor } = createGreenhouse(data);
const planned = all().flatMap((mutation) =>
  'requirements' in mutation ? [mutation] : [],
);

describe('layoutFor on the committed data', () => {
  it.each(planned.map((mutation) => [mutation.id, mutation] as const))(
    'spawns %s: its ring holds each required count of plants standing as their records say, on the grid',
    (id, { size, surface, requirements }) => {
      const answer = layoutFor(id);
      if (answer?.kind !== 'layout') {
        throw new Error(`${id} has no layout.`);
      }
      expect(answer.target).toMatchObject({ size, surface });
      for (const { plant, size, surface, mutation } of answer.plants) {
        expect({ size, surface, mutation }).toEqual({
          ...siteOf(plant),
          mutation: plant.kind === 'item' && get(plant.id) !== undefined,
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
      all().flatMap((mutation) =>
        'special' in mutation ? [layoutFor(mutation.id)] : [],
      ),
    ).toEqual([
      { kind: 'special', id: 'LONELILY', rule: 'emptyRing' },
      { kind: 'special', id: 'SHELLFRUIT', rule: 'turtlelliniExplosion' },
      { kind: 'special', id: 'GODSEED', rule: 'everyPositiveEffect' },
      { kind: 'special', id: 'JERRYFLOWER', rule: 'jerryseedQuest' },
    ]);
  });
});
