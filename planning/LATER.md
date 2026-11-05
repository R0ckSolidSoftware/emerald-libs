# Later

Known problems and wanted features that matter but don't need doing yet. None of them affects the committed snapshot. Each one is written so it can be picked up without other context.

## The quest tree copies shared ingredients

The core planner (`itemPlan`) makes each item once: it adds up every branch's demand for an item before rounding that item's runs. The interactive quest view (`questOf` in `apps/cli/src/interactive/quest.ts`) turns that plan into a tree to tick off, and the tree loses that sharing: `shapeOf` expands every input under every step that takes it, and a shared step is split into one share per branch, each ticked separately.

This costs little today. The largest committed plan, `INFERNO_GENERATOR_11`, has 339 tree nodes for 31 distinct items, and the deepest has 15 levels. `MAX_NODES` refuses a tree over 1,000 nodes before it is built, so a plan whose items share inputs level after level fails with a clear message instead of exhausting memory. `quest.committed.test.ts` builds every committed recipe output's quest, so a refresh that crosses the limit fails there rather than in front of a player. Because the interactive mode loads only the committed snapshot, that message isn't drawn as a screen; it would end the session.

Separate ticks stay correct for shared items, because ticking a branch covers only that branch's share. A third of the plans with steps share a step or material, so the only cost is ticking one ingredient in more than one place.

**Direction:** leave this alone unless those repeated ticks annoy players or a refresh crosses the limit. If either happens, replace the tree with a flat checklist in the plan's step order, one row per item, labelled with what each is for. Ticks are then independent, which removes `apportion` and `share`. Keeping a tree with reference rows instead would need new rules, because ticking one parent of a shared item doesn't mean all of that item is in hand.

The node limit also states the tree's shape twice. `treeSize` counts a step as `1 + currencies + Σ inputs`, the same rule `shapeOf` builds by, and relies on the plan listing inputs before the steps that take them. If `shapeOf` changes, `treeSize` must change with it. An overcount refuses valid quests, and an undercount lets the exponential case through. Whichever replacement is chosen should drop `treeSize`. Until then, either budget `shapeOf` directly so it throws when it creates the 1,001st node, or keep the two in step.

## Level writing lives in two modules

Writing a level in a style is done twice. `styledName` in `packages/core/src/level-style.ts` finds a trailing numeral in a shown name and rewrites it with `fromRoman`, and `familyVariants` in `packages/core/src/family.ts` writes levels with `style === 'number' ? String : toRoman`. A third style, or a change to how `number` writes, means editing both.

The dependency points the wrong way. `level-style.ts`, the lower-level idea, imports `fromRoman` from `family.ts`. `family.ts` can therefore import `LevelStyle` only as a type, because `import/no-cycle` rejects a value cycle, and `familyVariants` hard-codes `'roman'` as its default instead of using `DEFAULT_LEVEL_STYLE`. A book's name also makes a round trip: `bookName` writes the level with `toRoman`, and `styledName` parses it back.

**Direction:** when this code next changes, move `NUMERALS`, `toRoman` and `fromRoman` into `level-style.ts`, or into a leaf `numerals.ts` it imports, and add `writeLevel(order, style)` there. Then have `family.ts` and `sources.ts` import from it and `familyVariants` use `writeLevel` and `DEFAULT_LEVEL_STYLE`.

## `ItemCatalog.levels` and `familyVariants` have no caller yet

`ItemCatalog.levels` exists so that a caller can pass the catalog's style to `familyVariants`, as `docs/ITEMS.md` says. Outside tests, nothing reads the field, and nothing calls `familyVariants`. Whoever builds a catalog has already chosen its style, so the field holds state the caller already has. The interactive palette in `apps/cli/src/interactive/view/palette.ts` builds its level words with its own Roman regex over the shown name instead. In the `number` style that regex never matches, so the output is right only because it falls back to `family.order`.

**Direction:** decide both with the main-entry audit in `planning/PUBLISH-CHECK.md`, once Emerald, the first outside consumer, needs family labels. Either drop `ItemCatalog.levels` and keep `familyVariants(members, style)`, or keep both and have the palette use `familyVariants` with the catalog's style.

## The saved level style changes `emerald search --json`

`docs/DEVELOPMENT.md` promises that `--json` prints the core query's answer exactly. The saved level style is a per-user file, but it still reaches that output: after `emerald config levels number`, `emerald search smite --json` returns `"Smite 1"` where it returned `"Smite I"`. A script that wants stable output has to pass `--levels`, as the guide says. Only `search` changes, because the `ways` and `plan` answers carry ids rather than names. The plan the setting replaced had kept `--json` on the core's values. That was reversed on purpose when the setting shipped, and the reversal is documented.

**Direction:** revisit only if a script or agent is caught out. The alternative is to have `--json` follow `--levels` alone, defaulting to `roman`, and the saved setting apply to text and the interactive mode. Moving `json` into `SHARED_OPTIONS` in `apps/cli/src/command.ts` lets `defineCommand` resolve the style once. That changes the output contract, so update `docs/DEVELOPMENT.md` with it.

## A bad settings file doesn't say what is wrong

An empty file, a misspelt style, an unknown key and malformed JSON all fail with the same line: `<path> holds no valid settings. Fix or delete it.` With `levels` as the only setting, that is enough to act on, and `emerald config levels <style>` replaces the file. An unknown key is rejected because the schema in `apps/cli/src/settings.ts` is closed, so a file written by a newer `emerald` with an extra setting would stop an older one.

**Direction:** when a second setting is added, name the cause from the first `Value.Errors` entry, or say "is not JSON" when parsing fails. Decide then whether unknown keys should be ignored rather than rejected, and whether saving should still replace a file it can't read, since that would drop the other settings.

## tsdown's declarations rely on a deprecated TypeScript 7.0 path

`pnpm build:core` warns: "The `tsgo` generator on TypeScript 7.0 is deprecated and will be removed in the next minor. Upgrade to TypeScript 7.1 or later." tsdown is pinned to exactly `0.23.5` and TypeScript to `7.0.2`, so the build keeps working, but a tsdown upgrade on its own would stop emitting declarations.

**Direction:** once a stable TypeScript 7.1 is released, upgrade tsdown and TypeScript together, not before. Then rebuild the core and check that its `dist/*.d.mts` still carry real types, not `any`.
