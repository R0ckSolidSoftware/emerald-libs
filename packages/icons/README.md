# @r0cksolid/emerald-icons

The icon of every Hypixel SkyBlock item in [`@r0cksolid/emerald-core`](https://github.com/R0ckSolidSoftware/emerald-libs/blob/dev/packages/core/README.md), and the game font's symbols that item text uses. It names the pictures and doesn't contain them: a program that shows them brings the PNGs, or uses only the player heads, which Minecraft's texture server hosts.

## What it answers

- **Icons.** `iconOf(itemId)` answers an item's icon, or `undefined` for an id that is no item. An icon is a `generated` picture, named by its `assetId`, a player `head`, named by its `skin` on Minecraft's texture server, or `none`. `generatedIconPath(icon, size)` builds a generated picture's URL path, and `generatedIconFile(icon, size)` its file name.
- **Glyphs.** `glyphs()` answers the picture of each game-font symbol by its character, `digits()` those of the digits, for drawing stack counts, and `itemGlyphs(item, details, stats)` the ones one item's page needs, with their stat colours. `generatedGlyphFile(assetId)` names a glyph's file. Without generated images there are no glyphs and no digits.

The records and answers have [Zod](https://zod.dev) schemas beside their types, such as `IconSchema` and `ItemGlyphsSchema`.

## Install

```sh
npm install @r0cksolid/emerald-core @r0cksolid/emerald-icons
```

The two are released together, and this package depends on the core at exactly its own version. Zod 4 is a peer dependency, as it is the core's. The package is ESM only, ships type declarations and needs Node 26 or later (`"engines": { "node": ">=26" }`). Its entries:

- `@r0cksolid/emerald-icons`, the main entry: `createIcons`, the file names, and the schemas and types. It imports nothing from Node, so it runs in any JavaScript runtime.
- `@r0cksolid/emerald-icons/loader`: `loadIcons`, which reads the shipped icons from disk. It needs Node.
- `@r0cksolid/emerald-icons/data/icons.json`: the records, typed as `IconsData`.

## Load the icons

```js
import { committedDataDirectory, loadItemCatalog } from '@r0cksolid/emerald-core/loader'
import { generatedIconPath } from '@r0cksolid/emerald-icons'
import { loadIcons } from '@r0cksolid/emerald-icons/loader'

const catalog = await loadItemCatalog(committedDataDirectory())
// `null`: load without the generated images, which this package does not include.
const icons = await loadIcons(null)

for (const { item } of catalog.search('refined diamond', 5, 0).rows) {
  const icon = icons.iconOf(item.id)
  if (icon?.kind === 'generated') console.log(item.displayName, generatedIconPath(icon, 32))
}
```

With a directory of generated images instead of `null`, every picture the icons name must be in it. [Item icons and glyphs](https://github.com/R0ckSolidSoftware/emerald-libs/blob/dev/docs/ICONS.md) describes how the images are drawn, which file each icon names and what loading checks. Outside Node, pass the records of `icons.json` to `createIcons(records, sizes?)`.

## Data sources and credits

`data/` keeps the original notice of every source of the icons. `snapshot.meta.json` in `@r0cksolid/emerald-core` pins the exact version of each.

- **NotEnoughUpdates-REPO (NEU)**, MIT licence, copyright Moulberry; notice in `data/LICENSE`. Its item files say what each item looks like, and name the skins of player heads.
- **Hypixel's SkyBlock resource pack**, under its own licence; notice in `data/LICENSE.hypixel`. Item icons and the pack's stat, skill and mob symbols are drawn from it. The package holds only hashes that name the generated images, and the private-use code points of the pack's symbols.
- **Minecraft**, by Mojang Studios, under the Minecraft EULA and the Microsoft Services Agreement; notice in `data/LICENSE.minecraft`. Icons are drawn from a pinned client jar's models and textures, and some game-font symbols from its font sheets. The package holds only hashes that name the generated images. Player heads are named by the skin hash Minecraft's texture server uses.
- **GNU Unifont**, the game font's fallback as Minecraft ships it, under the SIL Open Font License 1.1 or the GNU GPL version 2 or later with the font embedding exception; notice in `data/LICENSE.unifont`. Symbols that neither the pack nor Minecraft's sheets draw come from it. The package holds only hashes that name the generated images.

The package contains no pixels from the pack, Minecraft or Unifont.

## Licence

The code is MIT, copyright R0ck Solid Software (`LICENSE`). The licence does not cover the pictures the records name, which stay under their sources' terms above.

This package is not affiliated with or endorsed by Hypixel or Mojang. It is not an official Minecraft product.
