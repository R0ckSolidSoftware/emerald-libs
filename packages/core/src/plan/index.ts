// The `@r0cksolid/emerald-core/plan` entry: re-exports only, listing every public name.
export { FORGE_SLOTS, QUICK_FORGE_LEVELS, forgeReduction, forgeTime, type ForgeSetup } from './forge-time.ts'
export { itemPlan, priceFor } from './plan.ts'
// `ShardCostSchema` and shard routing stay internal: a cost is read from a plan's options.
export {
  ForgeStepTimeSchema,
  ForgeTimeSchema,
  FusionOptionSchema,
  ItemPlanSchema,
  PlanMaterialSchema,
  PlanStepSchema,
  PlanTotalsSchema,
  PurchaseSchema,
  StepWaySchema,
  type ForgeStepTime,
  type ForgeTime,
  type FusionOption,
  type ItemPlan,
  type PlanMaterial,
  type PlanStep,
  type PlanTotals,
  type Purchase,
  type StepWay,
} from './schema.ts'
export type { DeepReadonly } from '../shared/deep-readonly.ts'
