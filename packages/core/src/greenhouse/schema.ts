// The Greenhouse: the Garden's grid of slots where crops spread mutations. A plant is
// anything that occupies a slot. A mutation is a plant that spawns in an empty slot from
// the plants around it, and a base crop is a plant the player places.
import { z } from 'zod';
import type { DeepReadonly } from '../shared/deep-readonly.ts';
import { SCHEMA_VERSION } from '../shared/schema-version.ts';
import { IdSchema, ImmutableArray } from '../shared/schema.ts';
import { GRID } from './layout.ts';

/** The blocks a plant stands on. Every slot of a plant's footprint needs its surface. */
export const SURFACES = [
  'farmland',
  'sand',
  'soul_sand',
  'mycelium',
  'end_stone',
  'netherrack',
] as const;
export const SurfaceSchema = z.enum(SURFACES);
export type Surface = z.infer<typeof SurfaceSchema>;

/** A plant: an item by catalog id, or Fire, a block with no item. */
export const PlantSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('item'), id: IdSchema }),
  z.strictObject({ kind: z.literal('fire') }),
]);
export type Plant = z.infer<typeof PlantSchema>;

/** Where a plant can stand: the side of its square footprint, in slots, and its surface. */
export const PlantSiteSchema = z.strictObject({
  size: z.literal([1, 2, 3]),
  surface: SurfaceSchema,
});
export type PlantSite = z.infer<typeof PlantSiteSchema>;

/** A plant that is not a mutation (a base crop, or Fire), and where it can stand. */
export const PlantRecordSchema = z.strictObject({
  plant: PlantSchema,
  ...PlantSiteSchema.shape,
});
export type PlantRecord = z.infer<typeof PlantRecordSchema>;

/**
 * How the four mutations that don't spawn from a set of neighbours come about:
 * `emptyRing` (Lonelily) spawns with nothing around it, `everyPositiveEffect` (Godseed)
 * where every positive crop effect reaches, `turtlelliniExplosion` (Shellfruit) from
 * exploding a Turtlellini with a Blastberry, and `jerryseedQuest` (Jerryflower) from
 * growing the Jerryseed.
 */
export const SPECIAL_RULES = [
  'emptyRing',
  'everyPositiveEffect',
  'turtlelliniExplosion',
  'jerryseedQuest',
] as const;
export const SpecialRuleSchema = z.enum(SPECIAL_RULES);
export type SpecialRule = z.infer<typeof SpecialRuleSchema>;

/** At least `count` slots around a mutation's footprint must hold the plant. */
export const RequirementSchema = z.strictObject({
  plant: PlantSchema,
  count: z.int().min(1),
});
export type Requirement = z.infer<typeof RequirementSchema>;

/**
 * A mutation: its catalog id, where it can stand, and what it spawns from. It spawns either
 * from its requirements, at least one, or by its special rule, never both.
 */
export const MutationRecordSchema = z.union([
  z.strictObject({
    id: IdSchema,
    ...PlantSiteSchema.shape,
    requirements: z.array(RequirementSchema).min(1).readonly(),
  }),
  z.strictObject({
    id: IdSchema,
    ...PlantSiteSchema.shape,
    special: SpecialRuleSchema,
  }),
]);
export type MutationRecord = z.infer<typeof MutationRecordSchema>;

/** What `greenhouse.json` holds. */
export const GreenhouseDataSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** One record per mutation, in the source's order. */
  mutations: ImmutableArray(MutationRecordSchema),
  /** One record per plant that is not a mutation, in the source's order. */
  plants: ImmutableArray(PlantRecordSchema),
});
export type GreenhouseData = z.infer<typeof GreenhouseDataSchema>;

/** A slot's place along one side of the grid. */
const CoordinateSchema = z
  .int()
  .min(0)
  .max(GRID - 1);

/**
 * Where a plant stands: the footprint's corner nearest the grid's origin, in plot
 * coordinates from 0 to 9, as the Hypixel API's `greenhouse_slots` uses them, and the
 * footprint's size and surface.
 */
export const FootprintSchema = z.strictObject({
  x: CoordinateSchema,
  z: CoordinateSchema,
  ...PlantSiteSchema.shape,
});
export type Footprint = DeepReadonly<z.infer<typeof FootprintSchema>>;

/**
 * A plant placed in a layout, and whether it is a mutation, whose own layout a caller can
 * ask for, rather than a base crop or Fire.
 */
export const PlacedPlantSchema = z.strictObject({
  plant: PlantSchema,
  ...FootprintSchema.shape,
  mutation: z.boolean(),
});
export type PlacedPlant = DeepReadonly<z.infer<typeof PlacedPlantSchema>>;

/**
 * How to spawn a mutation. A `layout` places the target and the plants around it so that
 * its ring holds at least each required count. A `special` mutation answers its rule.
 */
export const GreenhouseLayoutSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('layout'),
    id: IdSchema,
    target: FootprintSchema,
    plants: ImmutableArray(PlacedPlantSchema),
  }),
  z.strictObject({
    kind: z.literal('special'),
    id: IdSchema,
    rule: SpecialRuleSchema,
  }),
]);
export type GreenhouseLayout = DeepReadonly<
  z.infer<typeof GreenhouseLayoutSchema>
>;
