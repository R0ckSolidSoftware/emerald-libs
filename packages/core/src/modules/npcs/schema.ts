// The NPCs: where each stands, and what it sells.
import { z } from 'zod'
import { SCHEMA_VERSION } from '../../shared/schema-version.ts'
import { CostSchema, IdSchema, ImmutableArray, IslandIdSchema, recipeProperties } from '../../shared/schema.ts'

/** A block position on an island. */
const CoordinatesSchema = z.strictObject({
  x: z.number(),
  y: z.number(),
  z: z.number(),
})
export type Coordinates = z.infer<typeof CoordinatesSchema>

/** Where an NPC stands, as `npcs.json` stores it; only an NPC NEU places has one. */
export const NpcRecordSchema = z.strictObject({
  /** The NPC's item id. */
  id: IdSchema,
  islandId: IslandIdSchema,
  /** Only when NEU gives all three. */
  coordinates: CoordinatesSchema.exactOptional(),
  /** The island's shown name, such as `Dwarven Mines`. */
  island: z.string().min(1),
})
export type NpcRecord = z.infer<typeof NpcRecordSchema>

/** An NPC's offer. */
export const NpcRecipeSchema = z.strictObject({
  kind: z.literal('npc'),
  ...recipeProperties,
  costs: ImmutableArray(CostSchema),
  seller: z.strictObject({ id: IdSchema, displayName: z.string() }),
})
export type NpcRecipe = z.infer<typeof NpcRecipeSchema>

/** What `npcs.json` holds. */
export const NpcsDataSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** One record per NPC NEU places on an island, by the name of its file. */
  places: ImmutableArray(NpcRecordSchema),
  /** One record per offer, by what it sells, then by seller and cost. */
  offers: ImmutableArray(NpcRecipeSchema),
})
export type NpcsData = z.infer<typeof NpcsDataSchema>
