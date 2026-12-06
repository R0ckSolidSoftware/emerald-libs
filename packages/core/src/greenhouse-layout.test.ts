import { describe, expect, it } from 'vitest';
import { testCatalog } from '../testing/catalog.ts';
import {
  footprintProblems,
  MUTATIONS,
  PLANTS,
  ringCounts,
} from '../testing/greenhouse.ts';
import type { ItemCatalog } from './catalog.ts';
import { greenhouseLayout } from './greenhouse-layout.ts';

const catalog = testCatalog({
  mutations: Object.values(MUTATIONS),
  plants: PLANTS,
});

/** The layout that spawns a mutation, failing the test on a special rule. */
function layoutOf(from: ItemCatalog, id: string) {
  const answer = greenhouseLayout(from, id);
  if (answer.kind !== 'layout') {
    throw new Error(`${id} has no layout.`);
  }
  return answer;
}

describe('greenhouseLayout', () => {
  it("fills a 1x1 mutation's ring with exactly its required counts", () => {
    const layout = layoutOf(catalog, 'DUSKBLOOM');
    expect(layout.target).toMatchObject({ size: 1, surface: 'farmland' });
    expect(layout.plants).toHaveLength(8);
    expect(ringCounts(layout)).toEqual(
      new Map([
        ['MOONFLOWER', 2],
        ['SHADEVINE', 2],
        ['DOUBLE_PLANT', 2],
        ['DUSTGRAIN', 2],
      ]),
    );
  });
  it('marks a required mutation as one, and a base crop as not', () => {
    const { plants } = layoutOf(catalog, 'CINDERSHADE');
    expect(
      plants.find(
        ({ plant }) => plant.kind === 'item' && plant.id === 'ASHWREATH',
      ),
    ).toMatchObject({ mutation: true, surface: 'soul_sand' });
    const { plants: crops } = layoutOf(catalog, 'WITHERBLOOM');
    expect(crops.every(({ mutation }) => !mutation)).toBe(true);
  });

  it('places a Fire requirement as Fire, on netherrack', () => {
    const layout = layoutOf(catalog, 'ASHWREATH');
    expect(ringCounts(layout).get('fire')).toBe(2);
    expect(
      layout.plants.filter(({ plant }) => plant.kind === 'fire'),
    ).toMatchObject([
      { size: 1, surface: 'netherrack', mutation: false },
      { size: 1, surface: 'netherrack', mutation: false },
    ]);
  });

  it("fills a 2x2 target's 12-slot ring", () => {
    const layout = layoutOf(catalog, 'NOCTILUME');
    expect(layout.target).toMatchObject({ size: 2, surface: 'farmland' });
    expect(footprintProblems(layout)).toEqual([]);
    expect(ringCounts(layout)).toEqual(
      new Map([
        ['DUSKBLOOM', 6],
        ['LONELILY', 6],
      ]),
    );
  });

  it('counts a large neighbour once per slot inside the ring', () => {
    // Thunderling's 8-slot ring holds exactly 5 Soggybud and 3 Noctilume slots. A 2x2
    // Noctilume reaches at most 2 ring slots, so it takes one reaching 2 and one reaching 1.
    const thunderling = testCatalog({
      mutations: [
        ...Object.values(MUTATIONS),
        {
          id: 'THUNDERLING',
          size: 1,
          surface: 'farmland',
          requirements: [
            { plant: { kind: 'item', id: 'SOGGYBUD' }, count: 5 },
            { plant: { kind: 'item', id: 'NOCTILUME' }, count: 3 },
          ],
        },
      ],
      plants: [
        ...PLANTS,
        {
          plant: { kind: 'item', id: 'SOGGYBUD' },
          size: 1,
          surface: 'farmland',
        },
      ],
    });
    const layout = layoutOf(thunderling, 'THUNDERLING');
    expect(footprintProblems(layout)).toEqual([]);
    expect(ringCounts(layout)).toEqual(
      new Map([
        ['SOGGYBUD', 5],
        ['NOCTILUME', 3],
      ]),
    );
    expect(layout.plants.filter(({ size }) => size === 2)).toHaveLength(2);
  });

  it('answers a special mutation with its rule', () => {
    expect(greenhouseLayout(catalog, 'LONELILY')).toEqual({
      kind: 'special',
      id: 'LONELILY',
      rule: 'emptyRing',
    });
  });

  it('throws for an id that is not a mutation', () => {
    expect(() => greenhouseLayout(catalog, 'WHEAT')).toThrow(
      'WHEAT is not a Greenhouse mutation.',
    );
  });
});
