# Later

Known problems and wanted features that matter but don't need doing yet. None of them affects the committed snapshot. Each one is written so it can be picked up without other context.

## The quest tree copies shared ingredients

The core planner (`itemPlan`) makes each item once: it adds up every branch's demand for an item before rounding that item's runs. The interactive quest view (`questOf` in `apps/cli/src/interactive/quest.ts`) turns that plan into a tree to tick off, and the tree loses that sharing: `shapeOf` expands every input under every step that takes it, and a shared step is split into one share per branch, each ticked separately.

This costs little today. The largest committed plan, `INFERNO_GENERATOR_11`, has 339 tree nodes for 31 distinct items, and the deepest has 15 levels. `MAX_NODES` refuses a tree over 1,000 nodes before it is built, so a plan whose items share inputs level after level fails with a clear message instead of exhausting memory. `quest.committed.test.ts` builds every committed recipe output's quest, so a refresh that crosses the limit fails there rather than in front of a player. Because the interactive mode loads only the committed snapshot, that message isn't drawn as a screen; it would end the session.

Separate ticks stay correct for shared items, because ticking a branch covers only that branch's share. A third of the plans with steps share a step or material, so the only cost is ticking one ingredient in more than one place.

**Direction:** leave this alone unless those repeated ticks annoy players or a refresh crosses the limit. If either happens, replace the tree with a flat checklist in the plan's step order, one row per item, labelled with what each is for. Ticks are then independent, which removes `apportion` and `share`. Keeping a tree with reference rows instead would need new rules, because ticking one parent of a shared item doesn't mean all of that item is in hand.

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
