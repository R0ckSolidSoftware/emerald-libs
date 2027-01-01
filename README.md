# Emerald

Libraries and a terminal command that answer one question about Hypixel SkyBlock: **how do I get this item?**

The item data ships inside the packages, so looking things up needs no API key and no network. Showing the icon of a player head does, because the picture comes from Minecraft's server.

```sh
npm install --global @r0cksolid/emerald-cli
emerald plan refined diamond --count 2
```

```text
2 × Refined Diamond  REFINED_DIAMOND
16h station time · 3 steps · 1 material  (base values)

Needs
  Diamond III · Diamond VII · HotM 2

Gather
  102,400  Diamond  Gathering: Mining
  Every way to get one: emerald ways <name>

Steps
  1. Craft 640 Enchanted Diamond ← 102,400 Diamond  Requires: Diamond III
  2. Craft 4 Enchanted Diamond Block ← 640 Enchanted Diamond  Requires: Diamond VII
  3. Forge 2 Refined Diamond ← 4 Enchanted Diamond Block · 16h  Requires: HotM 2
```

## Pick a package

| You want to…                                   | Use                                                    |
| ---------------------------------------------- | ------------------------------------------------------ |
| Look things up in a terminal, or from a script | [`@r0cksolid/emerald-cli`](apps/cli/README.md)         |
| Build an app, a site or a bot on the data      | [`@r0cksolid/emerald-core`](packages/core/README.md)   |
| Show the items' icons in that app              | [`@r0cksolid/emerald-icons`](packages/icons/README.md) |

All three need Node 26 or later. The core and the icons also run in a browser.

## Learn more

The [wiki](https://github.com/R0ckSolidSoftware/emerald-libs/wiki) has the guides, from a first search to planning a whole item. Found wrong data or a bug? [Open an issue](https://github.com/R0ckSolidSoftware/emerald-libs/issues).

To work on Emerald itself, start with [Develop emerald-libs](docs/DEVELOPMENT.md).

## Licence

The code is MIT. The item data stays under its sources' terms, and some of it may not be used commercially: [Data sources and credits](packages/core/README.md#data-sources-and-credits) says which.

Emerald is not affiliated with or endorsed by Hypixel or Mojang. It is not an official Minecraft product.
