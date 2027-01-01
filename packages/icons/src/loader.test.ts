import { expect, it } from 'vitest'
import data from '@r0cksolid/emerald-icons/data/icons.json' with { type: 'json' }
import { loadIcons } from './loader.ts'

it('loads the shipped icons without images', async () => {
  const icons = await loadIcons(null)
  expect(Object.keys(data.icons).map(icons.iconOf)).toEqual(Object.values(data.icons))
  // The data has glyphs, so an empty table shows that no image was read.
  expect(data.glyphs).not.toEqual({})
  expect(icons.glyphs()).toEqual({})
})

it('checks every image when it is given a directory', async () => {
  await expect(loadIcons(import.meta.dirname)).rejects.toThrow(/generated image/)
})
