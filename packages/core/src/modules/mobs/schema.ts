// The mobs: each one's variants, and what each variant drops.
import { z } from 'zod'
import { SCHEMA_VERSION } from '../../shared/schema-version.ts'
import { CountSchema, IdSchema, ImmutableArray, IslandIdSchema } from '../../shared/schema.ts'

/** Which mob variant it is. A mob is not an item, so its names live here. */
const mobProperties = {
  /** The mob's drop table: see `mobId` in `drops.ts`. */
  id: IdSchema,
  /** The item the mob is, which may have no item record. */
  itemId: IdSchema,
  displayName: z.string(),
  level: z.int().min(0).exactOptional(),
  /**
   * The shown name of an island NEU shows the mob on, from its drops entry's `panorama`. For
   * a mob found in many places, such as a sea creature, it is one of them; `docs/ITEMS.md`
   * explains why.
   */
  island: z.string().min(1).exactOptional(),
  /** The id of that island, present exactly when `island` is. */
  islandId: IslandIdSchema.exactOptional(),
}

/** What a drop says, apart from its item and its mob. */
const dropProperties = {
  /** Zero when a kill can drop none, as NEU's "Drop Count: x0-2" says. */
  minCount: z.int().min(0),
  maxCount: CountSchema,
  /**
   * `parsed` is a percentage, `raw` keeps the source text of a chance the importer could
   * not parse, and `unknown` is a drop the source gives no chance for.
   */
  chance: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('parsed'),
      percent: z.number().gt(0),
    }),
    z.strictObject({ kind: z.literal('raw'), text: z.string().min(1) }),
    z.strictObject({ kind: z.literal('unknown') }),
  ]),
  /** Condition attached to the chance, such as a required slayer level. */
  qualifier: z.string().exactOptional(),
  /** Plain lines attached to this drop. */
  notes: ImmutableArray(z.string()),
}

/**
 * A health of a mob, by the community wiki: `min` and `max` are equal unless it states a
 * range, or the mob is met at several levels on one floor.
 */
export const MobHealthSchema = z.strictObject({
  min: z.int().min(0),
  max: z.int().min(0),
  /** Present when it counts the hits the mob takes, however hard they are. */
  hits: z.literal(true).exactOptional(),
  /** The floor of the Catacombs a dungeon mob has it on, zero for the Entrance. */
  floor: z.int().min(0).max(7).exactOptional(),
  /** Present when that floor is one of Master Mode. */
  masterMode: z.literal(true).exactOptional(),
})
export type MobHealth = z.infer<typeof MobHealthSchema>

/** One mob variant, a mob's drop table, which `mobs.json` stores once for all of its drops. */
export const MobVariantRecordSchema = z.strictObject({
  ...mobProperties,
  /**
   * One entry, or one per floor for a dungeon mob, each mode's floors in order. Absent
   * when the wiki's could not be told; `meta.skipped` then says why.
   */
  health: ImmutableArray(MobHealthSchema).exactOptional(),
  /** Plain lines attached to the mob, applying to all of its drops. */
  requirements: ImmutableArray(z.string()),
})
export type MobVariantRecord = z.infer<typeof MobVariantRecordSchema>

/** A drop as `mobs.json` stores it, naming its mob variant by id. */
export const StoredDropSourceSchema = z.strictObject({
  item: IdSchema,
  /** The `id` of its {@link MobVariantRecordSchema} record. */
  mob: IdSchema,
  ...dropProperties,
})
export type StoredDropSource = z.infer<typeof StoredDropSourceSchema>

/**
 * One mob dropping one item, as the lookups answer it: a stored drop joined with its mob
 * variant's record.
 */
export const DropSourceSchema = z.strictObject({
  item: IdSchema,
  mob: z.strictObject(mobProperties),
  ...dropProperties,
  /** Plain lines attached to the mob, applying to all of its drops. */
  mobRequirements: ImmutableArray(z.string()),
})
export type DropSource = z.infer<typeof DropSourceSchema>

/** What `mobs.json` holds. */
export const MobsDataSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** One record per mob variant, by the name of its mob's file, then by tier. */
  variants: ImmutableArray(MobVariantRecordSchema),
  /** One record per drop, in its variants' order. */
  drops: ImmutableArray(StoredDropSourceSchema),
})
export type MobsData = z.infer<typeof MobsDataSchema>
