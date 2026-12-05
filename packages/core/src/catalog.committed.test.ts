// Whether a shown name is shared depends on which names the real data repeats, so it is
// checked against the committed snapshot. When a refresh fails here, find out whether the
// data renamed one of these items before changing the assertion.
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { loadItemCatalog } from './loader.ts';

const committed = fileURLToPath(new URL('../data/', import.meta.url));

it('says whether another item shares an item’s shown name', async () => {
  const catalog = await loadItemCatalog(committed, null);

  // The Starred Adaptive Belt and the other Bat pets and the Bat mob share these names.
  expect(catalog.sharesName('ADAPTIVE_BELT')).toBe(true);
  expect(catalog.sharesName('BAT;4')).toBe(true);
  // A book is shown by its enchantment and level, not as "Enchanted Book".
  expect(catalog.sharesName('HYPERION')).toBe(false);
  expect(catalog.sharesName('SHARPNESS;7')).toBe(false);
});
