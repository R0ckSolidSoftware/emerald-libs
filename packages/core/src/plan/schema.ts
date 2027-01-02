// The schemas of an item's plan, apart from the query that answers it, so a bundle that only
// runs the query leaves them out.
import { z } from 'zod'
import { FUSION_OPTIONS } from './fusion-routes.ts'
import { NpcRecipeSchema } from '../modules/npcs/schema.ts'
import type { DeepReadonly } from '../shared/deep-readonly.ts'
import { IdSchema, ImmutableArray } from '../shared/schema.ts'
import {
  AnvilWaySchema,
  BrewingWaySchema,
  CraftRecipeWaySchema,
  ForgingWaySchema,
  KatWaySchema,
  OfferWaySchema,
  ShardFusionWaySchema,
  ShardInputSchema,
  WaySchema,
} from '../ways/ways-schema.ts'

/**
 * The shards one output takes, in three tiers: those hunted by a chance method, those paid
 * for (bought, traded or crafted), and those hunted every time. A Special gives 2 per
 * fusion, so any of them can be fractional.
 */
export const ShardCostSchema = z.strictObject({
  chance: z.number().min(0),
  paid: z.number().min(0),
  guaranteed: z.number().min(0),
})
export type ShardCost = DeepReadonly<z.infer<typeof ShardCostSchema>>

/**
 * A pair that fuses into a shard: the two input shards in record order, each with the
 * amount a run takes, how many of the shard one run gives, and what one output costs.
 * `planned` is true only on the pair a Shard fusion step takes, so a material's options,
 * and those of a step that does not fuse, are all unplanned.
 */
export const FusionOptionSchema = z.strictObject({
  inputs: z.tuple([ShardInputSchema, ShardInputSchema]),
  outputCount: z.int().min(1),
  cost: ShardCostSchema,
  planned: z.boolean(),
})
export type FusionOption = DeepReadonly<z.infer<typeof FusionOptionSchema>>

/**
 * Up to three of a shard's cheapest pairs, cheapest first; absent when no pair has both
 * inputs routed. A player who already holds other shards can pick another over the
 * plan's own route.
 */
const FusionOptionsSchema = z.array(FusionOptionSchema).min(1).max(FUSION_OPTIONS).readonly().exactOptional()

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

/** An item and how many of it. */
const ItemCountSchema = z.strictObject({ id: IdSchema, count: z.int().min(1) })

/**
 * One step of a plan: the way chosen for an item, a recipe or Shard fusion way (see
 * {@link StepWaySchema}), how many of the item the plan needs, and the runs that takes,
 * each run yielding `outputCount` of it. `inputs` are its
 * item costs and `currencies` its currency costs; they, `coins` and `durationSeconds`
 * total every run, at the snapshot's base values. The requirement is the recipe's unlock
 * text. `otherWays` are the ways that give the item and the plan did not choose,
 * unexpanded. A shard's `fusionOptions` are its cheapest pairs.
 */
export const PlanStepSchema = z.strictObject({
  item: IdSchema,
  way: StepWaySchema,
  count: z.int().min(1),
  runs: z.int().min(1),
  outputCount: z.int().min(1),
  inputs: ImmutableArray(ItemCountSchema),
  currencies: ImmutableArray(ItemCountSchema),
  coins: z.number().min(0),
  durationSeconds: z.int().min(0),
  requirement: z.string().exactOptional(),
  otherWays: ImmutableArray(WaySchema),
  fusionOptions: FusionOptionsSchema,
})
export type PlanStep = DeepReadonly<z.infer<typeof PlanStepSchema>>

/**
 * What buying a collected material instead would take: the NPC offer, its runs for the
 * material's count, and their coins.
 */
export const PurchaseSchema = z.strictObject({
  offer: NpcRecipeSchema,
  runs: z.int().min(1),
  coins: z.number().min(0),
})
export type Purchase = DeepReadonly<z.infer<typeof PurchaseSchema>>

/**
 * An item no step makes: how many of it the plan needs, and every way that gives it. An
 * empty list means the data knows no way. A currency is a material only when it is the item
 * planned. A collected material (see `itemPlan`) carries `purchase` when an NPC sells
 * it for coins; the totals leave that price out. A shard's `fusionOptions` are its cheapest pairs.
 */
export const PlanMaterialSchema = z.strictObject({
  item: IdSchema,
  count: z.int().min(1),
  ways: ImmutableArray(WaySchema),
  purchase: PurchaseSchema.exactOptional(),
  fusionOptions: FusionOptionsSchema,
})
export type PlanMaterial = DeepReadonly<z.infer<typeof PlanMaterialSchema>>

/**
 * What a plan's steps need together: coins, each currency in the order the steps first
 * name it, and station time, at the snapshot's base values. They are requirements, not a
 * shopping list.
 */
export const PlanTotalsSchema = z.strictObject({
  coins: z.number().min(0),
  currencies: ImmutableArray(ItemCountSchema),
  durationSeconds: z.int().min(0),
})
export type PlanTotals = DeepReadonly<z.infer<typeof PlanTotalsSchema>>

/**
 * An item's plan: its steps, inputs first and the item last, each item once, its
 * materials, and their totals.
 */
export const ItemPlanSchema = z.strictObject({
  steps: ImmutableArray(PlanStepSchema),
  materials: ImmutableArray(PlanMaterialSchema),
  totals: PlanTotalsSchema,
})
export type ItemPlan = DeepReadonly<z.infer<typeof ItemPlanSchema>>

/** One forge step's time: the rounds its runs take across the slots, and their seconds. */
export const ForgeStepTimeSchema = z.strictObject({
  item: IdSchema,
  rounds: z.int().min(1),
  seconds: z.int().min(0),
})
export type ForgeStepTime = DeepReadonly<z.infer<typeof ForgeStepTimeSchema>>

/** A plan's forge time: each forge step's, in plan order, and their sum in `seconds`. */
export const ForgeTimeSchema = z.strictObject({
  seconds: z.int().min(0),
  steps: ImmutableArray(ForgeStepTimeSchema),
})
export type ForgeTime = DeepReadonly<z.infer<typeof ForgeTimeSchema>>
