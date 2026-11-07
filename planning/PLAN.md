# Emerald core and item ways

## Goal

Emerald can only answer "how do I get this item?" inside the server. The server's obtain-ways helper reads the catalog and returns a flat list (hunt, fuse, craft, forge, kat, npc, trade, drop), and that list has no structure a player can browse. Once this ships, a portable library, `@r0cksolid/emerald-core`, answers that question for any caller with a fixed taxonomy: each way to get an item belongs to Obtain or Make and can carry tags. A small `emerald` CLI prints the answer for an item, so a change can be checked from a terminal without starting the web app. The website, a desktop app and anything later all use the same library.

## Decisions

- **`@emerald/items` becomes `@r0cksolid/emerald-core` by renaming it, not by adding a package beside it.** It already has the right boundary: its main entry imports nothing from Node and depends only on TypeBox, and Node file access sits behind the separate loader entry. A second package would split one model across two names. The rename pays for itself because the library now holds more than items (ways, events, the planner). Docs and imports follow the new name. The library briefly went by `@grind/core`; [ADR 0003](../docs/adr/0003-name-the-library-and-cli-emerald.md) records why it returned to Emerald's name, and [ADR 0005](../docs/adr/0005-publish-under-the-r0cksolid-scope.md) why it is published under the `@r0cksolid` scope.
- **The taxonomy is the core's model of how an item comes to exist.** Every way belongs to exactly one branch:
  - **Obtain** has four groups.
    - **Activities:** Gathering, Mob drops, Slayers, Dungeons, Kuudra, Crystal Nucleus, Glacite Mineshafts, Fossil Excavator, Hunting, Greenhouse, Garden visitors, Experimentation table, Contests, Mining events, and Quests and milestones.
    - **Buy:** Bazaar and Auction House, Player trades, NPC shops and trades, Dark Auction, Shen's Auction, and Stonks Auction.
    - **Passive:** Minions and Composting.
    - **Open and break down:** Salvaging, the Draconic Altar, and Opening containers.
  - **Make** is grouped by station: Crafting, Forging, Smelting, Shard fusion, Brewing, Kat, Anvil (book combining), Runic Pedestal (rune fusion), Armor prestige and Enchantment Table.
  - **Change** (same item, new properties) is named in the taxonomy but carries no data in this version.
- **The inclusion rules are recorded in the item catalog doc, so new mechanics are classified the same way.**
  - A distinct activity with its own loot table gets its own entry. Anything else folds into Gathering, Mob drops, Hunting or NPC shops.
  - Make produces a new catalog ID, and Change keeps the ID.
  - Currencies such as Bits, Copper, Gems, Chocolate, Motes and medals are costs at a shop, not ways to get an item.
  - Collections, skills and commissions are unlock requirements, not ways.
- **"Item" means the catalog ID, where each tier and level is its own ID.** That is what the snapshot uses, and it is why Kat upgrades and book combining count as Make, not Change. Game IDs would collapse them into one `PET` or `ENCHANTED_BOOK`.
- **The taxonomy classifies the existing records; it does not change how they are stored.** A drop source, an NPC offer, a trade and a recipe keep their current shapes in the snapshot. The core maps each record kind to its branch and group, so NPC offers and trades show under Buy while staying recipe kinds in storage. This avoids a breaking snapshot and contract change. The cost is that "recipe kind" and "Make station" are not the same list. The taxonomy is the one that answers "how do I get this item?".
- **A taxonomy entry exists in the model only once its data does.** The item catalog doc lists the entries the snapshot holds data for, and the others wait there until an import fills them. An empty kind in the union would add a member that every switch statement must handle while it never occurs.
- **Each Make station carries a plannable flag.** The flag is true when the same inputs always give the same output, on demand. It is false for the Runic Pedestal, because rune fusion can fail and still consume a rune. The flag records a fact about the method. The planner keeps admitting only complete craft and forge recipes; widening that set is a separate decision.
- **Upgrade is a derived recipe tag, not a method.** A recipe is an upgrade when one of its inputs is an earlier tier of its output. Earlier tiers come from the family data the core already has and the Kat-chain walk that moves into the core with the ways query, so nothing is stored.
- **When is a tag on an Obtain entry, measured on one of two clocks.** The **SkyBlock clock** runs at 20 minutes per SkyBlock day, and a SkyBlock year is 5 real days and 4 hours. The **real clock** covers monthly Bingo, the yearly SkyBlock Anniversary and The Great Spook in October. The **mayor gate** applies while a mayor's perk is active. The core holds one table of named events, each with its clock and period. The tag says when a way is open; computing the next opening is out of scope.
- **The core answers one query: an item's ways.** Given a catalog and an item ID, it returns the item's Obtain entries by group and its Make entries by station. Each entry carries its underlying record and its tags. The server's obtain-ways helper moves into the core and becomes a caller of this query, so the server and the CLI can't disagree. The other obtain logic the server holds moves with it: the Kat-chain walk, the forged-inputs lookup, the drop-source ordering, and the narrowed recipe types (forge, Kat, NPC, trade) the contracts define. Today the "does this item have a way" rule is written twice, once in the server and once in the web's Obtain cards, kept in sync by comments; the query is its one home. The flat way list in the contracts is derived from the taxonomy instead of being kept by hand.
- **One `emerald` CLI app, with `emerald ways <item-id>` as its first subcommand.** It is an app beside the library, not part of it, and consumes `@r0cksolid/emerald-core` like any other caller: it imports only the package's public entries, the main entry and the loader, so anything the CLI needs is something every caller can use. "Ways" matches the term the codebase already uses for both recipes and drops. The CLI is a thin wrapper: it loads the committed snapshot through the loader, calls the core query, and prints the answer. It does not depend on the texture addon: the loader can load a catalog without generated icons, so a fresh checkout runs the CLI without Docker. By default the output is readable text; `--json` prints the query's result exactly, so tests and agents can compare it. Each later feature adds a subcommand rather than a new tool. Arguments are parsed with Node's built-in parser, as the benchmark scripts do, so the commands add no dependencies. The interactive mode that bare `emerald` opens later adds one terminal library to the CLI app alone; ADR 0002 records it.

## Testing

- **The core query, at its own interface.** Small catalogs built in each test cover:
  - an item with ways in several groups landing in the right branch and group
  - an NPC offer and a trade appearing under Buy
  - an upgrade tag derived from a family
  - the plannable flag on each station
  - an item with no ways returning an empty answer

  Tests assert on the returned answer only. Prior art: the planner and fusion engine tests in the items package.

- **The CLI, end to end.** One run of `emerald ways --json` against the fixture snapshot for a known item, comparing the printed JSON with the expected answer, and one run with an unknown ID, checking the error message and exit code. Prior art: the loader tests' use of the fixture snapshot, and the benchmark scripts as CLIs over the catalog.
- **The server, unchanged from outside.** The existing Recipes and Crafting module tests still pass. That shows the moved obtain-ways helper kept its behaviour.

## Required Research

- Can the snapshot's drop sources be attributed to Slayers, Dungeons, Kuudra and the other activities from NEU's mob IDs, notes and requirements? The answer decides whether drop records split across activity entries now or all stay under Mob drops until new data arrives.
- Which primary sources hold data for the entries the snapshot lacks: Dungeon and Kuudra chest loot, enchanted books, brewing, smelting and event shops? The answer decides which entries the first follow-up import can fill.
- What are the authoritative clock and period for each named event? The fan wiki is the only source so far. The answer decides the event table's values; until it is settled, an event is listed without a period rather than with a guessed one.

## Out of Scope

- Data for Change (reforges, enchantments, stars and other modifiers), and a "cost to max this item" feature.
- Computing when an event next opens, and any calendar view.
- Restructuring the website around the taxonomy, including pages that browse by source.
- Widening the planner beyond craft and forge. `CRAFTING.md` plans that as the next step after this one.
- A Minecraft mod. Mods run on the JVM, so a mod would call the Emerald server's API rather than embed the TypeScript library.
- Importing new data. Each new source gets its own follow-up once the research above settles where its data comes from.
