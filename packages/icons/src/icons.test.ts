import { describe, expect, it } from 'vitest'
import { createIcons } from './icons.ts'
import type { IconsData } from './schema.ts'

const heart = 'a'.repeat(64)
const digits = {
  '0': '0'.repeat(64),
  '1': '1'.repeat(64),
  '2': '2'.repeat(64),
  '3': '3'.repeat(64),
  '4': '4'.repeat(64),
  '5': '5'.repeat(64),
  '6': '6'.repeat(64),
  '7': '7'.repeat(64),
  '8': '8'.repeat(64),
  '9': '9'.repeat(64),
}
const records: Omit<IconsData, 'schemaVersion'> = {
  icons: { DIAMOND: { kind: 'generated', assetId: 'd'.repeat(64), variant: 'native' } },
  glyphs: { '❤': heart },
  digits,
}
const size = { width: 12, height: 16 }
const sizes = new Map([heart, ...Object.values(digits)].map((assetId) => [assetId, size]))

describe('createIcons', () => {
  it("answers an item's icon, and nothing for an id that is no item", () => {
    const { iconOf } = createIcons(records)
    expect(iconOf('DIAMOND')).toEqual(records.icons['DIAMOND'])
    expect(iconOf('MISSING')).toBeUndefined()
    expect(iconOf('constructor')).toBeUndefined()
  })

  it('gives each glyph and digit its own asset and size', () => {
    const icons = createIcons(records, sizes)
    expect(icons.glyphs()).toEqual({ '❤': { assetId: heart, ...size } })
    expect(icons.digits()).toEqual(
      Object.fromEntries(Object.entries(digits).map(([digit, assetId]) => [digit, { assetId, ...size }])),
    )
  })

  it("picks an item's glyphs, each with its size and stat colour", () => {
    const item = { displayName: 'Ruby', lore: ['Health: +5 ❤'] }
    const stats = { Health: { glyph: '❤', colour: 'c' } } as const
    expect(createIcons(records, sizes).itemGlyphs(item, { stats: [] }, stats)).toEqual({
      '❤': { assetId: heart, ...size, colour: 'c' },
    })
  })

  it('leaves the glyph table empty and the digits out without sizes', () => {
    const icons = createIcons(records)
    expect(icons.glyphs()).toEqual({})
    expect(icons.digits()).toBeUndefined()
  })

  it('rejects a glyph without a size', () => {
    expect(() => createIcons(records, new Map())).toThrow(/U\+2764/)
  })
})
