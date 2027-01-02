import { describe, expect, it } from 'vitest'
import type { FamilyTag } from '../../shared/schema.ts'
import { familyVariants, parseVariantWord } from './family.ts'

describe('familyVariants', () => {
  const tagsOf = (kind: FamilyTag['kind'], ...orders: Array<number>) =>
    orders.map((order): FamilyTag => ({ kind, key: `${kind}:TEST`, base: 'Test', order }))

  it('counts the rarities a pet family shows', () => {
    expect(familyVariants(tagsOf('pet', 4, 0, 2), 'roman')).toBe('3 rarities')
    expect(familyVariants(tagsOf('pet', 2, 0), 'roman')).toBe('2 rarities')
  })

  it.each(['minion', 'book'] as const)('runs consecutive %s orders together and splits the run at a gap', (kind) => {
    expect(familyVariants(tagsOf(kind, 5, 1, 2, 3), 'roman')).toBe('I – III, V')
    expect(familyVariants(tagsOf(kind, 1, 3), 'roman')).toBe('I, III')
  })
})

describe('parseVariantWord', () => {
  /** The highest minion tier in the corpus the tests pretend to search. */
  const maxTier = 12
  const parse = (query: string) => parseVariantWord(query, maxTier)

  it('reads a pet rarity from its name or a prefix of three letters or more', () => {
    expect(parse('leg bee')).toEqual({ base: 'bee', kind: 'pet', order: 4 })
    expect(parse('Bee Mythic')).toEqual({ base: 'bee', kind: 'pet', order: 5 })
    expect(parse('golden unc dragon')).toEqual({
      base: 'golden dragon',
      kind: 'pet',
      order: 1,
    })
    expect(parse('le bee')).toBeUndefined()
  })

  it('reads a minion tier from a number or a Roman numeral', () => {
    expect(parse('mithril 3')).toEqual({
      base: 'mithril',
      kind: 'tier',
      order: 3,
    })
    expect(parse('acacia minion xii')).toEqual({
      base: 'acacia minion',
      kind: 'tier',
      order: 12,
    })
    expect(parse('wheat v')).toEqual({
      base: 'wheat',
      kind: 'tier',
      order: 5,
    })
  })

  it('reads no tier past the highest one, nor a word that only looks Roman', () => {
    expect(parse('mithril 13')).toBeUndefined()
    expect(parse('mithril 0')).toBeUndefined()
    // "mix" is a canonical numeral (1009), far past any tier.
    expect(parse('mix bee')).toBeUndefined()
    expect(parse('iiii bee')).toBeUndefined()
    // A lone "i" is a word far more often than a tier.
    expect(parse('wheat i')).toBeUndefined()
  })

  it('needs exactly one variant word and at least three other letters', () => {
    expect(parse('legendary')).toBeUndefined()
    // A letter or two matches nearly every family, so it names none.
    expect(parse('a 3')).toBeUndefined()
    expect(parse('ab leg')).toBeUndefined()
    expect(parse('bee 3')).toEqual({ base: 'bee', kind: 'tier', order: 3 })
    expect(parse('3')).toBeUndefined()
    expect(parse('epic minion 5')).toBeUndefined()
    expect(parse('bee')).toBeUndefined()
    expect(parse('  ')).toBeUndefined()
  })
})
