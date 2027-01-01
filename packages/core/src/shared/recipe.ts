// What every recipe kind shares, apart from its schemas.
import type { DeepReadonly } from './deep-readonly.ts'
import type { Completeness, Cost, RecipeIssue } from './schema.ts'

/** Crafting grid positions, row letter then column number. */
export const CRAFT_SLOTS = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'C1', 'C2', 'C3'] as const

export type CraftSlot = (typeof CRAFT_SLOTS)[number]

/**
 * States a recipe's completeness from its issues.
 *
 * @param issues - Everything about the recipe that is not represented faithfully.
 * @returns `complete` when there are none, else `incomplete` with all of them.
 */
export function completenessOf(issues: ReadonlyArray<RecipeIssue>): Completeness {
  return issues.length > 0 ? { status: 'incomplete', issues: [...issues] } : { status: 'complete' }
}

/** The ids of the items a recipe costs, each once, however many grid slots hold the item. */
export const costItems = ({ costs }: { readonly costs: DeepReadonly<Array<Cost>> }): ReadonlySet<string> =>
  new Set(costs.flatMap((cost) => (cost.kind === 'item' ? [cost.id] : [])))
