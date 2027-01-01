# Browsers and single modules

`loadItemCatalog` reads files, so it needs Node. Everything else runs in any JavaScript runtime, and you decide which data to load. The examples assume a bundler, such as Vite, that finds npm packages and imports JSON.

## Use one subject

A module works on its own with just its data. This page of Greenhouse layouts loads about 1 KB of data, compressed, instead of 850 KB:

```js
import { createGreenhouse } from '@r0cksolid/emerald-core/greenhouse'
import records from '@r0cksolid/emerald-core/data/greenhouse.json' with { type: 'json' }

const greenhouse = createGreenhouse(records)
console.log(greenhouse.layoutFor('LONELILY')) // { kind: 'special', id: 'LONELILY', rule: 'emptyRing' }
```

| Entry         | Create with        | Data file         | Compressed |
| ------------- | ------------------ | ----------------- | ---------- |
| `/items`      | `createItems`      | `items.json`      | 145 KB     |
| `/items`      | `createLore`       | `lore.json`       | 440 KB     |
| `/recipes`    | `createRecipes`    | `recipes.json`    | 122 KB     |
| `/mobs`       | `createMobs`       | `mobs.json`       | 49 KB      |
| `/npcs`       | `createNpcs`       | `npcs.json`       | 33 KB      |
| `/pets`       | `createPets`       | `pets.json`       | 26 KB      |
| `/loot`       | `createLoot`       | `loot.json`       | 17 KB      |
| `/shards`     | `createShards`     | `shards.json`     | 12 KB      |
| `/levels`     | `createLevels`     | `levels.json`     | 4 KB       |
| `/greenhouse` | `createGreenhouse` | `greenhouse.json` | 1 KB       |

Each one answers what the group of the same name does in [All lookups](All-Lookups). Records name items by id, so add `/items` when you need to show names.

## Example: a crafting cost list

Recipes and items are enough for this, without the other modules:

```js
import { createItems } from '@r0cksolid/emerald-core/items'
import { createRecipes } from '@r0cksolid/emerald-core/recipes'
import itemRecords from '@r0cksolid/emerald-core/data/items.json' with { type: 'json' }
import recipeRecords from '@r0cksolid/emerald-core/data/recipes.json' with { type: 'json' }

const items = createItems(itemRecords)
const recipes = createRecipes(recipeRecords)

function costsOf(recipe) {
  const counts = new Map()
  // A crafting recipe lists its costs one grid slot at a time.
  for (const cost of recipe.costs) {
    if (cost.kind === 'item') counts.set(cost.id, (counts.get(cost.id) ?? 0) + cost.count)
  }
  return [...counts].map(([id, count]) => `${count} × ${items.get(id)?.displayName ?? id}`)
}

// An item can have several recipes, and one craft can make several items.
for (const recipe of recipes.recipesFor('ENCHANTED_DIAMOND')) {
  if (recipe.kind === 'craft') console.log(`Makes ${recipe.outputCount}:`, costsOf(recipe))
}
// Makes 1: [ '160 × Diamond' ]
// Makes 9: [ '160 × Block of Diamond' ]
```

## Use the whole catalog

`itemWays`, `itemPlan` and the other functions that combine subjects take a catalog. Outside Node, build one from the data files:

```js
import { createItemCatalog } from '@r0cksolid/emerald-core'

const names = ['items', 'lore', 'greenhouse', 'levels', 'loot', 'shards', 'npcs', 'pets', 'recipes', 'mobs', 'meta']
const files = await Promise.all(
  names.map(async (name) => {
    const response = await fetch(`/skyblock-data/${name}.json`)
    return [name, await response.json()]
  }),
)

const catalog = createItemCatalog(Object.fromEntries(files))
```

Copy the files from `node_modules/@r0cksolid/emerald-core/data/` to wherever your site serves them from. The browser can only `fetch` them over HTTP, not from a page opened as a file. Keep the `LICENSE` files beside them, and copy everything again when you update the package. The data and the code have to be from the same version.

If you would rather have the data in your bundle, import each file by name, as in the examples above. That makes the bundle as large as the data.

If you have a server, consider keeping the catalog there and sending the browser only the answers. Every answer is plain JSON.

## Check data you didn't ship

`createItemCatalog` and the `create` functions trust what you give them. Every record and answer has a [Zod](https://zod.dev) schema for checking it, such as `ShardsDataSchema` from `/shards` or `ItemPlanSchema` from `/plan`. Your bundler leaves the schemas out if you don't use them.

## Content-Security-Policy warnings

If your site forbids `unsafe-eval`, the browser reports one violation when the schemas load. Nothing breaks. To avoid the report, run this in a module you import before the core:

```js
import { z } from 'zod'

z.config({ jitless: true })
```
