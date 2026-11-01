# Later

Known problems and wanted features that matter but don't need doing yet. None of them affects the committed snapshot. Each one is written so it can be picked up without other context.

## The quest tree copies shared ingredients

The core planner (`itemPlan`) makes each item once: it adds up every branch's demand for an item before rounding that item's runs. The interactive quest view (`questOf` in `apps/cli/src/interactive/quest.ts`) turns that plan into a tree to tick off, and the tree loses that sharing: `shapeOf` expands every input under every step that takes it, and a shared step is split into one share per branch, each ticked separately.

This costs little today. The largest committed plan, `INFERNO_GENERATOR_11`, has 339 tree nodes for 31 distinct items, and the deepest has 15 levels. `MAX_NODES` refuses a tree over 1,000 nodes before it is built, so a plan whose items share inputs level after level fails with a clear message instead of exhausting memory. `quest.committed.test.ts` builds every committed recipe output's quest, so a refresh that crosses the limit fails there rather than in front of a player. Because the interactive mode loads only the committed snapshot, that message isn't drawn as a screen; it would end the session.

Separate ticks stay correct for shared items, because ticking a branch covers only that branch's share. A third of the plans with steps share a step or material, so the only cost is ticking one ingredient in more than one place.

**Direction:** leave this alone unless those repeated ticks annoy players or a refresh crosses the limit. If either happens, replace the tree with a flat checklist in the plan's step order, one row per item, labelled with what each is for. Ticks are then independent, which removes `apportion` and `share`. Keeping a tree with reference rows instead would need new rules, because ticking one parent of a shared item doesn't mean all of that item is in hand.

## Recorded imports forget skipped collection entries

`pnpm items:import --recorded` reuses the committed snapshot's collection records rather than fetching Hypixel's collections resource, because Hypixel serves only its current version (`packages/importer/src/cli.ts`, where the `CollectionsSource` is chosen). The snapshot holds only the records whose item had an item file. Entries skipped for a missing item file are gone. So `collectionsOf` in `packages/importer/src/collections.ts` can't reproduce the original import:

- **Skipped entries disappear from the report.** A resource that names `DIAMOND` and `NEW_ORE`, with only `DIAMOND` having an item file, reports `NEW_ORE` as skipped. The recorded replay of that import reports nothing skipped.
- **Fixed entries never come back.** If an importer change or a newer NEU revision gives `NEW_ORE` an item file, the recorded import still yields only `DIAMOND`. Only a fresh fetch recovers the entry.

This breaks the promise in `docs/ITEMS.md` that a recorded import with an unchanged importer changes only the import time.

**Direction:** record the collection entries as read from the resource, before any are filtered by item file. Keep them beside the snapshot or in its meta, so a recorded import can run the same filtering again. At minimum, carry the skipped entries forward. If even that is too much, document that entries skipped by a recorded import need a fresh fetch to recover.

## Mythological shards' Hunting rows may need a gate

The Cretan Bull, Minos Hunter, Minotaur, Sphinx and King Minos Shards list `Catch with Pocket Black Hole.` and a charm line, and all their rows are untagged, although `docs/ITEMS.md` says a Mythological Creature's drops need the Mythological Ritual perk. These shards have no drop table, so `dropTagsOf` never sees them. It changes no plan today, because all five fuse.

**Direction:** first confirm in the game whether these shards can only be caught while the perk is active. If so, key the gate on the shard, not on the line in `HUNT_LINE_TAGS`, because `Catch with Pocket Black Hole.` appears on 61 shards.

## `main` doesn't require its checks

`.github/workflows/checks.yml` runs on pull requests and on pushes to `main`, but `main` has no branch protection or ruleset, so a failing check doesn't block a merge. `docs/ITEMS.md` and `refresh-items.yml` both call them required checks. The committed-snapshot tests depend on this: they are what catches a refresh that breaks a hand-kept table, such as a book losing its source block.

**Direction:** add a ruleset requiring the `Format, lint, types, and tests` check on `main`. A ruleset also blocks direct pushes to `main`, so add a bypass for the owner if those should keep working.

## A setting to show enchantment levels as numbers

Enchanted book levels are Roman numerals, such as Sharpness VII, and higher levels are hard to read at a glance. A user setting would show them as plain numbers instead, such as Sharpness 7, everywhere a book's name or level appears.

The name is fixed in the core today: `summarize` in `packages/core/src/category.ts` sets a book's display name to the line `bookName` builds, level included. A setting belongs in the app, not in the catalog, so the app has to build the name itself from the book's family tag, which holds the enchantment's `base` name and its level as `order`.

**Direction:** decide first where the setting is kept, because the CLI has no saved settings yet, and whether minion tiers follow it, since they are Roman numerals too. Then format book names through one function in `apps/cli`, used by `grind ways`, `grind plan` and the interactive mode. `--json` keeps the core's values, and search should find a book by either form, as `smite 7` does today.
