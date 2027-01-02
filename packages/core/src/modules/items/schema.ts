// The items: their names, what kind of item each is, its collection and the blocks that drop
// it, as `items.json` holds them, and their lore, as `lore.json` does.
import { z } from 'zod'
import { LEVEL_STYLES } from '../../shared/level-style.ts'
import { SCHEMA_VERSION } from '../../shared/schema-version.ts'
import { FamilyTagSchema, IdSchema, ImmutableArray, RaritySchema } from '../../shared/schema.ts'
import { ITEM_CATEGORIES, MARKERS, MOB_KINDS, MOB_TYPES, SKILLS, STAT_COLOURS } from './constants.ts'

export const ItemCategorySchema = z.enum(ITEM_CATEGORIES)
export const MobKindSchema = z.enum(MOB_KINDS)
export const MobTypeSchema = z.enum(MOB_TYPES)
export const LevelStyleSchema = z.enum(LEVEL_STYLES)

/** What an item's record says it is, which its summary repeats. */
const kindProperties = {
  category: ItemCategorySchema,
  /** What marks the item out among its category: a mayor among NPCs, an ultimate enchantment among books. */
  badge: z.enum(['mayor', 'ultimate']).exactOptional(),
  /** What a mob's name marks it as, such as a Miniboss; the shown name drops that suffix. */
  mobKind: MobKindSchema.exactOptional(),
  /**
   * A mob's types, from its lore's `Mob Type` line: absent when the lore has no such line
   * or the line names only types outside `MOB_TYPES`, empty when it reads `None!`, and
   * otherwise the types it names.
   */
  mobTypes: ImmutableArray(MobTypeSchema).exactOptional(),
}

/** One item, as `items.json` stores it. Its lore is a {@link LoreRecordSchema} of its own. */
export const ItemRecordSchema = z.strictObject({
  id: IdSchema,
  /**
   * The name as the game writes it, without formatting codes: `Enchanted Book` for every
   * enchanted book, and `Ashfang (Miniboss)` for a mob.
   */
  displayName: z.string(),
  /**
   * The name to show instead, when it differs: a levelled book's own name, such as `Smite VII`,
   * or the name without its game glyphs or the suffix `category` and `mobKind` state. Its
   * level is written as the game writes it.
   */
  shownName: z.string().exactOptional(),
  rarity: RaritySchema,
  ...kindProperties,
  /** Present only on a member of a recognized pet, minion or enchanted book family. */
  family: FamilyTagSchema.exactOptional(),
})
export type ItemRecord = z.infer<typeof ItemRecordSchema>

/** The fields of a summary. */
const itemSummaryProperties = {
  id: IdSchema,
  /** The shown name, its level written in the catalog's level style. */
  displayName: z.string(),
  rarity: RaritySchema,
  ...kindProperties,
}
/** What search results and cross-references show for an item. */
export const ItemSummarySchema = z.strictObject(itemSummaryProperties)
export type ItemSummary = z.infer<typeof ItemSummarySchema>

/** A summary with its family, when it belongs to a recognized one. */
export const RelatedItemSchema = z.strictObject({
  ...itemSummaryProperties,
  family: FamilyTagSchema.exactOptional(),
})
export type RelatedItem = z.infer<typeof RelatedItemSchema>

/** A summary shown inside a family row. */
export const FamilyMemberSchema = z.strictObject({
  ...itemSummaryProperties,
  family: FamilyTagSchema,
})
export type FamilyMember = z.infer<typeof FamilyMemberSchema>

/**
 * One search result row: an item, or the matching members of one family.
 *
 * @remarks
 * A family row has at least two members, all with the row's `key`, in variant order:
 * rarity for pets, tier for minions, level for books. `target` is the member the query
 * named, by a variant word, its id, or a name no other member shares; a page shows that
 * family open.
 */
export const SearchRowSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('item'), item: ItemSummarySchema }),
  z.strictObject({
    kind: z.literal('family'),
    key: z.string().min(1),
    members: z.array(FamilyMemberSchema).min(2).readonly(),
    target: IdSchema.exactOptional(),
  }),
])
export type SearchRow = z.infer<typeof SearchRowSchema>

/**
 * One page of search rows. `nextOffset` is the row offset of the next page, or `null`
 * when no further page exists.
 */
export const SearchPageSchema = z.strictObject({
  rows: ImmutableArray(SearchRowSchema),
  nextOffset: z.int().min(0).nullable(),
})
export type SearchPage = z.infer<typeof SearchPageSchema>

/**
 * One collection: an item a player collects in bulk, and the skill whose collections count it.
 * Combat's items come from killing mobs; every other skill's are gathered by hand. Hypixel's
 * collections resource is the evidence that an item is collected.
 */
export const CollectionSchema = z.strictObject({
  item: IdSchema,
  skill: z.enum(SKILLS),
})
export type Collection = z.infer<typeof CollectionSchema>

/**
 * One block NEU's mining data lists: its shown name, the item breaking it drops, and the
 * breaking power it needs. Every one is mined, so it is the evidence that its item is gathered
 * in Mining when no collection counts the item.
 */
export const MinedBlockSchema = z.strictObject({
  name: z.string().min(1),
  drop: IdSchema,
  breakingPower: z.int().min(0),
})
export type MinedBlock = z.infer<typeof MinedBlockSchema>

/** What `items.json` holds. */
export const ItemsDataSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** One record per item, by the name of its file. */
  items: ImmutableArray(ItemRecordSchema),
  /** One record per collection item, by skill in `SKILLS` order, then by item id. */
  collections: ImmutableArray(CollectionSchema),
  /** One record per NEU mining block file, by the file's path. */
  minedBlocks: ImmutableArray(MinedBlockSchema),
})
export type ItemsData = z.infer<typeof ItemsDataSchema>

/** One item's lore and its wiki pages, as `lore.json` stores them. */
export const LoreRecordSchema = z.strictObject({
  /** The item's id. */
  id: IdSchema,
  /** The lore as the game writes it, without formatting codes. */
  lines: ImmutableArray(z.string()),
  /** Web addresses only, because a browser shows them as links. */
  wikiLinks: ImmutableArray(z.string().regex(/^https?:\/\//)),
  /** Present on a pet, whose lore opens with its kind, such as `Mining Mount`. */
  pet: z.literal(true).exactOptional(),
})
export type LoreRecord = z.infer<typeof LoreRecordSchema>

export const StatColourSchema = z.enum(STAT_COLOURS)

/** How the game marks one stat: its symbol and its colour. */
export const StatLookSchema = z.strictObject({
  /**
   * The symbol the lore writes before the stat's name: one code point, either one of the
   * pack font's own, in the private-use area, or an ordinary symbol such as `☯`.
   */
  glyph: z
    .string()
    .regex(/^(?:[^\uD800-\uDFFF]|[\uD800-\uDBFF][\uDC00-\uDFFF])$/)
    .exactOptional(),
  /** The colour of the stat's values in the game's stat lines. */
  colour: StatColourSchema.exactOptional(),
})
export type StatLook = z.infer<typeof StatLookSchema>

/**
 * The stat table: every stat name the lore's stat lines use, as written, mapped to how
 * the game marks it. The importer derives it from NEU's lore.
 */
export const StatTableSchema = z.record(z.string().min(1), StatLookSchema)
export type StatTable = z.infer<typeof StatTableSchema>

/** What `lore.json` holds. */
export const LoreDataSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  /** One record per item, in the items' order. */
  lore: ImmutableArray(LoreRecordSchema),
  stats: StatTableSchema,
})
export type LoreData = z.infer<typeof LoreDataSchema>

/** Plain text that keeps the game's private-use characters, so a page can draw them as glyphs. */
const GameTextSchema = z.string()

/**
 * Game text of one or more lines, each `\n` ending a sentence. A page shows each break as a new line, such as with `white-space: pre-line`.
 */
const LinesSchema = z.string()

export const MarkerSchema = z.enum(MARKERS)

/**
 * A short fact the lore states: a requirement to use the item, that it can be reforged,
 * how many gemstone slots it has, a marker line, or an enchanted book's "Applied To" or
 * "Conflicts" list, each list item as written.
 */
export const DetailTagSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('marker'), marker: MarkerSchema }),
  z.strictObject({
    kind: z.literal('applies-to'),
    targets: z.array(z.string()).readonly(),
  }),
  z.strictObject({
    kind: z.literal('conflicts'),
    with: z.array(z.string()).readonly(),
  }),
  z.strictObject({ kind: z.literal('requirement'), text: GameTextSchema }),
  z.strictObject({ kind: z.literal('reforgeable') }),
  z.strictObject({
    kind: z.literal('gem-slots'),
    count: z.int().min(0),
  }),
])
export type DetailTag = z.infer<typeof DetailTagSchema>

/**
 * One stat the lore states, as {@link LoreDetailsSchema}'s `stats` and a stat list hold
 * it.
 */
const StatRowSchema = z.strictObject({
  label: z.string(),
  value: z.string(),
  ...StatLookSchema.shape,
})

/**
 * One paragraph of lore below the stats: an ability, a list of stats, or text that no
 * other rule claimed.
 *
 * @remarks
 * Every `body` is its lore lines, breaking where a line ends a sentence (see
 * {@link LinesSchema}). An ability's `trigger` is how it is used, in sentence case
 * ("Right click"), or the heading itself for a set or piece bonus ("Full Set Bonus"). Its
 * `body` is the effect, and `costs` are its "Mana Cost", "Cooldown", "Soulflow Cost",
 * "Health Cost", "Vitality Cost" and "Coin Cost" lines, in lore order, each value as
 * written.
 *
 * A `stats` block is a run of stat lines such as `+55.08❤ Health`, one stat each, carried
 * as {@link LoreDetailsSchema}'s stats are. Its `title` is the paragraph's text before the
 * run, as lines, such as `At 250 Accessory Power:`, and empty when the run opens the
 * paragraph.
 */
export const DetailBlockSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('ability'),
    trigger: z.string(),
    name: z.string(),
    body: LinesSchema,
    costs: z.array(z.strictObject({ label: z.string(), value: GameTextSchema })).readonly(),
  }),
  z.strictObject({
    kind: z.literal('stats'),
    title: LinesSchema,
    stats: z.array(StatRowSchema).readonly(),
  }),
  z.strictObject({ kind: z.literal('text'), body: LinesSchema }),
])
export type DetailBlock = z.infer<typeof DetailBlockSchema>

/**
 * An item's lore read into structure: see `loreDetails` in `details.ts`.
 *
 * @remarks
 * `type` is empty when the lore has no closing rarity line, or that line names only the
 * rarity. A stat's `value` is kept as written, so a pet's placeholder such as
 * `+{DEFENSE}` stays one; its `glyph` and `colour` are the stat table's, when it has
 * them.
 */
export const LoreDetailsSchema = z.strictObject({
  type: z.string(),
  stats: z.array(StatRowSchema).readonly(),
  tags: z.array(DetailTagSchema).readonly(),
  blocks: z.array(DetailBlockSchema).readonly(),
})
export type LoreDetails = z.infer<typeof LoreDetailsSchema>
