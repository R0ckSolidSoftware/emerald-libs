import { describe, expect, it } from 'vitest'
import { syntheticArchive } from './archive-fixture.test-helper.ts'
import { fontDigits, fontGlyphs } from './glyphs.ts'
import { resourceArchive } from './resources.ts'

/**
 * Builds resources whose pack font has the given providers over a Minecraft font that draws
 * a staff ⚚ and a heart ❤, then the digits.
 *
 * @param providers - The pack font's providers.
 * @param digits - The digits Minecraft's `ascii` sheet draws; all ten by default.
 * @param rest - What else the pack font holds.
 * @returns The resources.
 */
function resourcesWith(providers: Array<unknown>, digits = '0123456789', rest = {}) {
  return resourceArchive([
    syntheticArchive({
      'assets/minecraft/font/default.json': JSON.stringify({ providers, ...rest }),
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
            chars: [digits],
          },
        ],
      }),
      'assets/minecraft/textures/font/nonlatin_european.png': new Uint8Array([1]),
      'assets/minecraft/textures/font/ascii.png': new Uint8Array([1]),
    }),
  ])
}

const unifont = new Map([
  [0x269a, '1'.repeat(32)],
  [0x2764, '2'.repeat(32)],
])

describe('fontGlyphs', () => {
  it('leaves a character a pack provider draws at an ordinary code point to the pack', () => {
    const staff = {
      type: 'bitmap',
      file: 'minecraft:staff.png',
      ascent: 7,
      chars: ['⚚'],
    }
    expect(fontGlyphs(resourcesWith([staff]), unifont, ['⚚ ❤']).map(({ char, source }) => [char, source])).toEqual([
      ['❤', 'minecraft'],
    ])
  })

  it('refuses a malformed bitmap provider', () => {
    const malformed = { type: 'bitmap', file: 'minecraft:staff.png' }
    expect(() => fontGlyphs(resourcesWith([malformed]), unifont, ['❤'])).toThrow(/minecraft:default.*malformed/)
  })

  it('reads a provider with a field that nests deeper than the call stack', () => {
    const nested: unknown = JSON.parse('['.repeat(5000) + ']'.repeat(5000))
    const sheet = { type: 'bitmap', file: 'minecraft:staff.png', ascent: 7, chars: ['\uE001'], nested }
    expect(fontGlyphs(resourcesWith([sheet]), unifont, []).map(({ char }) => char)).toEqual(['\uE001'])
  })

  it('refuses a font that holds a `__proto__` key', () => {
    const resources = resourcesWith([], undefined, { ['__proto__']: 1 })
    expect(() => fontGlyphs(resources, unifont, ['❤'])).toThrow('no readable font minecraft:default')
  })
})

describe('fontDigits', () => {
  const sheet = {
    type: 'bitmap',
    file: 'minecraft:staff.png',
    ascent: 7,
    chars: ['7'],
  }

  it('follows a digit on a pack glyph sheet, which stays out of the item glyphs', () => {
    const resources = resourcesWith([sheet])
    expect(fontGlyphs(resources, unifont, []).map(({ char }) => char)).toEqual([''])
    expect(fontDigits(resources, unifont)[7]?.source).toBe('pack')
  })

  it('falls back to Unifont for a digit no Minecraft sheet draws', () => {
    const nine = new Map([[0x39, '3'.repeat(32)]])
    expect(fontDigits(resourcesWith([], '012345678'), nine)[9]?.source).toBe('unifont')
  })

  it('refuses a digit the pack claims without drawing it as a glyph', () => {
    const seven = {
      type: 'bitmap',
      file: 'minecraft:staff.png',
      ascent: 7,
      chars: ['7'],
    }
    expect(fontDigits(resourcesWith([]), unifont).map(({ char }) => char)).toEqual(Array.from('0123456789'))
    expect(() => fontDigits(resourcesWith([seven]), unifont)).toThrow(/digit 7/)
    expect(() => fontDigits(resourcesWith([seven, sheet]), unifont)).toThrow(/digit 7/)
  })
})
