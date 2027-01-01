import { describe, expect, it } from 'vitest'
import { describeItem, itemCategory } from './category.ts'
import type { SourceItem } from './items.ts'

const item = (
  id: string,
  displayName: string,
  lore: ReadonlyArray<string> = ['A line of lore.', '', 'RARE'],
  petType?: string,
): SourceItem => ({
  id,
  displayName,
  rarity: 'RARE',
  lore,
  wikiLinks: [],
  ...(petType && { petType }),
})

describe('itemCategory', () => {
  it.each([
    ['pet', item('BEE;4', '[Lvl {LVL}] Bee', [], 'BEE'), 'pet'],
    ['minion', item('COBBLESTONE_GENERATOR_3', 'Cobblestone Minion III'), 'minion'],
    ['enchanted book', item('AIMING;5', 'Enchanted Book'), 'enchantedBook'],
    [
      'shard',
      item('ATTRIBUTE_SHARD_AIRBORNE_RESISTANCE;1', 'Blue Jay Shard', [
        'Some lore.',
        '',
        'COMMON FOREST SHARD (ID C58)',
      ]),
      'shard',
    ],
    ['furniture piece', item('ARMOR_SHOWCASE', 'Armor Stand', ['Furniture', '', 'UNCOMMON']), 'furniture'],
    ['cosmetic', item('ANGLER_DEEP_SEA', 'Deep Sea Skin', ['', 'EPIC COSMETIC']), 'skin'],
    ['rune', item('ANTLERS_RUNE;3', '◆ Antlers Rune III', ['LEGENDARY COSMETIC']), 'skin'],
    ['minion skin without a cosmetic line', item('ASTRONAUT_PERSONALITY', 'Astronaut Minion Skin'), 'skin'],
    ['NPC', item('BARTHOLOMEW_NPC', 'Beekeeper Bartholomew (NPC)'), 'npc'],
    ['Rift NPC', item('ROSS_NPC', 'Ross (Rift NPC)'), 'npc'],
    ['mayor', item('AATROX_MAYOR_MONSTER', 'Aatrox (Mayor)'), 'npc'],
    ['retired mayor', item('BARRY_MAYOR_MONSTER', 'Barry (Retired Mayor)'), 'npc'],
    ['disgraced mayor', item('SCORPIUS_SPECIAL_MAYOR_MONSTER', 'Scorpius (Disgraced Special Mayor)'), 'npc'],
    ['sea creature', item('AGARIMOO_SC', 'Agarimoo (Sea Creature)'), 'mob'],
    ['boss', item('BROODMOTHER_BOSS', 'Broodmother (Boss)'), 'mob'],
    ['creature', item('FLY_CREATURE', 'Fly (Creature)'), 'mob'],
    ['item named like an NPC', item('ISLAND_NPC', 'Island NPC'), 'item'],
    ['item of the Rift', item('SKYBLOCK_FLY', 'Fly (Rift)'), 'item'],
    ['plain item', item('HYPERION', 'Hyperion'), 'item'],
  ])('puts a %s in its category', (_, record, category) => {
    expect(itemCategory(record)).toEqual(category)
  })

  it('applies the first matching rule', () => {
    // A furniture piece sold as a cosmetic matches both rules; Furniture comes first.
    expect(itemCategory(item('GOLDEN_FISH_STATUE', 'Golden Fish Statue', ['Furniture', '', 'EPIC COSMETIC']))).toEqual(
      'furniture',
    )
  })
})

it("keeps a mob's kind from its name's suffix, which the shown name drops", () => {
  expect(describeItem(item('ASHFANG_MINIBOSS', 'Ashfang (Miniboss)'))).toMatchObject({
    displayName: 'Ashfang (Miniboss)',
    shownName: 'Ashfang',
    category: 'mob',
    mobKind: 'Miniboss',
  })
  expect(describeItem(item('EMERALD', 'Emerald'))).not.toHaveProperty('mobKind')
})

it.each([
  ['Ashfang (MINIBOSS)', 'Miniboss'],
  ['Broodmother (Boss)', 'Boss'],
  ['Tarantula Broodfather V (BOSS)', 'Boss'],
  ['Bat Piñata (event creature)', 'Event Creature'],
  ['Voracious Spider(Monster)', 'Monster'],
])('reads %s, in any case and spacing, as a mob of kind %s', (name, mobKind) => {
  expect(describeItem(item('MOB', name))).toMatchObject({
    shownName: name.replace(/ ?\(.+\)$/, ''),
    category: 'mob',
    mobKind,
  })
})

it('shows an item of the Rift without the suffix that marks it, and no mob kind', () => {
  const record = describeItem(item('SKYBLOCK_FLY', 'Fly (Rift)'))
  expect(record.shownName).toBe('Fly')
  expect(record).not.toHaveProperty('mobKind')
})

it("shows a name without its game glyph beside the game's own", () => {
  const gemstone = item('FINE_AMBER_GEM', ' Fine Amber Gemstone')
  expect(describeItem(gemstone)).toMatchObject({
    displayName: gemstone.displayName,
    shownName: 'Fine Amber Gemstone',
  })
  expect(describeItem(item('AATROX', ' Aatrox (Mayor)')).shownName).toBe('Aatrox')
})

it('gives a name that is shown as the game writes it no second one', () => {
  expect(describeItem(item('EMERALD', 'Emerald'))).toEqual({
    id: 'EMERALD',
    displayName: 'Emerald',
    rarity: 'RARE',
    category: 'item',
  })
})

it('shows a levelled book by the name its lore gives, and marks an ultimate enchantment and a mayor', () => {
  const book = (id: string, line: string) => describeItem(item(id, 'Enchanted Book', ['Combinable in Anvil', '', line]))
  expect(book('AIMING;5', 'Dragon Tracer V')).toMatchObject({
    displayName: 'Enchanted Book',
    shownName: 'Dragon Tracer V',
  })
  // Its id says it is an ultimate, and its name may not.
  expect(book('ULTIMATE_CHIMERA;1', 'Chimera I')).toMatchObject({ shownName: 'Chimera I', badge: 'ultimate' })
  expect(describeItem(item('BARRY_MAYOR_MONSTER', 'Barry (Retired Mayor)'))).toMatchObject({
    shownName: 'Barry',
    badge: 'mayor',
  })
})

describe("a mob's types", () => {
  // NEU draws a glyph before each type, as the snapshot keeps it.
  const typesOf = (...lore: Array<string>) => describeItem(item('MOB', 'Mob (Monster)', lore)).mobTypes

  it.each(['Mob Type', 'Mob Types', 'Mob type', 'Mob types'])('reads them from a %s line', (label) => {
    expect(typesOf(`${label}: \u{E07E} Mythological, \u{E07B} Humanoid`)).toEqual(['Mythological', 'Humanoid'])
  })

  it('reads None! as no types, and no line as types not stated', () => {
    expect(typesOf('Mob Types: None!')).toEqual([])
    expect(describeItem(item('MOB', 'Mob (Monster)', ['A line of lore.']))).not.toHaveProperty('mobTypes')
  })

  it('drops a qualifier and joins repeated lines in lore order, each type once', () => {
    expect(
      typesOf(
        'Mob Types: \u{E07B} Humanoid, \u{E073} Arcane (Phase 1 & 2)',
        'Mob Types: \u{E071} Aquatic, \u{E073} Arcane (Phase 3)',
      ),
    ).toEqual(['Humanoid', 'Arcane', 'Aquatic'])
  })

  it('skips a type it does not know, and states none when it knows none', () => {
    expect(typesOf('Mob Types: \u{E07E} Mythological, Gelatinous')).toEqual(['Mythological'])
    expect(describeItem(item('MOB', 'Mob (Monster)', ['Mob Type: Gelatinous']))).not.toHaveProperty('mobTypes')
  })
})
