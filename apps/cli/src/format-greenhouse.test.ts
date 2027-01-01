import type { PlacedPlant } from '@r0cksolid/emerald-core/greenhouse';
import {
  committedDataDirectory,
  loadItemCatalog,
} from '@r0cksolid/emerald-core/loader';
import { describe, expect, it } from 'vitest';
import { formatGreenhouse } from './format-greenhouse.ts';

const noctilume = (x: number, z: number): PlacedPlant => ({
  plant: { kind: 'item', id: 'NOCTILUME' },
  x,
  z,
  size: 2,
  surface: 'farmland',
  mutation: true,
});

const catalog = await loadItemCatalog(committedDataDirectory(), null);

describe('formatGreenhouse', () => {
  it('gives each large plant its own letter, so neighbours of one kind stay apart', () => {
    const text = formatGreenhouse(
      'THUNDERLING',
      {
        kind: 'layout',
        id: 'THUNDERLING',
        target: { x: 4, z: 4, size: 1, surface: 'farmland' },
        plants: [noctilume(2, 2), noctilume(4, 2)],
      },
      catalog,
    );

    expect(text).toContain(['  A A B B', '  A A B B', '  · · * ·'].join('\n'));
    expect(text).toContain('  A B  Noctilume  NOCTILUME · on farmland');
  });

  it('keeps Fire apart from an item whose id is fire', () => {
    const at = (x: number, plant: PlacedPlant['plant']): PlacedPlant => ({
      plant,
      x,
      z: 3,
      size: 1,
      surface: 'netherrack',
      mutation: false,
    });
    const text = formatGreenhouse(
      'ASHWREATH',
      {
        kind: 'layout',
        id: 'ASHWREATH',
        target: { x: 4, z: 4, size: 1, surface: 'soul_sand' },
        plants: [at(3, { kind: 'item', id: 'fire' }), at(4, { kind: 'fire' })],
      },
      catalog,
    );

    expect(text).toContain('  A B');
    // The catalog has no item `fire`, so the item is named by its id.
    expect(text).toContain('  A  fire · on netherrack');
    expect(text).toContain('  B  Fire · on netherrack');
  });
});
