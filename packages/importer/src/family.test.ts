import { describe, expect, it } from 'vitest'
import { familyTags } from './family.ts'
import type { FamilyEvidence } from './family.ts'

const pet = (
  id: string,
  displayName: string,
  rarity: FamilyEvidence['rarity'],
  petType = id.split(';')[0] ?? id,
): FamilyEvidence => ({ id, displayName, rarity, lore: [], petType })
const plain = (id: string, displayName: string, rarity: FamilyEvidence['rarity'] = 'RARE'): FamilyEvidence => ({
  id,
  displayName,
  rarity,
  lore: [],
})
/** A levelled enchanted book whose third lore line is `line`. */
const book = (id: string, line: string): FamilyEvidence => ({
  id,
  displayName: 'Enchanted Book',
  rarity: 'COMMON',
  lore: ['Combinable in Anvil', '', line, 'What the enchantment does.'],
})

/** The family key of each tagged id, for compact assertions. */
const keys = (items: ReadonlyArray<FamilyEvidence>) =>
  Object.fromEntries([...familyTags(items)].map(([id, tag]) => [id, tag.key]))

describe('familyTags', () => {
  it('tags pets whose type, suffix and rarity agree', () => {
    expect(
      keys([pet('BEE;0', 'Bee', 'COMMON'), pet('BEE;4', 'Bee', 'LEGENDARY'), pet('BEE;5', 'Bee', 'MYTHIC')]),
    ).toEqual({ 'BEE;0': 'pet:BEE', 'BEE;4': 'pet:BEE', 'BEE;5': 'pet:BEE' })
  })

  it('tags minions whose id tier matches the numeral in their name', () => {
    const tags = familyTags([
      plain('ACACIA_GENERATOR_1', 'Acacia Minion I'),
      plain('ACACIA_GENERATOR_12', 'Acacia Minion XII'),
    ])

    expect(tags.get('ACACIA_GENERATOR_12')).toEqual({
      kind: 'minion',
      key: 'minion:ACACIA',
      base: 'Acacia Minion',
      order: 12,
    })
  })

  it('never treats a semicolon suffix alone as a pet', () => {
    expect(
      keys([
        plain('AIMING;1', 'Enchanted Book', 'COMMON'),
        plain('AIMING;2', 'Enchanted Book', 'UNCOMMON'),
        plain('ANTLERS_RUNE;1', '◆ Antlers Rune I', 'COMMON'),
        plain('ANTLERS_RUNE;2', '◆ Antlers Rune II', 'UNCOMMON'),
      ]),
    ).toEqual({})
  })

  it('leaves out a pet whose evidence disagrees with its id or rarity', () => {
    expect(
      keys([
        // Rarity disagrees with the suffix.
        pet('BINGO;0', 'Bingo', 'UNKNOWN'),
        pet('BINGO;1', 'Bingo', 'UNKNOWN'),
        // Type disagrees with the id.
        pet('WISP;1', 'Wisp', 'UNCOMMON', 'DROPLET_WISP'),
        pet('WISP;2', 'Wisp', 'RARE', 'DROPLET_WISP'),
        // No pet rarity for the suffix.
        pet('ODD;6', 'Odd', 'DIVINE'),
        pet('ODD;5', 'Odd', 'MYTHIC'),
      ]),
    ).toEqual({})
  })

  it('leaves out a generator id whose name is not the same minion tier', () => {
    expect(
      keys([
        plain('ACACIA_GENERATOR_1', 'Acacia Minion I'),
        plain('ACACIA_GENERATOR_2', 'Acacia Minion III'),
        plain('GENERATOR_UPGRADE_STONE_ACACIA_12', 'Acacia Minion XII Upgrade Stone'),
      ]),
    ).toEqual({})
  })

  it('leaves out a family with one member, or whose members disagree', () => {
    expect(
      keys([
        pet('GOLDEN_DRAGON;4', 'Golden Dragon', 'LEGENDARY'),
        pet('BAL;3', 'Bal', 'EPIC'),
        pet('BAL;4', 'Balrog', 'LEGENDARY'),
        // Two ids for one rarity.
        pet('BEE;1', 'Bee', 'UNCOMMON'),
        pet('BEE;01', 'Bee', 'UNCOMMON'),
      ]),
    ).toEqual({})
  })

  it('groups enchanted books by enchantment, named and ordered by their lore', () => {
    const tags = familyTags([
      book('AIMING;5', 'Dragon Tracer V'),
      book('AIMING;1', 'Dragon Tracer I'),
      book('ULTIMATE_CHIMERA;1', 'Chimera I'),
      book('ULTIMATE_CHIMERA;2', 'Chimera II'),
      book('ULTIMATE_WISE;1', 'Ultimate Wise I'),
      book('ULTIMATE_WISE;2', 'Ultimate Wise II'),
    ])

    expect(tags.get('AIMING;5')).toEqual({
      kind: 'book',
      key: 'book:AIMING',
      base: 'Dragon Tracer',
      order: 5,
    })
    expect(tags.get('ULTIMATE_CHIMERA;2')?.base).toBe('Chimera')
    expect(tags.get('ULTIMATE_WISE;1')?.base).toBe('Ultimate Wise')
  })

  it.each(['TEST;0', 'TEST;4000', 'TEST;1000000000000', `TEST;${'9'.repeat(310)}`])(
    'leaves out a book whose level no numeral can write: %s',
    (id) => {
      expect(familyTags([book(id, 'Test I')]).size).toBe(0)
    },
  )

  it('leaves out a minion whose tier no numeral can write', () => {
    const id = 'ACACIA_GENERATOR_1000000000000'
    expect(familyTags([plain(id, 'Acacia Minion I')]).size).toBe(0)
  })

  it('leaves out the generic book, a single level, and a book whose lore breaks the layout', () => {
    expect(
      keys([
        // The generic book has no level, whatever its lore says.
        book('ENCHANTED_BOOK', 'Smite III'),
        book('TELEKINESIS;1', 'Telekinesis I'),
        { ...book('SMITE;1', 'Smite I'), lore: ['Smite I'] },
        book('SMITE;2', 'Smite II'),
      ]),
    ).toEqual({})
  })
})
