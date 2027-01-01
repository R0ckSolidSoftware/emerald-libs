import { describe, expect, it } from 'vitest'
import { levelForXp, xpForLevel } from './curve.ts'
import { createLevels } from './levels.ts'

/** Catacombs' first three levels, capped at 3, then 1,000 XP a level. */
const curve = { levels: [50, 125, 235], overflowXp: 1000 }

describe('xpForLevel', () => {
  it.each([
    [0, 0],
    [1, 50],
    [3, 235],
    [5, 2235],
  ])('needs at level %i a total of %i XP', (level, xp) => {
    expect(xpForLevel(curve, level)).toBe(xp)
  })

  it.each([-1, 1.5])('rejects level %s', (level) => {
    expect(() => xpForLevel(curve, level)).toThrow(RangeError)
  })
})

describe('levelForXp', () => {
  it.each([
    [0, { level: 0, xpIntoLevel: 0, xpForNextLevel: 50 }],
    [100, { level: 1, xpIntoLevel: 50, xpForNextLevel: 75 }],
    [125, { level: 2, xpIntoLevel: 0, xpForNextLevel: 110 }],
    [235, { level: 3, xpIntoLevel: 0, xpForNextLevel: 1000 }],
    [2500, { level: 5, xpIntoLevel: 265, xpForNextLevel: 1000 }],
  ])('places %i XP', (xp, progress) => {
    expect(levelForXp(curve, xp)).toEqual(progress)
  })

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('rejects %s XP', (xp) => {
    expect(() => levelForXp(curve, xp)).toThrow(RangeError)
  })
})

describe('catacombsGoal', () => {
  const { catacombsGoal } = createLevels({ slayers: [], catacombs: curve, floorXp: [], skillActions: [] })

  it('answers what some XP still needs for a level, past the cap too', () => {
    expect(catacombsGoal({ xp: 100, level: 4 })).toEqual({
      xp: 100,
      level: 4,
      xpNeeded: 1135,
      start: { level: 1, xpIntoLevel: 50, xpForNextLevel: 75 },
    })
  })

  it('aims at the next level when given none', () => {
    expect(catacombsGoal({ xp: 100 })).toMatchObject({
      level: 2,
      xpNeeded: 25,
    })
  })

  it('needs nothing for a level already reached', () => {
    expect(catacombsGoal({ xp: 235, level: 2 }).xpNeeded).toBe(0)
  })

  it('rejects a level whose total XP is past exact counting', () => {
    expect(() => catacombsGoal({ xp: 0, level: Number.MAX_SAFE_INTEGER })).toThrow(RangeError)
  })
})
