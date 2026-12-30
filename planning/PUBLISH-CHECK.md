# Publish check

Work deferred until a release of `@r0cksolid/emerald-core` and `@r0cksolid/emerald-cli`. Settle each item before the next release, and add to the list whenever something is deferred until a release. A settled item leaves the list, and any reasoning worth keeping moves to the docs or an ADR.

## Releases

- [ ] Name in the next GitHub Release that `MOB_KINDS` no longer holds `Rift`, and that `SKYBLOCK_ENIGMA_SOUL`, `SKYBLOCK_FLY`, `SKYBLOCK_SILVERFISH` and `SKYBLOCK_SPIDER` are now of category `item`, not `mob`, with no `mobKind`. Their shown names stay the same. 0.5.0's schemas accept the new output, but 0.6.0's reject a stored summary whose `mobKind` is `Rift`. A client that filters search by category finds the four under `item`.
- [ ] Name in the next GitHub Release that `ItemCatalog` gains `mobVariants`, every mob variant's record. A hand-built `ItemCatalog` must add it.
