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
