# Publish check

Work deferred until a release of `@r0cksolid/emerald-core` and `@r0cksolid/emerald-cli`. Settle each item before the next release, and add to the list whenever something is deferred until a release. A settled item leaves the list, and any reasoning worth keeping moves to the docs or an ADR.

## Greenhouse

- [ ] Confirm in game that a mutation's requirements count the 8 slots around it, not only the 4 orthogonal ones. `greenhouseLayout` and `ringSlots` assume the 8-way ring, as SkyShards-Greenhouse and the wiki do, but the patch notes say only "surrounded". Print a 4-requirement mutation's layout with `emerald greenhouse`, such as Duskbloom's, and compare it with the Carpenter's layout preview. If only the 4 orthogonal slots count, change `ringSlots` and the ring section of `docs/GREENHOUSE.md`.

## Releases

- [ ] Release the next version as a minor bump, not a patch, because the core's API breaks: the snapshot format moves to version 15 ([mined blocks](../docs/ITEMS.md#mined-blocks) and [skill actions](../docs/ITEMS.md#skill-actions)), `WaySchema` gains Gathering arms with evidence `block` and `skillAction`, `ItemCatalog` gains a required `minedBlocksOf` and `skillActionsOf`, and a skipped entry's `kind` can be `block` or `skillAction`. The GitHub Release names each break and what a caller does about it.
