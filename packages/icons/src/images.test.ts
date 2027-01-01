import { cp, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import fixture from '../testing/icons.json' with { type: 'json' }
import { createIcons } from './icons.ts'
import { generatedGlyphFile } from './icon-path.ts'
import { checkedImageSizes } from './images.ts'
import { IconSchema, IconsDataSchema } from './schema.ts'

const records = IconsDataSchema.parse(fixture)
const images = fileURLToPath(new URL('../testing/generated-icons/', import.meta.url))

// The asset id names a file, so it must not lead out of the directory.
it('rejects an icon whose asset id is no hash', () => {
  expect(IconSchema.safeParse({ kind: 'generated', assetId: '../private', variant: 'native' }).success).toBe(false)
})

describe('checkedImageSizes', () => {
  it('rejects a redirected image directory', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-redirected-icons-'))
    try {
      const redirected = join(directory, 'redirected')
      await symlink(images, redirected, 'junction')
      await expect(checkedImageSizes(records, redirected)).rejects.toThrow(/generated image/)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('rejects a generated image reference whose file is missing', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-missing-icons-'))
    try {
      await expect(checkedImageSizes(records, directory)).rejects.toThrow(/generated image/)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('rejects a redirected entry inside a regular image directory', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-linked-glyph-'))
    try {
      await cp(images, directory, { recursive: true })
      const glyph = generatedGlyphFile('9'.repeat(64))
      await rm(join(directory, glyph))
      await symlink(images, join(directory, glyph), 'junction')
      await expect(checkedImageSizes(records, directory)).rejects.toThrow(
        expect.objectContaining({
          cause: expect.objectContaining({
            message: `Invalid generated image ${glyph}.`,
          }),
        }),
      )
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it('rejects a glyph whose file is missing, naming the file', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-missing-glyph-'))
    try {
      await cp(images, directory, {
        recursive: true,
      })
      const glyph = generatedGlyphFile('9'.repeat(64))
      await rm(join(directory, glyph))
      await expect(checkedImageSizes(records, directory)).rejects.toThrow(
        expect.objectContaining({
          message: expect.stringMatching(/generated image/),
          cause: expect.objectContaining({
            message: expect.stringContaining(glyph),
          }),
        }),
      )
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })

  it("reads each glyph's and digit's size from its PNG", async () => {
    const icons = createIcons(records, await checkedImageSizes(records, images))

    expect(icons.glyphs()['☯']).toEqual({
      assetId: 'a'.repeat(64),
      width: 20,
      height: 26,
    })
    expect(icons.glyphs()['']).toEqual({
      assetId: '9'.repeat(64),
      width: 14,
      height: 14,
    })
    expect(icons.digits()?.['0']).toEqual({
      assetId: 'b'.repeat(64),
      width: 12,
      height: 16,
    })
  })

  it('rejects a glyph whose file is not a PNG, naming the file', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'emerald-invalid-glyph-'))
    try {
      await cp(images, directory, {
        recursive: true,
      })
      const glyph = generatedGlyphFile('9'.repeat(64))
      await writeFile(join(directory, glyph), '<svg/>')
      await expect(checkedImageSizes(records, directory)).rejects.toThrow(`Generated glyph ${glyph} is not a PNG.`)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})
