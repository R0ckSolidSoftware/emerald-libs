import { expect, it } from 'vitest'
import { createLore } from './lore.ts'

it("answers an item's lines and wiki links, and none for an id that is no item", () => {
  const wikiLinks = ['https://wiki.hypixel.net/Diamond', 'https://hypixelskyblock.minecraft.wiki/w/Diamond']
  const { linesOf, wikiLinksOf } = createLore({
    lore: [
      { id: 'DIAMOND', lines: ['§f§lCOMMON'], wikiLinks },
      { id: 'EMERALD', lines: [], wikiLinks: [] },
    ],
    stats: {},
  })

  expect(['DIAMOND', 'EMERALD', 'NOWHERE'].map(linesOf)).toEqual([['§f§lCOMMON'], [], []])
  expect(['DIAMOND', 'EMERALD', 'NOWHERE'].map(wikiLinksOf)).toEqual([wikiLinks, [], []])
})
