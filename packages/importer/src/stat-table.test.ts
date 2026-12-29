import { describe, expect, it } from 'vitest';
import { stripDecoration } from './formatting.ts';
import { statTable } from './stat-table.ts';
import type { StatSource } from './stat-table.ts';

/**
 * Builds an item file whose lore is the given raw lines.
 *
 * @param file - The file's name.
 * @param rawLore - The lore, with formatting codes.
 * @returns The source, its parsed lore stripped as the import strips it.
 */
function source(file: string, rawLore: string[]): StatSource {
  return { file, item: { lore: rawLore.map(stripDecoration) }, rawLore };
}

/** A glyph table drawing the font symbols these tests use, as Minecraft's font does. */
const FONT_SYMBOLS = {
  '☯': 'c'.repeat(64),
  '❁': 'd'.repeat(64),
  '❣': 'e'.repeat(64),
  '❤': '1'.repeat(64),
  '🦴': 'f'.repeat(64),
};

describe('statTable', () => {
  it('rejects a tie between two pack glyphs, naming both', () => {
    const sources = [
      source('RING', [
        '§7Strength: §c+5',
        '',
        'Grants +5 Strength and +5 Strength.',
      ]),
    ];

    expect(() =>
      statTable(sources, { '': 'a'.repeat(64), '': 'b'.repeat(64) }),
    ).toThrow(
      'Stat Strength is preceded by U+E00D () and U+E00E () equally often',
    );
  });

  it('rejects a tie between two font symbols, naming both', () => {
    const sources = [
      source('RING', [
        '§7Strength: §c+5',
        '',
        'Grants +5❁ Strength and +5☯ Strength.',
      ]),
    ];

    expect(() => statTable(sources, FONT_SYMBOLS)).toThrow(
      'Stat Strength is preceded by U+262F (☯) and U+2741 (❁) equally often',
    );
  });

  it('takes no private-use character outside the glyph table as a pack glyph', () => {
    const sources = [
      source('RING', [
        '§7Strength: §c+5',
        '',
        'Grants +5 Strength, +5 Strength and +5❁ Strength.',
      ]),
    ];

    expect(statTable(sources, FONT_SYMBOLS).stats['Strength']).toEqual({
      glyph: '❁',
      colour: 'c',
    });
  });

  it('takes a symbol outside the Basic Multilingual Plane whole, directly or one space before the name', () => {
    const sources = [
      source('RING', [
        '§7Strength: §c+5',
        '',
        'Grants +5🦴Strength and +5🦴 Strength.',
      ]),
    ];

    expect(statTable(sources, FONT_SYMBOLS).stats['Strength']).toEqual({
      glyph: '🦴',
      colour: 'c',
    });
  });

  it('takes no symbol the glyph table lacks', () => {
    const sources = [
      source('RING', ['§7Strength: §c+5', '', 'Grants +5♣ Strength.']),
    ];

    expect(statTable(sources, FONT_SYMBOLS).stats['Strength']).toEqual({
      colour: 'c',
    });
  });

  it('gives Breaking Power, which has no `Name: value` line, no colour', () => {
    const sources = [
      source('DRILL', ['§8Breaking Power 4', '§7Damage: §c+75']),
    ];

    expect(statTable(sources, FONT_SYMBOLS).stats).toEqual({
      'Breaking Power': {},
      Damage: { colour: 'c' },
    });
  });

  it('records `❤ Health: …` as Health, with ❤ counting toward its glyph', () => {
    const sources = [source('MOB', ['§c❤ Health: §a55,000'])];

    expect(statTable(sources, FONT_SYMBOLS).stats).toEqual({
      Health: { glyph: '❤' },
    });
  });

  it('records a stat written after a game font glyph by its name alone', () => {
    // U+E010 stands for a resource pack's own glyph, a private-use character.
    const sources = [source('MOB', ['§c Health: §a55,000'])];

    expect(Object.keys(statTable(sources, FONT_SYMBOLS).stats)).toEqual([
      'Health',
    ]);
  });

  it('takes no colour from a `❤ Health: …` line', () => {
    const sources = [
      source('RING', ['§7Health: §c+5']),
      source('MOB', ['§7❤ Health: §a55,000']),
      source('BOSS', ['§7❤ Health: §a900,000']),
    ];

    const { stats, skipped } = statTable(sources, FONT_SYMBOLS);

    expect(stats['Health']).toEqual({ glyph: '❤', colour: 'c' });
    expect(skipped).toEqual([]);
  });

  it('counts a symbol for the longest stat name that follows it', () => {
    const sources = [
      source('RING', [
        '§7Health: §c+5',
        '§7Health Regen: §c+2',
        '',
        'Grants +2❣ Health Regen.',
      ]),
    ];

    const { stats } = statTable(sources, FONT_SYMBOLS);

    expect(stats['Health Regen']).toEqual({ glyph: '❣', colour: 'c' });
    expect(stats['Health']).toEqual({ colour: 'c' });
  });
});
