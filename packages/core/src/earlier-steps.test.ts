import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { testCatalog, testItem } from '../testing/catalog.ts'
import { forgedInputsOf, katChainOf } from './earlier-steps.ts'
import { loadItemCatalog } from './loader.ts'
import type { CraftRecipe, ForgeRecipe, KatRecipe } from './model.ts'
import type { NpcRecipe } from './npcs/schema.ts'

const fixture = fileURLToPath(new URL('../testing/snapshot/', import.meta.url))
const catalog = await loadItemCatalog(fixture, null)

describe('forgedInputsOf', () => {
  // The fixture has no forge with a forged input, so Diamonite's forge is given one: three
  // Refined Diamond, which has a forge recipe as well as a craft.
  const forge = (id: string, inputs: ReadonlyArray<string>): ForgeRecipe => ({
    kind: 'forge',
    id,
    output: 'DIAMONITE',
    outputCount: 1,
    completeness: { status: 'complete' },
    costs: inputs.map((input) => ({ kind: 'item', id: input, count: 3 })),
    durationSeconds: 3600,
  })

  it("answers each forged input's forge recipes once, in first-seen order", () => {
    const craft: CraftRecipe = {
      kind: 'craft',
      id: 'DIAMONITE:craft:0',
      output: 'DIAMONITE',
      outputCount: 1,
      completeness: { status: 'complete' },
      // A craft's inputs are not a forge's, so this forged item adds nothing.
      costs: [{ kind: 'item', id: 'DIAMONITE', count: 1, slot: 'A1' }],
    }
    const recipes = [
      craft,
      forge('TEST:forge:0', ['REFINED_DIAMOND', 'EMERALD']),
      forge('TEST:forge:1', ['DIAMONITE', 'REFINED_DIAMOND']),
    ]

    // Only the inputs' forge recipes, not Refined Diamond's craft, and nothing for the
    // unforged Emerald; Refined Diamond, named by both forges, once.
    expect(forgedInputsOf(catalog, recipes).map((recipe) => recipe.id)).toEqual([
      'REFINED_DIAMOND:forge:0',
      'DIAMONITE:forge:0',
    ])
  })

  it('answers nothing for an item without a forge', () => {
    expect(forgedInputsOf(catalog, catalog.recipesFor('EMERALD'))).toEqual([])
  })
})

describe('katChainOf', () => {
  const firstKat = (id: string) => catalog.recipesFor(id).find((recipe) => recipe.kind === 'kat')

  it("walks a pet's Kat chain lowest first, with the offers for its lowest pet", () => {
    const chain = katChainOf(catalog, firstKat('TIGER;4'))
    expect(chain.steps.map((step) => [step.recipe.id, step.petInput])).toEqual([
      ['TIGER;1:kat:0', 'TIGER;0'],
      ['TIGER;2:kat:0', 'TIGER;1'],
      ['TIGER;3:kat:0', 'TIGER;2'],
      ['TIGER;4:kat:0', 'TIGER;3'],
    ])
    expect(chain.offers.map((offer) => offer.id)).toEqual(['TIGER;0:npc:0'])
  })

  it('answers an empty chain without a Kat recipe', () => {
    expect(katChainOf(catalog, firstKat('REFINED_DIAMOND'))).toEqual({
      steps: [],
      offers: [],
    })
  })

  it('ends the chain above a lower recipe without a pet input', () => {
    const kat = (output: string, costs: KatRecipe['costs']): KatRecipe => ({
      kind: 'kat',
      id: `${output}:kat:0`,
      output,
      outputCount: 1,
      completeness: { status: 'complete' },
      costs,
      durationSeconds: 60,
    })
    const offer: NpcRecipe = {
      kind: 'npc',
      id: 'BEE;1:npc:0',
      output: 'BEE;1',
      outputCount: 1,
      completeness: { status: 'complete' },
      costs: [{ kind: 'coins', amount: 500 }],
      seller: { id: 'GEORGE_NPC', displayName: 'George' },
    }
    const top = kat('BEE;2', [{ kind: 'item', id: 'BEE;1', count: 1 }])
    const bees = testCatalog({
      items: (['COMMON', 'UNCOMMON', 'RARE'] as const).map((rarity, tier) => ({
        ...testItem(`BEE;${tier}`, 'Bee', rarity),
        petType: 'BEE',
      })),
      // Bee;1's upgrade names no lower Bee, so the walk cannot go below Bee;1.
      recipes: [top, kat('BEE;1', [{ kind: 'coins', amount: 100 }]), offer],
    })

    expect(katChainOf(bees, top)).toEqual({
      steps: [{ recipe: top, petInput: 'BEE;1' }],
      offers: [offer],
    })
  })
})
