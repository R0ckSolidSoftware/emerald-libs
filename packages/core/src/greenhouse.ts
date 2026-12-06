// The Greenhouse: the Garden's grid of slots where crops spread mutations. A plant is
// anything that occupies a slot. A mutation is a plant that spawns in an empty slot from
// the plants around it, and a base crop is a plant the player places.
import { Type } from 'typebox';
import type { Static } from 'typebox';
import { IdSchema } from './model.ts';

/** The blocks a plant stands on. Every slot of a plant's footprint needs its surface. */
export const SURFACES = [
  'farmland',
  'sand',
  'soul_sand',
  'mycelium',
  'end_stone',
  'netherrack',
] as const;
export const SurfaceSchema = Type.Enum(SURFACES);
export type Surface = Static<typeof SurfaceSchema>;

/** A plant: an item by catalog id, or Fire, a block with no item. */
export const PlantSchema = Type.Union([
  Type.Object(
    { kind: Type.Literal('item'), id: IdSchema },
    { additionalProperties: false },
  ),
  Type.Object({ kind: Type.Literal('fire') }, { additionalProperties: false }),
]);
export type Plant = Static<typeof PlantSchema>;

/** Where a plant can stand: the side of its square footprint, in slots, and its surface. */
export const PlantSiteSchema = Type.Object(
  {
    size: Type.Union([Type.Literal(1), Type.Literal(2), Type.Literal(3)]),
    surface: SurfaceSchema,
  },
  { additionalProperties: false },
);
export type PlantSite = Static<typeof PlantSiteSchema>;

/** A plant that is not a mutation (a base crop, or Fire), and where it can stand. */
export const PlantRecordSchema = Type.Object(
  { plant: PlantSchema, ...PlantSiteSchema.properties },
  { additionalProperties: false },
);
export type PlantRecord = Static<typeof PlantRecordSchema>;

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
export const SpecialRuleSchema = Type.Enum(SPECIAL_RULES);
export type SpecialRule = Static<typeof SpecialRuleSchema>;

/** At least `count` slots around a mutation's footprint must hold the plant. */
export const RequirementSchema = Type.Object(
  { plant: PlantSchema, count: Type.Integer({ minimum: 1 }) },
  { additionalProperties: false },
);
export type Requirement = Static<typeof RequirementSchema>;

/**
 * A mutation: its catalog id, where it can stand, and what it spawns from. It spawns either
 * from its requirements, at least one, or by its special rule, never both.
 */
export const MutationRecordSchema = Type.Union([
  Type.Object(
    {
      id: IdSchema,
      ...PlantSiteSchema.properties,
      requirements: Type.Immutable(
        Type.Array(RequirementSchema, { minItems: 1 }),
      ),
    },
    { additionalProperties: false },
  ),
  Type.Object(
    { id: IdSchema, ...PlantSiteSchema.properties, special: SpecialRuleSchema },
    { additionalProperties: false },
  ),
]);
export type MutationRecord = Static<typeof MutationRecordSchema>;
