import { describe, expect, it } from 'vitest';
import { itemDetails } from './details.ts';
import type { ItemDetails } from './details.ts';

/**
 * Reads lore with an empty stat table, for the tests that check structure rather than
 * glyphs and colours.
 */
function unstyled(item: Parameters<typeof itemDetails>[0]): ItemDetails {
  return itemDetails(item, {});
}

/** `REAPER_SWORD`'s lore, as the snapshot holds it. */
const REAPER_SWORD = [
  'Damage: +120',
  'Strength: +100',
  'Intelligence: +200',
  'Gemstones: [\uE00D]',
  '',
  'Heal 10❤ per hit.',
  'Deal +200% damage to \uE084 Undead mobs.',
  'Gain +45☯ Combat Wisdom against \uE084',
  'Undead mobs.',
  '',
  'This item can be reforged!',
  '☠ Requires Zombie Slayer 6.',
  'EPIC SWORD',
];

/** `TITANIUM_DRILL_1`'s lore, as the snapshot holds it. */
const TITANIUM_DRILL_1 = [
  'Breaking Power 7',
  '',
  'Damage: +75',
  'Mining Speed: +700',
  'Mining Fortune: +25',
  '',
  'Fuel Tank: Not Installed',
  'Increases fuel capacity with part',
  'installed.',
  '',
  'Drill Engine: Not Installed',
  'Increases \uE015 Mining Speed with part',
  'installed.',
  '',
  'Upgrade Module: Not Installed',
  'Applies a passive upgrade with part',
  'installed.',
  '',
  'Apply Drill Parts to this Drill by',
  'talking to a Drill Mechanic!',
  '',
  'Fuel: 3,000/3k',
  '',
  'This item can be reforged!',
  '❣ Requires Heart of the Mountain Tier 5.',
  'EPIC DRILL',
];

/** `ARMADILLO;2`'s lore, as the snapshot holds it. */
const ARMADILLO_2 = [
  'Mining Mount',
  '',
  'Defense: +{DEFENSE}',
  '',
  'Ridable',
  'Right-click your summoned pet to',
  'ride it! Moves faster based on your',
  '\uE022 Speed.',
  '',
  'Tunneller',
  'While in the Crystal Hollows, this Pet',
  'breaks all blocks in its path using',
  'your held item.',
  '',
  'Rolling Miner',
  'Every {0} seconds, the next',
  'Gemstone you mine gives 2x drops',
  '',
  'Right-click to add this pet to your pet menu!',
  '',
  'Can be upgraded at Kat in The Hub!',
  'RARE',
];

/** `ASPECT_OF_THE_END`'s lore, as the snapshot holds it. */
const ASPECT_OF_THE_END = [
  'Damage: +100',
  'Strength: +100',
  'Gemstones: [\uE003]',
  '',
  'Ability: Instant Transmission  RIGHT CLICK',
  'Teleport 8 blocks ahead of you and',
  'gain +50 \uE022 Speed for 3 seconds.',
  'Mana Cost: 50\uE003',
  '',
  'This item can be reforged!',
  'RARE SWORD',
];

/** `AXE_OF_THE_SHREDDED`'s lore, as the snapshot holds it. */
const AXE_OF_THE_SHREDDED = [
  'Damage: +140',
  'Strength: +115',
  'Gemstones: [\uE00D] [⚔]',
  '',
  'Heal 25❤ per hit.',
  'Deal +250% damage to \uE084 Undead mobs.',
  'Gain +45☯ Combat Wisdom against \uE084',
  'Undead mobs.',
  '',
  'Ability: Throw  RIGHT CLICK',
  'Throw your Halberd, damaging all',
  'enemies in its path, dealing 10% melee',
  'damage. Consecutive throws cost 2x',
  'more mana and deal 2x more damage',
  'than the previous. (max 16x)',
  'Mana Cost: 20\uE003',
  '',
  'This item can be reforged!',
  '☠ Requires Zombie Slayer 8.',
  'LEGENDARY SWORD',
];

/** `SHADY_RING`'s lore: both markers sit in the paragraph that precedes the rarity line. */
const SHADY_RING = [
  'Accessory Power: +5',
  '',
  'Get 1% off on most shops.',
  '',
  '* Soulbound *',
  'Works while in Accessory Bag!',
  'UNCOMMON ACCESSORY',
];

/** `LIFE_STEAL;3`'s lore, as the snapshot holds it. */
const LIFE_STEAL_3 = [
  'Combinable in Anvil',
  '',
  'Life Steal III',
  'Heal 7.2❤ every time you hit a mob.',
  '',
  'Source:',
  'I-III: Enchantment Table',
  'IV: Spooky Festival',
  'IV-V: Experiments',
  'IV-V: Bazaar',
  '',
  'Applied To:',
  '- Sword',
  '- Fishing Weapon',
  '- Longsword',
  '- Gauntlet',
  '',
  'Conflicts:',
  '- Drain',
  '- Mana Steal',
  '',
  'COMMON',
];

/** `OBSIDIAN_TABLET`'s lore, as the snapshot holds it, trimmed to one stat per list. */
const OBSIDIAN_TABLET = [
  'Combine x9 of this item at the',
  'Thaumaturgist in the Hub to unlock the',
  'Mythical power.',
  '',
  'At 250 Accessory Power:',
  '+55.08 Health',
  '+39.34 Defense',
  '',
  'Unique Power Bonus:',
  '+40 Strength',
  '',
  '❣ Requires Combat Skill 20.',
  '',
  'RARE POWER STONE',
];

/** The stat table entries the stat list tests use, as the snapshot holds them. */
const LISTED_STATS = {
  Health: { glyph: '', colour: 'c' },
  Defense: { glyph: '', colour: 'a' },
  Strength: { glyph: '', colour: 'c' },
  Ferocity: { glyph: '', colour: 'c' },
  Intelligence: { glyph: '', colour: 'b' },
} as const;

/** `REVENANT_CATALYST`'s lore, as the snapshot holds it. */
const REVENANT_CATALYST = [
  'Drops rarely from Revenant Horror',
  'when you are at least Zombie Slayer',
  'LVL 6.',
  '',
  'Catalysts upgrade other items!',
  '',
  'Right-click to view recipes!',
  '',
  'EPIC',
];

describe('itemDetails', () => {
  it('reads Breaking Power, and stats across the opening paragraphs, until a paragraph holds other text', () => {
    expect(unstyled({ lore: TITANIUM_DRILL_1 }).stats).toEqual([
      { label: 'Breaking Power', value: '7' },
      { label: 'Damage', value: '+75' },
      { label: 'Mining Speed', value: '+700' },
      { label: 'Mining Fortune', value: '+25' },
    ]);
  });

  it("skips a pet's kind line and keeps its stat placeholders as written", () => {
    const details = unstyled({
      lore: ARMADILLO_2,
      petType: 'ARMADILLO',
    });
    expect(details.stats).toEqual([{ label: 'Defense', value: '+{DEFENSE}' }]);
    expect(details.blocks[0]).toEqual({
      kind: 'text',
      body: 'Ridable Right-click your summoned pet to ride it! Moves faster based on your \uE022 Speed.',
    });
  });

  it("carries a pet's values, and no item without them has any", () => {
    const petLevels = {
      min: 1,
      max: 100,
      values: {
        DEFENSE: { atMin: 2, atMax: 200 },
        '0': { atMin: 59.8, atMax: 40 },
      },
    };
    expect(
      unstyled({ lore: ARMADILLO_2, petType: 'ARMADILLO', petLevels }).pet,
    ).toEqual(petLevels);
    expect(unstyled({ lore: REAPER_SWORD })).not.toHaveProperty('pet');
  });

  it('keeps an opening line of a non-pet as text', () => {
    const details = unstyled({ lore: ARMADILLO_2 });
    expect(details.stats).toEqual([]);
    expect(details.blocks[0]).toEqual({ kind: 'text', body: 'Mining Mount' });
  });

  it('keeps a stat-shaped line after the opening as text', () => {
    expect(unstyled({ lore: TITANIUM_DRILL_1 }).blocks.at(-1)).toEqual({
      kind: 'text',
      body: 'Fuel: 3,000/3k',
    });
  });

  it('reads the stats that open the lore', () => {
    expect(unstyled({ lore: REAPER_SWORD }).stats).toEqual([
      { label: 'Damage', value: '+120' },
      { label: 'Strength', value: '+100' },
      { label: 'Intelligence', value: '+200' },
    ]);
  });

  it("gives each stat the stat table's glyph and colour, and a stat the table lacks neither", () => {
    const stats = {
      Damage: { glyph: '', colour: 'c' },
      Intelligence: { colour: 'b' },
    } as const;
    expect(itemDetails({ lore: REAPER_SWORD }, stats).stats).toEqual([
      { label: 'Damage', value: '+120', glyph: '', colour: 'c' },
      { label: 'Strength', value: '+100' },
      { label: 'Intelligence', value: '+200', colour: 'b' },
    ]);
  });

  it('reads gemstone slots, reforging and requirements as tags, wherever they stand', () => {
    expect(unstyled({ lore: REAPER_SWORD }).tags).toEqual([
      { kind: 'gem-slots', count: 1 },
      { kind: 'reforgeable' },
      { kind: 'requirement', text: 'Zombie Slayer 6' },
    ]);
  });

  it.each([
    ['without a symbol', 'Requires Combat Skill 20.', 'Combat Skill 20'],
    [
      'without a full stop',
      '❣ Requires Heart of the Mountain Tier 5',
      'Heart of the Mountain Tier 5',
    ],
  ])('reads a requirement %s', (_, line, text) => {
    expect(unstyled({ lore: [line] }).tags).toEqual([
      { kind: 'requirement', text },
    ]);
  });

  it('keeps a sentence that only contains "Requires" as text', () => {
    const lore = ['Also Requires a key.'];
    expect(unstyled({ lore }).blocks).toEqual([
      { kind: 'text', body: 'Also Requires a key.' },
    ]);
  });

  it("reads a requirement wrapped onto the next line whole, as Crypt Witherlord armour's", () => {
    const lore = [
      'This item can be reforged!',
      '❣ Requires Catacombs Skill',
      '18.',
    ];
    expect(unstyled({ lore })).toMatchObject({
      tags: [
        { kind: 'reforgeable' },
        { kind: 'requirement', text: 'Catacombs Skill 18' },
      ],
      blocks: [],
    });
  });

  it("reads a requirement no sentence end follows alone, as a rune's above its item kind", () => {
    expect(unstyled({ lore: ['Requires level 0', 'Helmet'] })).toMatchObject({
      tags: [{ kind: 'requirement', text: 'level 0' }],
      blocks: [{ kind: 'text', body: 'Helmet' }],
    });
  });

  it.each([
    [
      'runs on into another sentence',
      [
        'Place this minion and it will start',
        'generating and chopping acacia logs!',
        'Requires an open area to place',
        'trees. Minions also work when you',
        'are offline!',
      ],
      'Place this minion and it will start generating and chopping acacia logs!\nRequires an open area to place trees. Minions also work when you are offline!',
    ],
    [
      'heads a list',
      [
        '❣ Requires Any of the following:',
        ' - Heart of the Mountain Tier 1',
        ' - Stranded Profile',
        '.',
      ],
      '❣ Requires Any of the following:\n- Heart of the Mountain Tier 1\n- Stranded Profile .',
    ],
  ])('keeps a requirement that %s as text, whole', (_, lore, body) => {
    expect(unstyled({ lore })).toMatchObject({
      tags: [],
      blocks: [{ kind: 'text', body }],
    });
  });

  it.each([
    [
      'after a heading ending in ":"',
      ['Garden Requirements:', '- Garden XV (15)', '- 100 Visitors served'],
      'Garden Requirements:\n- Garden XV (15)\n- 100 Visitors served',
    ],
    [
      'but not on a wrapped dash',
      ['Stinks up your entire accessory bag', '- somebody forgot.'],
      'Stinks up your entire accessory bag - somebody forgot.',
    ],
  ])('breaks a text before each list item %s', (_, lore, body) => {
    expect(unstyled({ lore }).blocks).toEqual([{ kind: 'text', body }]);
  });

  it.each([
    ['EPIC SWORD', 'Sword'],
    ['EPIC DUNGEON SWORD', 'Dungeon Sword'],
    ['LEGENDARY MOUNT', 'Mount'],
    ['VERY SPECIAL HATCESSORY', 'Hatcessory'],
    ['ULTIMATE COSMETIC', 'Cosmetic'],
    ['RARE', ''],
    ['ADMIN', ''],
  ])('takes the type from a closing rarity line %s', (line, type) => {
    const details = unstyled({ lore: ['A line of lore.', '', line] });
    expect(details.type).toBe(type);
    expect(details.blocks).toEqual([{ kind: 'text', body: 'A line of lore.' }]);
  });

  it('leaves a closing line that names no rarity in the lore, with no type', () => {
    const details = unstyled({ lore: ['Sells axes.', 'NOT A RARITY'] });
    expect(details.type).toBe('');
    expect(details.blocks).toEqual([
      { kind: 'text', body: 'Sells axes.\nNOT A RARITY' },
    ]);
  });

  it('keeps the paragraphs after the stats as text, breaking only where a line ends a sentence', () => {
    expect(unstyled({ lore: REAPER_SWORD }).blocks).toEqual([
      {
        kind: 'text',
        body: 'Heal 10❤ per hit.\nDeal +200% damage to \uE084 Undead mobs.\nGain +45☯ Combat Wisdom against \uE084 Undead mobs.',
      },
    ]);
  });

  it('reads an ability from its heading: name, trigger in sentence case and effect', () => {
    expect(
      unstyled({
        lore: [
          'Ability: Instant Transmission  RIGHT CLICK',
          'Teleport ahead.',
          'Then rest.',
        ],
      }).blocks,
    ).toEqual([
      {
        kind: 'ability',
        trigger: 'Right click',
        name: 'Instant Transmission',
        body: 'Teleport ahead.\nThen rest.',
        costs: [],
      },
    ]);
  });

  it.each([
    ['SNEAK RIGHT CLICK', 'Sneak right click'],
    ['ON SHOOT', 'On shoot'],
    ['CLICK', 'Click'],
  ])('reads the trigger %s as %s', (written, trigger) => {
    const [block] = unstyled({
      lore: [`Ability: Volley  ${written}`, 'Fire.'],
    }).blocks;
    expect(block).toMatchObject({ kind: 'ability', name: 'Volley', trigger });
  });

  it.each([
    ['has no trigger', 'Ability: Throw'],
    ['has trailing spaces but no trigger', 'Ability: Throw   '],
    ['has capitals after one space only', 'Ability: Call of the DEEP'],
  ])('falls back to the trigger Ability when the heading %s', (_, heading) => {
    const [block] = unstyled({ lore: [heading, 'Fire.'] }).blocks;
    expect(block).toMatchObject({
      kind: 'ability',
      trigger: 'Ability',
      name: heading.slice('Ability: '.length).trim(),
    });
  });

  it('reads an item ability like an ability', () => {
    expect(
      unstyled({ lore: ['Item Ability: Warp  SNEAK', 'Blink.'] }).blocks,
    ).toEqual([
      {
        kind: 'ability',
        trigger: 'Sneak',
        name: 'Warp',
        body: 'Blink.',
        costs: [],
      },
    ]);
  });

  it.each([
    [
      'Full Set Bonus',
      'Full Set Bonus: One with the Fish (0/4)',
      'One with the Fish',
    ],
    ['Piece Bonus', 'Piece Bonus: Enderman Bulwark', 'Enderman Bulwark'],
  ])(
    'reads a %s with the heading as its trigger and no piece counter in its name',
    (trigger, heading, name) => {
      expect(unstyled({ lore: [heading, 'Breathe.'] }).blocks).toEqual([
        { kind: 'ability', trigger, name, body: 'Breathe.', costs: [] },
      ]);
    },
  );

  it('keeps a trigger-looking run of capitals in a set bonus name', () => {
    const [block] = unstyled({
      lore: ['Full Set Bonus: Strong  RIGHT CLICK (2/4)', 'Hit.'],
    }).blocks;
    expect(block).toMatchObject({
      trigger: 'Full Set Bonus',
      name: 'Strong  RIGHT CLICK',
    });
  });

  it('keeps a Tiered Bonus as text', () => {
    expect(
      unstyled({ lore: ['Tiered Bonus: Deep Sea Diver (0/4)', 'Dive.'] })
        .blocks,
    ).toEqual([
      { kind: 'text', body: 'Tiered Bonus: Deep Sea Diver (0/4) Dive.' },
    ]);
  });

  it('keeps a paragraph that holds a heading after other text as text', () => {
    const lore = [
      'Increase the damage you deal with',
      'Full Set Bonus: Skeleton Master (0/4)',
      'Shoot.',
    ];
    expect(unstyled({ lore }).blocks).toEqual([
      { kind: 'text', body: lore.join(' ') },
    ]);
  });

  it('takes the cost lines out of the effect, values as written, in lore order', () => {
    const lore = [
      'Ability: Drain  RIGHT CLICK',
      'Mana Cost: 50\uE003',
      'Hit hard.',
      'Cooldown: 5s',
      'Soulflow Cost: 3',
      'Health Cost: 10% of max',
      'Vitality Cost: 20\uE003',
      'Coin Cost: 1,000',
      'Upkeep Cost: 5',
    ];
    expect(unstyled({ lore }).blocks).toEqual([
      {
        kind: 'ability',
        trigger: 'Right click',
        name: 'Drain',
        body: 'Hit hard.\nUpkeep Cost: 5',
        costs: [
          { label: 'Mana Cost', value: '50\uE003' },
          { label: 'Cooldown', value: '5s' },
          { label: 'Soulflow Cost', value: '3' },
          { label: 'Health Cost', value: '10% of max' },
          { label: 'Vitality Cost', value: '20\uE003' },
          { label: 'Coin Cost', value: '1,000' },
        ],
      },
    ]);
  });

  it('is not read as stats when an ability opens the lore, and ends the stats run', () => {
    const details = unstyled({
      lore: ['Ability: Zap  LEFT CLICK', 'Mana Cost: 10', '', 'Damage: +5'],
    });
    expect(details.stats).toEqual([]);
    expect(details.blocks).toEqual([
      {
        kind: 'ability',
        trigger: 'Left click',
        name: 'Zap',
        body: '',
        costs: [{ label: 'Mana Cost', value: '10' }],
      },
      { kind: 'text', body: 'Damage: +5' },
    ]);
  });

  it('leaves a pet ability headed by its bare name as text', () => {
    expect(
      unstyled({ lore: ARMADILLO_2, petType: 'ARMADILLO' }).blocks.map(
        (block) => block.kind,
      ),
    ).toEqual(['text', 'text', 'text']);
  });

  it('reads the Aspect of the End as one ability with its mana cost', () => {
    expect(unstyled({ lore: ASPECT_OF_THE_END }).blocks).toEqual([
      {
        kind: 'ability',
        trigger: 'Right click',
        name: 'Instant Transmission',
        body: 'Teleport 8 blocks ahead of you and gain +50 \uE022 Speed for 3 seconds.',
        costs: [{ label: 'Mana Cost', value: '50\uE003' }],
      },
    ]);
  });

  it('reads the Halberd of the Shredded as a text block, then its Throw ability', () => {
    const { blocks } = unstyled({ lore: AXE_OF_THE_SHREDDED });
    expect(blocks.map((block) => block.kind)).toEqual(['text', 'ability']);
    expect(blocks[1]).toMatchObject({ trigger: 'Right click', name: 'Throw' });
  });

  it('counts every bracket group of a gemstone line', () => {
    expect(unstyled({ lore: ['Gemstones: [] [⚔] []'] }).tags).toEqual([
      { kind: 'gem-slots', count: 3 },
    ]);
  });

  it.each([
    ['* Soulbound *', 'soulbound'],
    ['* Co-op Soulbound *', 'co-op-soulbound'],
    ['Consumed on use', 'consumed-on-use'],
    ['Works while in Accessory Bag!', 'accessory-bag'],
    ['Combinable in Anvil', 'combinable-in-anvil'],
    ['Collection Item', 'collection-item'],
    ['Can be upgraded at Kat in The Hub!', 'upgradable-at-kat'],
    ['This skin is animated!', 'animated-skin'],
  ] as const)(
    'reads "%s" as a marker, even inside a paragraph of text',
    (line, marker) => {
      const { tags, blocks } = unstyled({
        lore: ['Some text.', line, 'More text.'],
      });
      expect(tags).toEqual([{ kind: 'marker', marker }]);
      expect(blocks).toEqual([
        { kind: 'text', body: 'Some text.\nMore text.' },
      ]);
    },
  );

  it('keeps a sentence that only mentions a marker as text', () => {
    const { tags, blocks } = unstyled({
      lore: ['This item is consumed on use.'],
    });
    expect(tags).toEqual([]);
    expect(blocks).toHaveLength(1);
  });

  it('reads an Applied To list and a Conflicts list as one tag each', () => {
    const { tags, blocks } = unstyled({
      lore: ['Applied To:', '- Sword', '- Bow', '', 'Conflicts:', '- Drain'],
    });
    expect(tags).toEqual([
      { kind: 'applies-to', targets: ['Sword', 'Bow'] },
      { kind: 'conflicts', with: ['Drain'] },
    ]);
    expect(blocks).toEqual([]);
  });

  it('keeps a list that mixes "- " lines with plain lines as text', () => {
    const { tags, blocks } = unstyled({
      lore: ['Applied To:', '- Sword', 'and more'],
    });
    expect(tags).toEqual([]);
    expect(blocks).toEqual([
      { kind: 'text', body: 'Applied To:\n- Sword and more' },
    ]);
  });

  it('keeps a Source paragraph as text', () => {
    expect(
      unstyled({ lore: ['Source:', 'I-III: Enchantment Table'] }).blocks,
    ).toEqual([{ kind: 'text', body: 'Source: I-III: Enchantment Table' }]);
  });

  it.each([
    ['Right-click to open!'],
    ['Left-click to consume!'],
    ['Shift Right-click to move all!'],
    ['Right-click to send to Hunting Box!', 'Shift Right-click to move all!'],
    ['Right-click on your summoned pet to', 'apply this skin!'],
  ])('drops the control hint %j whole', (...hint) => {
    const { tags, blocks } = unstyled({
      lore: ['Real text.', '', ...hint, '', 'Other text.'],
    });
    expect(tags).toEqual([]);
    expect(blocks).toEqual([
      { kind: 'text', body: 'Real text.' },
      { kind: 'text', body: 'Other text.' },
    ]);
  });

  it.each([
    'Right-click to consume! (Requires active Booster Cookie)',
    'Right-click to open this bundle containing 5 enchanted books.',
    'Right-click to consume',
    // A click sentence can be the only place the lore says what an item does.
    'Right-click on any log on your island to turn it into a 6 sided log!',
    'Right-click to point towards the nearest Relic!',
    'Right-click to toggle the campfire!',
    'Left-click to pick animal!',
  ])(
    'keeps a click paragraph that says more than which click, "%s", as text',
    (line) => {
      expect(unstyled({ lore: [line] }).blocks).toEqual([
        { kind: 'text', body: line },
      ]);
    },
  );

  it('keeps an empty Applied To heading as text', () => {
    expect(unstyled({ lore: ['Applied To:'] })).toMatchObject({
      tags: [],
      blocks: [{ kind: 'text', body: 'Applied To:' }],
    });
  });

  it('keeps a click mentioned after other text in a paragraph', () => {
    expect(
      unstyled({ lore: ['Use it.', 'Right-click to open!'] }).blocks,
    ).toEqual([{ kind: 'text', body: 'Use it.\nRight-click to open!' }]);
  });

  it('drops the redundant "Reforge Stone" line but keeps the rest of its paragraph', () => {
    expect(unstyled({ lore: ['Reforge Stone', 'Some text.'] }).blocks).toEqual([
      { kind: 'text', body: 'Some text.' },
    ]);
  });

  it('does not end the opening stats by dropping a paragraph', () => {
    expect(
      unstyled({
        lore: ['Right-click to open!', '', 'Damage: +5', '', '* Soulbound *'],
      }).stats,
    ).toEqual([{ label: 'Damage', value: '+5' }]);
  });

  it("reads the Shady Ring's markers from the paragraph before its rarity line", () => {
    const { tags, blocks } = unstyled({ lore: SHADY_RING });
    expect(tags).toEqual([
      { kind: 'marker', marker: 'soulbound' },
      { kind: 'marker', marker: 'accessory-bag' },
    ]);
    expect(blocks).toEqual([
      { kind: 'text', body: 'Get 1% off on most shops.' },
    ]);
  });

  it('reads Life Steal III as a marker and two lists, and keeps its sources as text', () => {
    const { tags, blocks } = unstyled({ lore: LIFE_STEAL_3 });
    expect(tags).toEqual([
      { kind: 'marker', marker: 'combinable-in-anvil' },
      {
        kind: 'applies-to',
        targets: ['Sword', 'Fishing Weapon', 'Longsword', 'Gauntlet'],
      },
      { kind: 'conflicts', with: ['Drain', 'Mana Steal'] },
    ]);
    expect(blocks.map((block) => block.kind)).toEqual(['text', 'text']);
  });

  it('reads a lore of one marker as a Collection item tag with no block', () => {
    expect(unstyled({ lore: ['Collection Item', '', 'UNCOMMON ORE'] })).toEqual(
      {
        type: 'Ore',
        stats: [],
        tags: [{ kind: 'marker', marker: 'collection-item' }],
        blocks: [],
      },
    );
  });

  it("lists a power stone's stat lines under their headings, with the stat table's looks", () => {
    expect(itemDetails({ lore: OBSIDIAN_TABLET }, LISTED_STATS).blocks).toEqual(
      [
        {
          kind: 'text',
          body: 'Combine x9 of this item at the Thaumaturgist in the Hub to unlock the Mythical power.',
        },
        {
          kind: 'stats',
          title: 'At 250 Accessory Power:',
          stats: [
            { label: 'Health', value: '+55.08', glyph: '', colour: 'c' },
            { label: 'Defense', value: '+39.34', glyph: '', colour: 'a' },
          ],
        },
        {
          kind: 'stats',
          title: 'Unique Power Bonus:',
          stats: [{ label: 'Strength', value: '+40', glyph: '', colour: 'c' }],
        },
      ],
    );
  });

  it("titles a stat list with its paragraph's text before it, and reads on after it as text", () => {
    const lore = [
      'Hive',
      'For each player within 25 blocks:',
      '+{0} Intelligence',
      '+5%  Ferocity',
      'Max 15 players',
    ];
    expect(itemDetails({ lore }, LISTED_STATS).blocks).toEqual([
      {
        kind: 'stats',
        title: 'Hive For each player within 25 blocks:',
        stats: [
          {
            label: 'Intelligence',
            value: '+{0}',
            glyph: '',
            colour: 'b',
          },
          { label: 'Ferocity', value: '+5%', glyph: '', colour: 'c' },
        ],
      },
      { kind: 'text', body: 'Max 15 players' },
    ]);
  });

  it("reads a stat whose label leads with its old symbol as the stat, with the table's look", () => {
    expect(
      itemDetails({ lore: ['❤ Health: 55,000'] }, LISTED_STATS).stats,
    ).toEqual([{ label: 'Health', value: '55,000', ...LISTED_STATS.Health }]);
  });

  it("keeps a mob's type lines as text, not as stats", () => {
    // `BONZO_BOSS`'s first two paragraphs, as the snapshot holds them, the second line
    // relabelled to cover the label's other spelling.
    const lore = [
      'Mob Types: \uE07B Humanoid, \uE073 Arcane (Phase 1)',
      'Mob types: \uE084 Undead, \uE073 Arcane (Phase 2)',
      '',
      "Involved in the dark arts due to his parents'",
      'insistence. Originally worked as a Circus clown.',
    ];
    expect(itemDetails({ lore }, LISTED_STATS)).toMatchObject({
      stats: [],
      blocks: [
        {
          kind: 'text',
          body: 'Mob Types: \uE07B Humanoid, \uE073 Arcane (Phase 1) Mob types: \uE084 Undead, \uE073 Arcane (Phase 2)',
        },
        {
          kind: 'text',
          body: "Involved in the dark arts due to his parents' insistence. Originally worked as a Circus clown.",
        },
      ],
    });
  });

  it.each([
    ['a sentence that contains a stat', 'Gain +{0}%  Ferocity.'],
    ['a stat the table lacks', '+12h Alchemy Level'],
    ["a glyph other than the table's", '+1x Strength'],
  ])('keeps %s as text', (_, line) => {
    expect(
      itemDetails({ lore: ['Merciless Swipe', line] }, LISTED_STATS).blocks,
    ).toEqual([{ kind: 'text', body: `Merciless Swipe ${line}` }]);
  });

  it("drops the Revenant Catalyst's recipes hint and keeps its text", () => {
    expect(
      unstyled({ lore: REVENANT_CATALYST }).blocks.map((block) =>
        block.kind === 'text' ? block.body : '',
      ),
    ).toEqual([
      'Drops rarely from Revenant Horror when you are at least Zombie Slayer LVL 6.',
      'Catalysts upgrade other items!',
    ]);
  });
});
