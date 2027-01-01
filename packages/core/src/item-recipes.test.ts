import { describe, expect, it } from 'vitest'
import { testCatalog, testMinion, testPet } from '../testing/catalog.ts'
import { earlierTierInputOf, itemRecipes, itemUses } from './item-recipes.ts'
import type { ItemRecipe } from './item-recipes-schema.ts'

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
  items: ['BEE;0', 'BEE;1', 'BEE;2', 'WOLF;0', 'WOLF;1'].map((id) => testPet(id, id)),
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

describe('earlierTierInputOf', () => {
  const families = new Map(
    [
      testMinion('ACACIA_GENERATOR_1', 'Acacia Minion'),
      testMinion('ACACIA_GENERATOR_2', 'Acacia Minion'),
      testMinion('ACACIA_GENERATOR_3', 'Acacia Minion'),
      testPet('BEE;0', 'Bee'),
      testPet('BEE;1', 'Bee'),
    ].map(({ id, family }) => [id, family]),
  )
  const earlierTierOf = (output: string, ...inputs: Array<string>) =>
    earlierTierInputOf({ output, costs: inputs.map((id) => ({ kind: 'item', id, count: 1 })) }, (id) =>
      families.get(id),
    )

  it("finds an input in the output's family at a lower order, of any family kind", () => {
    expect(earlierTierOf('ACACIA_GENERATOR_2', 'OAK_LOG', 'ACACIA_GENERATOR_1')).toBe('ACACIA_GENERATOR_1')
    expect(earlierTierOf('BEE;1', 'BEE;0')).toBe('BEE;0')
  })

  it('finds none for an input at an equal or higher order, or outside the family', () => {
    expect(earlierTierOf('ACACIA_GENERATOR_2', 'ACACIA_GENERATOR_2', 'ACACIA_GENERATOR_3')).toBeUndefined()
    expect(earlierTierOf('ACACIA_GENERATOR_2', 'BEE;0')).toBeUndefined()
  })
})
