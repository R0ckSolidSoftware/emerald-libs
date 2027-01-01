// The Catacombs curve comes from a hand-kept NEU file, so the committed data is checked
// against the totals SkyCrypt's backend levels Catacombs and the classes with, its
// `DUNGEONEERING_XP` at https://github.com/SkyCryptWebsite/SkyCrypt-Backend/blob/be5fef387ce73e706a102931482320613d087ada/src/constants/leveling.go#L35.
// When a refresh fails here, find out whether the game changed its curve before changing these.
import data from '@r0cksolid/emerald-core/data/levels.json' with { type: 'json' }
import { expect, it } from 'vitest'
import { levelForXp, xpForLevel } from './curve.ts'

it('caps Catacombs at 50, then takes 200,000,000 XP a level', () => {
  const { catacombs } = data

  expect(xpForLevel(catacombs, 50)).toBe(569_809_640)
  expect(levelForXp(catacombs, 569_809_639)).toEqual({
    level: 49,
    xpIntoLevel: 116_249_999,
    xpForNextLevel: 116_250_000,
  })
  expect(xpForLevel(catacombs, 51)).toBe(769_809_640)
})
