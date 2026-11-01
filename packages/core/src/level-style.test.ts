import { describe, expect, it } from 'vitest';
import { testCatalog, testItem } from '../testing/catalog.ts';
import { familyTags, familyVariants } from './family.ts';
import { styledName, type LevelStyle } from './level-style.ts';
import type { DropSource, Item } from './model.ts';

describe('styledName', () => {
  it.each([
    ['Dragon Tracer V', 'AIMING;5', 'Dragon Tracer 5'],
    ['Acacia Minion XII', 'ACACIA_GENERATOR_12', 'Acacia Minion 12'],
    ['Absorption VI Potion', 'POTION_ABSORPTION;6', 'Absorption 6 Potion'],
    ['◆ Antlers Rune III', 'ANTLERS_RUNE;3', '◆ Antlers Rune 3'],
    ['Inferno Demonlord IV', 'INFERNO_DEMONLORD_4_BOSS', 'Inferno Demonlord 4'],
    ['Cactus Knife Mk. I', 'CACTUS_KNIFE', 'Cactus Knife Mk. 1'],
    [
      'Campfire Cultist Badge III',
      'CAMPFIRE_TALISMAN_10',
      'Campfire Cultist Badge 3',
    ],
    ['Abiphone XIII Jade', 'ABIPHONE_XIII_PRO', 'Abiphone 13 Jade'],
  ])('writes the level of %s in digits', (name, id, shown) => {
    expect(styledName(name, id, 'number')).toBe(shown);
    expect(styledName(name, id, 'roman')).toBe(name);
  });

  it.each([
    ['Barbarian Duke X', 'BARBARIAN_DUKE_X_MINIBOSS'],
    ['Madame Eleanor Q. Goldsworth III', 'MADAME_ELEANOR_Q_GOLDSWORTH_III_NPC'],
    ['AquaMaster™ X', 'AQUAMASTER_X'],
  ])('keeps a numeral that is part of a title: %s', (name, id) => {
    expect(styledName(name, id, 'number')).toBe(name);
  });
});

describe('a catalog level style', () => {
  const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  const book = (level: number): Item => ({
    ...testItem(`SMITE;${level}`, 'Enchanted Book'),
    lore: ['Combinable in Anvil', '', `Smite ${NUMERALS[level - 1]}`],
  });
  const minion = (tier: number, numeral: string) =>
    testItem(`ACACIA_GENERATOR_${tier}`, `Acacia Minion ${numeral}`);
  const items = [
    ...NUMERALS.map((_, index) => book(index + 1)),
    minion(1, 'I'),
    minion(2, 'II'),
    minion(12, 'XII'),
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

  it('writes shown names, ranges and mob names in digits, and keeps the records', () => {
    const catalog = catalogIn('number');

    expect(catalog.summaryOf('SMITE;7')?.displayName).toBe('Smite 7');
    expect(catalog.summaryOf('ACACIA_GENERATOR_12')?.displayName).toBe(
      'Acacia Minion 12',
    );
    const tags = familyTags(items);
    const smite = NUMERALS.flatMap((_, index) => {
      const tag = tags.get(`SMITE;${index + 1}`);
      return tag ? [tag] : [];
    });
    expect(familyVariants(smite, catalog.levels)).toBe('1 – 7');
    expect(
      catalog.dropSourcesFor('ACACIA_GENERATOR_1')[0]?.mob.displayName,
    ).toBe('Inferno Demonlord 4');
    expect(catalog.item('ACACIA_GENERATOR_12')?.displayName).toBe(
      'Acacia Minion XII',
    );
    expect(catalog.item('SMITE;7')?.lore).toContain('Smite VII');
  });

  it("keeps the game's numerals by default", () => {
    const catalog = catalogIn();

    expect(catalog.levels).toBe('roman');
    expect(catalog.summaryOf('SMITE;7')?.displayName).toBe('Smite VII');
    expect(catalog.summaryOf('ACACIA_GENERATOR_12')?.displayName).toBe(
      'Acacia Minion XII',
    );
    expect(catalog.dropSourcesFor('ACACIA_GENERATOR_1')[0]).toBe(
      catalog.dropsOf('INFERNO_DEMONLORD_4_BOSS')[0],
    );
    expect(catalog.dropsOf('INFERNO_DEMONLORD_4_BOSS')[0]).toEqual(drop);
  });

  it.each<LevelStyle>(['roman', 'number'])(
    'finds either spelling in the %s style',
    (levels) => {
      const catalog = catalogIn(levels);
      const targetOf = (query: string) => {
        const [row] = catalog.search(query, 5, 0).rows;
        return row?.kind === 'family' ? row.target : undefined;
      };

      expect(targetOf('smite 7')).toBe('SMITE;7');
      expect(targetOf('smite vii')).toBe('SMITE;7');
      expect(targetOf('acacia minion 12')).toBe('ACACIA_GENERATOR_12');
      expect(targetOf('acacia minion xii')).toBe('ACACIA_GENERATOR_12');
    },
  );
});
