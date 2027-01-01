// The pets: their lore, its values by level, and the upgrades Kat makes between them.
import { z } from 'zod'
import type { DeepReadonly } from '../shared/deep-readonly.ts'
import { SCHEMA_VERSION } from '../shared/schema-version.ts'
import { CostSchema, FamilyTagSchema, IdSchema, ImmutableArray, recipeProperties } from '../shared/schema.ts'

/** A whole pet level, from 1. */
const LevelSchema = z.int().min(1)

/**
 * A pet's values across its level range: for each placeholder in its lore, the value at
 * the lowest level and at the highest.
 *
 * @remarks
 * A key is the placeholder's name without braces: `DEFENSE` for `{DEFENSE}`, `0` for `{0}`.
 * The range is 1 to 100, or 101 to 200 for a pet whose values only start at level 101.
 * A value between the ends lies on the straight line between them: see `petValueAt`.
 */
export const PetLevelsSchema = z.strictObject({
  min: LevelSchema,
  max: LevelSchema,
  values: z.record(z.string().regex(/^[A-Za-z0-9_]+$/), z.strictObject({ atMin: z.number(), atMax: z.number() })),
})
export type PetLevels = z.infer<typeof PetLevelsSchema>

/** A pet at one rarity, as `pets.json` stores it. */
export const PetRecordSchema = z.strictObject({
  /** The pet's item id, such as `BEE;4`. */
  id: IdSchema,
  /**
   * The family of the pet's rarities, as its item's summary has it. Absent for a pet that belongs
   * to no recognized family, such as one with a single rarity.
   */
  family: FamilyTagSchema.exactOptional(),
  /** The lore of the pet's item, which keeps a placeholder such as `{DEFENSE}` as written. */
  lore: ImmutableArray(z.string()),
  /** The values of those placeholders; absent for a pet whose lore has none. */
  levels: PetLevelsSchema.exactOptional(),
})
export type PetRecord = z.infer<typeof PetRecordSchema>

/** A Kat upgrade of a pet. */
export const KatRecipeSchema = z.strictObject({
  kind: z.literal('kat'),
  ...recipeProperties,
  costs: ImmutableArray(CostSchema),
  durationSeconds: z.int().min(0),
})
export type KatRecipe = z.infer<typeof KatRecipeSchema>

/** One upgrade of a Kat chain: the recipe and the pet it upgrades, its pet input. */
export const KatChainStepSchema = z.strictObject({
  recipe: KatRecipeSchema,
  petInput: IdSchema,
})
export type KatChainStep = DeepReadonly<z.infer<typeof KatChainStepSchema>>

/** What `pets.json` holds. */
export const PetsDataSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** One record per item that is a pet, by the name of its file. */
  pets: ImmutableArray(PetRecordSchema),
  /** One record per upgrade Kat makes, by the pet it makes. */
  upgrades: ImmutableArray(KatRecipeSchema),
})
export type PetsData = z.infer<typeof PetsDataSchema>
