import { expect, it } from 'vitest'
import { loadItemCatalog } from '../../loader.ts'

// Whether a shown name is shared depends on which names the real data repeats, so it is
// checked against the committed data. When a refresh fails here, find out whether the
// data renamed one of these items before changing the assertion.
it('says whether another item shares an item’s shown name', () => {
  const { items } = loadItemCatalog()

  // The Starred Adaptive Belt and the other Bat pets and the Bat mob share these names.
  expect(items.sharesName('ADAPTIVE_BELT')).toBe(true)
  expect(items.sharesName('BAT;4')).toBe(true)
  // A book is shown by its enchantment and level, not as "Enchanted Book".
  expect(items.sharesName('HYPERION')).toBe(false)
  expect(items.sharesName('SHARPNESS;7')).toBe(false)
})
