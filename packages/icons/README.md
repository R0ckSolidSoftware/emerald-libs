# @r0cksolid/emerald-icons

Says which icon each Hypixel SkyBlock item in [`@r0cksolid/emerald-core`](https://www.npmjs.com/package/@r0cksolid/emerald-core) has, and which pictures the game font's symbols use.

**It doesn't contain the pictures.** They come from Minecraft and Hypixel's resource pack, which have their own terms. About half the items are player heads: Minecraft's texture server hosts their skins, and your app [draws the head from the skin](https://github.com/R0ckSolidSoftware/emerald-libs/wiki/Icons#draw-a-head) with a few lines of CSS, which needs a network connection. Nearly all the others are images you [generate yourself](https://github.com/R0ckSolidSoftware/emerald-libs/wiki/Icons#generate-the-images), and a few items have no icon at all.

## Install

```sh
npm install @r0cksolid/emerald-core @r0cksolid/emerald-icons
```

Install both at the same version. The package needs Node 26 or later, is ESM only and includes its types. [Zod](https://zod.dev) 4 is a peer dependency, in version 4.6.7 or later: npm and pnpm install it for you, and with Yarn you add `zod` yourself. A project on an older version, such as Zod 3, has to update it first.

## Use it

```js
import { generatedIconPath } from '@r0cksolid/emerald-icons'
import { loadIcons } from '@r0cksolid/emerald-icons/loader'

// `null` means you have no generated images. Pass their directory once you do.
const icons = await loadIcons(null)

const icon = icons.iconOf('REFINED_DIAMOND')
if (icon?.kind === 'head') {
  // The skin to draw the head from.
  console.log(`https://textures.minecraft.net/texture/${icon.skin}`)
} else if (icon?.kind === 'generated') {
  // Where the picture will be, once you have generated the images.
  console.log(generatedIconPath(icon, 32)) // /generated-icons/fc8bad68…-native.png
}
```

The [Icons guide](https://github.com/R0ckSolidSoftware/emerald-libs/wiki/Icons) covers drawing heads, generating the images, glyphs, and use in a browser.

## Data sources and credits

`data/` keeps the original notice of every source of the icons. `data/meta.json` in `@r0cksolid/emerald-core` pins the exact version of each.

- **NotEnoughUpdates-REPO (NEU)**, MIT licence, copyright Moulberry; notice in `data/LICENSE`. Its item files say what each item looks like, and name the skins of player heads.
- **Hypixel's SkyBlock resource pack**, under its own licence; notice in `data/LICENSE.hypixel`. Item icons and the pack's stat, skill and mob symbols are drawn from it. The package holds only hashes that name the generated images, and the private-use code points of the pack's symbols.
- **Minecraft**, by Mojang Studios, under the Minecraft EULA and the Microsoft Services Agreement; notice in `data/LICENSE.minecraft`. Icons are drawn from a pinned client jar's models and textures, and some game-font symbols from its font sheets. The package holds only hashes that name the generated images. Player heads are named by the skin hash Minecraft's texture server uses.
- **GNU Unifont**, the game font's fallback as Minecraft ships it, under the SIL Open Font License 1.1 or the GNU GPL version 2 or later with the font embedding exception; notice in `data/LICENSE.unifont`. Symbols that neither the pack nor Minecraft's sheets draw come from it. The package holds only hashes that name the generated images.

The package contains no pixels from the pack, Minecraft or Unifont.

## Licence

The code is MIT, copyright R0ck Solid Software (`LICENSE`). The licence does not cover the pictures the records name, which stay under their sources' terms above.

This package is not affiliated with or endorsed by Hypixel or Mojang. It is not an official Minecraft product.
