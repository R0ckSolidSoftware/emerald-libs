import { describe, expect, it } from 'vitest';
import { testCatalog, testItem } from '../testing/catalog.ts';
import { familyTags, familyVariants } from './family.ts';
import { styledName } from './level-style.ts';
import type { LevelStyle } from './level-style.ts';
import type { DropSource, Item } from './model.ts';

describe('styledName', () => {
  it.each([
    ['Dragon Tracer V', 'Dragon Tracer 5'],
    ['Acacia Minion XII', 'Acacia Minion 12'],
    ['◆ Antlers Rune III', '◆ Antlers Rune 3'],
  ])('writes the level of %s in digits', (name, shown) => {
    expect(styledName(name, 'number')).toBe(shown);
    expect(styledName(name, 'roman')).toBe(name);
  });
});

describe('a catalog level style', () => {
  const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  const book = (id: string, line: string): Item => ({
    ...testItem(id, 'Enchanted Book'),
    lore: ['Combinable in Anvil', '', line],
  });
  const minion = (tier: number, numeral: string) =>
    testItem(`ACACIA_GENERATOR_${tier}`, `Acacia Minion ${numeral}`);
  const items = [
    ...NUMERALS.map((numeral, index) =>
      book(`SMITE;${index + 1}`, `Smite ${numeral}`),
    ),
    book('SILK_TOUCH;1', 'Silk Touch I'),
    minion(1, 'I'),
    minion(2, 'II'),
    minion(12, 'XII'),
    testItem('ANTLERS_RUNE;3', '◆ Antlers Rune III'),
    testItem('POTION_ABSORPTION;6', 'Absorption VI Potion'),
    testItem('CACTUS_KNIFE_2', 'Cactus Knife Mk. II'),
    testItem('INFERNO_DEMONLORD_4_BOSS', 'Inferno Demonlord IV (Boss)'),
  ];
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
  };
  const catalogIn = (levels?: LevelStyle) =>
    testCatalog({ items, dropSources: [drop] }, { levels });
  const shownName = (levels: LevelStyle | undefined, id: string) =>
    catalogIn(levels).summaryOf(id)?.displayName;

  it('writes the levels of runes, books and minions in digits, and keeps the records', () => {
    const catalog = catalogIn('number');

    expect(catalog.summaryOf('SMITE;7')?.displayName).toBe('Smite 7');
    expect(catalog.summaryOf('ACACIA_GENERATOR_12')?.displayName).toBe(
      'Acacia Minion 12',
    );
    expect(catalog.summaryOf('ANTLERS_RUNE;3')?.displayName).toBe(
      '◆ Antlers Rune 3',
    );
    const tags = familyTags(items);
    const smite = NUMERALS.flatMap((_, index) => {
      const tag = tags.get(`SMITE;${index + 1}`);
      return tag ? [tag] : [];
    });
    expect(familyVariants(smite, catalog.levels)).toBe('1 – 7');
    expect(catalog.item('ACACIA_GENERATOR_12')?.displayName).toBe(
      'Acacia Minion XII',
    );
    expect(catalog.item('SMITE;7')?.lore).toContain('Smite VII');
  });

  it.each([
    ['POTION_ABSORPTION;6', 'Absorption VI Potion'],
    ['CACTUS_KNIFE_2', 'Cactus Knife Mk. II'],
    ['INFERNO_DEMONLORD_4_BOSS', 'Inferno Demonlord IV'],
  ])('keeps the name of %s in either style', (id, name) => {
    expect(shownName('number', id)).toBe(name);
    expect(shownName('roman', id)).toBe(name);
  });

  it('keeps a mob name in a drop source in the number style', () => {
    expect(catalogIn('number').dropSourcesFor('ACACIA_GENERATOR_1')[0]).toEqual(
      drop,
    );
  });

  it("keeps the game's numerals by default", () => {
    expect(catalogIn().levels).toBe('roman');
    expect(shownName(undefined, 'SMITE;7')).toBe('Smite VII');
    expect(shownName(undefined, 'ACACIA_GENERATOR_12')).toBe(
      'Acacia Minion XII',
    );
    expect(shownName(undefined, 'ANTLERS_RUNE;3')).toBe('◆ Antlers Rune III');
  });

  it.each<LevelStyle>(['roman', 'number'])(
    'finds either spelling in the %s style',
    (levels) => {
      const catalog = catalogIn(levels);
      const firstRow = (query: string) => catalog.search(query, 5, 0).rows[0];
      const targetOf = (query: string) => {
        const row = firstRow(query);
        return row?.kind === 'family' ? row.target : undefined;
      };
      const itemOf = (query: string) => {
        const row = firstRow(query);
        return row?.kind === 'item' ? row.item.id : undefined;
      };

      expect(targetOf('smite 7')).toBe('SMITE;7');
      expect(targetOf('smite vii')).toBe('SMITE;7');
      // A lone "I" is too common a word to read as a level, so only the name finds it.
      expect(targetOf('smite 1')).toBe('SMITE;1');
      expect(targetOf('smite i')).toBe('SMITE;1');
      expect(targetOf('acacia minion 12')).toBe('ACACIA_GENERATOR_12');
      expect(targetOf('acacia minion xii')).toBe('ACACIA_GENERATOR_12');
      expect(itemOf('antlers rune 3')).toBe('ANTLERS_RUNE;3');
      expect(itemOf('antlers rune iii')).toBe('ANTLERS_RUNE;3');
      expect(itemOf('silk touch 1')).toBe('SILK_TOUCH;1');
    },
  );
});
