import { expect, it } from 'vitest'
import type { StoredRecipe } from './model.ts'
import type { NpcRecipe } from './npcs/schema.ts'
import type { KatRecipe } from './pets/schema.ts'
import { joinUses } from './uses.ts'

const shared = (kind: string, output: string) => ({
  id: `${output}:${kind}:0`,
  output,
  outputCount: 1,
  completeness: { status: 'complete' as const },
  costs: [],
})
const craft = (output: string): StoredRecipe => ({ kind: 'craft', ...shared('craft', output) })
const anvil: StoredRecipe = { kind: 'anvil', ...shared('anvil', 'AIMING;2') }
const kat = (output: string): KatRecipe => ({ kind: 'kat', ...shared('kat', output), durationSeconds: 60 })
const offer: NpcRecipe = { kind: 'npc', ...shared('npc', 'APPLE'), seller: { id: 'PAT', displayName: 'Pat' } }

it("puts each Kat upgrade at its output's place, before any Anvil recipe, and offers last", () => {
  const uses = joinUses([craft('BAT;1'), craft('DIAMOND'), anvil], [kat('BEE;1'), kat('BEE;2'), kat('WOLF;1')], [offer])
  expect(uses.map(({ id }) => id)).toEqual([
    'BAT;1:craft:0',
    'BEE;1:kat:0',
    'BEE;2:kat:0',
    'DIAMOND:craft:0',
    'WOLF;1:kat:0',
    'AIMING;2:anvil:0',
    'APPLE:npc:0',
  ])
})

it('answers Kat upgrades and offers alone', () => {
  expect(joinUses([], [kat('BEE;1')], [offer]).map(({ id }) => id)).toEqual(['BEE;1:kat:0', 'APPLE:npc:0'])
})
