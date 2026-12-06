# Publish check

Work deferred until a release of `@r0cksolid/emerald-core` and `@r0cksolid/emerald-cli`. Settle each item before the next release, and add to the list whenever something is deferred until a release. A settled item leaves the list, and any reasoning worth keeping moves to the docs or an ADR.

## Greenhouse

- [ ] Confirm in game that a mutation's requirements count the 8 slots around it, not only the 4 orthogonal ones. `greenhouseLayout` and `ringSlots` assume the 8-way ring, as SkyShards-Greenhouse and the wiki do, but the patch notes say only "surrounded". Print a 4-requirement mutation's layout with `emerald greenhouse`, such as Duskbloom's, and compare it with the Carpenter's layout preview. If only the 4 orthogonal slots count, change `ringSlots` and the ring section of `docs/GREENHOUSE.md`.

## Releases

- [ ] Release both packages as 0.4.0, not a patch, because the snapshot moves to NEU's mob revamp and the core's API breaks with it. Name each change and what a caller does about it in the v0.4.0 GitHub Release:
  - The snapshot format moves to version 16. A snapshot written by 0.3.0's importer no longer loads. Load the packaged one, or import a new one with a default `pnpm items:import`; `--recorded` would replay the NEU revision a 0.3.0 meta records, from before the mob revamp, and the current importer is not built for those files.
  - A drop's chance gains an `unknown` kind for a drop NEU gives no odds for, and a `raw` chance's text is never empty. A caller that switches on the kind handles the new arm.
  - `MobKind` loses `Animal`, `Pest` and `Mythological Creature`, and gains `Creature`, `Event Monster`, `Event Creature` and `Event Sea Creature`, NEU's new suffixes. The old kinds don't map one to one onto types. Mythological Creatures are now `Event Monster`s of type `Mythological`, and Pests are `Creature`s of type `Pest`. Animals are `Creature`s whose types vary: Cow is `Animal`, but Cod and Salmon are `Aquatic` and `Woodland`. A caller that matched on a removed kind picks the new kind or type for each case.
  - A mob's summary gains `mobTypes`, read from its lore: absent when the lore has no type line, empty when it says `None!`. The `Mob Type` and `Mob Types` lines are no longer stat keys.
  - The `salts` hunting kind is gone; those lines read as `charm`.
  - A drop source's mob gains `islandId` beside `island`. This is an addition.
  - A Mythological mob's requirements no longer include a `<Rarity> Griffin: X%` line, because NEU no longer states it.
  - The CLI's mob pages no longer show health, because NEU no longer states it.
  - NEU renamed or removed item ids that a caller may have stored: most `_ANIMAL` and some `_MONSTER` mob ids became `_CREATURE` (`COW_ANIMAL` is `COW_CREATURE`), the `PEST_*_MONSTER` ids became `*_CREATURE` (`PEST_RAT_MONSTER` is `RAT_CREATURE`), `LOOTING;1`–`LOOTING;5` became `LOOTING_NEW;1`–`LOOTING_NEW;7`, and `SUNDER;1`–`SUNDER;6` are gone. A caller maps or drops the ids it stored.
- [ ] Release the next version as a minor bump, not a patch, because the core's API breaks: the snapshot format moves to version 16 ([mined blocks](../docs/ITEMS.md#mined-blocks) and [skill actions](../docs/ITEMS.md#skill-actions)), `WaySchema` gains Gathering arms with evidence `block` and `skillAction`, `ItemCatalog` gains a required `minedBlocksOf` and `skillActionsOf`, and a skipped entry's `kind` can be `block` or `skillAction`. The GitHub Release names each break and what a caller does about it.
