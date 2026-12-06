# Later

Known problems and wanted features that matter but don't need doing yet. None of them affects the committed snapshot. Each one is written so it can be picked up without other context.

## The quest tree copies shared ingredients

The core planner (`itemPlan`) makes each item once: it adds up every branch's demand for an item before rounding that item's runs. The interactive quest view (`questOf` in `apps/cli/src/interactive/quest.ts`) turns that plan into a tree to tick off, and the tree loses that sharing: `shapeOf` expands every input under every step that takes it, and a shared step is split into one share per branch, each ticked separately.

This costs little today. At NEU `78cbf5c`, SkyShards `37d4c92` and collections resource 0.27.3.24, the largest committed plan, `INFERNO_GENERATOR_11`, has 339 tree nodes for 31 distinct items, and the deepest reaches 15 levels below its item. `MAX_NODES` refuses a tree over 1,000 nodes before it is built, so a plan whose items share inputs level after level fails with a clear message instead of exhausting memory. `quest.committed.test.ts` builds every committed recipe output's quest, so a refresh that crosses the limit fails there rather than in front of a player. Because the interactive mode loads only the committed snapshot, that message isn't drawn as a screen; it would end the session.

Separate ticks stay correct for shared items, because ticking a branch covers only that branch's share. At the same revisions, a third of the plans with steps share a step or material, so the only cost is ticking one ingredient in more than one place.

**Direction:** leave this alone unless those repeated ticks annoy players or a refresh crosses the limit. If either happens, replace the tree with a flat checklist in the plan's step order, one row per item, labelled with what each is for. Ticks are then independent, which removes `apportion` and `share`. Keeping a tree with reference rows instead would need new rules, because ticking one parent of a shared item doesn't mean all of that item is in hand.

The node limit also states the tree's shape twice. `treeSize` counts a step as `1 + currencies + Σ inputs`, the same rule `shapeOf` builds by, and relies on the plan listing inputs before the steps that take them. If `shapeOf` changes, `treeSize` must change with it. An overcount refuses valid quests, and an undercount lets the exponential case through. Whichever replacement is chosen should drop `treeSize`. Until then, either budget `shapeOf` directly so it throws when it creates the 1,001st node, or keep the two in step.

## The saved level style changes `emerald search --json`

`apps/cli/README.md` promises that `--json` prints the core query's answer exactly. The saved level style is a per-user file, but it still reaches that output: after `emerald config levels number`, `emerald search smite --json` returns `"Smite 1"` where it returned `"Smite I"`. A script that wants stable output has to pass `--levels`, as the README says. Only `search` changes, because the `ways` and `plan` answers carry ids rather than names. The plan the setting replaced had kept `--json` on the core's values. That was reversed on purpose when the setting shipped, and the reversal is documented.

**Direction:** revisit only if a script or agent is caught out. The alternative is to have `--json` follow `--levels` alone, defaulting to `roman`, and the saved setting apply to text and the interactive mode. Moving `json` into `SHARED_OPTIONS` in `apps/cli/src/command.ts` lets `defineCommand` resolve the style once. That changes the output contract, so update `apps/cli/README.md` with it.

## A bad settings file doesn't say what is wrong

An empty file, a misspelt style, an unknown key and malformed JSON all fail with the same line: `<path> holds no valid settings. Fix or delete it.` With `levels` as the only setting, that is enough to act on, and `emerald config levels <style>` replaces the file. An unknown key is rejected because the schema in `apps/cli/src/settings.ts` is closed, so a file written by a newer `emerald` with an extra setting would stop an older one.

**Direction:** when a second setting is added, name the cause from the first `Value.Errors` entry, or say "is not JSON" when parsing fails. Decide then whether unknown keys should be ignored rather than rejected, and whether saving should still replace a file it can't read, since that would drop the other settings.

## A paste outside the palette reads as shortcuts

The interactive mode's reducer can't tell a paste from typing. The terminal adapter (`keyAction` in `apps/cli/src/interactive/terminal.ts`) recognises a bracketed paste, but emits it as the same `type` action a key does. In the palette that is right, because the text extends the query. Anywhere else, `reduce` in `apps/cli/src/interactive/state.ts` reads the text one character at a time as shortcuts, so pasting `quartz` on a quest quits on its `q`. A pasted `/quartz` does search, because the palette opened by `/` takes the rest as its query.

**Direction:** leave this alone unless a player pastes outside the palette and is caught out. Fixing it needs a new `Action`, such as `paste`, which the adapter emits for a bracketed paste and which opens the palette with the text as its query, or is ignored, instead of running shortcuts.

## Hunting still lists lines that are not hunting

`huntOf` in `packages/core/src/hunting.ts` reads a SkyShards Attribute Menu line it can't match to a hunting method as `{ kind: 'other', text }`, and `huntingWays` in `ways.ts` makes it a Hunting way. `HUNT_LINE_SOURCES` drops the lines a shard's offer or drops already state and files the Kuudra and tree gift lines under their methods. What is left needs a decision about where it belongs, because no existing method matches it exactly.

At SkyShards `ef6ee8f` and NEU `b19b032`, 109 of the 460 menu lines are still `other`:

- Critter Safari: 38, mostly "Catch a … with a Critter Capsule in the … Biome of the Critter Safari.", plus Hideyho's Hide and Seek and a bare "Critter Safari."
- Floor drops: 12, such as "Floor Drop in Icy Biome of the Critter Safari." and "Floor Drop in Moonglade Marsh."
- Fishing: 11, "Caught by Fishing in …".
- Honeycomb: 11, "Lather Honeycomb on … Trees." and "Found in Honeyhives."
- Places to hunt: 7, "Hunted in …", which name no method.
- Collection unlocks: 6, "Unlocked from … Collection …".
- Catacombs floors: 6, "Obtained from Master Catacombs Floor …", with no chest loot in the snapshot to repeat them.
- Shops: 4. The Chocolate Shop has no NPC offer.
- One-offs: 14, such as "Obtained from Arachne.", "Dropped by Dragons on The End." and "Crafted using Designer Coffee Beans."

**Direction:** decide each group on its own when a player or a planner needs it. A group that a method already covers moves by adding its wording to `HUNT_LINE_SOURCES`; one that needs a new method, such as the Critter Safari, is a taxonomy change, so it needs a decision of its own first.

## tsdown's declarations rely on a deprecated TypeScript 7.0 path

`pnpm build:core` warns: "The `tsgo` generator on TypeScript 7.0 is deprecated and will be removed in the next minor. Upgrade to TypeScript 7.1 or later." The root `package.json` pins tsdown and TypeScript to exact versions, so the build keeps working, but a tsdown upgrade on its own would stop emitting declarations. `.github/dependabot.yml` therefore ignores tsdown's minor and major updates.

**Direction:** once a stable TypeScript 7.1 is released, upgrade tsdown and TypeScript together, not before, and drop the tsdown ignore from `.github/dependabot.yml`. Then rebuild the core and check that its `dist/*.d.mts` still carry real types, not `any`.

## Some ways have no source to import from

Smelting, Brewing and the Anvil are among the methods [the item catalog doc lists as waiting for an import](../docs/ITEMS.md#item-ways), and two filled methods are partial: Dungeons holds only the floor-boss chest loot NEU gives, and Kuudra holds only listed ways, because NEU has no Kuudra loot. Each needs a primary source first, and two questions stand in the way:

- The community wiki covers full Dungeon chest loot, Kuudra chest loot and brewing, but it is licensed CC BY-NC-SA, keys its pages by display name rather than catalog id, and marks its Kuudra page as unconfirmed. Is it acceptable as a source?
- Which vanilla smelting recipes does the SkyBlock furnace honour? The Minecraft jar's furnace recipes are the obvious source, but only a few of them join to catalog ids.

The Hoppity chocolate shop and the Event Silver shop have no primary source either.

**Direction:** settle a source for each method before its import, and make each import its own change.

## A Mythological mob's Griffin requirement is lost

Mythological mobs are dug up from Griffin Burrows, and which ones can appear depends on the rarity of the Griffin pet the player has equipped. NEU used to state this per mob: at NEU `b19b032`, seven mob files (Gaia Construct, Minos Champion, Minos Hunter, Minos Inquisitor, Minotaur, Siamese Lynxes and Sphinx) listed each Griffin rarity that can dig the mob up, with its chance, and the importer stored these as requirement lines such as `Common Griffin: 57.14%`. At NEU `78cbf5c` the mob files say only "Dug up from Griffin Burrows in the Hub.", and the Griffin pet's lore says how many Mythological mob types each rarity unlocks, not which ones. A mob's page no longer says which Griffin it needs, or with what chance.

The community wiki is the only candidate source. Its licence is the open question in [Some ways have no source to import from](#some-ways-have-no-source-to-import-from), and it keys its pages by display name, so each mob would need joining to its catalog id by hand.

**Direction:** settle the wiki's licence question first. If it is accepted, import each mob's Griffin rarities and chances. If NEU states the requirement again, read it from there instead.

## A mob's health is lost

A mob's page used to show its health, which the CLI read from the mob item's lore: a `❤ Health: 13,000` line, a slayer boss's `Health: 10,000,000❤`, or one `[Griffin] 15,000 ❤` line per tier under a bare `❤ Health:` header for the Mythological mobs. At NEU `b19b032`, 262 mob files had such a line. At NEU `78cbf5c` no mob's lore in the snapshot has one, so the page's Health line and its parser were removed rather than left finding nothing. Players still want to know how much health a mob has.

A replacement source would need to give health per tier, since one mob's variants differ in level and health, and a way to join each tier to a mob variant. A variant's id is its table's position among the mob's tables, stable within one snapshot only (`mobId` in `packages/core/src/drops.ts`), so the join would key on what the variant records, such as its mob's item id and its level, and a committed test would need to catch a tier that joins to no variant. The community wiki is a candidate source, with the licence question in [Some ways have no source to import from](#some-ways-have-no-source-to-import-from).

**Direction:** if NEU states health again, read it from there. Otherwise find a source that gives health per tier, settle its licence, and import it into the snapshot joined to variants as above.

## Most events have no period

`EVENTS` in `packages/core/src/gates.ts` gives every event a clock, but only Jerry's Workshop, Bingo and the Year of the Pig a period. No primary source states the others'; the fan wiki and mod code are the only evidence, so those events stay without one. Two of the periods are uncertain too: no source is cited for the Year of the Pig's `every: 12, phase: 11`, and Jerry's Workshop is reported to also open all of real December, which no source states. The Great Spook's real-clock window is set anew by Hypixel each year, so it may never have a fixed period.

**Direction:** add a period only when a source states it, and treat the Year of the Pig's as unconfirmed until one does. Nothing computes when an event next opens yet, so a missing period costs nothing today.

## A plan's Needs keeps every tier of a requirement

`emerald plan` lists each step's unlock requirement once under **Needs**, in step order (`formatPlan` in `apps/cli/src/format-plan.ts`). Requirements are plain strings from NEU's craft text, such as `Requires: Lapis Lazuli IV`, so a plan that needs Lapis Lazuli VII as well lists both tiers, although reaching VII covers IV. The list is honest, only longer than it needs to be.

**Direction:** keep only the highest tier of each collection, slayer or HotM requirement once requirements are structured data, such as `{ kind: 'collection', item, tier }` from the importer. Doing it in the CLI would mean parsing the strings, whose wording varies (`Requires: Mithril III`, `Requires Mithril III`), so leave it until a requirement model exists or players find the list too long.

## A plan's Gather shows the first way, not the best

`emerald plan`'s **Gather** line summarises a material's first way in taxonomy order (`gatherText` in `apps/cli/src/format-plan.ts`), so a material that can be mined reads `Gathering: Mining` even when a mob drops it far faster. That order is honest about what the data holds, but it isn't a recommendation, and the line doesn't claim to be one; `emerald ways <name>` lists every way.

**Direction:** rank only once there is a measure of which way is best, such as items per hour or coins per item, which the snapshot doesn't hold. With one, the core would order a material's ways or name its best one, and Gather would print that instead of the first.
