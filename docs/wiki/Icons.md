# Icons

`@r0cksolid/emerald-icons` tells you which picture each item uses. It doesn't contain the pictures, because they come from Minecraft and Hypixel's resource pack.

```sh
npm install @r0cksolid/emerald-core @r0cksolid/emerald-icons
```

## Three kinds of icon

```js
import { generatedIconPath } from '@r0cksolid/emerald-icons'
import { loadIcons } from '@r0cksolid/emerald-icons/loader'

const icons = await loadIcons(null)

function pictureOf(id) {
  const icon = icons.iconOf(id)
  switch (icon?.kind) {
    case 'generated':
      return generatedIconPath(icon, 32) // /generated-icons/<assetId>-native.png
    case 'head':
      return `https://textures.minecraft.net/texture/${icon.skin}`
    default:
      return undefined
  }
}
```

- **`head`** is a player head. The address gives you its skin, a flat texture rather than a finished picture, so you [draw the head from it](#draw-a-head). The app that shows it needs a network connection, because the skin comes from Minecraft's server. About half of all items are heads.
- **`generated`** is a picture you generate, as described below. Most are `native`, with one size. The others come in 32 and 48 pixels, the two sizes `generatedIconPath` takes.
- **`none`** means the item has no icon. Show a placeholder.

## Draw a head

A head has two layers on its skin: the face, and a hat on top of it. Two background images put them together, with no image processing. This runs in the page, where you [create `icons` from the data](#in-a-browser):

```js
function headStyle(skin, size) {
  const url = `url(https://textures.minecraft.net/texture/${skin})`
  return {
    display: 'inline-block',
    width: `${size}px`,
    height: `${size}px`,
    // The hat comes first, because the first background is drawn on top.
    backgroundImage: `${url}, ${url}`,
    backgroundPosition: `${-5 * size}px ${-size}px, ${-size}px ${-size}px`,
    backgroundSize: `${8 * size}px auto`,
    imageRendering: 'pixelated',
  }
}

// `icons` is the one you created for the browser.
const icon = icons.iconOf('BEE;4')
if (icon?.kind === 'head') {
  const element = document.createElement('span')
  Object.assign(element.style, headStyle(icon.skin, 32))
  document.body.append(element)
}
```

This draws the front of the head, flat. Use a multiple of 8 for the size, so that the pixels stay even.

## Generate the images

The pictures are drawn by a tool in the [emerald-libs](https://github.com/R0ckSolidSoftware/emerald-libs) repository. Use the tag of the version you installed, since the file names change between versions:

```sh
git clone --branch v<version> https://github.com/R0ckSolidSoftware/emerald-libs.git
cd emerald-libs
pnpm install
pnpm textures
```

It downloads Minecraft and the resource pack from their official addresses, and writes the PNGs to `public/generated-icons/`. Serve that folder as `/generated-icons/`, or use `generatedIconFile(icon, size)` for the file name alone and put it where you like. The pictures stay under Minecraft's and Hypixel's terms, so check those before you publish them. The notices are in `public/asset-notices/`.

Then pass the folder to `loadIcons` instead of `null`:

```js
const icons = await loadIcons('public/generated-icons')
```

It checks that every picture is there and throws if one is missing, so a broken deployment fails at startup rather than on a page.

## Symbols in names and lore

Some item text uses symbols that only the game's font has, such as the ones in front of stats. Once you load the generated images, you can draw them too:

- `icons.glyphs()` gives the picture of every symbol, by its character.
- `icons.digits()` gives the digits the game uses for stack counts.
- `icons.itemGlyphs(item, details, stats)` gives only the symbols one item's page needs, with their colours.

```js
import { itemDetails } from '@r0cksolid/emerald-core'
import { loadItemCatalog } from '@r0cksolid/emerald-core/loader'
import { generatedGlyphFile } from '@r0cksolid/emerald-icons'
import { loadIcons } from '@r0cksolid/emerald-icons/loader'

const catalog = loadItemCatalog()
const icons = await loadIcons('public/generated-icons')

const id = 'HYPERION'
const details = itemDetails(catalog, id)

// An unknown id has no details.
if (details) {
  const item = { displayName: catalog.items.gameNameOf(id) ?? '', lore: catalog.lore.linesOf(id) }
  const glyphs = icons.itemGlyphs(item, details, catalog.lore.statStyles())

  for (const [character, { assetId, width, height }] of Object.entries(glyphs)) {
    console.log(character, `/generated-icons/${generatedGlyphFile(assetId)}`, width, height)
  }
}
```

The files are in the same folder as the other images. With `loadIcons(null)` there are no symbols or digits.

## In a browser

Pass the data to `createIcons` yourself:

```js
import { createIcons } from '@r0cksolid/emerald-icons'
import records from '@r0cksolid/emerald-icons/data/icons.json' with { type: 'json' }

const icons = createIcons(records)
```

Without a second argument there are no symbols or digits. To get them, pass a `Map` from asset id to `{ width, height }` in pixels. It has to hold every asset in `records.glyphs` and `records.digits`, or `createIcons` throws.
