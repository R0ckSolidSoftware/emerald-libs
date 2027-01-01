# @r0cksolid/emerald-core

A library of Hypixel SkyBlock items, with a snapshot of the game's data built in. It answers how to get an item, what making it takes, what drops it, and what an item's lore says, from synchronous lookups over a catalog loaded once.

## What it answers

- **Lookups.** An `ItemCatalog` holds every item record and collection item in the snapshot, and the groups of lookups below. `item`, `summaryOf`, `collectionOf` and `minedBlocksOf` look them up by id, and `sharesName` says whether another item has an item's shown name. An unknown id answers `undefined`, an empty list or `false`. The catalog also carries the snapshot's provenance as `meta`, the level style of its names as `levelStyle()`, the game font's `glyphs`, its `digits` for drawing stack counts (all ten, or `undefined` without generated images), and each stat's glyph and colour as `stats`.
- **Search.** `catalog.search(query, limit, offset, filter?)` ranks items by name or id, tolerates typos, and groups pets, minions and enchanted books into one row per family. A variant word picks a member: `leg bee` targets the Legendary Bee.
- **Ways to get an item.** `itemWays(catalog, id)` sorts every way to get an item into Obtain (activities, buying, opening containers) and Make (crafting, forging, Kat, shard fusion, the Enchantment Table, the Anvil, brewing), tagged with upgrades and the events or mayor perks that gate them. It answers one list in taxonomy order, each way naming its own place. A book's Enchantment Table row is the one that doesn't give the item, since the Table only enchants gear; `givesItem(way)` tells it apart.
- **Recipes.** `catalog.recipes.recipesFor(id)` lists the crafting, Forge, Anvil and brewing recipes and the trades that make an item, `catalog.recipes.recipesUsing(id)` those that use one, and `all()` every one. `itemUses(catalog, id)` lists everything that takes an item: those recipes, Kat's upgrades and the NPCs' offers.
- **Plans.** `itemPlan(catalog, id, count)` expands an item into the steps that make it, inputs first, the materials those steps stop at, and the total coins, currencies and station time. A collected material an NPC sells, one with a collection or a Gathering way, carries a `purchase`, and `priceFor(purchase, count)` prices another count at the same offer.
- **The Greenhouse.** `catalog.greenhouse.layoutFor(id)` answers how to spawn a Greenhouse mutation: the plants to place around it on the 10x10 grid, each with its surface, or the special rule of a mutation that doesn't spawn from neighbours. `all()` lists every mutation's record, `get(id)` looks one up, and `siteOf(plant)` gives the size and surface of any plant a mutation needs, Fire included. The Greenhouse also works [without a catalog](#use-the-greenhouse-alone).
- **Slayer goals.** `catalog.levels.slayerGoal(slayer, { xp, level })` answers how many bosses of each tier take a slayer from some XP to a level, such as Zombie Slayer 7, and what starting them costs, and `slayerLevel(record, xp)` the level some XP reaches. `catalog.levels.slayers()` lists each slayer's record, with its levels and tiers, for a client to draw its controls.
- **Item details.** `itemDetails` reads lore into a type, stats, tags, and blocks of abilities, stat lists and text. `itemGlyphs` picks the game-font glyphs a page needs to draw it.
- **Catacombs and class levels.** `catalog.levels.catacombs()` is the Catacombs level curve. On it, `xpForLevel(curve, level)` answers the total XP to reach a level, which the five dungeon classes level on too, and `levelForXp(curve, xp)` the level a total XP reaches and the progress into the next. `catalog.levels.catacombsGoal({ xp, level })` answers what some XP still needs for a level, the next one by default, shaped as a slayer goal is. `catalog.levels.floorXp()` lists the XP a run of a Catacombs floor gives before bonuses, for the floors the wiki states it for.
- **Reward chests.** `catalog.loot.chests()` lists the Catacombs' and Kuudra's reward chests, `catalog.loot.contentsOf(chest)` what one can hold, with the odds and what opening it costs, and `catalog.loot.lootFor(id)` the rows that give an item, which `sortChestLoot` orders best first.
- **Attribute shards.** `catalog.shards.fuse(aId, bId)` answers what the Fusion Machine offers for two shards, `catalog.shards.fusionsFor(id)` every pair that gives a shard, and `catalog.shards.originsOf(id)` one pair for each shard it can come from. `all()` lists every shard's record, and `get(id)` looks one up.
- **NPCs.** `catalog.npcs.get(id)` answers where an NPC stands and what it sells, `catalog.npcs.offersFor(id)` who sells an item and for what, and `catalog.npcs.offersUsing(id)` the offers an item pays for. `all()` lists every NPC.
- **Pets.** `catalog.pets.loreAt(id, level)` answers a pet's lore with its values at that level, and `catalog.pets.katChainTo(id)` the Kat upgrades that lead to it, lowest first. `katUpgradesUsing(id)` lists the upgrades an item pays for, `all()` every pet, and `get(id)` looks one up.
- **Mobs.** `catalog.mobs.dropSourcesFor(id)` lists the mobs that drop an item, with their odds, which `sortDropSources` orders best first. `catalog.mobs.get(id)` answers a mob's variants, each with its level, health, island, requirements and drops, and `all()` lists every mob.
- **Skill XP.** `catalog.levels.skillXpFromItem(id)` lists the skill XP an item gives for each action, such as breaking its block.

The records and answers have [Zod](https://zod.dev) schemas beside their types, such as `ItemPlanSchema`, `WaySchema` and `SearchPageSchema`, for checking them or nesting them in the schemas of an API contract.

## Install

```sh
npm install @r0cksolid/emerald-core
```

Zod 4 is a peer dependency, from the version its `package.json` names or later. npm and pnpm install it for you unless your project already has it; with Yarn, add `zod` yourself. A project on Zod 3 has to move to 4 first. The core's code carries the parts of Zod it uses and never loads the installed copy; only the type declarations use that one, so your code and the core share its types and you can compose the core's schemas into your own.

In a browser, a Content-Security-Policy without `unsafe-eval` reports one violation when the core is imported, because Zod tries whether it may compile its checks. The core works all the same, with checks that aren't compiled. To avoid the report, call `z.config({ jitless: true })` in a module you import before the core; the setting reaches the core's copy of Zod too.

The package is ESM only and ships type declarations. Its entries:

- `@r0cksolid/emerald-core`, the main entry: the catalog, every query, and the schemas and types that no other entry has. It imports nothing from Node, so it runs in any JavaScript runtime.
- `@r0cksolid/emerald-core/loader`: `loadItemCatalog`, which reads a snapshot from disk, and `committedDataDirectory`, which finds the snapshot this package ships. It needs Node.
- `@r0cksolid/emerald-core/greenhouse`: the Greenhouse's lookups, schemas and types. Like the main entry, it imports nothing from Node.
- `@r0cksolid/emerald-core/levels`: the lookups, schemas and types of the slayers, the Catacombs levels and skill XP, with `xpForLevel`, `levelForXp` and `slayerLevel`. It imports nothing from Node either.
- `@r0cksolid/emerald-core/loot`: the lookups, schemas and types of the reward chests, with `sortChestLoot`. It imports nothing from Node either.
- `@r0cksolid/emerald-core/shards`: the lookups, schemas and types of the attribute shards and their fusions. It imports nothing from Node either.
- `@r0cksolid/emerald-core/npcs`: the lookups, schemas and types of the NPCs and their offers. It imports nothing from Node either.
- `@r0cksolid/emerald-core/pets`: the lookups, schemas and types of the pets and their Kat upgrades, with `petValueAt`. It imports nothing from Node either.
- `@r0cksolid/emerald-core/recipes`: the lookups, schemas and types of the recipes other than Kat's upgrades and the NPCs' offers. It imports nothing from Node either.
- `@r0cksolid/emerald-core/mobs`: the lookups, schemas and types of the mobs and their drops, with `sortDropSources`, `sortDrops`, `dropOddsKind` and `mobId`. It imports nothing from Node either.
- `@r0cksolid/emerald-core/data/greenhouse.json`, `@r0cksolid/emerald-core/data/levels.json`, `@r0cksolid/emerald-core/data/loot.json`, `@r0cksolid/emerald-core/data/shards.json`, `@r0cksolid/emerald-core/data/npcs.json`, `@r0cksolid/emerald-core/data/pets.json`, `@r0cksolid/emerald-core/data/recipes.json` and `@r0cksolid/emerald-core/data/mobs.json`: those modules' records, typed as `GreenhouseData`, `LevelsData`, `LootData`, `ShardsData`, `NpcsData`, `PetsData`, `RecipesData` and `MobsData`.

## Load the snapshot

The package ships its snapshot in `data/`: `snapshot.json`, `greenhouse.json`, `levels.json`, `loot.json`, `shards.json`, `npcs.json`, `pets.json`, `recipes.json` and `mobs.json` hold the records, and `snapshot.meta.json` records where they came from and when.

```js
import { itemPlan, itemWays } from '@r0cksolid/emerald-core'
import { committedDataDirectory, loadItemCatalog } from '@r0cksolid/emerald-core/loader'

// `null`: load without the generated icon images, which this package does not include.
const catalog = await loadItemCatalog(committedDataDirectory(), null)

const { rows } = catalog.search('refined diamond', 5, 0)
// rows[0].item: { id: 'REFINED_DIAMOND', displayName: 'Refined Diamond', rarity: 'EPIC', … }

for (const way of itemWays(catalog, 'REFINED_DIAMOND')) console.log(way.branch, way.method) // make forging

const plan = itemPlan(catalog, 'REFINED_DIAMOND', 2)
console.log(plan.steps.map((step) => `${step.count} × ${step.item}`))
// [ '640 × ENCHANTED_DIAMOND', '4 × ENCHANTED_DIAMOND_BLOCK', '2 × REFINED_DIAMOND' ]
console.log(plan.materials.map((material) => `${material.count} × ${material.item}`))
// [ '102400 × DIAMOND' ]
console.log(plan.totals) // { coins: 0, currencies: [], durationSeconds: 57600 }
```

`loadItemCatalog(directory, generatedDirectory, options?)` checks `snapshot.json`, `greenhouse.json`, `levels.json`, `loot.json`, `shards.json`, `npcs.json`, `pets.json`, `recipes.json`, `mobs.json` and `snapshot.meta.json` against their schemas, unless they are the shipped ones, which were checked when the package was built. It fails, naming the file, when one is missing, cannot be parsed, or has another schema version. Its second argument is never optional. With `null`, no image is read, the catalog's glyph table is empty and its `digits` are `undefined`. With a directory of the generated icon and glyph PNGs, every PNG the snapshot names must be in it, and each glyph's and digit's size is read from its file. The options' `levels` writes the levels of runes, enchanted books and minions as `roman`, the default, or `number`.

Load the catalog once and keep it: it indexes the records once, some of them on first use, and its answers never change afterwards. A newer snapshot means a new catalog.

Outside Node, read the ten files yourself and pass their contents to `createItemCatalog({ snapshot, meta, greenhouse, levels, loot, shards, npcs, pets, recipes, mobs }, options?)` from the main entry. It trusts its input, so check records that aren't the shipped ones first, and pass on what `SnapshotSchema`, `MetaSchema`, `GreenhouseDataSchema`, from the `/greenhouse` entry, `LevelsDataSchema`, from `/levels`, `LootDataSchema`, from `/loot`, `ShardsDataSchema`, from `/shards`, `NpcsDataSchema`, from `/npcs`, `PetsDataSchema`, from `/pets`, `RecipesDataSchema`, from `/recipes`, and `MobsDataSchema`, from `/mobs`, return from `parse`. The doc comments of `createGreenhouse`, `createLevels`, `createShards`, `createNpcs`, `createPets` and `createMobs` list what else their records must keep.

Recipes carry a `completeness`, and a plan expands only complete ones. `itemPlan`, `slayerGoal` and `catacombsGoal` throw on input they can't answer; their doc comments list when.

## Use the Greenhouse alone

`createGreenhouse` needs only the Greenhouse's records, so a page that shows mutations doesn't have to load the whole snapshot:

```js
import { createGreenhouse } from '@r0cksolid/emerald-core/greenhouse'
import records from '@r0cksolid/emerald-core/data/greenhouse.json' with { type: 'json' }

const greenhouse = createGreenhouse(records)
greenhouse.layoutFor('LONELILY') // { kind: 'special', id: 'LONELILY', rule: 'emptyRing' }
```

The records name items by id; an item's shown name comes from the catalog.

## Requirements

Node 26 or later (`"engines": { "node": ">=26" }`).

## Data sources and credits

The snapshot is derived from these sources. `snapshot.meta.json` pins each one: the commits of NEU, SkyShards and SkyShards-Greenhouse, the revision of each wiki page, and the version, URL or time read and the SHA-1 of the others. `data/` keeps the notice of every source that has one beside the snapshot.

- **NotEnoughUpdates-REPO (NEU)**, MIT licence, copyright Moulberry; notice in `data/LICENSE`. NEU gives the item records, their names and lore, recipes, NPC offers and trades, mob drops, and pets' values at each level.
- **SkyShards**, MIT licence, copyright Campion; notice in `data/LICENSE.skyshards`. SkyShards gives the attribute shards' fusion facts and their Attribute Menu text.
- **SkyShards-Greenhouse**, MIT licence, copyright Campion; notice in `data/LICENSE.skyshards-greenhouse`. SkyShards-Greenhouse gives what each Greenhouse mutation spawns from, and where each Greenhouse plant can stand.
- **Hypixel's SkyBlock resource pack**, under its own licence; notice in `data/LICENSE.hypixel`. Item icons and the pack's stat, skill and mob symbols are drawn from it. The snapshot records only the pack's URL and SHA-1, content hashes that name the generated images, and the private-use code points of its symbols.
- **Hypixel's collections resource**, `https://api.hypixel.net/v2/resources/skyblock/collections`, from Hypixel's public API. It gives the collection items and the skill each counts toward, which is how a plan knows an item is collected rather than made or bought. It comes with no licence notice, so it is credited here.
- **Hypixel's items resource**, `https://api.hypixel.net/v2/resources/skyblock/items`, from Hypixel's public API. It gives the skill XP an item earns for each action, such as breaking its block, which is how a member of an aggregate collection, such as either mushroom, is known to be gathered. It comes with no licence notice, so it is credited here.
- **The Hypixel SkyBlock Wiki**, `https://hypixelskyblock.minecraft.wiki`, written by its community, under [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/); notice in `data/LICENSE.wiki`, which lists the records adapted from it. **Those records may not be used commercially, and must be shared under the same licence.** The wiki gives the level up to which each enchantment's books combine in an Anvil, what brews each potion, what the Catacombs' and Kuudra's reward chests hold, the base XP of a run of some Catacombs floors, and the health of the mob variants. Where NEU's slayer constants differ from the game, it also gives the figures the importer uses instead: Tarantula Broodfather's first two level totals, and Inferno Demonlord's and Riftstalker Bloodfiend's costs. The importer holds those few numbers, each beside a link to its page, so no revision is pinned for them.
- **Minecraft**, by Mojang Studios, under the Minecraft EULA and the Microsoft Services Agreement; notice in `data/LICENSE.minecraft`. Icons are drawn from a pinned client jar's models and textures, and some game-font symbols from its font sheets. The snapshot records only the release, the jar's URL and SHA-1, and image content hashes. Player heads are named by the skin hash Minecraft's texture server uses.
- **GNU Unifont**, the game font's fallback as Minecraft ships it, under the SIL Open Font License 1.1 or the GNU GPL version 2 or later with the font embedding exception; notice in `data/LICENSE.unifont`. Symbols that neither the pack nor Minecraft's sheets draw come from it. The snapshot records only its asset index pin and hashes.

The package contains no pixels from the pack, Minecraft or Unifont, only the references and hashes above.

## Licence

The code is MIT, copyright R0ck Solid Software (`LICENSE`). The licence does not cover the snapshot's contents, which stay under their sources' terms above. Among them, the records adapted from the Hypixel SkyBlock Wiki, which `data/LICENSE.wiki` lists, are under CC BY-NC-SA 3.0: non-commercial use only, shared alike. So the package's `license` field is `MIT AND CC-BY-NC-SA-3.0`. Item names and lore are Hypixel's text, as NEU transcribes it.

This package is not affiliated with or endorsed by Hypixel or Mojang. It is not an official Minecraft product.
