import { describe, expect, it } from 'vitest';
import { syntheticArchive } from './archive-fixture.test-helper.ts';
import { fontDigits, fontGlyphs } from './glyphs.ts';
import { resourceArchive } from './resources.ts';

/**
 * Builds resources whose pack font has the given providers over a Minecraft font that draws
 * a staff ⚚ and a heart ❤, then the digits.
 *
 * @param providers - The pack font's providers.
 * @returns The resources.
 */
function resourcesWith(providers: unknown[]) {
  return resourceArchive([
    syntheticArchive({
      'assets/minecraft/font/default.json': JSON.stringify({ providers }),
      'assets/minecraft/textures/staff.png': new Uint8Array([1]),
      'assets/minecraft/font/include/default.json': JSON.stringify({
        providers: [
          {
            type: 'bitmap',
            file: 'minecraft:font/nonlatin_european.png',
            ascent: 7,
            chars: ['⚚❤'],
          },
          {
            type: 'bitmap',
            file: 'minecraft:font/ascii.png',
            ascent: 7,
            chars: ['0123456789'],
          },
        ],
      }),
      'assets/minecraft/textures/font/nonlatin_european.png': new Uint8Array([
        1,
      ]),
      'assets/minecraft/textures/font/ascii.png': new Uint8Array([1]),
    }),
  ]);
}

const unifont = new Map([
  [0x269a, '1'.repeat(32)],
  [0x2764, '2'.repeat(32)],
]);

describe('fontGlyphs', () => {
  it('leaves a character a pack provider draws at an ordinary code point to the pack', () => {
    const staff = {
      type: 'bitmap',
      file: 'minecraft:staff.png',
      ascent: 7,
      chars: ['⚚'],
    };
    expect(
      fontGlyphs(resourcesWith([staff]), unifont, ['⚚ ❤']).map(
        ({ char, source }) => [char, source],
      ),
    ).toEqual([['❤', 'minecraft']]);
  });

  it('refuses a malformed bitmap provider', () => {
    const malformed = { type: 'bitmap', file: 'minecraft:staff.png' };
    expect(() =>
      fontGlyphs(resourcesWith([malformed]), unifont, ['❤']),
    ).toThrow(/minecraft:default.*malformed/);
  });
});

describe('fontDigits', () => {
  const sheet = {
    type: 'bitmap',
    file: 'minecraft:staff.png',
    ascent: 7,
    chars: ['7'],
  };

  it('follows a digit on a pack glyph sheet, which stays out of the item glyphs', () => {
    const resources = resourcesWith([sheet]);
    expect(fontGlyphs(resources, unifont, []).map(({ char }) => char)).toEqual([
      '',
    ]);
    expect(fontDigits(resources, unifont)[7]?.source).toBe('pack');
  });

  it('refuses a digit the pack claims without drawing it as a glyph', () => {
    const seven = {
      type: 'bitmap',
      file: 'minecraft:staff.png',
      ascent: 7,
      chars: ['7'],
    };
    expect(
      fontDigits(resourcesWith([]), unifont).map(({ char }) => char),
    ).toEqual([...'0123456789']);
    expect(() => fontDigits(resourcesWith([seven]), unifont)).toThrow(
      /digit 7/,
    );
    expect(() => fontDigits(resourcesWith([seven, sheet]), unifont)).toThrow(
      /digit 7/,
    );
  });
});
