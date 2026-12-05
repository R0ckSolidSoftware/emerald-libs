import { describe, expect, it } from 'vitest';
import {
  bookName,
  earlierTierInputOf,
  familyTags,
  familyVariants,
  parseVariantWord,
  petInputOf,
} from './family.ts';
import type { FamilyEvidence } from './family.ts';

const pet = (
  id: string,
  displayName: string,
  rarity: FamilyEvidence['rarity'],
  petType = id.split(';')[0] ?? id,
): FamilyEvidence => ({ id, displayName, rarity, lore: [], petType });
const plain = (
  id: string,
  displayName: string,
  rarity: FamilyEvidence['rarity'] = 'RARE',
): FamilyEvidence => ({ id, displayName, rarity, lore: [] });
/** A levelled enchanted book whose third lore line is `line`. */
const book = (id: string, line: string): FamilyEvidence => ({
  id,
  displayName: 'Enchanted Book',
  rarity: 'COMMON',
  lore: ['Combinable in Anvil', '', line, 'What the enchantment does.'],
});

/** The family key of each tagged id, for compact assertions. */
const keys = (items: readonly FamilyEvidence[]) =>
  Object.fromEntries([...familyTags(items)].map(([id, tag]) => [id, tag.key]));

describe('familyTags', () => {
  it('tags pets whose type, suffix and rarity agree', () => {
    expect(
      keys([
        pet('BEE;0', 'Bee', 'COMMON'),
        pet('BEE;4', 'Bee', 'LEGENDARY'),
        pet('BEE;5', 'Bee', 'MYTHIC'),
      ]),
    ).toEqual({ 'BEE;0': 'pet:BEE', 'BEE;4': 'pet:BEE', 'BEE;5': 'pet:BEE' });
  });

  it('tags minions whose id tier matches the numeral in their name', () => {
    const tags = familyTags([
      plain('ACACIA_GENERATOR_1', 'Acacia Minion I'),
      plain('ACACIA_GENERATOR_12', 'Acacia Minion XII'),
    ]);

    expect(tags.get('ACACIA_GENERATOR_12')).toEqual({
      kind: 'minion',
      key: 'minion:ACACIA',
      base: 'Acacia Minion',
      order: 12,
    });
  });

  it('never treats a semicolon suffix alone as a pet', () => {
    expect(
      keys([
        plain('AIMING;1', 'Enchanted Book', 'COMMON'),
        plain('AIMING;2', 'Enchanted Book', 'UNCOMMON'),
        plain('ANTLERS_RUNE;1', '◆ Antlers Rune I', 'COMMON'),
        plain('ANTLERS_RUNE;2', '◆ Antlers Rune II', 'UNCOMMON'),
      ]),
    ).toEqual({});
  });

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
    ).toEqual({});
  });

  it('leaves out a generator id whose name is not the same minion tier', () => {
    expect(
      keys([
        plain('ACACIA_GENERATOR_1', 'Acacia Minion I'),
        plain('ACACIA_GENERATOR_2', 'Acacia Minion III'),
        plain(
          'GENERATOR_UPGRADE_STONE_ACACIA_12',
          'Acacia Minion XII Upgrade Stone',
        ),
      ]),
    ).toEqual({});
  });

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
    ).toEqual({});
  });

  it('groups enchanted books by enchantment, named and ordered by their lore', () => {
    const tags = familyTags([
      book('AIMING;5', 'Dragon Tracer V'),
      book('AIMING;1', 'Dragon Tracer I'),
      book('ULTIMATE_CHIMERA;1', 'Chimera I'),
      book('ULTIMATE_CHIMERA;2', 'Chimera II'),
      book('ULTIMATE_WISE;1', 'Ultimate Wise I'),
      book('ULTIMATE_WISE;2', 'Ultimate Wise II'),
    ]);

    expect(tags.get('AIMING;5')).toEqual({
      kind: 'book',
      key: 'book:AIMING',
      base: 'Dragon Tracer',
      order: 5,
    });
    expect(tags.get('ULTIMATE_CHIMERA;2')?.base).toBe('Chimera');
    expect(tags.get('ULTIMATE_WISE;1')?.base).toBe('Ultimate Wise');
  });

  it.each([
    'TEST;0',
    'TEST;4000',
    'TEST;1000000000000',
    `TEST;${'9'.repeat(310)}`,
  ])('leaves out a book whose level no numeral can write: %s', (id) => {
    expect(bookName(book(id, 'Test I'))).toBeUndefined();
    expect(familyTags([book(id, 'Test I')]).size).toBe(0);
  });

  it('leaves out a minion whose tier no numeral can write', () => {
    const id = 'ACACIA_GENERATOR_1000000000000';
    expect(familyTags([plain(id, 'Acacia Minion I')]).size).toBe(0);
  });

  it('names a book with a Roman numeral, even when its lore writes a number', () => {
    expect(bookName(book('SCUBA;2', 'Scuba 2'))).toMatchObject({
      name: 'Scuba',
      line: 'Scuba II',
    });
  });

  it('leaves out the generic book, a single level, and a book whose lore breaks the layout', () => {
    expect(
      keys([
        // The generic book has no level, whatever its lore says.
        book('ENCHANTED_BOOK', 'Smite III'),
        book('TELEKINESIS;1', 'Telekinesis I'),
        { ...book('SMITE;1', 'Smite I'), lore: ['Smite I'] },
        book('SMITE;2', 'Smite II'),
      ]),
    ).toEqual({});
  });
});

describe('familyVariants', () => {
  const tags = familyTags([
    pet('EERIE;0', 'Eerie', 'COMMON'),
    pet('EERIE;2', 'Eerie', 'RARE'),
    pet('EERIE;4', 'Eerie', 'LEGENDARY'),
    pet('BEE;0', 'Bee', 'COMMON'),
    pet('BEE;1', 'Bee', 'UNCOMMON'),
    pet('BEE;2', 'Bee', 'RARE'),
    book('SCUBA;1', 'Scuba I'),
    book('SCUBA;2', 'Scuba 2'),
    book('SCUBA;5', 'Scuba 5'),
    ...[1, 2, 3, 5].map((tier) =>
      plain(
        `ACACIA_GENERATOR_${tier}`,
        `Acacia Minion ${['I', 'II', 'III', 'IV', 'V'][tier - 1]}`,
      ),
    ),
  ]);
  const tagsOf = (...ids: string[]) =>
    ids.map((id) => {
      const tag = tags.get(id);
      if (!tag) {
        throw new Error(`${id} has no family tag.`);
      }
      return tag;
    });

  it('counts the rarities a pet family shows', () => {
    expect(
      familyVariants(tagsOf('EERIE;4', 'EERIE;0', 'EERIE;2'), 'roman'),
    ).toBe('3 rarities');
    expect(familyVariants(tagsOf('BEE;2', 'BEE;0'), 'roman')).toBe(
      '2 rarities',
    );
  });

  it('runs consecutive minion tiers together and splits the run at a gap', () => {
    expect(
      familyVariants(
        tagsOf(
          'ACACIA_GENERATOR_5',
          'ACACIA_GENERATOR_1',
          'ACACIA_GENERATOR_2',
          'ACACIA_GENERATOR_3',
        ),
        'roman',
      ),
    ).toBe('I – III, V');
    expect(
      familyVariants(
        tagsOf('ACACIA_GENERATOR_1', 'ACACIA_GENERATOR_3'),
        'roman',
      ),
    ).toBe('I, III');
  });

  it('spans book levels, split at a gap', () => {
    expect(familyVariants(tagsOf('SCUBA;2', 'SCUBA;1'), 'roman')).toBe(
      'I – II',
    );
    expect(
      familyVariants(tagsOf('SCUBA;5', 'SCUBA;1', 'SCUBA;2'), 'roman'),
    ).toBe('I – II, V');
  });
});

describe('parseVariantWord', () => {
  /** The highest minion tier in the corpus the tests pretend to search. */
  const maxTier = 12;
  const parse = (query: string) => parseVariantWord(query, maxTier);

  it('reads a pet rarity from its name or a prefix of three letters or more', () => {
    expect(parse('leg bee')).toEqual({ base: 'bee', kind: 'pet', order: 4 });
    expect(parse('Bee Mythic')).toEqual({ base: 'bee', kind: 'pet', order: 5 });
    expect(parse('golden unc dragon')).toEqual({
      base: 'golden dragon',
      kind: 'pet',
      order: 1,
    });
    expect(parse('le bee')).toBeUndefined();
  });

  it('reads a minion tier from a number or a Roman numeral', () => {
    expect(parse('mithril 3')).toEqual({
      base: 'mithril',
      kind: 'tier',
      order: 3,
    });
    expect(parse('acacia minion xii')).toEqual({
      base: 'acacia minion',
      kind: 'tier',
      order: 12,
    });
    expect(parse('wheat v')).toEqual({
      base: 'wheat',
      kind: 'tier',
      order: 5,
    });
  });

  it('reads no tier past the highest one, nor a word that only looks Roman', () => {
    expect(parse('mithril 13')).toBeUndefined();
    expect(parse('mithril 0')).toBeUndefined();
    // "mix" is a canonical numeral (1009), far past any tier.
    expect(parse('mix bee')).toBeUndefined();
    expect(parse('iiii bee')).toBeUndefined();
    // A lone "i" is a word far more often than a tier.
    expect(parse('wheat i')).toBeUndefined();
  });

  it('needs exactly one variant word and at least three other letters', () => {
    expect(parse('legendary')).toBeUndefined();
    // A letter or two matches nearly every family, so it names none.
    expect(parse('a 3')).toBeUndefined();
    expect(parse('ab leg')).toBeUndefined();
    expect(parse('bee 3')).toEqual({ base: 'bee', kind: 'tier', order: 3 });
    expect(parse('3')).toBeUndefined();
    expect(parse('epic minion 5')).toBeUndefined();
    expect(parse('bee')).toBeUndefined();
    expect(parse('  ')).toBeUndefined();
  });
});

describe('earlierTierInputOf', () => {
  const tags = familyTags([
    plain('ACACIA_GENERATOR_1', 'Acacia Minion I'),
    plain('ACACIA_GENERATOR_2', 'Acacia Minion II'),
    plain('ACACIA_GENERATOR_3', 'Acacia Minion III'),
    pet('BEE;0', 'Bee', 'COMMON'),
    pet('BEE;1', 'Bee', 'UNCOMMON'),
  ]);
  const familyOf = (id: string) => tags.get(id);
  const recipe = (output: string, ...inputs: string[]) => ({
    output,
    costs: inputs.map((id) => ({ kind: 'item' as const, id, count: 1 })),
  });

  it("finds an input in the output's family at a lower order, of any family kind", () => {
    const minion = recipe(
      'ACACIA_GENERATOR_2',
      'OAK_LOG',
      'ACACIA_GENERATOR_1',
    );
    expect(earlierTierInputOf(minion, familyOf)).toBe('ACACIA_GENERATOR_1');
    expect(earlierTierInputOf(recipe('BEE;1', 'BEE;0'), familyOf)).toBe(
      'BEE;0',
    );
  });

  it('finds none for an input at an equal or higher order, or outside the family', () => {
    expect(
      earlierTierInputOf(
        recipe(
          'ACACIA_GENERATOR_2',
          'ACACIA_GENERATOR_2',
          'ACACIA_GENERATOR_3',
        ),
        familyOf,
      ),
    ).toBeUndefined();
    expect(
      earlierTierInputOf(recipe('ACACIA_GENERATOR_2', 'BEE;0'), familyOf),
    ).toBeUndefined();
  });

  it('leaves the pet-input lookup answering for pets only', () => {
    expect(petInputOf(recipe('BEE;1', 'BEE;0'), familyOf)).toBe('BEE;0');
    expect(
      petInputOf(recipe('ACACIA_GENERATOR_2', 'ACACIA_GENERATOR_1'), familyOf),
    ).toBeUndefined();
  });
});
