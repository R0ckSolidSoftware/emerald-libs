// The wiki's pages can lose a whole chest without a row failing to read, so a refresh that
// gains or loses one fails here for a person to check.
import data from '@r0cksolid/emerald-core/data/loot.json' with { type: 'json' }
import { expect, it } from 'vitest'
import { KUUDRA_TIERS } from './chests.ts'
import { createLoot } from './loot.ts'

const { chests, contentsOf } = createLoot(data)

it('holds 76 Catacombs chests and both chests of every Kuudra tier', () => {
  const ofKind = (kind: 'dungeon' | 'kuudra') => chests().filter((chest) => chest.kind === kind)
  expect(ofKind('dungeon')).toHaveLength(76)
  expect(ofKind('kuudra')).toHaveLength(10)
})

// The page gives each slot's rows as shares of one roll, so a lost row leaves a gap.
it.each(KUUDRA_TIERS)("fills both slots of the %s tier's paid chest", (tier) => {
  const rows = contentsOf({ kind: 'kuudra', tier, chest: 'Paid' })
  for (const slot of [1, 2]) {
    const percents = rows.flatMap((row) => (row.kind === 'kuudra' && row.slot === slot ? [row.percent] : []))
    const total = percents.reduce((sum, percent) => sum + percent, 0)
    expect(Math.round(total)).toBe(100)
  }
})
