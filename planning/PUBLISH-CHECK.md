# Publish check

Work deferred until a release of `@r0cksolid/emerald-core` and `@r0cksolid/emerald-cli`. Settle each item before the next release, and add to the list whenever something is deferred until a release. A settled item leaves the list, and any reasoning worth keeping moves to the docs or an ADR.

## Releases

- [ ] Say in the next GitHub Release that the core's schemas are now Zod 4 schemas instead of JSON Schema objects, which breaks every consumer that uses one. Name what a consumer changes:
  - Install `zod`, which is now a peer dependency, in the range `packages/core/package.json` gives.
  - Check with `Schema.safeParse(value)` and use the `data` it returns rather than `value`, since most of the record schemas drop a `__proto__` key without checking it. Infer a type with `z.infer`, and read a schema's fields from `Schema.shape`. `z.toJSONSchema` turns a schema into JSON Schema.
  - Expect the checks to refuse four things they let through before: a count, XP total or other whole-number field of 2^53 or more (a coin amount, which can have decimals, may still be that large), `undefined` in an optional field, an empty stat name in the snapshot, and an empty page title in its meta. `loadItemCatalog` also refuses a file with a `__proto__` key, and `slayerGoal` XP of 2^53 or more.
  - Expect a listed way's `method` to no longer include `hunting` and `critterSafari` in its type, which the schema never accepted. `Way`, `PlanStep`, `PlanMaterial` and `ItemPlan` hold such a way, so they narrow with it.
  - Expect the message of `loadItemCatalog` for a malformed file to go on after the file's name, with the first thing that is wrong, and its path when there is one.
- [ ] Say in the same release that the Greenhouse, the levels, the chest loot and the attribute shards are modules of their own, which breaks every consumer that reads them. Name what a consumer changes:
  - Call `catalog.greenhouse.get(id)` instead of `mutationOf(id)`, `catalog.greenhouse.siteOf(plant)` instead of `plantOf(plant)`, and `catalog.greenhouse.layoutFor(id)` instead of `greenhouseLayout(catalog, id)`. `layoutFor` answers `undefined` for an id that isn't a mutation, where `greenhouseLayout` threw an error.
  - Import the Greenhouse's schemas and types from `@r0cksolid/emerald-core/greenhouse`.
  - Call the levels' lookups on `catalog.levels`: `slayers` -> `slayers()`, `slayerGoal(catalog, slayer, goal)` -> `slayerGoal(slayer, goal)`, `catacombs` -> `catacombs()`, `levelGoal(catalog.catacombs, goal)` -> `catacombsGoal(goal)`, `floorXp` -> `floorXp()` and `skillActionsOf(id)` -> `skillXpFromItem(id)`. The level style that was `catalog.levels` is now `catalog.levelStyle()`.
  - Import `xpForLevel`, `levelForXp`, `slayerLevel`, `SLAYERS`, `XP_SKILLS`, `XP_ACTIONS` and the schemas and types of the slayers, level curves, floor XP and skill actions from `@r0cksolid/emerald-core/levels`.
  - Call `catalog.chestLootFor(id)` -> `catalog.loot.lootFor(id)`, and import `DUNGEON_CHESTS`, `KUUDRA_TIERS` and the schemas and types of the chest loot from `@r0cksolid/emerald-core/loot`.
  - Call the shards' lookups on `catalog.shards`: `shards` -> `shards.all()`, `shardOf(id).shard` -> `shards.get(id)`, `shardOf(id)` -> `shards.originsOf(id)` for the origins, which no longer hold the record, and `fusionsInto(id)` -> `shards.fusionsFor(id)`. Import `SHARD_RARITIES`, `SHARD_CATEGORIES`, `SKILL_TABS` and the schemas and types of the shards and their fusions from `@r0cksolid/emerald-core/shards`.
  - Read `mutations` and `plants` from `greenhouse.json`, `slayers`, `catacombs`, `floorXp` and `skillActions` from `levels.json`, `chestLoot` as `rows` from `loot.json`, and `shards` from `shards.json`, instead of `snapshot.json`, and pass `createItemCatalog` one object, `{ snapshot, meta, greenhouse, levels, loot, shards }`, before its options. The data format is version 20.
  - Check records of your own before building a catalog from them: `createItemCatalog` no longer refuses a Greenhouse mutation that shares its id, or requires a plant that has no record or that it already requires, nor slayers, level totals or floor XP that break a rule the doc comment of `createLevels` lists.
- [ ] Say in the same release that `emerald` no longer takes `--snapshot`: every command answers from the data it ships with. A program with data of its own passes it to `createItemCatalog`.
- [ ] Remove the directory `loadItemCatalog` takes before the release, so that it only loads the shipped data.
- [ ] Say in the same release that a strict Content-Security-Policy reports one violation when the core is imported, and link to the core's README for how to avoid it.
- [ ] Say in the same release that the core's download grows by about a fifth, from about 1,300 KB to 1,580 KB, mostly for `dist/prepared.json`, which lets the loader read single records of the snapshot.
- [ ] Measure on HJEMME-HOS-OS, a quiet machine, whether importing the main entry and loading the shipped snapshot got slower with Zod. [ADR 0008](../docs/adr/0008-define-the-schemas-in-zod.md) has the reason and the first measurement.
