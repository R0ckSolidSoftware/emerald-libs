// The records a snapshot holds. An incompatible change here needs a `SCHEMA_VERSION` bump
// in `shared/schema-version.ts`.
import { z } from 'zod'
import { NpcRecipeSchema } from './npcs/schema.ts'
import { KatRecipeSchema } from './pets/schema.ts'
import { RecipeSchema } from './recipes/schema.ts'
import { CountSchema, IdSchema, ImmutableArray, IslandIdSchema, RaritySchema } from './shared/schema.ts'

/** Finished local PNG, fixed-host remote head, or an explicit rarity glyph. */
export const IconSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('generated'),
    assetId: z.string().regex(/^[0-9a-f]{64}$/),
    variant: z.enum(['native', 'sized']),
  }),
  z.strictObject({
    kind: z.literal('head'),
    skin: z.string().regex(/^[0-9a-f]{1,64}$/),
  }),
  z.strictObject({ kind: z.literal('none') }),
])
export type Icon = z.infer<typeof IconSchema>

/** Display name and lore are stored as plain text without formatting codes. */
export const ItemSchema = z.strictObject({
  id: IdSchema,
  displayName: z.string(),
  rarity: RaritySchema,
  icon: IconSchema,
  lore: ImmutableArray(z.string()),
  /** Web addresses only, because a browser shows them as links. */
  wikiLinks: ImmutableArray(z.string().regex(/^https?:\/\//)),
  /**
   * The source's pet type, such as `BEE`, present only when the record is a pet by
   * both its level-placeholder name and its NBT. It is evidence, not a verdict:
   * `familyTags` still checks it against the id and rarity.
   */
  petType: IdSchema.exactOptional(),
})
export type Item = z.infer<typeof ItemSchema>

/**
 * Every recipe that makes an item, whichever module holds it: the recipes of `/recipes`, Kat's
 * upgrades and the NPCs' offers. Every kind has `costs`, so callers iterate one field; only the
 * entry shape differs.
 */
export const ItemRecipeSchema = z.discriminatedUnion('kind', [
  ...RecipeSchema.options,
  KatRecipeSchema,
  NpcRecipeSchema,
])
export type ItemRecipe = z.infer<typeof ItemRecipeSchema>

/** A mob variant's names and level. A mob is not an item, so its names live here. */
const mobProperties = {
  /** The mob's drop table: see `mobId` in `drops.ts`. */
  id: IdSchema,
  /** The item the mob is, which may have no item record. */
  itemId: IdSchema,
  displayName: z.string(),
  level: z.int().min(0).exactOptional(),
}

/** What one drop row says about its own drop, apart from the item and the mob. */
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
 * One mob dropping one item, as the catalog answers it: a stored drop row joined with its
 * mob variant's record.
 */
export const DropSourceSchema = z.strictObject({
  item: IdSchema,
  mob: z.strictObject({
    ...mobProperties,
    /**
     * The shown name of an island NEU shows the mob on, or the island's id when the
     * snapshot's `islands` has no name for it. For a mob found in many places, such as a
     * sea creature, it is one of them; `docs/ITEMS.md` explains why.
     */
    island: z.string().exactOptional(),
    /** The id of that island, present exactly when `island` is. */
    islandId: IslandIdSchema.exactOptional(),
  }),
  ...dropProperties,
  /** Plain lines attached to the mob, applying to all of its drops. */
  mobRequirements: ImmutableArray(z.string()),
})
export type DropSource = z.infer<typeof DropSourceSchema>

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

/**
 * One mob variant, a mob's drop table, which the snapshot stores once for all of its drop
 * rows.
 */
export const MobVariantSchema = z.strictObject({
  ...mobProperties,
  /**
   * An island NEU shows the mob on, from its drops entry's `panorama`: for a mob found in
   * many places, such as a sea creature, one of them.
   */
  islandId: IslandIdSchema.exactOptional(),
  /**
   * One entry, or one per floor for a dungeon mob, each mode's floors in order. Absent
   * when the wiki's could not be told; `meta.skipped` then says why.
   */
  health: ImmutableArray(MobHealthSchema).exactOptional(),
  /** Plain lines attached to the mob, applying to all of its drops. */
  requirements: ImmutableArray(z.string()),
})
export type MobVariant = z.infer<typeof MobVariantSchema>

/** A drop source as the snapshot stores it, naming its mob variant by id. */
export const StoredDropSourceSchema = z.strictObject({
  item: IdSchema,
  /** The `id` of its {@link MobVariantSchema} record. */
  mob: IdSchema,
  ...dropProperties,
})
export type StoredDropSource = z.infer<typeof StoredDropSourceSchema>

/** Each island's shown name, by its id, as NEU's `constants/islands.json` names it. */
export const IslandTableSchema = z.record(z.string(), z.string().min(1))
