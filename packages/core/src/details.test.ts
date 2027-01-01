import { expect, it } from 'vitest'
import { testCatalog, testItem, testPet } from '../testing/catalog.ts'
import { itemDetails } from './details.ts'

const lore = ['Mining Mount', '', 'Defense: +{DEFENSE}', '', 'RARE PET']
const levels = { min: 1, max: 100, values: { DEFENSE: { atMin: 2, atMax: 200 } } }
const catalog = testCatalog({
  items: [
    { ...testPet('ARMADILLO;2', 'Armadillo'), lore },
    { ...testItem('REAPER_SWORD', 'Reaper Falchion'), lore: ['Damage: +120', '', 'EPIC SWORD'] },
  ],
  pets: [{ id: 'ARMADILLO;2', lore, levels }],
  stats: { Defense: { colour: 'a' } },
})

it("reads lore with the catalog's stat table, and adds a pet's values", () => {
  expect(itemDetails(catalog, 'ARMADILLO;2')).toEqual({
    type: 'Pet',
    stats: [{ label: 'Defense', value: '+{DEFENSE}', colour: 'a' }],
    tags: [],
    blocks: [],
    pet: levels,
  })
  expect(itemDetails(catalog, 'REAPER_SWORD')).not.toHaveProperty('pet')
})

it('answers nothing for an unknown id', () => {
  expect(itemDetails(catalog, 'NOWHERE')).toBeUndefined()
})
