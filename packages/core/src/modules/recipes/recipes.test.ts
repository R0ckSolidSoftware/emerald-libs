import { expect, it } from 'vitest'
import { createRecipes } from './recipes.ts'
import type { CraftRecipe, ForgeRecipe, TradeRecipe } from './schema.ts'

const shared = { output: 'DIAMOND', outputCount: 1, completeness: { status: 'complete' } } as const
// Forge before craft, so sorting by kind or id would reorder them.
const forge: ForgeRecipe = { ...shared, kind: 'forge', id: 'DIAMOND:forge:0', costs: [], durationSeconds: 60 }
const craft: CraftRecipe = {
  ...shared,
  kind: 'craft',
  id: 'DIAMOND:craft:0',
  // One item in two slots is still one use.
  costs: (['A1', 'A2'] as const).map((slot) => ({ kind: 'item', id: 'COAL', count: 1, slot })),
}
const trade: TradeRecipe = {
  ...shared,
  kind: 'trade',
  id: 'EMERALD:trade:0',
  output: 'EMERALD',
  costs: [{ kind: 'item', id: 'COAL', count: 1 }],
}
const { all, recipesFor, recipesUsing } = createRecipes({ recipes: [forge, trade, craft] })

it("lists every recipe in the data's order", () => {
  expect(all()).toEqual([forge, trade, craft])
})

it("finds the recipes that make an item, and those that use one, each once and in the data's order", () => {
  expect(recipesFor('DIAMOND')).toEqual([forge, craft])
  expect(recipesUsing('COAL')).toEqual([trade, craft])
})

it('answers an unknown id with no recipes', () => {
  expect(recipesFor('MISSING')).toEqual([])
  expect(recipesUsing('MISSING')).toEqual([])
})
