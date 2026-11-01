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

## Neither branch enforces its checks

`.github/workflows/checks.yml` runs on pull requests into `dev` and `main`, but neither branch enforces the result. `dev`, the default branch where work merges, has no ruleset, so a failing check doesn't block a merge. `main`, the release branch, has the ruleset `read-only (main)`, which requires a check named `Checks passed`. No workflow produces that check, so nothing can merge into `main` until it changes. `docs/ITEMS.md` and `refresh-items.yml` both call these required checks. The committed-snapshot tests depend on this: they are what catches a refresh that breaks a hand-kept table or crosses the quest size limit.

**Direction:** change the required check on `main` to `Format, lint, types, and tests`, and add a ruleset on `dev` requiring the same check. A required check also blocks direct pushes, so add a bypass for the owner if those should keep working.
