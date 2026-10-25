import { expect, it } from 'vitest';
import { itemGlyphs } from './glyphs.ts';

it('carries both the old stat symbol, for the lore as written, and the pack glyph it is redrawn as', () => {
  const glyph = { width: 14, height: 14 };
  const glyphs = {
    '❁': { ...glyph, assetId: 'a'.repeat(64) },
    '': { ...glyph, assetId: 'b'.repeat(64) },
  };
  expect(
    itemGlyphs(
      {
        displayName: 'Ender Dragon',
        lore: ['Buffs the sword by 50 ❁ Damage.'],
      },
      { stats: [] },
      { glyphs, stats: { Damage: { glyph: '', colour: 'c' } } },
    ),
  ).toEqual({ '❁': glyphs['❁'], '': { ...glyphs[''], colour: 'c' } });
});
