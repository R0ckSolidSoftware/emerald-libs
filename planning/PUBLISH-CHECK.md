# Publish check

Work deferred until a release of `@r0cksolid/emerald-core`, `@r0cksolid/emerald-icons` and `@r0cksolid/emerald-cli`. Settle each item before the next release, and add to the list whenever something is deferred until a release. A settled item leaves the list, and any reasoning worth keeping moves to the docs or an ADR.

## Releases

- [ ] Put [Upgrading from 0.6.0](#upgrading-from-060) in the next GitHub Release. It breaks every consumer of the core, and the command's `--snapshot` and `search --json`.
- [ ] Publish the first version of `@r0cksolid/emerald-icons` by hand, as [First release and trusted publishing](../docs/DEVELOPMENT.md#first-release-and-trusted-publishing) describes, before pushing the release's tag.
- [ ] Set up the trusted publisher of `@r0cksolid/emerald-icons` shortly before pushing the tag of the release after that. The release that publishes it by hand never uses the configuration, which would then expire.
- [ ] Say in the same release that a strict Content-Security-Policy reports one violation when the core is imported, and link to the core's README for how to avoid it.
- [ ] Measure on HJEMME-HOS-OS, a quiet machine, whether importing the main entry and loading the shipped snapshot got slower with Zod. [ADR 0008](../docs/adr/0008-define-the-schemas-in-zod.md) has the reason and the first measurement.

## Upgrading from 0.6.0

The core's lookups, schemas and data are now split into modules, each with an entry of its own, its schemas are Zod 4 schemas instead of JSON Schema objects, and the icons are a package of their own. The steps below are in the order a consumer takes them. A name they leave out is still in the main entry, `@r0cksolid/emerald-core`.

### 1. Install

- Install `zod`, which is now a peer dependency, in the range `packages/core/package.json` gives.
- If you draw icons or glyphs, install `@r0cksolid/emerald-icons` at the core's version.

### 2. Load the catalog and the icons

- `await loadItemCatalog(committedDataDirectory(), null, options)` -> `loadItemCatalog(options)`. It only loads the data the package ships, so `committedDataDirectory` is gone, and a missing or changed file now fails the first lookup that needs it, with an error naming the file.
- `createItemCatalog(snapshot, meta, options)` -> `createItemCatalog(data, options)`, where `data` has one property per [data file](#7-read-the-data-files), named as the file is, `meta` included. The options no longer take `glyphSizes`.
- Check records of your own before building a catalog from them: `createItemCatalog` checks nothing. Each module's schema, and the doc comment of its `create` function, say what records must keep.
- Load the icons with `await loadIcons(imageDirectory)` from `@r0cksolid/emerald-icons/loader`, whose argument is the image directory, or `null`, that `loadItemCatalog` took second. Outside Node, `createIcons(records, glyphSizes)` takes the sizes `createItemCatalog` took.

### 3. Call the lookups

Only `catalog.meta` is where it was.

| 0.6.0                                                   | Now                                                                                                                                                         |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalog.item(id)?.displayName`                         | `catalog.items.gameNameOf(id)`, the game's own name                                                                                                         |
| `catalog.item(id)`                                      | `catalog.items.get(id)` for its rarity, and the rows around this one                                                                                        |
| `catalog.item(id)?.lore`                                | `catalog.lore.linesOf(id)`                                                                                                                                  |
| `catalog.item(id)?.wikiLinks`                           | `catalog.lore.wikiLinksOf(id)`                                                                                                                              |
| `catalog.item(id)?.petLevels`                           | `catalog.pets.get(id)?.levels`                                                                                                                              |
| `catalog.item(id)?.petType`                             | The part of a pet's id before the `;`                                                                                                                       |
| `catalog.item(id)?.icon`, `catalog.summaryOf(id)?.icon` | `icons.iconOf(id)`                                                                                                                                          |
| `catalog.summaryOf(id)`                                 | `catalog.items.get(id)`                                                                                                                                     |
| `catalog.search(…)`                                     | `catalog.items.search(…)`                                                                                                                                   |
| `catalog.sharesName(id)`                                | `catalog.items.sharesName(id)`                                                                                                                              |
| `catalog.collectionOf(id)`                              | `catalog.items.collectionOf(id)`                                                                                                                            |
| `catalog.minedBlocksOf(id)`                             | `catalog.items.minedBlocksFor(id)`                                                                                                                          |
| `catalog.levels`                                        | `catalog.items.levelStyle()`                                                                                                                                |
| `catalog.stats`                                         | `catalog.lore.statStyles()`                                                                                                                                 |
| `catalog.recipesFor(id)`                                | `catalog.recipes.recipesFor(id)`, without the Kat upgrade, the last step of `catalog.pets.katChainTo(id)`, and the NPC offers, `catalog.npcs.offersFor(id)` |
| `catalog.usesOf(id)`                                    | `itemUses(catalog, id)`, from the main entry                                                                                                                |
| `catalog.offersBy(id)`                                  | `catalog.npcs.get(id)?.offers`, `undefined` for an id that is no NPC                                                                                        |
| `catalog.npcOf(id)`                                     | `catalog.npcs.get(id)?.place`                                                                                                                               |
| `catalog.dropSourcesFor(id)`                            | `catalog.mobs.dropSourcesFor(id)`                                                                                                                           |
| `catalog.dropsOf(id)`                                   | The `drops` of each of `catalog.mobs.get(id)?.variants`, which name their variant by id, as `mob`, rather than holding its facts                            |
| `catalog.mobVariants`                                   | The `variants` of each of `catalog.mobs.all()`                                                                                                              |
| `catalog.chestLootFor(id)`                              | `catalog.loot.lootFor(id)`                                                                                                                                  |
| `catalog.shards`                                        | `catalog.shards.all()`                                                                                                                                      |
| `catalog.shardOf(id)?.shard`                            | `catalog.shards.get(id)`                                                                                                                                    |
| `catalog.shardOf(id)`                                   | `catalog.shards.originsOf(id)`, for the origins                                                                                                             |
| `catalog.fusionsInto(id)`                               | `catalog.shards.fusionsFor(id)`                                                                                                                             |
| `catalog.mutationOf(id)`                                | `catalog.greenhouse.get(id)`                                                                                                                                |
| `catalog.plantOf(plant)`                                | `catalog.greenhouse.siteOf(plant)`                                                                                                                          |
| `catalog.slayers`                                       | `catalog.levels.slayers()`                                                                                                                                  |
| `catalog.catacombs`                                     | `catalog.levels.catacombs()`                                                                                                                                |
| `catalog.floorXp`                                       | `catalog.levels.floorXp()`                                                                                                                                  |
| `catalog.skillActionsOf(id)`                            | `catalog.levels.skillXpFromItem(id)`                                                                                                                        |
| `catalog.glyphs`, `catalog.digits`                      | `icons.glyphs()`, `icons.digits()`                                                                                                                          |

### 4. Call the functions

| 0.6.0                                  | Now                                                                                                                                                                                                                                                              |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `greenhouseLayout(catalog, id)`        | `catalog.greenhouse.layoutFor(id)`, which answers `undefined` for an id that isn't a mutation instead of throwing                                                                                                                                                |
| `slayerGoal(catalog, slayer, goal)`    | `catalog.levels.slayerGoal(slayer, goal)`                                                                                                                                                                                                                        |
| `levelGoal(catalog.catacombs, goal)`   | `catalog.levels.catacombsGoal(goal)`                                                                                                                                                                                                                             |
| `itemDetails(item, catalog.stats)`     | `itemDetails(catalog, id)`, which answers `undefined` for an unknown id, or `catalog.lore.detailsOf(id)`, which leaves out a pet's values. Without a catalog, `loreDetails(record, stats)` from the `/items` entry, with a record and the `stats` of `lore.json` |
| `katChainOf(catalog, recipe).steps`    | `catalog.pets.katChainTo(id)`, with the pet's id                                                                                                                                                                                                                 |
| `katChainOf(catalog, recipe).offers`   | `catalog.npcs.offersFor(petInput)`, with the first step's `petInput`                                                                                                                                                                                             |
| `sortDropSources(catalog.dropsOf(id))` | `sortDrops(variant.drops)`, from the `/mobs` entry                                                                                                                                                                                                               |
| `bookName(item)`                       | `bookName(id, lore)`                                                                                                                                                                                                                                             |
| `isLevelledBook(item)`                 | `bookName(id, lore) !== undefined`, which also needs the lore to name the book                                                                                                                                                                                   |
| `itemCategory(item)`                   | `catalog.items.get(id)?.category`                                                                                                                                                                                                                                |
| `toSummary(summary)`                   | Gone: leave out the `family` of `catalog.items.get(id)` yourself                                                                                                                                                                                                 |
| `forgedInputsOf(catalog, recipes)`     | Gone: take the forge recipes among `catalog.recipes.recipesFor(id)` of each item a forge recipe costs                                                                                                                                                            |
| `itemGlyphs(item, details, catalog)`   | `icons.itemGlyphs({ displayName, lore }, details, catalog.lore.statStyles())`, with `catalog.items.gameNameOf(id)` and `catalog.lore.linesOf(id)`                                                                                                                |

### 5. Import from the modules' entries

These names moved from `@r0cksolid/emerald-core` to the entry on the left, and the schemas and types of the subjects beside them moved too.

| Entry                                | Names                                                                                                                                                                                                 | Schemas and types of                                                                                     |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `@r0cksolid/emerald-core/items`      | `familyVariants`, `isStarred`, `mobTypeLine`, `isPrivateUse`, `SKILLS`, `ITEM_CATEGORIES`, `MOB_KINDS`, `MOB_TYPES`, `STAT_COLOURS`, `LevelStyleSchema`                                               | Categories, summaries, search, collections, mined blocks, the parts of an item's details, the stat table |
| `@r0cksolid/emerald-core/greenhouse` | `SPECIAL_RULES`, `SURFACES`                                                                                                                                                                           | The Greenhouse                                                                                           |
| `@r0cksolid/emerald-core/levels`     | `xpForLevel`, `levelForXp`, `slayerLevel`, `SLAYERS`, `XP_SKILLS`, `XP_ACTIONS`                                                                                                                       | Slayers, level curves, floor XP, skill actions                                                           |
| `@r0cksolid/emerald-core/loot`       | `DUNGEON_CHESTS`, `KUUDRA_TIERS`                                                                                                                                                                      | Chest loot                                                                                               |
| `@r0cksolid/emerald-core/shards`     | `SHARD_RARITIES`, `SHARD_CATEGORIES`, `SKILL_TABS`                                                                                                                                                    | Shards and their fusions                                                                                 |
| `@r0cksolid/emerald-core/npcs`       |                                                                                                                                                                                                       | `NpcRecipe`, `NpcRecord`, `NpcPlace`, `Coordinates`                                                      |
| `@r0cksolid/emerald-core/pets`       | `petValueAt`                                                                                                                                                                                          | `PetLevels`, `KatRecipe`, `KatChainStep`                                                                 |
| `@r0cksolid/emerald-core/recipes`    |                                                                                                                                                                                                       | Crafts, Forge recipes, trades, Anvil recipes, brews, and the costs of a craft and a trade                |
| `@r0cksolid/emerald-core/mobs`       | `sortDropSources`, `dropOddsKind`, `mobId`                                                                                                                                                            | Mobs and drops                                                                                           |
| `@r0cksolid/emerald-core/plan`       | `itemPlan`, `priceFor`, `forgeTime`, `forgeReduction`, `FORGE_SLOTS`, `QUICK_FORGE_LEVELS`, the type `ForgeSetup`                                                                                     | Plans, forge times, `StepWay`, `FusionOption`                                                            |
| `@r0cksolid/emerald-icons`           | `generatedIconPath`, `generatedIconFile`, `generatedGlyphFile`, `isGeneratedIconFile`, `GENERATED_ICON_PATH_PREFIX`, `MODEL_SIZES`, `DIGITS`, `codePointLabel`, the types `ModelSize` and `GlyphSize` | Icons, glyphs, digits                                                                                    |

### 6. Use the schemas and types

- Check with `Schema.safeParse(value)` and use the `data` it returns rather than `value`, since most of the record schemas drop a `__proto__` key without checking it. Infer a type with `z.infer`, and read a schema's fields from `Schema.shape`. `z.toJSONSchema` turns a schema into JSON Schema.
- Expect the checks to refuse four things they let through before: a count, XP total or other whole-number field of 2^53 or more (a coin amount, which can have decimals, may still be that large), `undefined` in an optional field, an empty stat name in the lore data, and an empty page title in the meta. `slayerGoal` also refuses XP of 2^53 or more.
- Expect a listed way's `method` to no longer include `hunting` and `critterSafari` in its type, which the schema never accepted. `Way`, `PlanStep`, `PlanMaterial` and `ItemPlan` hold such a way, so they narrow with it.
- `Recipe` -> `ItemRecipe` and `RecipeSchema` -> `ItemRecipeSchema`, the union of all seven kinds. The `/recipes` entry's `Recipe` is the union of its own five kinds, without the Kat upgrades and the NPC offers.
- `MobVariant` -> `MobVariantRecord` and `MobVariantSchema` -> `MobVariantRecordSchema`, from the `/mobs` entry, which also hold the island's shown name, as `island`. That entry's `MobVariant` is a variant as `catalog.mobs.get` answers it, with its drops and without the island's id.
- `Item` -> `ItemRecord` and `LoreRecord`, and `ItemSchema` -> `ItemRecordSchema` and `LoreRecordSchema`, from the `/items` entry.
- `Snapshot` and `SnapshotSchema` -> a type and a schema per data file, from its module's entry, such as `ItemsData` and `ItemsDataSchema`.
- `ItemSummary`, `RelatedItem`, `FamilyMember` and a search's rows no longer have an `icon`, `ShardOrigins` no longer has the `shard`, and an `NpcRecord` also holds its island's shown name, as `island`.
- `KatChain`, `KatChainSchema` and `FamilyEvidence` are gone with the functions that used them.

### 7. Read the data files

A file per module replaces `data/snapshot.json`, each importable as `@r0cksolid/emerald-core/data/<name>.json`. The data format is version 20.

| In `snapshot.json`                                | Now                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `items`                                           | `items` in `items.json`, which also states each item's shown name, category and family. An item's `lore` is the `lines`, and its `wikiLinks` the `wikiLinks`, of its record under `lore` in `lore.json`, and its `petLevels` the `levels` of its record under `pets` in `pets.json`. Its `petType` is gone |
| `items[].icon`, `glyphs`, `digits`                | `icons`, by item id, `glyphs` and `digits` in the icons package's `icons.json`                                                                                                                                                                                                                             |
| `collections`, `minedBlocks`                      | `items.json`                                                                                                                                                                                                                                                                                               |
| `stats`                                           | `lore.json`                                                                                                                                                                                                                                                                                                |
| `mutations`, `plants`                             | `greenhouse.json`                                                                                                                                                                                                                                                                                          |
| `slayers`, `catacombs`, `floorXp`, `skillActions` | `levels.json`                                                                                                                                                                                                                                                                                              |
| `chestLoot`                                       | `rows` in `loot.json`                                                                                                                                                                                                                                                                                      |
| `shards`                                          | `shards.json`                                                                                                                                                                                                                                                                                              |
| `npcs`                                            | `places` in `npcs.json`                                                                                                                                                                                                                                                                                    |
| `recipes` of kind `npc`                           | `offers` in `npcs.json`                                                                                                                                                                                                                                                                                    |
| `recipes` of kind `kat`                           | `upgrades` in `pets.json`                                                                                                                                                                                                                                                                                  |
| `recipes` of every other kind                     | `recipes` in `recipes.json`                                                                                                                                                                                                                                                                                |
| `mobVariants`                                     | `variants` in `mobs.json`                                                                                                                                                                                                                                                                                  |
| `dropSources`                                     | `drops` in `mobs.json`                                                                                                                                                                                                                                                                                     |
| `islands`                                         | Gone, since each record names its island                                                                                                                                                                                                                                                                   |

`data/snapshot.meta.json` is now `data/meta.json`.

### 8. Run the command

- `emerald` no longer takes `--snapshot`: every command answers from the data it ships with. A program with data of its own passes it to `createItemCatalog`.
- The rows of `emerald search --json` no longer have an `icon`.
