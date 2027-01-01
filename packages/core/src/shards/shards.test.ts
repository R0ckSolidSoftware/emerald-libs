import { describe, expect, it } from 'vitest'
import { SHARDS } from '../../testing/shards.ts'
import { createShards } from './shards.ts'

const { flash, crow, harpy, borealOwl, howlingSpirit } = SHARDS
const shards = createShards({ shards: Object.values(SHARDS) })

describe('all', () => {
  it('lists every record, lowest rarity first, then lower number', () => {
    const { folf, revenant, chocobun, foxtrot } = SHARDS
    const { all } = createShards({ shards: [folf, foxtrot, revenant, chocobun] })
    expect(all()).toEqual([chocobun, foxtrot, revenant, folf])
  })
})

describe('get', () => {
  it("answers a shard's record, and nothing for an id that is no shard", () => {
    expect(shards.get(harpy.id)).toBe(harpy)
    expect(shards.get('DIAMOND')).toBeUndefined()
  })
})

describe('originsOf', () => {
  it('answers nothing for an id that is no shard', () => {
    expect(shards.originsOf('DIAMOND')).toBeUndefined()
  })
})

describe('fuse', () => {
  it("answers two ids' outputs in the machine's order, whichever comes first", () => {
    const outputs = [
      { shard: harpy, kind: 'special', count: 2 },
      { shard: borealOwl, kind: 'special', count: 2 },
      { shard: howlingSpirit, kind: 'id', count: 1 },
    ]
    expect(shards.fuse(flash.id, crow.id)).toEqual(outputs)
    expect(shards.fuse(crow.id, flash.id)).toEqual(outputs)
  })

  it('answers nothing when either id is no shard', () => {
    expect(shards.fuse('DIAMOND', crow.id)).toEqual([])
    expect(shards.fuse(crow.id, 'DIAMOND')).toEqual([])
  })
})

describe('fusionsFor', () => {
  it('lists the pairs that fuse into a shard, and none for an id that is no shard', () => {
    expect(shards.fusionsFor(harpy.id)).toContainEqual({ inputs: [flash, crow], kind: 'special', count: 2 })
    expect(shards.fusionsFor('DIAMOND')).toEqual([])
  })
})
