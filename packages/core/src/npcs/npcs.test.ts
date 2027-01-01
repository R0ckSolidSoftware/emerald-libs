import { describe, expect, it } from 'vitest'
import { createNpcs } from './npcs.ts'
import type { NpcRecipe } from './schema.ts'

const offer = (seller: string, output: string, costs: NpcRecipe['costs']): NpcRecipe => ({
  kind: 'npc',
  id: `${output}:npc:${seller}`,
  output,
  outputCount: 1,
  completeness: { status: 'complete' },
  costs,
  seller: { id: seller, displayName: seller },
})
const coins = [{ kind: 'coins', amount: 5 }] as const
const coal = { kind: 'item', id: 'COAL', count: 1 } as const

const coordinates = { x: -11, y: 200, z: -20 }
const pickaxe = offer('ROVING_NPC', 'PICKAXE', [coal, ...coins, coal])
const stick = offer('MINE_MERCHANT_NPC', 'STICK', coins)
const torch = offer('MINE_MERCHANT_NPC', 'TORCH', [coal])
const torchElsewhere = offer('PEDDLER_NPC', 'TORCH', coins)
const { all, get, offersFor, offersUsing } = createNpcs({
  places: [
    { id: 'TIA_NPC', island: 'Hub', islandId: 'hub' },
    { id: 'MINE_MERCHANT_NPC', island: 'Dwarven Mines', islandId: 'mining_3', coordinates },
  ],
  offers: [pickaxe, stick, torch, torchElsewhere],
})

describe('all', () => {
  it("lists the placed NPCs in the data's order, then those that only sell, and get answers each", () => {
    expect(all().map(({ id }) => id)).toEqual(['TIA_NPC', 'MINE_MERCHANT_NPC', 'ROVING_NPC', 'PEDDLER_NPC'])
    for (const npc of all()) {
      expect(get(npc.id)).toBe(npc)
    }
  })
})

describe('get', () => {
  it('answers where an NPC stands and what it sells, either of which it can lack', () => {
    expect(get('MINE_MERCHANT_NPC')).toStrictEqual({
      id: 'MINE_MERCHANT_NPC',
      place: { island: 'Dwarven Mines', coordinates },
      offers: [stick, torch],
    })
    expect(get('TIA_NPC')).toStrictEqual({ id: 'TIA_NPC', place: { island: 'Hub' }, offers: [] })
    expect(get('ROVING_NPC')).toStrictEqual({ id: 'ROVING_NPC', offers: [pickaxe] })
  })

  it('answers nothing for an id that is no NPC', () => {
    expect(get('STICK')).toBeUndefined()
  })
})

describe('offersFor', () => {
  it('lists every offer that sells an item, and none for an item no NPC sells', () => {
    expect(offersFor('TORCH')).toEqual([torch, torchElsewhere])
    expect(offersFor('COAL')).toEqual([])
  })
})

describe('offersUsing', () => {
  it('lists each offer an item pays for once, however many costs name it', () => {
    expect(offersUsing('COAL')).toEqual([pickaxe, torch])
    expect(offersUsing('STICK')).toEqual([])
  })
})
