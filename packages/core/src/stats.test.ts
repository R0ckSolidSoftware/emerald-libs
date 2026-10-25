import { describe, expect, it } from 'vitest';
import { packStatSymbols } from './stats.ts';

/** The stat table entries these tests use, as the snapshot holds them. */
const TABLE = {
  Damage: { glyph: '', colour: 'c' },
  Strength: { glyph: '', colour: 'c' },
  Health: { glyph: '', colour: 'c' },
  'Combat Wisdom': { glyph: '☯', colour: '3' },
} as const;

describe('packStatSymbols', () => {
  it('redraws one symbol as the glyph of whichever stat it marks, across a line break too', () => {
    // `ENDER_DRAGON;4`'s lore, as the snapshot holds it.
    expect(
      packStatSymbols(
        ['sword by {1} ❁ Damage and {2} ❁', 'Strength.', 'Gain +5❤ Health.'],
        TABLE,
      ),
    ).toEqual([
      'sword by {1}  Damage and {2} ',
      'Strength.',
      'Gain +5 Health.',
    ]);
  });

  it.each([
    [
      'before a word that is no stat',
      ['Deal 200% more damage to ⊙ Ender', 'mobs.'],
    ],
    ["that is already its stat's symbol", ['Gain +45☯ Combat Wisdom.']],
    [
      "ending a line above another line's label",
      ['Health: 500❤', 'Damage: 15 per second'],
    ],
  ])('keeps a symbol %s', (_, lore) => {
    expect(packStatSymbols(lore, TABLE)).toEqual(lore);
  });
});
