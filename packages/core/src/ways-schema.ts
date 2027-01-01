// The schemas of the ways to get an item, apart from the query that answers them, so a bundle
// that only runs the query leaves them out.
import { z } from 'zod'
import { CollectionSchema } from './collections.ts'
import { EventTagSchema } from './gates.ts'
import { HuntSchema } from './hunting.ts'
import { SkillActionSchema } from './levels/schema.ts'
import { DungeonChestLootSchema, KuudraChestLootSchema } from './loot/schema.ts'
import { MinedBlockSchema } from './mined-blocks.ts'
import { DropSourceSchema } from './mobs/schema.ts'
import { NpcRecipeSchema } from './npcs/schema.ts'
import { KatRecipeSchema } from './pets/schema.ts'
import {
  AnvilRecipeSchema,
  BrewRecipeSchema,
  CraftRecipeSchema,
  ForgeRecipeSchema,
  TradeRecipeSchema,
} from './recipes/schema.ts'
import { SafariSchema } from './safari.ts'
import type { DeepReadonly } from './shared/deep-readonly.ts'
import { IdSchema, ImmutableArray } from './shared/schema.ts'
import { ListedSourceSchema } from './sources.ts'
import { LISTED_METHODS } from './ways.ts'
import type { MakeStation, MethodOf, ObtainGroup } from './ways.ts'

/**
 * A recipe's tag when it takes an earlier tier of its output, such as a lower pet rarity,
 * minion tier or book level (see `earlierTierInputOf` in `family.ts`). A Make way and an NPC offer
 * or trade can both carry it.
 */
const UpgradeTagSchema = z.strictObject({ kind: z.literal('upgrade') })
export type UpgradeTag = z.infer<typeof UpgradeTagSchema>

/** The facts a Make way can carry: only `upgrade`. */
export const MakeTagSchema = z.discriminatedUnion('kind', [UpgradeTagSchema])
export type MakeTag = z.infer<typeof MakeTagSchema>

/** The facts an Obtain way can carry: its gates (see {@link EventTagSchema}) and `upgrade`. */
export const ObtainTagSchema = z.discriminatedUnion('kind', [EventTagSchema, UpgradeTagSchema])
export type ObtainTag = z.infer<typeof ObtainTagSchema>

/** What a way's record is (see {@link WaySchema}). */
export type WayEvidence =
  | 'recipe'
  | 'drop'
  | 'chest'
  | 'collection'
  | 'block'
  | 'skillAction'
  | 'hunt'
  | 'safari'
  | 'fusion'
  | 'listed'

/**
 * A way under Obtain, holding one record of a method its method schema takes. Nothing ties
 * the schema to `group`, so arms are built through {@link obtainWay} or {@link listedArm},
 * which do.
 */
const obtainArm = <
  Group extends ObtainGroup,
  MethodSchema extends z.ZodType,
  Kind extends WayEvidence,
  RecordSchema extends z.ZodType,
>(
  group: Group,
  method: MethodSchema,
  evidence: Kind,
  record: RecordSchema,
) =>
  z.strictObject({
    branch: z.literal('obtain'),
    group: z.literal(group),
    method,
    evidence: z.literal(evidence),
    record,
    tags: ImmutableArray(ObtainTagSchema),
  })

/** A way under Obtain, holding one record of its method, of the kind its evidence names. */
const obtainWay = <
  Group extends ObtainGroup,
  Method extends MethodOf<Group>,
  Kind extends WayEvidence,
  RecordSchema extends z.ZodType,
>(
  group: Group,
  method: Method,
  evidence: Kind,
  record: RecordSchema,
) => obtainArm(group, z.literal(method), evidence, record)

/** A listed source under Obtain, its method any of the group's `methods`. */
const listedArm = <Group extends ObtainGroup, Methods extends ReadonlyArray<MethodOf<Group>>>(
  group: Group,
  methods: Methods,
) => obtainArm(group, z.enum(methods), 'listed', ListedSourceSchema)

/** A way under Make, holding one record of its station, of the kind its evidence names. */
const makeWay = <Station extends MakeStation, Kind extends WayEvidence, RecordSchema extends z.ZodType>(
  station: Station,
  evidence: Kind,
  record: RecordSchema,
) =>
  z.strictObject({
    branch: z.literal('make'),
    method: z.literal(station),
    evidence: z.literal(evidence),
    plannable: z.boolean(),
    record,
    tags: ImmutableArray(MakeTagSchema),
  })

/** One input of a fusion: a shard's item id, and how many of it the Fusion Machine takes. */
export const ShardInputSchema = z.strictObject({
  id: IdSchema,
  amount: z.int().min(1),
})
export type ShardInput = z.infer<typeof ShardInputSchema>

/** Two shards the Fusion Machine fuses, the origin first, then its partner. */
export const ShardPairSchema = z.tuple([ShardInputSchema, ShardInputSchema]).readonly()
export type ShardPair = z.infer<typeof ShardPairSchema>

/** A skill action of breaking the item's block: the only action that is a Gathering way. */
const BlockBreakSchema = z.strictObject({
  ...SkillActionSchema.shape,
  action: z.literal('BREAK_BLOCK'),
})
export type BlockBreak = z.infer<typeof BlockBreakSchema>

const ActivityWaySchema = z.union([
  obtainWay('activities', 'slayers', 'drop', DropSourceSchema),
  obtainWay('activities', 'dungeons', 'drop', DropSourceSchema),
  // A row of a reward chest's loot table.
  obtainWay('activities', 'dungeons', 'chest', DungeonChestLootSchema),
  obtainWay('activities', 'kuudra', 'chest', KuudraChestLootSchema),
  obtainWay('activities', 'glaciteMineshafts', 'drop', DropSourceSchema),
  obtainWay('activities', 'treeGifts', 'drop', DropSourceSchema),
  // A collection item gathered by hand in its skill, any skill but Combat.
  obtainWay('activities', 'gathering', 'collection', CollectionSchema),
  // A mined block that drops an item no collection counts.
  obtainWay('activities', 'gathering', 'block', MinedBlockSchema),
  // The block an aggregate collection's member is broken from, for the skill XP it earns.
  obtainWay('activities', 'gathering', 'skillAction', BlockBreakSchema),
  obtainWay('activities', 'mobDrops', 'drop', DropSourceSchema),
  // A listed source, at any activity `LISTED_METHODS` names.
  listedArm('activities', LISTED_METHODS.obtain.activities),
  // One method of hunting a shard, and the mob it is hunted from when a drop table names one.
  obtainWay(
    'activities',
    'hunting',
    'hunt',
    z.strictObject({
      hunt: HuntSchema,
      mob: DropSourceSchema.shape.mob.exactOptional(),
    }),
  ),
  // One way to get a shard in the Critter Safari, read from its Attribute Menu line.
  obtainWay('activities', 'critterSafari', 'safari', SafariSchema),
])
const OfferWaySchema = obtainWay(
  'buy',
  'npcShopsAndTrades',
  'recipe',
  z.discriminatedUnion('kind', [NpcRecipeSchema, TradeRecipeSchema]),
)
const BuyWaySchema = z.union([OfferWaySchema, listedArm('buy', LISTED_METHODS.obtain.buy)])
const OpenWaySchema = obtainWay('openAndBreakDown', 'openingContainers', 'drop', DropSourceSchema)
const CraftRecipeWaySchema = makeWay('crafting', 'recipe', CraftRecipeSchema)
const CraftingWaySchema = z.union([
  CraftRecipeWaySchema,
  // Make's listed sources keep one arm per station, among the station's ways.
  makeWay('crafting', 'listed', ListedSourceSchema),
])
const ForgingWaySchema = makeWay('forging', 'recipe', ForgeRecipeSchema)
const KatWaySchema = makeWay('kat', 'recipe', KatRecipeSchema)
/**
 * A shard's fusion, as one fact about the item: the menu lines wording its Special
 * recipe, and the pairs whose ID fusion or Chameleon fusion makes it, kept apart. Both
 * lists put the highest-rarity origin first; the machine's three-output cap can hide
 * other pairs.
 */
const ShardFusionWaySchema = makeWay(
  'shardFusion',
  'fusion',
  z.strictObject({
    fusingLines: ImmutableArray(z.string()),
    idOrigins: ImmutableArray(ShardPairSchema),
    chameleonOrigins: ImmutableArray(ShardPairSchema),
  }),
)

const EnchantmentTableWaySchema = makeWay('enchantmentTable', 'listed', ListedSourceSchema)
const AnvilWaySchema = makeWay('anvil', 'recipe', AnvilRecipeSchema)
const BrewingWaySchema = makeWay('brewing', 'recipe', BrewRecipeSchema)

/**
 * One way to get an item: its place in the taxonomy, what its record is, the record it
 * comes from, unchanged, and its tags. `method` names the place, so a way in a list still
 * says where it belongs. `evidence` names what the record is, so narrowing on it gives the
 * record's type; one method can hold several kinds, such as a drop and a listed source
 * under Dungeons. A `recipe` way's record tells a craft, forge, Kat upgrade, Anvil
 * combination, brew, NPC offer and trade apart by its own `kind`. A record is the catalog's own,
 * shared with every caller, so the type is read-only. Only a listed source is built from the
 * lore.
 */
export const WaySchema = z.union([
  ActivityWaySchema,
  BuyWaySchema,
  OpenWaySchema,
  CraftingWaySchema,
  ForgingWaySchema,
  KatWaySchema,
  ShardFusionWaySchema,
  EnchantmentTableWaySchema,
  AnvilWaySchema,
  BrewingWaySchema,
])
export type Way = DeepReadonly<z.infer<typeof WaySchema>>

/**
 * The ways a plan step takes: a recipe way, whose record is a craft, forge, Kat upgrade,
 * Anvil combination, brew, NPC offer or trade, or a shard's Shard fusion way. The planner builds
 * no other.
 */
export const StepWaySchema = z.discriminatedUnion('method', [
  OfferWaySchema,
  CraftRecipeWaySchema,
  ForgingWaySchema,
  KatWaySchema,
  AnvilWaySchema,
  BrewingWaySchema,
  ShardFusionWaySchema,
])
export type StepWay = DeepReadonly<z.infer<typeof StepWaySchema>>
