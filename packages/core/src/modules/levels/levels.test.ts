import { expect, it } from 'vitest'
import { createLevels } from './levels.ts'

it('answers the skill XP an item gives by action, and nothing for an item that gives none', () => {
  const fished = { item: 'CLAY', skill: 'FISHING', action: 'FISH_ITEM', xp: 0.4 } as const
  const stored = { item: 'CLAY', skill: 'FISHING', action: 'MINION_STORAGE', xp: 0.4 } as const
  const cactus = { item: 'CACTUS', skill: 'FARMING', action: 'BREAK_BLOCK', xp: 2 } as const
  const { skillXpFromItem } = createLevels({
    slayers: [],
    catacombs: { levels: [50], overflowXp: 75 },
    floorXp: [],
    skillActions: [fished, cactus, stored],
  })
  expect(skillXpFromItem('CLAY')).toEqual([fished, stored])
  expect(skillXpFromItem('DIAMOND')).toEqual([])
})
