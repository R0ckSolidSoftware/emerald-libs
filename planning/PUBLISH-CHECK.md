# Publish check

Work deferred until a release of `@r0cksolid/emerald-core` and `@r0cksolid/emerald-cli`. Settle each item before the next release, and add to the list whenever something is deferred until a release. A settled item leaves the list, and any reasoning worth keeping moves to the docs or an ADR.

## Greenhouse

- [ ] Confirm in game that a mutation's requirements count the 8 slots around it, not only the 4 orthogonal ones. `greenhouseLayout` and `ringSlots` assume the 8-way ring, as SkyShards-Greenhouse and the wiki do, but the patch notes say only "surrounded". Print a 4-requirement mutation's layout with `emerald greenhouse`, such as Duskbloom's, and compare it with the Carpenter's layout preview. If only the 4 orthogonal slots count, change `ringSlots` and the ring section of `docs/GREENHOUSE.md`.

## Releases

- [ ] Release both packages as 0.4.0, not a patch, because the core's API breaks: the snapshot moves past NEU's mob revamp, and Gathering gains two kinds of evidence. Name each change and what a caller does about it in the v0.4.0 GitHub Release:
  - The snapshot format moves to version 16. A snapshot written by 0.3.0's importer no longer loads. Load the packaged one, or import a new one with a default `pnpm items:import`; `--recorded` would replay the NEU revision a 0.3.0 meta records, from before the mob revamp, and the current importer is not built for those files.
  - A catalog throws `The <kind> <key> has more than one record.` when a snapshot repeats an item, mob variant, collection, mutation or NPC id, instead of keeping the last record. The packaged snapshot has none; a hand-built one removes its duplicates.
  - `WaySchema` gains Gathering arms with evidence `block`, from NEU's [mined blocks](../docs/ITEMS.md#mined-blocks), and `skillAction`, from Hypixel's items resource ([skill actions](../docs/ITEMS.md#skill-actions)). A caller that switches on a way's `evidence` handles both. Titanium Ore and the rough gemstones gain a block way; Red and Brown Mushroom, Youngite and Obsolite gain a skill action way.
  - `ItemCatalog` gains required `minedBlocksOf` and `skillActionsOf`, and a skipped entry's `kind` can be `block` or `skillAction`. A hand-built catalog provides both lookups.
  - A plan treats an item with a Gathering way as a material, not only a collection item, so plans needing Red or Brown Mushroom gather them instead of buying them, and cost less.
  - A drop's chance gains an `unknown` kind for a drop NEU gives no odds for, and a `raw` chance's text is never empty. A caller that switches on the kind handles the new arm.
  - `MobKind` loses `Animal`, `Pest` and `Mythological Creature`, and gains `Creature`, `Event Monster`, `Event Creature` and `Event Sea Creature`, NEU's new suffixes. The old kinds don't map one to one onto types. Mythological Creatures are now `Event Monster`s of type `Mythological`, and Pests are `Creature`s of type `Pest`. Animals are `Creature`s whose types vary: Cow is `Animal`, but Cod and Salmon are `Aquatic` and `Woodland`. A caller that matched on a removed kind picks the new kind or type for each case.
  - A mob's summary gains `mobTypes`, read from its lore: absent when the lore has no type line, empty when it says `None!`. The `Mob Type` and `Mob Types` lines are no longer stat keys.
  - The `salts` hunting kind is gone; those lines read as `charm`.
  - A drop source's mob gains `islandId` beside `island`. This is an addition.
  - A Mythological mob's requirements no longer include a `<Rarity> Griffin: X%` line, because NEU no longer states it.
  - NEU renamed or removed item ids that a caller may have stored: most `_ANIMAL` and some `_MONSTER` mob ids became `_CREATURE` (`COW_ANIMAL` is `COW_CREATURE`), the `PEST_*_MONSTER` ids became `*_CREATURE` (`PEST_RAT_MONSTER` is `RAT_CREATURE`), `LOOTING;1`–`LOOTING;5` became `LOOTING_NEW;1`–`LOOTING_NEW;7`, and `SUNDER;1`–`SUNDER;6` are gone. A caller maps or drops the ids it stored.
  - The core adds `forgeTime`, `forgeReduction`, `FORGE_SLOTS` and `QUICK_FORGE_LEVELS`, for how long a plan's forge steps take across a player's Forge slots, Quick Forge level and Cole's perk. This is an addition.
  - The CLI's `emerald plan` gains `--slots`, `--quick-forge` and `--cole`, which print that forge time beside the station time; they are a usage error with `--json`. Its ways print a block as `Mine Titanium Ore · Breaking Power 5` and a skill action as `Break Red Mushroom · Farming`. Its mob pages show a mob's types, and no longer show health, because NEU no longer states it.
