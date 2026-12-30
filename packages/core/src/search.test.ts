import { describe, expect, it } from 'vitest';
import { testCatalog, testItem as item } from '../testing/catalog.ts';
import type { ItemCatalog } from './catalog.ts';
import { RARITIES } from './model.ts';
import type { Item } from './model.ts';
import type { SearchFilter } from './search.ts';

/**
 * Searches a catalog and returns the page with each row as an item id, or as its
 * family's member ids with the target marked `*`.
 */
const shape = (
  catalog: ItemCatalog,
  query: string,
  limit = 10,
  offset = 0,
  filter?: SearchFilter,
) => {
  const { rows, nextOffset } = catalog.search(query, limit, offset, filter);
  return {
    rows: rows.map((row) =>
      row.kind === 'item'
        ? row.item.id
        : row.members.map(({ id }) => (id === row.target ? `*${id}` : id)),
    ),
    nextOffset,
  };
};

const items = [
  item('DIVAN_DRILL', "Divan's Drill", 'MYTHIC'),
  item('DRILL_ENGINE', 'Drill Engine'),
  item('HYPERION', 'Hyperion', 'LEGENDARY'),
  item('WITHER_CATALYST', 'Wither Catalyst'),
];

/**
 * Searches a catalog of these items. The ranking tests use items that form no family, so
 * each row is one item's id, in rank order.
 */
const ids = (query: string, from = items) =>
  shape(testCatalog({ items: from }), query).rows;

describe('search ranking', () => {
  it('ignores case and surrounding whitespace', () => {
    expect(ids(' Hyperion ')).toEqual(['HYPERION']);
    expect(ids('  ')).toEqual([]);
  });

  it('trims separators around the query, so an exact match survives', () => {
    expect(
      ids('_drill- ', [item('ROCK_BREAKER', 'Drills'), item('DRILL', 'Auger')]),
    ).toEqual(['DRILL', 'ROCK_BREAKER']);
    // Nothing but separators is a blank query.
    expect(ids('-_ -', [item('A_B', 'A-B')])).toEqual([]);
  });

  it('collapses separator runs in names, so they match like single spaces', () => {
    // "A - B" reads "a b": an exact match, above the prefix match on "A Bc".
    expect(ids('a b', [item('LONGER', 'A Bc'), item('RUN', 'A - B')])).toEqual([
      'RUN',
      'LONGER',
    ]);
  });

  it('ranks an exact match above a prefix match', () => {
    // An exact id match beats a display-name prefix match.
    expect(
      ids('drill', [item('ROCK_BREAKER', 'Drills'), item('DRILL', 'Auger')]),
    ).toEqual(['DRILL', 'ROCK_BREAKER']);
  });

  it('drops misspellings when anything matches as written, however late in a long name', () => {
    const misspelt = [
      item('MUMMY_CANDLE', 'Mummy Candle'),
      item('TRAINING_DUMMY', 'Training Dummy'),
    ];
    expect(
      ids('gummy', [
        ...misspelt,
        item(
          'GARLIC_FLAVORED_GUMMY_BEAR',
          'Perma-Jelled Garlic-Flavored Re-Heated Gummy Polar Bear',
        ),
      ]),
    ).toEqual(['GARLIC_FLAVORED_GUMMY_BEAR']);
    // With nothing written that way, the misspellings are all there is.
    expect(ids('gummy', misspelt)).toEqual(['MUMMY_CANDLE', 'TRAINING_DUMMY']);
  });

  it('drops scattered letters when anything matches as written', () => {
    // "Mercenary Sword" holds the letters of "mayor" in order.
    const both = [
      item('MERCENARY_AXE', 'Mercenary Sword'),
      item('MAYOR', 'Mayor'),
    ];
    expect(ids('mayor', both)).toEqual(['MAYOR']);
    // "mor" occurs in neither, so both match by their letters in order.
    expect(ids('mor', both)).toEqual(['MAYOR', 'MERCENARY_AXE']);
  });

  it('reads apostrophes as nothing, so a possessive matches with or without one', () => {
    const named = [
      item('DIVANS_DRILLER', 'Divans Driller'),
      item('DIVAN_DRILL', "Divan's Drill"),
      // A curly apostrophe, as phones type it.
      item('GS', 'Giant’s Sword'),
    ];
    // An exact match, above the prefix match on "Divans Driller".
    expect(ids('divans drill', named)).toEqual([
      'DIVAN_DRILL',
      'DIVANS_DRILLER',
    ]);
    expect(ids("divan's drill", named)).toEqual([
      'DIVAN_DRILL',
      'DIVANS_DRILLER',
    ]);
    expect(ids('giants', named)).toEqual(['GS']);
    expect(ids("giant's sword", named)).toEqual(['GS']);
  });

  it('ranks a whole word above the start of a word, above any other position', () => {
    // Each stronger match sits later in its name, so position alone would reverse the
    // order. "Bubblegum Gummies" holds "gum" mid-word first, but its word start counts.
    expect(
      ids('gum', [
        item('BUBBLEGUM', 'Bubblegum'),
        item('BUBBLEGUM_GUMMIES', 'Bubblegum Gummies'),
        item('RED_GUMMY', 'Red Gummy'),
        item('BIG_RED_GUM', 'Big Red Gum'),
      ]),
    ).toEqual(['BIG_RED_GUM', 'RED_GUMMY', 'BUBBLEGUM_GUMMIES', 'BUBBLEGUM']);
  });

  it('ranks initials below word matches and above other substrings', () => {
    expect(
      ids('aote', [
        item('CHAOTEAR', 'Chaotear'),
        item('ASPECT_OF_THE_END', 'Aspect of the End'),
        item('BIG_AOTEROA', 'Big Aoteroa'),
      ]),
    ).toEqual(['BIG_AOTEROA', 'ASPECT_OF_THE_END', 'CHAOTEAR']);
  });

  it('allows no edits under five letters, one up to eight, and two from nine', () => {
    // "Note" is one edit from "aote", but four letters allow none.
    expect(ids('aote', [item('NOTE', 'Note')])).toEqual([]);
    expect(ids('hyprion')).toEqual(['HYPERION']);
    expect(ids('hxpxrion')).toEqual([]);
    // Nine letters allow two edits, whether substituted or added.
    expect(ids('hxperionx')).toEqual(['HYPERION']);
    expect(ids('hyperionxx')).toEqual(['HYPERION']);
    expect(ids('hyperionxxx')).toEqual([]);
  });

  it('counts swapping two adjacent letters as one edit', () => {
    // Two substitutions apart, which eight and seven letters do not allow.
    expect(ids('hyperoin')).toEqual(['HYPERION']);
    expect(ids('mithirl', [item('MITHRIL', 'Mithril')])).toEqual(['MITHRIL']);
  });

  it('orders misspellings by their edits, nearer first', () => {
    // One edit from "Hyperionb", two from "Hyperionab", which the name sorts first.
    expect(
      ids('hyperionz', [item('A', 'Hyperionab'), item('B', 'Hyperionb')]),
    ).toEqual(['B', 'A']);
    // All one edit away; the longer the start shared with the query, the nearer.
    expect(
      ids('witer', [
        item('WATER', 'Water'),
        item('WINTER', 'Winter'),
        item('WITHER', 'Wither'),
      ]),
    ).toEqual(['WITHER', 'WINTER', 'WATER']);
  });

  it.each(['', '   '])('returns nothing for the blank query "%s"', (query) => {
    expect(ids(query)).toEqual([]);
  });

  it('matches a substring that spans words', () => {
    expect(ids('ither cat')).toEqual(['WITHER_CATALYST']);
  });

  it('matches initials, exactly or as a prefix', () => {
    expect(ids('wc')).toEqual(['WITHER_CATALYST']);
    // "aot" starts the initials "aote".
    expect(
      ids('aot', [item('ASPECT_OF_THE_END', 'Aspect of the End')]),
    ).toEqual(['ASPECT_OF_THE_END']);
  });

  it('matches letters in order, fewer skipped letters first', () => {
    // Equal lengths, so only the letters skipped between matches differ: 3 against 5.
    // The display-name tie-break alone would put "Watchcaptain" first.
    expect(
      ids('wcat', [
        item('WATCHCAPTAIN', 'Watchcaptain'),
        item('WICKCATALYST', 'Wickcatalyst'),
      ]),
    ).toEqual(['WICKCATALYST', 'WATCHCAPTAIN']);
  });

  it('matches letters in order, shorter names first', () => {
    // Both skip six letters; the names are 15 and 20 characters long.
    expect(
      ids('wcat', [
        item('WITCH_CHATEAU_TICKET', 'Witch Chateau Ticket'),
        ...items,
      ]),
    ).toEqual(['WITHER_CATALYST', 'WITCH_CHATEAU_TICKET']);
  });

  it('orders equal scores by display name, then id', () => {
    // All three are prefix matches with two characters left over.
    expect(
      ids('sheep', [
        item('SHEEP;1', 'Sheep B'),
        item('SHEEP;0', 'Sheep B'),
        item('SHEEP_A', 'Sheep A'),
      ]),
    ).toEqual(['SHEEP_A', 'SHEEP;0', 'SHEEP;1']);
  });

  it('puts an unstarred item before its starred version', () => {
    expect(
      ids('terminator', [
        item('STARRED_TERMINATOR', '\uE068 Terminator'),
        item('TERMINATOR', 'Terminator'),
      ]),
    ).toEqual(['TERMINATOR', 'STARRED_TERMINATOR']);
  });

  it('ranks an id match by its closeness, not below every display-name match', () => {
    // "Speaker" matches only through its id, one edit away; "Notablick" matches by
    // name, two edits away. The id costs only a tie-break, never a whole edit.
    expect(
      ids('noteblock', [
        item('NOTABLICK', 'Notablick'),
        item('NOTEBLICK', 'Speaker'),
      ]),
    ).toEqual(['NOTEBLICK', 'NOTABLICK']);
  });

  it('matches ids, below an equal display-name match', () => {
    expect(ids('divan_dr')).toEqual(['DIVAN_DRILL']);
    // Both are prefix matches with three characters left over; the name wins the tie.
    expect(
      ids('drill', [item('DRILL_AB', 'Auger'), item('AUGER', 'Drill Ab')]),
    ).toEqual(['AUGER', 'DRILL_AB']);
  });
});

it('places names from outside the catalog among the rows, as if they were items', () => {
  const from = [
    item('CATALYST', 'Catalyst'),
    item('CATACOMBS_RING', 'Catacombs Ring'),
    item('BAT', 'Bat Catacombs'),
  ];
  const catalog = testCatalog({ items: from });
  const things = [['Catacombs'], ['Zombie Slayer', 'Catacombs Boss']] as const;
  // By any of a thing's names; an equal match orders by the shown one.
  expect(ids('cata', from)).toEqual(['CATALYST', 'CATACOMBS_RING', 'BAT']);
  expect(catalog.searchPlaces('cata', things)).toEqual([1, 2]);
  // A misspelling counts only while nothing holds the query as written.
  expect(catalog.searchPlaces('catacmobs', things)).toEqual([1, 2]);
  expect(
    catalog.searchPlaces('catalist', [['Catalist'], ['Catalyst']]),
  ).toEqual([0, undefined]);
  expect(catalog.searchPlaces(' ', things)).toEqual([undefined, undefined]);
});

describe('search rows', () => {
  const bee = (tier: number, rarity: Item['rarity']): Item => ({
    ...item(`BEE;${tier}`, 'Bee', rarity),
    petType: 'BEE',
  });
  // Holds b, e and e in order: a match of scattered letters, which must never be
  // targeted and shows only when nothing matches "bee" as written.
  const whale = (tier: number, rarity: Item['rarity']): Item => ({
    ...item(`BLUE_WHALE;${tier}`, 'Blue Whale', rarity),
    petType: 'BLUE_WHALE',
  });
  // Tier III alone is Epic, so a rarity filter can drop a variant word's target.
  const minion = (tier: 1 | 2 | 3 | 12): Item =>
    item(
      `MITHRIL_GENERATOR_${tier}`,
      `Mithril Minion ${{ 1: 'I', 2: 'II', 3: 'III', 12: 'XII' }[tier]}`,
      tier === 3 ? 'EPIC' : 'RARE',
    );
  const catalog = testCatalog({
    items: [
      item('BEEHIVE', 'Beehive'),
      bee(4, 'LEGENDARY'),
      item('BEE_MASK', 'Bee Mask'),
      bee(0, 'COMMON'),
      bee(2, 'RARE'),
      item('BEEF', 'Beef'),
      whale(3, 'EPIC'),
      whale(4, 'LEGENDARY'),
      item('LEGGINGS_OF_THE_BEE', 'Leggings of the Bee'),
      minion(1),
      minion(2),
      minion(3),
      minion(12),
      item('MITHRIL', 'Mithril'),
      // A name that really holds a tier number, but belongs to no family.
      item('MITHRIL_DRILL_3', 'Mithril Drill 3'),
    ],
  });
  it('groups a family where its best member ranked, members in variant order', () => {
    expect(shape(catalog, 'bee').rows).toEqual([
      ['BEE;0', 'BEE;2', 'BEE;4'],
      'BEEF',
      'BEEHIVE',
      'BEE_MASK',
      'LEGGINGS_OF_THE_BEE',
    ]);
  });

  it('gives each member its summary and family tag', () => {
    const [row] = catalog.search('bee', 10, 0).rows;

    expect(row?.kind === 'family' && row.members[2]).toEqual({
      id: 'BEE;4',
      displayName: 'Bee',
      rarity: 'LEGENDARY',
      icon: { kind: 'none' },
      category: 'pet',
      family: { kind: 'pet', key: 'pet:BEE', base: 'Bee', order: 4 },
    });
  });

  it('names enchanted books from their lore, groups them by enchantment, and targets a level', () => {
    const book = (
      id: string,
      line: string,
      rarity: Item['rarity'] = 'COMMON',
    ): Item => ({
      ...item(id, 'Enchanted Book', rarity),
      lore: ['Combinable in Anvil', '', line, 'What the enchantment does.'],
    });
    const books = testCatalog({
      items: [
        ...['I', 'II', 'III', 'IV', 'V'].map((level, index) =>
          book(
            `AIMING;${index + 1}`,
            `Dragon Tracer ${level}`,
            index < 3 ? 'COMMON' : 'EPIC',
          ),
        ),
        book('TELEKINESIS;1', 'Telekinesis I'),
        book('ULTIMATE_CHIMERA;1', 'Chimera I'),
      ],
    });
    const shapeOf = (query: string) => shape(books, query).rows;
    const aiming = ['AIMING;1', 'AIMING;2', 'AIMING;3', 'AIMING;4', 'AIMING;5'];

    expect(shapeOf('dragon tracer')).toEqual([aiming]);
    expect(
      shape(books, 'dragon tracer', 10, 0, { categories: ['enchantedBook'] })
        .rows,
    ).toEqual([aiming]);
    expect(
      shape(books, 'dragon tracer', 10, 0, { categories: ['item'] }).rows,
    ).toEqual([]);
    expect(shapeOf('aiming')).toEqual([aiming]);
    expect(
      shape(books, 'dragon tracer', 10, 0, { rarities: ['EPIC'] }).rows,
    ).toEqual([['AIMING;4', 'AIMING;5']]);
    expect(shapeOf('dragon tracer v')[0]).toEqual([
      ...aiming.slice(0, 4),
      '*AIMING;5',
    ]);
    // A level written as a number names it too.
    expect(shapeOf('dragon tracer 4')[0]).toEqual([
      ...aiming.slice(0, 3),
      '*AIMING;4',
      'AIMING;5',
    ]);
    expect(books.search('telekinesis', 10, 0).rows).toEqual([
      {
        kind: 'item',
        item: {
          id: 'TELEKINESIS;1',
          displayName: 'Telekinesis I',
          rarity: 'COMMON',
          icon: { kind: 'none' },
          category: 'enchantedBook',
        },
      },
    ]);
    // An ultimate enchantment is marked, which its id says and its name may not.
    expect(books.search('chimera', 10, 0).rows).toEqual([
      {
        kind: 'item',
        item: {
          id: 'ULTIMATE_CHIMERA;1',
          displayName: 'Chimera I',
          rarity: 'COMMON',
          icon: { kind: 'none' },
          category: 'enchantedBook',
          badge: 'ultimate',
        },
      },
    ]);
  });

  it('finds a book by its level as a number, though its name shows a numeral', () => {
    const book = (id: string, line: string) => ({
      ...item(id, 'Enchanted Book'),
      lore: ['Combinable in Anvil', '', line],
    });
    const scuba = testCatalog({
      items: [book('SCUBA;1', 'Scuba I'), book('SCUBA;2', 'Scuba 2')],
    });
    expect(scuba.search('scuba 2', 10, 0).rows).toMatchObject([
      { kind: 'family', target: 'SCUBA;2' },
    ]);
  });

  it('matches a name by what is shown, without its game glyph', () => {
    const gems = testCatalog({
      items: [item('FINE_AMBER_GEM', ' Fine Amber Gemstone')],
    });
    const [row] = gems.search('fine amber', 10, 0).rows;
    expect(row).toMatchObject({
      item: { id: 'FINE_AMBER_GEM', displayName: 'Fine Amber Gemstone' },
    });
  });

  it('shows NPCs without the suffix their category states, matches it, and flags mayors', () => {
    const people = testCatalog({
      items: [
        item('AATROX_MAYOR_MONSTER', 'Aatrox (Mayor)'),
        item('BARTHOLOMEW_NPC', 'Beekeeper Bartholomew (NPC)'),
      ],
    });
    const summaries = (query: string) =>
      people
        .search(query, 10, 0)
        .rows.map((row) => row.kind === 'item' && row.item);

    expect(summaries('mayor')).toEqual([
      {
        id: 'AATROX_MAYOR_MONSTER',
        displayName: 'Aatrox',
        rarity: 'RARE',
        icon: { kind: 'none' },
        category: 'npc',
        badge: 'mayor',
      },
    ]);
    expect(summaries('npc')).toEqual([
      {
        id: 'BARTHOLOMEW_NPC',
        displayName: 'Beekeeper Bartholomew',
        rarity: 'RARE',
        icon: { kind: 'none' },
        category: 'npc',
      },
    ]);
  });

  it('shows a family member that matched alone as an item row', () => {
    // XI is a tier the family lacks, so only XII matches the words as typed.
    expect(shape(catalog, 'mithril minion xi').rows).toEqual([
      'MITHRIL_GENERATOR_12',
    ]);
  });

  it('marks the one member a query names by id or by a name no other member shares', () => {
    expect(shape(catalog, 'bee;4').rows[0]).toEqual([
      'BEE;0',
      'BEE;2',
      '*BEE;4',
    ]);
    // An id alone would match one member; naming it shows the whole family.
    expect(shape(catalog, 'mithril_generator_3').rows[0]).toEqual([
      'MITHRIL_GENERATOR_1',
      'MITHRIL_GENERATOR_2',
      '*MITHRIL_GENERATOR_3',
      'MITHRIL_GENERATOR_12',
    ]);
    expect(shape(catalog, 'mithril minion i').rows[0]).toEqual([
      '*MITHRIL_GENERATOR_1',
      'MITHRIL_GENERATOR_2',
      'MITHRIL_GENERATOR_3',
      'MITHRIL_GENERATOR_12',
    ]);
  });

  it('leads with the whole family a variant word names, then ranks the query as usual', () => {
    // Leggings of the Bee holds the query's letters only in order, but nothing matches
    // "leg bee" as written, so it still shows.
    expect(shape(catalog, 'leg bee').rows).toEqual([
      ['BEE;0', 'BEE;2', '*BEE;4'],
      'LEGGINGS_OF_THE_BEE',
    ]);
    // The drill's own "3" leaves it an ordinary row; only the minion tier is marked.
    expect(shape(catalog, 'mithril 3').rows).toEqual([
      [
        'MITHRIL_GENERATOR_1',
        'MITHRIL_GENERATOR_2',
        '*MITHRIL_GENERATOR_3',
        'MITHRIL_GENERATOR_12',
      ],
      'MITHRIL',
      'MITHRIL_DRILL_3',
    ]);
    // A tier word names no pet, though the Bee family has a member of that order.
    expect(shape(catalog, 'bee 2').rows.flat()).not.toContainEqual(
      expect.stringMatching(/^[*]/),
    );
    // No Bee is Mythic, and nothing else matches the words as written.
    expect(shape(catalog, 'myth bee').rows).toEqual([]);
    // The Blue Whale has a Legendary, but holds "bee" only as scattered letters, so it
    // is never targeted, even when nothing else matches.
    const whales = testCatalog({
      items: [whale(3, 'EPIC'), whale(4, 'LEGENDARY')],
    });
    expect(shape(whales, 'leg bee').rows).toEqual([]);
  });

  it('treats hyphens, underscores and runs of whitespace as one space', () => {
    const named = testCatalog({
      items: [
        item('BIG_COUNTER_STRIKE', 'Big Counter Strike'),
        item('COUNTER_STRIKE_5', 'Counter-Strike V'),
        item('DRAGON_TRACER', 'Dragon Tracer'),
        item('AOTE', 'Aspect of the End'),
        // Only the id spells the name out.
        item('ASPECT_OF_THE_END', 'Teleport Blade'),
        item('ASPECT', 'Aspect'),
      ],
    });
    const rows = (query: string) => shape(named, query).rows;

    // A prefix match outranks the other name's whole-word match.
    expect(rows('counter strike')).toEqual([
      'COUNTER_STRIKE_5',
      'BIG_COUNTER_STRIKE',
    ]);
    expect(rows('dragon  tracer')).toEqual(['DRAGON_TRACER']);
    // The id matches exactly too, one below the same match on a display name.
    for (const query of [
      'aspect-of-the-end',
      'aspect_of_the_end',
      'aspect of the end',
    ]) {
      expect(rows(query)).toEqual(['AOTE', 'ASPECT_OF_THE_END']);
    }
    // A trailing separator is trimmed with the whitespace around the query, so the
    // exact match survives.
    expect(rows('aspect-')).toEqual(['ASPECT', 'AOTE', 'ASPECT_OF_THE_END']);
  });

  it('targets a member named with separators, by variant word, id or name', () => {
    expect(shape(catalog, 'mithril-3').rows[0]).toContain(
      '*MITHRIL_GENERATOR_3',
    );
    expect(shape(catalog, 'mithril-3')).toEqual(shape(catalog, 'mithril 3'));
    // "dragon;4" is no variant word, so only the id names the member.
    const dragons = testCatalog({
      items: (['EPIC', 'LEGENDARY'] as const).map((rarity, offset) => ({
        ...item(`GOLDEN_DRAGON;${offset + 3}`, 'Golden Dragon', rarity),
        petType: 'GOLDEN_DRAGON',
      })),
    });
    expect(shape(dragons, 'golden_dragon;4').rows).toEqual([
      ['GOLDEN_DRAGON;3', '*GOLDEN_DRAGON;4'],
    ]);
    // "leg" and "ii" are two variant words, so they name nothing and only the name does.
    const legDay = testCatalog({
      items: [1, 2].map((tier) =>
        item(`LEG_DAY_GENERATOR_${tier}`, `Leg-Day Minion ${'I'.repeat(tier)}`),
      ),
    });
    expect(shape(legDay, 'leg day minion ii').rows).toEqual([
      ['LEG_DAY_GENERATOR_1', '*LEG_DAY_GENERATOR_2'],
    ]);
  });

  it('pages by rows, so a family never straddles two pages', () => {
    expect(shape(catalog, 'bee', 2, 0)).toEqual({
      rows: [['BEE;0', 'BEE;2', 'BEE;4'], 'BEEF'],
      nextOffset: 2,
    });
    expect(shape(catalog, 'bee', 2, 2)).toEqual({
      rows: ['BEEHIVE', 'BEE_MASK'],
      nextOffset: 4,
    });
    expect(shape(catalog, 'bee', 2, 6)).toEqual({ rows: [], nextOffset: null });
  });

  it('narrows to the chosen categories before paging, so pages stay full', () => {
    // Unfiltered, the first two rows are the Bee family and Beef.
    expect(shape(catalog, 'bee', 2, 0, { categories: ['item'] })).toEqual({
      rows: ['BEEF', 'BEEHIVE'],
      nextOffset: 2,
    });
    expect(shape(catalog, 'bee', 10, 0, { categories: ['pet'] }).rows).toEqual([
      ['BEE;0', 'BEE;2', 'BEE;4'],
    ]);
    // Several categories together keep any of them, ranked as one search.
    expect(
      shape(catalog, 'bee', 3, 0, { categories: ['item', 'pet'] }).rows,
    ).toEqual([['BEE;0', 'BEE;2', 'BEE;4'], 'BEEF', 'BEEHIVE']);
  });

  it('targets a variant only inside the chosen category', () => {
    expect(
      shape(catalog, 'leg bee', 10, 0, { categories: ['pet'] }).rows[0],
    ).toEqual(['BEE;0', 'BEE;2', '*BEE;4']);
    expect(
      shape(catalog, 'leg bee', 10, 0, { categories: ['item'] }).rows,
    ).toEqual(['LEGGINGS_OF_THE_BEE']);
  });

  it('narrows to the picked rarities, as alternatives and with categories as a conjunction', () => {
    // One Legendary Bee is left, so it is an item row.
    expect(
      shape(catalog, 'bee', 10, 0, { rarities: ['LEGENDARY'] }).rows,
    ).toEqual(['BEE;4']);
    expect(
      shape(catalog, 'bee', 10, 0, { rarities: ['COMMON', 'LEGENDARY'] }).rows,
    ).toEqual([['BEE;0', 'BEE;4']]);
    // Nothing Epic holds "bee" as written, so scattered letters match instead.
    expect(shape(catalog, 'bee', 10, 0, { rarities: ['EPIC'] }).rows).toEqual([
      'BLUE_WHALE;3',
    ]);
    expect(
      shape(catalog, 'bee', 10, 0, { categories: ['pet'], rarities: ['RARE'] })
        .rows,
    ).toEqual(['BEE;2']);
    // Unfiltered, the first two rows are the Bee family and Beef.
    expect(
      shape(catalog, 'bee', 2, 0, { rarities: ['EPIC', 'LEGENDARY'] }),
    ).toEqual({ rows: ['BEE;4'], nextOffset: null });
  });

  it('drops Admin and Unknown items whenever a tier is picked', () => {
    const odd = testCatalog({
      items: [
        item('ADMIN_BEE', 'Admin Bee', 'ADMIN'),
        item('UNKNOWN_BEE', 'Unknown Bee', 'UNKNOWN'),
        item('BEEF', 'Beef'),
      ],
    });
    const tiers = RARITIES.filter(
      (rarity) => rarity !== 'ADMIN' && rarity !== 'UNKNOWN',
    );
    expect(shape(odd, 'bee', 10, 0, { rarities: tiers }).rows).toEqual([
      'BEEF',
    ]);
  });

  it('targets a variant word only at a kept member, else matches as usual', () => {
    expect(
      shape(catalog, 'leg bee', 10, 0, { rarities: ['RARE', 'LEGENDARY'] })
        .rows,
    ).toEqual([['BEE;2', '*BEE;4'], 'LEGGINGS_OF_THE_BEE']);
    // Tier III is Epic, so nothing is targeted and the other tiers match as a typo.
    expect(
      shape(catalog, 'mithril 3', 10, 0, { rarities: ['RARE'] }).rows,
    ).toEqual([
      'MITHRIL',
      'MITHRIL_DRILL_3',
      ['MITHRIL_GENERATOR_1', 'MITHRIL_GENERATOR_2', 'MITHRIL_GENERATOR_12'],
    ]);
  });

  it('targets a member named by id only when it is kept, else matches as usual', () => {
    expect(
      shape(catalog, 'bee;4', 10, 0, { rarities: ['RARE', 'LEGENDARY'] })
        .rows[0],
    ).toEqual(['BEE;2', '*BEE;4']);
    expect(
      shape(catalog, 'bee;4', 10, 0, { rarities: ['COMMON', 'RARE'] }).rows[0],
    ).toEqual(['BEE;0', 'BEE;2']);
  });

  it('refuses a family whose members fall in different categories', () => {
    // A category filter keeps whole families, so a mixed one would leak members.
    const book = (id: string, extra: Partial<Item>): Item => ({
      ...item(id, 'Enchanted Book', 'COMMON'),
      lore: ['Combinable in Anvil', '', 'Smite I'],
      ...extra,
    });
    expect(() =>
      testCatalog({
        items: [book('SMITE;1', {}), book('SMITE;2', { petType: 'SMITE' })],
      }),
    ).toThrow('Family book:SMITE mixes');
  });

  it('treats a negative limit as none and a negative offset as zero', () => {
    expect(shape(catalog, 'bee', -1, 0)).toEqual({ rows: [], nextOffset: 0 });
    expect(shape(catalog, 'bee', 1, -3)).toEqual({
      rows: [['BEE;0', 'BEE;2', 'BEE;4']],
      nextOffset: 1,
    });
  });
});
