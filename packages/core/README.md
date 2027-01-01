# @r0cksolid/emerald-core

Hypixel SkyBlock's items as a typed library: search them, list every way to get one, and plan the steps that make it. The data ships with the package, so there is no API key and no network access.

## Install

```sh
npm install @r0cksolid/emerald-core
```

It needs Node 26 or later, is ESM only and includes its types. [Zod](https://zod.dev) 4 is a peer dependency, in version 4.6.7 or later: npm and pnpm install it for you, and with Yarn you add `zod` yourself. A project on an older version, such as Zod 3, has to update it first.

A site that forbids `unsafe-eval` gets one harmless warning from the browser, which you can [turn off](https://github.com/R0ckSolidSoftware/emerald-libs/wiki/Browsers-and-Single-Modules#content-security-policy-warnings).

## Use it

```js
import { itemWays } from '@r0cksolid/emerald-core'
import { loadItemCatalog } from '@r0cksolid/emerald-core/loader'
import { itemPlan } from '@r0cksolid/emerald-core/plan'

const catalog = loadItemCatalog()

// Find an item. Typos are fine.
const [best] = catalog.items.search('refined dimond', 5, 0).rows
if (best?.kind === 'item') console.log(best.item.id) // REFINED_DIAMOND

// List every way to get it.
for (const way of itemWays(catalog, 'REFINED_DIAMOND')) {
  console.log(way.branch, way.method) // make forging
}

// Plan two of them, down to the raw materials.
const plan = itemPlan(catalog, 'REFINED_DIAMOND', 2)
console.log(plan.steps.map((step) => `${step.count} × ${step.item}`))
// [ '640 × ENCHANTED_DIAMOND', '4 × ENCHANTED_DIAMOND_BLOCK', '2 × REFINED_DIAMOND' ]
console.log(plan.materials.map((material) => `${material.count} × ${material.item}`))
// [ '102400 × DIAMOND' ]
```

Search can also answer a whole family, such as every rarity of a pet: [Finding items](https://github.com/R0ckSolidSoftware/emerald-libs/wiki/Finding-Items) shows how to handle both.

Create the catalog once and keep it. It reads each data file the first time you use it, so a search never loads the lore.

## What is in it

| Import                                     | What you get                                                                                                   |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `@r0cksolid/emerald-core`                  | `itemWays`, `itemUses` and `itemDetails`, and `createItemCatalog` for use outside Node                         |
| `@r0cksolid/emerald-core/loader`           | `loadItemCatalog`, for Node                                                                                    |
| `@r0cksolid/emerald-core/plan`             | `itemPlan`, `forgeTime` and `priceFor`                                                                         |
| `@r0cksolid/emerald-core/<module>`         | One subject on its own: `items`, `recipes`, `mobs`, `npcs`, `pets`, `loot`, `shards`, `levels` or `greenhouse` |
| `@r0cksolid/emerald-core/data/<name>.json` | The data file of each subject, and `lore` and `meta`                                                           |

## Guides

- [Getting started](https://github.com/R0ckSolidSoftware/emerald-libs/wiki/Getting-Started): a first program, step by step
- [Finding items](https://github.com/R0ckSolidSoftware/emerald-libs/wiki/Finding-Items): search, ids, and families such as pets
- [Ways and plans](https://github.com/R0ckSolidSoftware/emerald-libs/wiki/Ways-and-Plans): what the answers look like, and how to show them
- [All lookups](https://github.com/R0ckSolidSoftware/emerald-libs/wiki/All-Lookups): everything a catalog can answer
- [Browsers and single modules](https://github.com/R0ckSolidSoftware/emerald-libs/wiki/Browsers-and-Single-Modules): load only the data you need
- [Upgrading from 0.6.0](https://github.com/R0ckSolidSoftware/emerald-libs/wiki/Upgrading-from-0.6.0)

Item icons are in a package of their own, [`@r0cksolid/emerald-icons`](https://www.npmjs.com/package/@r0cksolid/emerald-icons).

## Data sources and credits

The snapshot is derived from these sources. `meta.json` pins each one: the commits of NEU, SkyShards and SkyShards-Greenhouse, the revision of each wiki page, and the version, URL or time read and the SHA-1 of the others. `data/` keeps the notice of every source of its records that has one beside the snapshot. The resource pack, Minecraft and Unifont, which the meta also pins, supply the pictures of [`@r0cksolid/emerald-icons`](https://github.com/R0ckSolidSoftware/emerald-libs/blob/dev/packages/icons/README.md#data-sources-and-credits), which carries their notices.

- **NotEnoughUpdates-REPO (NEU)**, MIT licence, copyright Moulberry; notice in `data/LICENSE`. NEU gives the item records, their names and lore, recipes, NPC offers and trades, mob drops, and pets' values at each level.
- **SkyShards**, MIT licence, copyright Campion; notice in `data/LICENSE.skyshards`. SkyShards gives the attribute shards' fusion facts and their Attribute Menu text.
- **SkyShards-Greenhouse**, MIT licence, copyright Campion; notice in `data/LICENSE.skyshards-greenhouse`. SkyShards-Greenhouse gives what each Greenhouse mutation spawns from, and where each Greenhouse plant can stand.
- **Hypixel's collections resource**, `https://api.hypixel.net/v2/resources/skyblock/collections`, from Hypixel's public API. It gives the collection items and the skill each counts toward, which is how a plan knows an item is collected rather than made or bought. It comes with no licence notice, so it is credited here.
- **Hypixel's items resource**, `https://api.hypixel.net/v2/resources/skyblock/items`, from Hypixel's public API. It gives the skill XP an item earns for each action, such as breaking its block, which is how a member of an aggregate collection, such as either mushroom, is known to be gathered. It comes with no licence notice, so it is credited here.
- **The Hypixel SkyBlock Wiki**, `https://hypixelskyblock.minecraft.wiki`, written by its community, under [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/); notice in `data/LICENSE.wiki`, which lists the records adapted from it. **Those records may not be used commercially, and must be shared under the same licence.** The wiki gives the level up to which each enchantment's books combine in an Anvil, what brews each potion, what the Catacombs' and Kuudra's reward chests hold, the base XP of a run of some Catacombs floors, and the health of the mob variants. Where NEU's slayer constants differ from the game, it also gives the figures the importer uses instead: Tarantula Broodfather's first two level totals, and Inferno Demonlord's and Riftstalker Bloodfiend's costs. The importer holds those few numbers, each beside a link to its page, so no revision is pinned for them.

## Licence

The code is MIT, copyright R0ck Solid Software (`LICENSE`). The licence does not cover the snapshot's contents, which stay under their sources' terms above. Among them, the records adapted from the Hypixel SkyBlock Wiki, which `data/LICENSE.wiki` lists, are under CC BY-NC-SA 3.0: non-commercial use only, shared alike. So the package's `license` field is `MIT AND CC-BY-NC-SA-3.0`. Item names and lore are Hypixel's text, as NEU transcribes it.

This package is not affiliated with or endorsed by Hypixel or Mojang. It is not an official Minecraft product.
