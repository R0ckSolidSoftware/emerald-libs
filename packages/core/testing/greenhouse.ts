import type { GreenhouseLayout } from '../src/greenhouse-layout.ts';
import type { MutationRecord, PlantRecord } from '../src/greenhouse.ts';

/**
 * Real Greenhouse records from SkyShards-Greenhouse at commit c6c8a7d (2026-11-04), with
 * item ids from NEU. The set is closed: every plant a requirement names has a record, as a
 * catalog requires.
 *
 * @remarks
 * Between them they cover a mutation that needs Fire (Ashwreath), one that needs other
 * mutations (Cindershade), a 2x2 mutation (Noctilume) and one with a special rule
 * (Lonelily). The fixture snapshot holds the same records.
 */
export const MUTATIONS = {
  ashwreath: {
    id: 'ASHWREATH',
    size: 1,
    surface: 'soul_sand',
    requirements: [
      { plant: { kind: 'item', id: 'NETHER_STALK' }, count: 2 },
      { plant: { kind: 'fire' }, count: 2 },
    ],
  },
  witherbloom: {
    id: 'WITHERBLOOM',
    size: 1,
    surface: 'soul_sand',
    requirements: [{ plant: { kind: 'item', id: 'DEAD_PLANT' }, count: 4 }],
  },
  cindershade: {
    id: 'CINDERSHADE',
    size: 1,
    surface: 'soul_sand',
    requirements: [
      { plant: { kind: 'item', id: 'ASHWREATH' }, count: 4 },
      { plant: { kind: 'item', id: 'WITHERBLOOM' }, count: 4 },
    ],
  },
  lonelily: {
    id: 'LONELILY',
    size: 1,
    surface: 'farmland',
    special: 'emptyRing',
  },
  dustgrain: {
    id: 'DUSTGRAIN',
    size: 1,
    surface: 'farmland',
    requirements: [{ plant: { kind: 'item', id: 'WHEAT' }, count: 2 }],
  },
  shadevine: {
    id: 'SHADEVINE',
    size: 1,
    surface: 'farmland',
    requirements: [
      { plant: { kind: 'item', id: 'CACTUS' }, count: 1 },
      { plant: { kind: 'item', id: 'SUGAR_CANE' }, count: 1 },
    ],
  },
  duskbloom: {
    id: 'DUSKBLOOM',
    size: 1,
    surface: 'farmland',
    requirements: [
      { plant: { kind: 'item', id: 'MOONFLOWER' }, count: 2 },
      { plant: { kind: 'item', id: 'SHADEVINE' }, count: 2 },
      { plant: { kind: 'item', id: 'DOUBLE_PLANT' }, count: 2 },
      { plant: { kind: 'item', id: 'DUSTGRAIN' }, count: 2 },
    ],
  },
  noctilume: {
    id: 'NOCTILUME',
    size: 2,
    surface: 'farmland',
    requirements: [
      { plant: { kind: 'item', id: 'DUSKBLOOM' }, count: 6 },
      { plant: { kind: 'item', id: 'LONELILY' }, count: 6 },
    ],
  },
} as const satisfies Record<string, MutationRecord>;

/** The plant records the mutations above need: every base crop they name, and Fire. */
export const PLANTS = [
  {
    plant: { kind: 'item', id: 'NETHER_STALK' },
    size: 1,
    surface: 'soul_sand',
  },
  { plant: { kind: 'fire' }, size: 1, surface: 'netherrack' },
  { plant: { kind: 'item', id: 'DEAD_PLANT' }, size: 1, surface: 'farmland' },
  { plant: { kind: 'item', id: 'WHEAT' }, size: 1, surface: 'farmland' },
  { plant: { kind: 'item', id: 'CACTUS' }, size: 1, surface: 'sand' },
  { plant: { kind: 'item', id: 'SUGAR_CANE' }, size: 1, surface: 'sand' },
  { plant: { kind: 'item', id: 'MOONFLOWER' }, size: 1, surface: 'farmland' },
  { plant: { kind: 'item', id: 'DOUBLE_PLANT' }, size: 1, surface: 'farmland' },
] as const satisfies readonly PlantRecord[];

type Layout = Extract<GreenhouseLayout, { kind: 'layout' }>;

/** The `[x, z]` slots a footprint covers. */
const covered = ({ x, z, size }: Layout['target']) =>
  Array.from({ length: size * size }, (_, index): [number, number] => [
    x + (index % size),
    z + Math.floor(index / size),
  ]);

/**
 * How many slots each plant of a layout holds in its target's ring, keyed by item id or
 * `fire`. It counts by distance, a slot whose nearest target slot is one step away in any
 * direction, so a test checks a layout without the query's own ring rule.
 */
export function ringCounts({ target, plants }: Layout): Map<string, number> {
  const gap = (at: number, start: number) =>
    Math.max(start - at, at - (start + target.size - 1), 0);
  const counts = new Map<string, number>();
  for (const footprint of plants) {
    const key = footprint.plant.kind === 'fire' ? 'fire' : footprint.plant.id;
    const inRing = covered(footprint).filter(
      ([x, z]) => Math.max(gap(x, target.x), gap(z, target.z)) === 1,
    ).length;
    if (inRing > 0) {
      counts.set(key, (counts.get(key) ?? 0) + inRing);
    }
  }
  return counts;
}

/**
 * What is wrong with where a layout's plants stand: every footprint off the 10x10 grid,
 * and every slot two footprints share, the target's included. Empty for a sound layout.
 */
export function footprintProblems({ target, plants }: Layout): string[] {
  const taken = new Set<string>();
  return [target, ...plants].flatMap((footprint, index) => {
    const name = index === 0 ? 'the target' : `plant ${index}`;
    const { x, z, size } = footprint;
    if (Math.min(x, z) < 0 || Math.max(x, z) + size > 10) {
      return [`${name} at ${x},${z} is off the grid`];
    }
    return covered(footprint).flatMap(([slotX, slotZ]) => {
      const slot = `${slotX},${slotZ}`;
      const overlaps = taken.has(slot);
      taken.add(slot);
      return overlaps ? [`${name} overlaps at ${slot}`] : [];
    });
  });
}
