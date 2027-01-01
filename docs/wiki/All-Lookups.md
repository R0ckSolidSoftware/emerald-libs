# All lookups

Everything a catalog can answer, by subject. Your editor shows the full description and types of each.

Lookups are named the same way everywhere:

- `get(id)` is one record, or `undefined`. `all()` is every record.
- `…For(id)` finds what gives you an item, such as `recipesFor`.
- `…Using(id)` finds what takes an item, such as `recipesUsing`.
- `…Of(id)` is a fact about the thing itself, such as `linesOf`.

For an unknown id, they give `undefined`, an empty list or `false`. Only `itemPlan` throws.

## Across subjects

These take the catalog as their first argument.

| Function                       | From    | Answers                                                        |
| ------------------------------ | ------- | -------------------------------------------------------------- |
| `itemWays(catalog, id)`        | main    | [Every way to get an item](Ways-and-Plans)                     |
| `itemUses(catalog, id)`        | main    | Everything that takes an item                                  |
| `itemDetails(catalog, id)`     | main    | Its lore as data: type, stats, tags, abilities, and pet values |
| `itemPlan(catalog, id, count)` | `/plan` | [The steps and materials to make it](Ways-and-Plans#plans)     |

## `catalog.items`

| Lookup                                  | Answers                                           |
| --------------------------------------- | ------------------------------------------------- |
| `search(query, limit, offset, filter?)` | [The best matches](Finding-Items)                 |
| `get(id)`, `all()`                      | Name, rarity, category and family                 |
| `collectionOf(id)`                      | The collection that counts it, and its skill      |
| `minedBlocksFor(id)`                    | The blocks that drop it                           |
| `sharesName(id)`                        | Whether another item has the same shown name      |
| `gameNameOf(id)`                        | The name as the game writes it                    |
| `levelStyle()`                          | Whether names write levels as `roman` or `number` |

## `catalog.lore`

| Lookup            | Answers                                           |
| ----------------- | ------------------------------------------------- |
| `linesOf(id)`     | The lore, line by line                            |
| `detailsOf(id)`   | The lore as data: type, stats, tags and abilities |
| `wikiLinksOf(id)` | Its wiki pages                                    |
| `statStyles()`    | Each stat's symbol and colour                     |

## `catalog.recipes`

Crafting, Forge, Anvil and brewing recipes, and trades. Kat's upgrades are under `catalog.pets`, and shops under `catalog.npcs`.

| Lookup             | Answers                  |
| ------------------ | ------------------------ |
| `recipesFor(id)`   | The recipes that make it |
| `recipesUsing(id)` | The recipes that take it |
| `all()`            | Every recipe             |

Each recipe has a `kind` (`craft`, `forge`, `anvil`, `brew` or `trade`), an `outputCount` and its `costs`. A `craft` lists its costs one grid slot at a time, so [add them up](Ways-and-Plans#costs) before you show them.

## `catalog.mobs`

| Lookup               | Answers                                                         |
| -------------------- | --------------------------------------------------------------- |
| `dropSourcesFor(id)` | The mobs that drop an item, with their odds                     |
| `get(id)`, `all()`   | A mob's variants, each with its level, health, island and drops |

`sortDropSources`, from `/mobs`, puts the best odds first.

## `catalog.npcs`

| Lookup             | Answers                                 |
| ------------------ | --------------------------------------- |
| `offersFor(id)`    | Who sells an item, and for what         |
| `offersUsing(id)`  | The offers you can pay for with an item |
| `get(id)`, `all()` | Where an NPC stands, and what it sells  |

## `catalog.pets`

Each rarity of a pet has its own id: `BEE;4` is the Legendary Bee.

| Lookup                 | Answers                                        |
| ---------------------- | ---------------------------------------------- |
| `loreAt(id, level)`    | The pet's lore, with its values at that level  |
| `katChainTo(id)`       | The Kat upgrades that lead to it, lowest first |
| `katUpgradesUsing(id)` | The Kat upgrades an item pays for              |
| `get(id)`, `all()`     | The pet's record                               |

## `catalog.loot`

The Catacombs' and Kuudra's reward chests.

| Lookup              | Answers                                                              |
| ------------------- | -------------------------------------------------------------------- |
| `lootFor(id)`       | The chests that can hold an item, with the odds and the opening cost |
| `contentsOf(chest)` | Everything one chest can hold                                        |
| `chests()`          | Every chest                                                          |

`sortChestLoot`, from `/loot`, puts the best first.

## `catalog.shards`

| Lookup             | Answers                                             |
| ------------------ | --------------------------------------------------- |
| `fuse(a, b)`       | What the Fusion Machine offers for two shards       |
| `fusionsFor(id)`   | Every pair that gives a shard                       |
| `originsOf(id)`    | The shards it can come from, with one pair for each |
| `get(id)`, `all()` | The shard's record                                  |

## `catalog.levels`

| Lookup                              | Answers                                                            |
| ----------------------------------- | ------------------------------------------------------------------ |
| `slayerGoal(slayer, { xp, level })` | The bosses of each tier to reach a slayer level, and their cost    |
| `catacombsGoal({ xp, level? })`     | The XP left to a Catacombs or class level, the next one by default |
| `skillXpFromItem(id)`               | The skill XP an item gives                                         |
| `slayers()`                         | Each slayer's levels and tiers                                     |
| `catacombs()`                       | The Catacombs level curve, which the classes share                 |
| `floorXp()`                         | The base XP of a run, for the floors where it is known             |

The slayers are `zombie`, `spider`, `wolf`, `enderman`, `blaze` and `vampire`. `xpForLevel` and `levelForXp`, from `/levels`, read a level curve. The two goals throw for XP or a level that is out of range.

## `catalog.greenhouse`

| Lookup             | Answers                                                    |
| ------------------ | ---------------------------------------------------------- |
| `layoutFor(id)`    | The plants to place around a mutation, or its special rule |
| `siteOf(plant)`    | A plant's size and the surface it needs                    |
| `get(id)`, `all()` | What a mutation spawns from                                |

## `catalog.meta`

Where the data came from and when it was imported.

## Ids you can save

Item ids come from the game, so you can store them. The `id` of a recipe or a mob's variant is only good for the version you got it from.
