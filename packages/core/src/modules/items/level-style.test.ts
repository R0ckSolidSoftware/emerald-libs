import { describe, expect, it } from 'vitest'
import { testBook, testCatalog, testItem, testMinion } from '../../../testing/catalog.ts'
import type { DropSource } from '../mobs/schema.ts'
import type { LevelStyle } from '../../shared/level-style.ts'
import { familyVariants } from './family.ts'

describe('a catalog level style', () => {
  const LEVELS = [1, 2, 3, 4, 5, 6, 7]
  const minion = (tier: number) => testMinion(`ACACIA_GENERATOR_${tier}`, 'Acacia Minion')
  const items = [
    ...LEVELS.map((level) => testBook(`SMITE;${level}`, 'Smite')),
    testBook('SILK_TOUCH;1', 'Silk Touch'),
    minion(1),
    minion(2),
    minion(12),
    testItem('ANTLERS_RUNE;3', '◆ Antlers Rune III'),
    testItem('POTION_ABSORPTION;6', 'Absorption VI Potion'),
    testItem('CACTUS_KNIFE_2', 'Cactus Knife Mk. II'),
    testItem('INFERNO_DEMONLORD_4_BOSS', 'Inferno Demonlord IV'),
  ]
  const drop: DropSource = {
    item: 'ACACIA_GENERATOR_1',
    mob: {
      id: 'INFERNO_DEMONLORD_4_BOSS__0',
      itemId: 'INFERNO_DEMONLORD_4_BOSS',
      displayName: 'Inferno Demonlord IV',
      level: 100,
    },
    minCount: 1,
    maxCount: 1,
    chance: { kind: 'parsed', percent: 1 },
    notes: [],
    mobRequirements: [],
  }
  const catalogIn = (levels?: LevelStyle) => testCatalog({ items, dropSources: [drop] }, { levels })
  const shownName = (levels: LevelStyle | undefined, id: string) => catalogIn(levels).items.get(id)?.displayName

  it('writes the levels of runes, books and minions in digits, and keeps the lore', () => {
    const catalog = catalogIn('number')

    expect(catalog.items.get('SMITE;7')?.displayName).toBe('Smite 7')
    expect(catalog.items.get('ACACIA_GENERATOR_12')?.displayName).toBe('Acacia Minion 12')
    expect(catalog.items.get('ANTLERS_RUNE;3')?.displayName).toBe('◆ Antlers Rune 3')
    const smite = LEVELS.flatMap((level) => catalog.items.get(`SMITE;${level}`)?.family ?? [])
    expect(familyVariants(smite, catalog.items.levelStyle())).toBe('1 – 7')
    expect(catalog.lore.linesOf('SMITE;7')).toContain('Smite VII')
  })

  it.each([
    ['POTION_ABSORPTION;6', 'Absorption VI Potion'],
    ['CACTUS_KNIFE_2', 'Cactus Knife Mk. II'],
    ['INFERNO_DEMONLORD_4_BOSS', 'Inferno Demonlord IV'],
  ])('keeps the name of %s in either style', (id, name) => {
    expect(shownName('number', id)).toBe(name)
    expect(shownName('roman', id)).toBe(name)
  })

  it('keeps a mob name in a drop source in the number style', () => {
    expect(catalogIn('number').mobs.dropSourcesFor('ACACIA_GENERATOR_1')[0]).toEqual(drop)
  })

  it("keeps the game's numerals by default", () => {
    expect(catalogIn().items.levelStyle()).toBe('roman')
    expect(shownName(undefined, 'SMITE;7')).toBe('Smite VII')
    expect(shownName(undefined, 'ACACIA_GENERATOR_12')).toBe('Acacia Minion XII')
    expect(shownName(undefined, 'ANTLERS_RUNE;3')).toBe('◆ Antlers Rune III')
  })

  it.each<LevelStyle>(['roman', 'number'])('finds either spelling in the %s style', (levels) => {
    const catalog = catalogIn(levels)
    const firstRow = (query: string) => catalog.items.search(query, 5, 0).rows[0]
    const targetOf = (query: string) => {
      const row = firstRow(query)
      return row?.kind === 'family' ? row.target : undefined
    }
    const itemOf = (query: string) => {
      const row = firstRow(query)
      return row?.kind === 'item' ? row.item.id : undefined
    }

    expect(targetOf('smite 7')).toBe('SMITE;7')
    expect(targetOf('smite vii')).toBe('SMITE;7')
    // A lone "I" is too common a word to read as a level, so only the name finds it.
    expect(targetOf('smite 1')).toBe('SMITE;1')
    expect(targetOf('smite i')).toBe('SMITE;1')
    expect(targetOf('acacia minion 12')).toBe('ACACIA_GENERATOR_12')
    expect(targetOf('acacia minion xii')).toBe('ACACIA_GENERATOR_12')
    expect(itemOf('antlers rune 3')).toBe('ANTLERS_RUNE;3')
    expect(itemOf('antlers rune iii')).toBe('ANTLERS_RUNE;3')
    expect(itemOf('silk touch 1')).toBe('SILK_TOUCH;1')
  })
})
