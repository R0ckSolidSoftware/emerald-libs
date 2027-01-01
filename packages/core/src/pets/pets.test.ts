import { describe, expect, it } from 'vitest'
import { createPets } from './pets.ts'
import type { KatRecipe, PetRecord } from './schema.ts'

const pet = (type: string, order: number, more: Partial<PetRecord> = {}): PetRecord => ({
  id: `${type};${order}`,
  family: { kind: 'pet', key: `pet:${type}`, base: type, order },
  lore: [],
  ...more,
})
const upgrade = (output: string, costs: KatRecipe['costs']): KatRecipe => ({
  kind: 'kat',
  id: `${output}:kat:0`,
  output,
  outputCount: 1,
  completeness: { status: 'complete' },
  costs,
  durationSeconds: 60,
})
const honey = { kind: 'item', id: 'HONEY', count: 8 } as const

/** A Kat chain's steps, as each recipe's id and its pet input. */
const stepsTo = (pets: ReturnType<typeof createPets>, id: string) =>
  pets.katChainTo(id).map(({ recipe, petInput }) => [recipe.id, petInput])

describe('katChainTo', () => {
  const upgrades = [
    upgrade('BEE;1', [{ kind: 'item', id: 'BEE;0', count: 1 }, honey]),
    upgrade('BEE;2', [honey, { kind: 'item', id: 'BEE;1', count: 1 }]),
  ]
  const pets = createPets({ pets: [pet('BEE', 0), pet('BEE', 1), pet('BEE', 2), pet('BEE', 3)], upgrades })

  it("walks a pet's Kat upgrades lowest first, each with its pet input, and ends with its own", () => {
    expect(stepsTo(pets, 'BEE;2')).toEqual([
      ['BEE;1:kat:0', 'BEE;0'],
      ['BEE;2:kat:0', 'BEE;1'],
    ])
  })

  it('answers an empty chain for a pet Kat makes no upgrade to, and for no pet', () => {
    expect(pets.katChainTo('BEE;0')).toEqual([])
    expect(pets.katChainTo('BEE;3')).toEqual([])
    expect(pets.katChainTo('HONEY')).toEqual([])
  })

  it('finds the pet input of a pet outside any family', () => {
    const phoenix = createPets({
      pets: ['PHOENIX;7', 'PHOENIX;8'].map((id) => ({ id, lore: [] })),
      upgrades: [upgrade('PHOENIX;8', [honey, { kind: 'item', id: 'PHOENIX;7', count: 1 }])],
    })
    expect(stepsTo(phoenix, 'PHOENIX;8')).toEqual([['PHOENIX;8:kat:0', 'PHOENIX;7']])
  })

  it('finds the upgrades that use an item', () => {
    expect(pets.katUpgradesUsing('HONEY')).toEqual(upgrades)
    expect(pets.katUpgradesUsing('BEE;1')).toEqual(upgrades.slice(1))
    expect(pets.katUpgradesUsing('BEE;2')).toEqual([])
  })
})

describe('loreAt', () => {
  const pets = createPets({
    pets: [
      // The Rare Armadillo's Defense and seconds, and a chance and a cap of other pets.
      pet('ARMADILLO', 2, {
        lore: ['Defense: +{DEFENSE}', '', 'Every {0} seconds, {1}% of {2}, {0} again and {3}'],
        levels: {
          min: 1,
          max: 100,
          values: {
            DEFENSE: { atMin: 2, atMax: 200 },
            '0': { atMin: 59.8, atMax: 40 },
            '1': { atMin: 0.0002, atMax: 0.02 },
            '2': { atMin: 10, atMax: 1000 },
          },
        },
      }),
      pet('EAGLE', 0, { lore: ['Nothing {HERE} has a value.'] }),
    ],
    upgrades: [],
  })

  it("writes the data's own values at both ends, and keeps a placeholder without one", () => {
    expect(pets.loreAt('ARMADILLO;2', 1)).toEqual([
      'Defense: +2',
      '',
      'Every 59.8 seconds, 0.0002% of 10, 59.8 again and {3}',
    ])
    expect(pets.loreAt('ARMADILLO;2', 100)).toEqual([
      'Defense: +200',
      '',
      'Every 40 seconds, 0.02% of 1,000, 40 again and {3}',
    ])
  })

  it('rounds a value between the ends to two decimals, or three significant digits of a small one', () => {
    expect(pets.loreAt('ARMADILLO;2', 57)?.at(-1)).toBe('Every 48.6 seconds, 0.0114% of 570, 48.6 again and {3}')
    expect(pets.loreAt('ARMADILLO;2', 50)?.at(-1)).toBe('Every 50 seconds, 0.01% of 500, 50 again and {3}')
  })

  it('answers lore without values as it is, and nothing for an id that is no pet', () => {
    expect(pets.loreAt('EAGLE;0', 50)).toEqual(['Nothing {HERE} has a value.'])
    expect(pets.loreAt('EAGLE;1', 50)).toBeUndefined()
  })
})
