// NEU gives an NPC's island in its item file, so a change of that file's shape would lose
// places without a record failing to read, and shows here.
import data from '@r0cksolid/emerald-core/data/npcs.json' with { type: 'json' }
import { expect, it } from 'vitest'
import { createNpcs } from './npcs.ts'

const { all, get } = createNpcs(data)

it('places most NPCs, each on an island by its shown name', () => {
  expect(all().filter(({ place }) => place).length).toBeGreaterThan(400)
  expect(get('SANGER_NPC')?.place).toEqual({ island: 'Torrhus Canyon' })
})
