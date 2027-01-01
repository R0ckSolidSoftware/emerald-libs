import { expect, it } from 'vitest'
import { createMobs } from './mobs.ts'
import type { MobVariantRecord, StoredDropSource } from './schema.ts'

const variant = (itemId: string, tier: number, more: Partial<MobVariantRecord> = {}): MobVariantRecord => ({
  id: `${itemId}__${tier}`,
  itemId,
  displayName: itemId,
  requirements: [],
  ...more,
})
const drop = (item: string, mob: string): StoredDropSource => ({
  item,
  mob,
  minCount: 1,
  maxCount: 1,
  chance: { kind: 'parsed', percent: 5 },
  notes: [],
})

const health = [{ min: 2000, max: 2000 }]
const isle = { island: 'The End', islandId: 'combat_3' }
// Zealot before Goblin, so sorting by name or id would reorder them.
const eye = drop('SUMMONING_EYE', 'ZEALOT__0')
const pearl = drop('ENDER_PEARL', 'ZEALOT__0')
const goblinPearl = drop('ENDER_PEARL', 'GOBLIN__0')
const { all, get, dropSourcesFor } = createMobs({
  variants: [
    variant('ZEALOT', 0, { level: 55, ...isle, health, requirements: ['Combat Level 12'] }),
    variant('ZEALOT', 1),
    variant('GOBLIN', 0),
  ],
  drops: [eye, pearl, goblinPearl],
})

it("lists each mob once, in the data's order, as get answers it", () => {
  expect(all().map(({ id }) => id)).toEqual(['ZEALOT', 'GOBLIN'])
  for (const mob of all()) {
    expect(get(mob.id)).toBe(mob)
  }
})

it("answers a mob's variants, each with its drops, which it can lack", () => {
  expect(get('ZEALOT')).toStrictEqual({
    id: 'ZEALOT',
    variants: [
      {
        id: 'ZEALOT__0',
        displayName: 'ZEALOT',
        level: 55,
        island: 'The End',
        health,
        requirements: ['Combat Level 12'],
        drops: [eye, pearl],
      },
      { id: 'ZEALOT__1', displayName: 'ZEALOT', requirements: [], drops: [] },
    ],
  })
})

it("answers no mob for an item that is none, or for a variant's id", () => {
  expect(get('ENDER_PEARL')).toBeUndefined()
  expect(get('ZEALOT__0')).toBeUndefined()
})

it("lists an item's drop sources in the data's order, each with its variant's facts but the health", () => {
  const shared = { item: 'ENDER_PEARL', minCount: 1, maxCount: 1, chance: pearl.chance, notes: [] }
  expect(dropSourcesFor('ENDER_PEARL')).toStrictEqual([
    {
      ...shared,
      mob: { id: 'ZEALOT__0', itemId: 'ZEALOT', displayName: 'ZEALOT', level: 55, ...isle },
      mobRequirements: ['Combat Level 12'],
    },
    { ...shared, mob: { id: 'GOBLIN__0', itemId: 'GOBLIN', displayName: 'GOBLIN' }, mobRequirements: [] },
  ])
  expect(dropSourcesFor('GOBLIN')).toEqual([])
})
