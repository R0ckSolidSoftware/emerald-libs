import type { Way } from '@r0cksolid/emerald-core'
import type { DungeonChestLoot, KuudraChestLoot } from '@r0cksolid/emerald-core/loot'
import { expect, it } from 'vitest'
import { plural, waySections } from './format-ways.ts'

it.each([
  [1, '1 coin'],
  [0, '0 coins'],
  [1.0001, '1.0001 coins'],
  [4.5, '4.5 coins'],
  [1.00000000001, '1.00000000001 coins'],
  [0.00000000001, '0.00000000001 coins'],
  // The noise of adding fractions up: 1.0000000000000002 and 0.30000000000000004.
  [1 + Number.EPSILON, '1 coin'],
  [0.1 + 0.2, '0.3 coins'],
  [Number.MAX_SAFE_INTEGER, '9,007,199,254,740,991 coins'],
])('writes %d with the noun its text calls for', (amount, text) => {
  expect(plural(amount, 'coin')).toBe(text)
})

it('prints ways that read alike once, however their parts are styled', () => {
  const drop = (notes: Array<string>): Way => ({
    branch: 'obtain',
    group: 'activities',
    method: 'mobDrops',
    evidence: 'drop',
    tags: [],
    record: {
      item: 'DIAMOND',
      mob: { id: 'A__0', itemId: 'A', displayName: 'A' },
      mobRequirements: [],
      minCount: 1,
      maxCount: 1,
      chance: { kind: 'parsed', percent: 5 },
      notes,
    },
  })
  const name = (id: string) => id
  // One note that reads as the other drop's two.
  const [section] = waySections(
    [drop(['By day · Rare']), drop(['By day', 'Rare'])],
    { dim: (text) => `<${text}>`, tag: name },
    { nameOf: name, named: name, seller: ({ id }) => id },
  )
  expect(section?.lines.map(({ text }) => text)).toEqual(['A: 5%, ×1 · <By day · Rare>'])
})

it('prints the chests of one floor and mode on one line, placed by the best of them', () => {
  const chest = (row: Partial<DungeonChestLoot>): Way => ({
    branch: 'obtain',
    group: 'activities',
    method: 'dungeons',
    evidence: 'chest',
    tags: [],
    record: {
      kind: 'dungeon',
      item: 'ESSENCE',
      minCount: 1,
      maxCount: 1,
      costs: [],
      weight: 1,
      percent: 5,
      floor: 7,
      masterMode: false,
      chest: 'Wood',
      addedCoins: 0,
      quality: 1,
      ...row,
    },
  })
  const plain = (text: string) => text
  const [section] = waySections(
    [
      chest({ percent: 100, minCount: 10, maxCount: 10 }),
      chest({ masterMode: true, note: 'if not rolled, X drops instead' }),
      chest({ percent: 213.9573 }),
      chest({ chest: 'Gold', costs: [{ kind: 'coins', amount: 25_000 }] }),
    ],
    { dim: plain, tag: plain },
    { nameOf: plain, named: plain, seller: ({ id }) => id },
  )
  expect(section?.lines.map(({ text }) => text)).toEqual([
    'Floor VII: Wood 100% ×10 / about 2.1 (free), Gold 5% (25,000 coins)',
    'Master Mode Floor VII: Wood 5% (free; if not rolled, X drops instead)',
  ])
})

it("prints a Kuudra tier's chests for its key, and marks what the source doubts", () => {
  const chest = (row: Partial<KuudraChestLoot>): Way => ({
    branch: 'obtain',
    group: 'activities',
    method: 'kuudra',
    evidence: 'chest',
    tags: [],
    record: {
      kind: 'kuudra',
      item: 'TEETH',
      minCount: 1,
      maxCount: 1,
      costs: [{ kind: 'item', id: 'KEY', count: 1 }],
      percent: 5,
      tier: 'Hot',
      chest: 'Paid',
      ...row,
    },
  })
  const plain = (text: string) => text
  const [section] = waySections(
    [
      chest({ percent: 100, minCount: 3, maxCount: 4, slot: 1 }),
      chest({ slot: 2 }),
      chest({ chest: 'Free', costs: [], unconfirmed: true }),
    ],
    { dim: plain, tag: plain },
    { nameOf: plain, named: plain, seller: ({ id }) => id },
  )
  expect(section?.lines).toEqual([
    {
      text: 'Hot: Paid 100% ×3–4 / 5% (1 × KEY), Free 5% (free; not confirmed)',
      targets: [{ id: 'KEY' }],
    },
  ])
})
