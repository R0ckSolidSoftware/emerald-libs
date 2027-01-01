# Ways and plans

A **way** is one method of getting an item, such as a recipe, a mob that drops it, or a shop that sells it. A **plan** picks ways that make the item and works through their ingredients, down to what you have to gather.

Ask for ways to show a player their options. Ask for a plan to tell them what to do.

## Ways

```js
import { itemWays } from '@r0cksolid/emerald-core'
import { loadItemCatalog } from '@r0cksolid/emerald-core/loader'

const catalog = loadItemCatalog()

for (const way of itemWays(catalog, 'NECRON_HANDLE')) {
  if (way.evidence === 'chest') {
    console.log(`${way.method}: ${way.record.chest} chest, ${way.record.percent}%`)
  } else {
    console.log(way.method)
  }
}
// dungeons: Bedrock chest, 0.1296%
// dungeons: Bedrock chest, 0.1067%
```

Each way has the same outline:

| Field      | What it holds                                                                                                   |
| ---------- | --------------------------------------------------------------------------------------------------------------- |
| `branch`   | `obtain` or `make`                                                                                              |
| `group`    | For `obtain` only: `activities`, `buy` or `openAndBreakDown`                                                    |
| `method`   | How, such as `mobDrops`, `dungeons`, `npcShopsAndTrades`, `crafting` or `forging`                               |
| `evidence` | Which kind of `record` it holds                                                                                 |
| `record`   | The details                                                                                                     |
| `tags`     | Conditions, such as an event or a mayor's perk, and `upgrade` when the recipe takes a lower version of the item |

The ways come in the order to show them. An empty list means the data knows no way.

## Records

**Switch on `evidence` to read a `record`.** In TypeScript that also narrows its type. These are all of them, with the fields you are most likely to show:

| `evidence`    | What it is                                 | Fields of `record`                                                                                          |
| ------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `recipe`      | A recipe, a trade or an NPC's offer        | `kind`, `outputCount`, `costs`, often `unlockText`, and `seller` (`id`, `displayName`) when `kind` is `npc` |
| `drop`        | A mob drops it, or a gift or tree gives it | `mob` (`displayName`, `level`, `island`), `chance`, `minCount`, `maxCount`                                  |
| `chest`       | A Catacombs or Kuudra chest holds it       | `chest`, `percent`, `costs`, then `floor` and `masterMode`, or `tier`, by its `kind`                        |
| `collection`  | You gather it                              | `skill`                                                                                                     |
| `block`       | You mine it                                | `name`, `breakingPower`                                                                                     |
| `skillAction` | You gather it, and it gives skill XP       | `skill`, `action`, `xp`                                                                                     |
| `hunt`        | You hunt the shard                         | `hunt`, whose `kind` is `catch`, `trap`, `charm` or `other`, and often `mob`                                |
| `safari`      | The Critter Safari gives the shard         | `kind`, and often `critter` and `biome`                                                                     |
| `fusion`      | You fuse the shard                         | `fusingLines`, a list of texts that is often empty; `catalog.shards.fusionsFor(id)` lists the exact pairs   |
| `listed`      | The game's text mentions it                | `name` only, such as `Bazaar`, with no odds or price                                                        |

A `drop` isn't always from a mob. When you get the item by opening a gift, for example, `mob` names the gift, and `method` is `openingContainers` rather than `mobDrops`.

A mob's `level` and `island` can be missing. So can a drop's odds: `chance.kind` is `parsed` when there is a `percent`, and `raw` or `unknown` when there isn't.

One way is an exception: a book's Enchantment Table way doesn't give you the book, since the table only enchants gear. `givesItem(way)`, from the main entry, returns `false` for it.

## Costs

A cost is either an item with an `id` and a `count`, or coins with an `amount`. A crafting recipe lists its costs one grid slot at a time, so add them up before you show them:

```js
function totalsOf(costs) {
  const totals = {}
  for (const cost of costs) {
    if (cost.kind === 'coins') totals.coins = (totals.coins ?? 0) + cost.amount
    else totals[cost.id] = (totals[cost.id] ?? 0) + cost.count
  }
  return totals
}

for (const way of itemWays(catalog, 'ENCHANTED_DIAMOND')) {
  if (way.evidence !== 'recipe' || way.record.kind !== 'craft') continue
  console.log(`${way.method}, makes ${way.record.outputCount}:`, totalsOf(way.record.costs))
}
// crafting, makes 1: { DIAMOND: 160 }
// crafting, makes 9: { DIAMOND_BLOCK: 160 }
```

Two details matter if you calculate with costs:

- A few trades have a price range, so this function is only right for the lowest price. Their cost has a `maxCount` beside the `count`.
- Check that `record.completeness.status` is `complete`. An `incomplete` recipe lists only some of its costs. No recipe in the current data is, but a later version may have one.

For the reverse question, `itemUses(catalog, id)` lists everything that takes an item.

## Plans

```js
import { itemPlan } from '@r0cksolid/emerald-core/plan'

const plan = itemPlan(catalog, 'REFINED_DIAMOND', 2)

for (const step of plan.steps) {
  console.log(`${step.way.method}: ${step.count} × ${step.item}`, step.requirement ?? '')
}
// crafting: 640 × ENCHANTED_DIAMOND Requires: Diamond III
// crafting: 4 × ENCHANTED_DIAMOND_BLOCK Requires: Diamond VII
// forging: 2 × REFINED_DIAMOND Requires: HotM 2

console.log(plan.totals) // { coins: 0, currencies: [], durationSeconds: 57600 }
```

- **`steps`** are in the order to do them, with your item last. If nothing makes the item, such as a mob drop, there are no steps, and the item is in `materials` instead. A step also has its `inputs`, its `coins`, and the `otherWays` the plan didn't choose.
- **`materials`** are what the plan can't break down further. Each has a `count` and its `ways`, so you can say where to get it. No ways means the data doesn't know one.
- **`totals`** are the coins, other currencies and station time of all steps.

The totals are what the steps themselves cost. They don't price the materials, and they don't know what the player already owns. A material you can collect has a `purchase` when an NPC also sells it for coins alone, without needing an event or a mayor's perk. It holds the offer and the price, and `priceFor(purchase, count)` prices another amount.

`itemPlan` throws for an unknown id, or a count that isn't a whole number from 1 up. Check the id with `catalog.items.get(id)` first if it comes from a user.

## Forge time

`totals.durationSeconds` adds up the time at every station, Kat included, as if you made one item at a time. `forgeTime` covers the Forge steps alone, for a real setup:

```js
import { forgeTime } from '@r0cksolid/emerald-core/plan'

const { seconds } = forgeTime(plan, { slots: 7, quickForge: 10, cole: false })
```

`slots` is how many Forge slots the player has (2 to 7), `quickForge` their Quick Forge level (0 to 20), and `cole` whether Cole's Molten Forge perk is active. The answer is an upper bound: overlapping steps can finish sooner.
