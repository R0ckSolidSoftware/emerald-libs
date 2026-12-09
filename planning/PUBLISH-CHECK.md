# Publish check

Work deferred until a release of `@r0cksolid/emerald-core` and `@r0cksolid/emerald-cli`. Settle each item before the next release, and add to the list whenever something is deferred until a release. A settled item leaves the list, and any reasoning worth keeping moves to the docs or an ADR.

## Releases

- [ ] Release the next version as a minor, not a patch, and name in its GitHub Release that `PlanStepSchema` gains a required `outputCount`, how many of the item one run yields. 0.4.0's schemas close a plan step, so a client validating against them rejects the new `emerald plan --json` output, and the new schema rejects plan JSON saved by 0.4.0. Upgrade a validating client with the producer, and plan saved plans again rather than revalidating them.
- [ ] Name in the next GitHub Release that the snapshot format is version 17, which adds the `slayers` records behind `slayerGoal` and `emerald slayer`, and the `catacombs` level curve (`LevelCurveSchema`) behind `xpToLevel` and `emerald xp`. The 0.4.0 loader rejects a version 17 snapshot and this one rejects version 16, and a client that builds its own snapshot for `createItemCatalog` must add `slayers` and `catacombs`; a hand-built `ItemCatalog` must add `catacombs`.
- [ ] Name in the next GitHub Release that `WaySchema` gains a Critter Safari way: method `critterSafari`, evidence `safari`, with a `SafariSchema` record. 0.4.0's schemas don't accept that arm, so a client validating `emerald ways --json` or `emerald plan --json` against them rejects output for any shard got in the Critter Safari. Upgrade a validating client with the producer.
