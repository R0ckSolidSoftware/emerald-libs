import { describe, expect, it } from 'vitest';
import type {
  MutationRecord,
  PlantRecord,
} from '@r0cksolid/emerald-core/greenhouse';
import { checkGreenhouse } from './check-data.ts';

describe('checkGreenhouse', () => {
  const wart = { kind: 'item', id: 'NETHER_STALK' } as const;
  const fire = { kind: 'fire' } as const;
  const plants: PlantRecord[] = [
    { plant: wart, size: 1, surface: 'soul_sand' },
    { plant: fire, size: 1, surface: 'netherrack' },
  ];
  const ashwreath = (...required: PlantRecord['plant'][]): MutationRecord => ({
    id: 'ASHWREATH',
    size: 1,
    surface: 'soul_sand',
    requirements: required.map((plant) => ({ plant, count: 2 })),
  });

  it.each([
    ['NETHER_STALK', wart],
    ['Fire', fire],
  ])('rejects a requirement on %s without a record', (name, plant) => {
    expect(() =>
      checkGreenhouse({ mutations: [ashwreath(plant)], plants: [] }),
    ).toThrow(
      `The mutation ASHWREATH requires ${name}, which has no plant or mutation record.`,
    );
  });

  it('rejects a mutation that requires one plant twice', () => {
    expect(() =>
      checkGreenhouse({ mutations: [ashwreath(wart, fire, wart)], plants }),
    ).toThrow('The mutation ASHWREATH requires NETHER_STALK twice.');
  });

  it('takes an item whose id reads like Fire as another plant than the block', () => {
    const named = { kind: 'item', id: 'fire' } as const;
    expect(() =>
      checkGreenhouse({
        mutations: [ashwreath(fire, named)],
        plants: [...plants, { plant: named, size: 1, surface: 'farmland' }],
      }),
    ).not.toThrow();
  });

  it('rejects two mutations with one id', () => {
    expect(() =>
      checkGreenhouse({
        mutations: [ashwreath(wart), ashwreath(fire)],
        plants,
      }),
    ).toThrow('The mutation ASHWREATH has more than one record.');
  });
});
