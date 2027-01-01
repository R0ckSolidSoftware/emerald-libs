import { expect, it } from 'vitest'
import { createItems } from './items.ts'

it("answers the game's own name beside the shown one, and none for an id that is no item", () => {
  const { gameNameOf, get } = createItems({
    items: [
      {
        id: 'FINE_RUBY_GEM',
        displayName: '\uE010 Fine Ruby Gemstone',
        shownName: 'Fine Ruby Gemstone',
        rarity: 'RARE',
        category: 'item',
      },
    ],
    collections: [],
    minedBlocks: [],
  })

  expect(gameNameOf('FINE_RUBY_GEM')).toBe('\uE010 Fine Ruby Gemstone')
  expect(get('FINE_RUBY_GEM')?.displayName).toBe('Fine Ruby Gemstone')
  expect(gameNameOf('NOWHERE')).toBeUndefined()
})
