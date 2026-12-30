# Publish check

Work deferred until a release of `@r0cksolid/emerald-core` and `@r0cksolid/emerald-cli`. Settle each item before the next release, and add to the list whenever something is deferred until a release. A settled item leaves the list, and any reasoning worth keeping moves to the docs or an ADR.

## Releases

- [ ] Name in the next GitHub Release that `MOB_KINDS` no longer holds `Rift`, and that `SKYBLOCK_ENIGMA_SOUL`, `SKYBLOCK_FLY`, `SKYBLOCK_SILVERFISH` and `SKYBLOCK_SPIDER` are now of category `item`, not `mob`, with no `mobKind`. Their shown names stay the same. 0.5.0's schemas accept the new output, but 0.6.0's reject a stored summary whose `mobKind` is `Rift`. A client that filters search by category finds the four under `item`.
- [ ] Name in the next GitHub Release that `ItemCatalog` gains `mobVariants`, every mob variant's record. A hand-built `ItemCatalog` must add it.
- [ ] Name in the next GitHub Release that the snapshot format is version 19. The loader rejects a version 18 snapshot, and a hand-built meta must add `wiki`, `counts.recipes.anvil`, `counts.recipes.brew` and `counts.chestLoot`. A hand-built snapshot must add `chestLoot`, and a hand-built `ItemCatalog` must add `chestLootFor`.
- [ ] Name in the next GitHub Release the new `anvil` recipe kind and Make station, which 0.5.0's schemas reject, and which every `switch` over a recipe's `kind` or a way's `method` must handle. Plans now combine a book from lower levels, down to level I for most, instead of leaving it a material.
- [ ] Name in the next GitHub Release the new `brew` recipe kind and `brewing` Make station, which need the same handling. Potions gain ways and plans; one run gives three potions.
- [ ] Name in the next GitHub Release the new way evidence `chest`, a row of the loot table of a reward chest in the Catacombs or after Kuudra, which 0.5.0's schemas reject, and which every `switch` over a way's `evidence` must handle. Items in those tables have these ways instead of NEU's chest drops, whose record is a `DropSource`, and instead of a listed `Catacombs` or `Kuudra`. The record's `kind` tells the two apart. `dropsOf` still answers NEU's drops for a floor boss.
- [ ] Name in the next GitHub Release that the crafting recipes of `LIFE_STEAL;2`, `LUCK;4`, `POWER;4` and `VENOMOUS;4` are gone. NEU still has them, but by the wiki the game removed them in SkyBlock 0.20.1.
- [ ] Name in the next GitHub Release that part of the core's data, which `data/LICENSE.wiki` lists, is adapted from the Hypixel SkyBlock Wiki under CC BY-NC-SA 3.0: non-commercial use only, shared alike. Decide before publishing whether the packages' `license` fields, now `MIT`, should say so too.
