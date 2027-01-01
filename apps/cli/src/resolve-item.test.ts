import { loadItemCatalog } from '@r0cksolid/emerald-core/loader'
import { expect, it } from 'vitest'
import { resolveItem } from './resolve-item.ts'

it('fails on a name several items have, though the search targets one of them', () => {
  const catalog = loadItemCatalog()
  const hyperion = catalog.items.get('HYPERION')
  if (!hyperion) {
    throw new Error('the committed catalog lacks HYPERION')
  }
  // The search targets Sharpness VII; an item outside its family now shares its name.
  const shared = {
    items: {
      ...catalog.items,
      search: (...args: Parameters<typeof catalog.items.search>) => {
        const page = catalog.items.search(...args)
        const twin = { ...hyperion, displayName: 'Sharpness VII' }
        return { ...page, rows: [{ kind: 'item' as const, item: twin }, ...page.rows] }
      },
    },
  }

  expect(resolveItem(catalog, 'sharpness vii').id).toBe('SHARPNESS;7')
  expect(() => resolveItem(shared, 'sharpness vii')).toThrow('"sharpness vii" names 2 items:')
})
