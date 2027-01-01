import { expect, it } from 'vitest'
import { testCatalog, testItem } from '../testing/catalog.ts'
import { itemRecipes, itemUses } from './item-recipes.ts'
import type { ItemRecipe } from './model.ts'

const shared = (kind: string, output: string, costs: ReadonlyArray<string>) => ({
  id: `${output}:${kind}:0`,
  output,
  outputCount: 1,
  completeness: { status: 'complete' as const },
  costs: costs.map((id) => ({ kind: 'item' as const, id, count: 1 })),
})
const trade = (output: string, ...costs: Array<string>): ItemRecipe => ({
  kind: 'trade',
  ...shared('trade', output, costs),
})
const kat = (output: string, ...costs: Array<string>): ItemRecipe => ({
  kind: 'kat',
  ...shared('kat', output, costs),
  durationSeconds: 60,
})
const offer = (output: string, ...costs: Array<string>): ItemRecipe => ({
  kind: 'npc',
  ...shared('npc', output, costs),
  seller: { id: 'PAT', displayName: 'Pat' },
})

const catalog = testCatalog({
  items: ['BEE;0', 'BEE;1', 'BEE;2', 'WOLF;0', 'WOLF;1'].map((id) => ({ ...testItem(id, id), petType: 'PET' })),
  recipes: [
    offer('APPLE', 'HONEY'),
    offer('BEE;2'),
    trade('BAT;1', 'HONEY'),
    trade('BEE;2'),
    trade('DIAMOND', 'HONEY'),
    { kind: 'anvil', ...shared('anvil', 'AIMING;2', ['HONEY']) },
    kat('BEE;1', 'BEE;0', 'HONEY'),
    kat('BEE;2', 'BEE;1', 'HONEY'),
    kat('WOLF;1', 'WOLF;0', 'HONEY'),
  ],
})
const ids = (recipes: ReadonlyArray<{ readonly id: string }>) => recipes.map(({ id }) => id)

it("lists an item's uses with each Kat upgrade at its output's place, before any Anvil recipe, and offers last", () => {
  expect(ids(itemUses(catalog, 'HONEY'))).toEqual([
    'BAT;1:trade:0',
    'BEE;1:kat:0',
    'BEE;2:kat:0',
    'DIAMOND:trade:0',
    'WOLF;1:kat:0',
    'AIMING;2:anvil:0',
    'APPLE:npc:0',
  ])
})

it('lists what makes a pet: its recipes, its own Kat upgrade alone, then offers', () => {
  expect(ids(itemRecipes(catalog, 'BEE;2'))).toEqual(['BEE;2:trade:0', 'BEE;2:kat:0', 'BEE;2:npc:0'])
})

it('answers an unknown id with nothing', () => {
  expect(itemUses(catalog, 'MISSING')).toEqual([])
  expect(itemRecipes(catalog, 'MISSING')).toEqual([])
})
