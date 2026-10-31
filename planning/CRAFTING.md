# GRIND crafting expansion: a plan for any item

## Goal

The ways query in `PLAN.md` answers "how do I get this item?" one level deep. It lists an item's Obtain and Make entries, but not how to get each input. Once this ships, `@grind/core` answers the whole question. Given an item and a count, it returns a plan: the steps a player takes, inputs first, down to the materials the plan does not break down further, each listed with every way to get it. `grind plan <item-id>` prints it. This widens the planner beyond craft and forge to every station and to Buy, and new stations join it without changes to the planner.

This builds on `PLAN.md`: the planner reads each item's ways from the ways query, with their branch, group, station, plannable flag and tags. It ships after that query and the `grind` CLI exist.

## Decisions

- **The planner lives in `@grind/core`'s main entry, not an addon.** It is pure functions over the catalog and the ways query, with no Node, I/O or new dependencies, so nothing needs keeping out of the core. It reads the taxonomy, the plannable flag and tags. As an addon, those would have to become public API, and every taxonomy change would touch two packages. One home also keeps callers from planning their own way, which is how the server and the website ended up with two copies of the obtain rules. If live prices are ever fetched, that fetch belongs behind the loader or in an addon, and the planner takes prices as plain data.
- **The core answers one new query: an item's plan.** Given a catalog, an item ID and a count (default 1), it returns:
  - **Steps**, in the order a player does them, inputs first and the item last. A step is one item, the way the plan chose for it, how many of the item the plan needs, how many runs that takes, its inputs by ID and count, its coins, its currency costs, its station time and its unlock requirement (the recipe's `unlockText`, such as "Requires: HotM 10"). It also lists the item's other ways, unexpanded.
  - **Materials**: the items no step makes, each with its total count and every way to get it that the plan did not expand. That includes Make and Buy entries, such as a shard's fusion pairs or the trades an item could come from. A material with an empty list has no known way. That marks a gap in the data, not a mistake in the plan.
  - **Totals**: coins, each currency, and station time.

  An item with no way the plan can expand gives a plan with no steps, in which the item itself is the only material.

- **Currencies are costs, never planned.** NEU marks its 22 currency placeholders with the lore line `Used for NEU NPC-Shops`: Copper, Bits, Gems, Motes, Pelts, North Stars, the powders, Anita's medals and others. NPC offers store them as item costs, such as `SKYBLOCK_COPPER` in 60 offers. The planner never gives a currency a step or lists it as a material. It totals each currency beside coins, as `PLAN.md`'s rule that currencies are costs at a shop requires. Anita's medals convert into each other, so treating them as currencies also keeps that loop out of every plan.
- **A way expands only when it has one fixed list of inputs and always gives the same output.** Each of these must hold:
  - It is a Make entry on a plannable station, or a Buy entry (an NPC offer or a trade).
  - Its recipe is complete.
  - Its costs are fixed. A trade cost with a range (`maxCount` above `count`, as in 27 of the 78 trades) is not.
  - It is not unpacking, and its inputs do not lead back to an item already being planned (see the loop rules).

  The planner reads the plannable flag and the taxonomy, not recipe kinds. Smelting, Brewing, the Anvil and Armor prestige join the plan once an import fills them, and the Runic Pedestal never does. Chance-based Obtain ways (drops, Hunting, containers, Salvaging, the Draconic Altar) and Shard fusion, whose shard has many pairs to choose from, never expand. They are listed on the item instead.

- **Each item gets one way, picked by a fixed rule.** There are no Bazaar or Auction House prices, so the plan cannot compare a craft with a market price. The rule, in order:
  1. **A coins-only NPC offer.** 143 items are both craftable and sold for coins, such as `ARROW` and `BOOK`, and nobody crafts those. Among several such offers, the plan picks the one costing the fewest coins for the item's total demand: coins times the runs that demand takes. One `ARROW` comes from the Weaponsmith (40 coins for 1), and 64 come from Jax (320 coins for 64). The shop can depend on the count because the offer has no inputs, so choosing it after demand is merged changes nothing else in the plan. An offer open only during an event or under a mayor perk counts only when nothing always open replaces it: no ungated coins-only offer, and no Make recipe whose inputs each have an ungated way. Otherwise a plan would wait for an event when an always-open route exists. The check looks one level down: `PACKED_ICE` stays a purchase from Sherry during Jerry's Workshop, because its craft needs `ICE`, which is gated too.
  2. **A Make recipe**, the first eligible one in snapshot order whose item inputs each have an ungated way, then the first whose inputs all have a known way (a recipe, a drop, a shard record, a listed source or a currency), or failing that the first eligible one. This keeps `PIGGY_BANK` from planning as a repair of a `BROKEN_PIGGY_BANK` that nothing in the data produces. It changes the choice for 8 items.
  3. **A Buy entry with item or currency costs, but only when it is the item's one eligible offer.** Offers with identical costs count as one, and an ungated one among them is taken. When the offers give a choice, the item becomes a material listing them. `EMERALD` has 30 villager trades with different inputs, and picking the first would plan 13 million spruce logs into one `WILL_O_WISP`. As a material, `EMERALD` shows all 30.
  4. **None.** The item is a material.

  A listed source has no costs, so it never expands, and it counts as an ungated way unless its row gates it.

  The plan picks one way per item, not one per branch. An item shared by two branches is one step.

- **Loops are broken by two rules, over every way that expands.**
  - **Unpacking recipes and offers are never chosen.** An unpacking way has a single item cost entry, and that item can itself be made or bought from the way's output. "Single cost entry" matters: a block's recipe has nine one-diamond entries, so it is a packing recipe, not an unpacking one.
  - **No way whose inputs lead back to an item already being planned is chosen.** This is a safety net for loops the first rule misses.

  At NEU `b19b032` the snapshot's only loops among Make recipes are nine vanilla block pairs, such as `DIAMOND` and `DIAMOND_BLOCK`, plus dyed `WOOL`, which is its own input. Without the first rule, `DIAMOND` would plan as "unpack a diamond block". With it, `DIAMOND` is a material with no known way, which is true of the data.

- **Counts are merged per item before runs are rounded.** The planner adds up an item's demand from every step that needs it, then sets runs to that total divided by the recipe's output count, rounded up. Every step that needs the item must be counted before its runs are set, including steps that reach it at different depths. Rounding each branch separately would make too many runs whenever an intermediate yields more than one.
- **Coins and station time are the snapshot's base values.** A step's time is the recipe's duration times its runs. The game lowers some of these: Kat's cost depends on the pet's level, and upgrade time can be cut. The plan does not model pet state, forge slots or parallel steps, and the CLI labels these totals as base values.
- **Totals are requirements, not a shopping list.** NPCs limit how much a player can buy, and Ironman profiles hit those limits. The plan says what is needed, not what can be bought at once.
- **The Ironman option filters Buy entries once market data exists.** An Ironman profile can't use the Bazaar, the Auction House or player trades. NPC shops and NPC trades stay open. Bazaar and Auction House holds only the names enchanted books list, with no prices, and the snapshot holds no player-trade data, so the option would filter names and choose nothing differently today. It ships with the first import of market data. That import must also do two more things:
  - **Give market purchases a place in the choice rule.** No rule above selects a coin purchase from a market, so without one a Booster Cookie's Bazaar entry would only ever be listed.
  - **Apply the filter everywhere.** With the option on, the planner drops these entries from choices, alternatives and material ways alike, except the ones the game allows.

  The allowed set is kept by hand, because no source marks it. The Hypixel items API, NEU and SkyHanni-REPO hold no such flag; the API's `can_auction` and `can_trade` only block items. The game allows two exceptions:
  - **Booster Cookies on the Bazaar.** This is the only Bazaar item Ironman can buy, since the 0.11.4 update (2021-04-21).
  - **Cosmetics on the Auction House**, buy-only, through a Cosmetics Browser added in 0.23.5 (2025-10-10). Cosmetics stay out of plans altogether: they are not inputs to anything, and the game does not publish which items the browser shows.

  Shen's Auction has an Ironman version with half the stock. It is an auction, not a purchase on demand, so no profile's plan chooses it. It is listed beside the item, filtered by the option like any other way.

- **Plans stay small enough to return whole.** Over every item in the snapshot, the largest plan touches 67 distinct items (`WILL_O_WISP` and `ULTIMATE_BOBBIN_TIME;3`). The longest chain is 16 steps: `REVENANT_GENERATOR_12` down its twelve tiers, then `CRYSTALLIZED_HEART`, `ZOMBIE_HEART`, `ENCHANTED_ROTTEN_FLESH` and `ROTTEN_FLESH`, bought for 8 coins. `PERFECT_HELMET_12` is 14 steps, ending at `DIAMOND` as a material. The answer is a flat list of steps, not a tree. A caller that wants a tree draws one from each step's inputs.
- **`grind plan <item-id>` is the CLI's second subcommand, with `--count <n>` and `--json`.** The text output is a numbered list of steps, each with its unlock requirement, then the materials with their ways, then the totals. `--json` prints the query's result exactly. As with `grind ways`, the command loads the snapshot through the loader, takes catalog IDs only and adds no dependencies.

## Testing

- **The plan query, at its own interface.** Small catalogs built in each test cover:
  - a two-level craft whose counts multiply and round up per run, with steps in inputs-first order
  - an intermediate needed both directly and through another intermediate, rounded once after all its demand arrives
  - the rule's order: a coins-only NPC offer beats a craft, and a craft beats an NPC offer with item costs
  - the coins-only offer chosen by total cost, changing with the count
  - a gated coins-only offer losing to an ungated one, even a dearer one, and to a craft whose inputs have an ungated way, but not to one whose inputs are gated too; an ungated offer taken among identical ones
  - counts or station time past the safe-integer range rejected rather than rounded
  - a Make recipe with an unsourced input losing to a later one whose inputs all have a way
  - an item whose one Buy offer is a trade, expanded into its costs; an item with two differing offers, left a material listing both; a ranged trade, never expanded
  - a block pair whose unpacking recipe is skipped, an unpacking NPC offer, and a loop through three items broken by the safety net
  - currency costs totalled and never planned
  - a forge step with coins and a duration, both scaled by runs, and its unlock requirement
  - a material listed with its drop ways, a shard listed with its fusion pairs, and a material with no ways
  - an item with no ways, planned as itself as the only material

  Tests assert on the returned plan only. The plannable flag lives in the core's taxonomy, not in a catalog, and every station with data is plannable, so the test that a non-plannable station is listed but not expanded arrives with the first non-plannable station's import, such as the Runic Pedestal.

- **Real items, against the committed snapshot.** Synthetic catalogs pass even when the rule misjudges real data, so a committed-data test plans a handful of real items and asserts on what matters about each, not the whole plan: `EMERALD` is a material listing its trades, `ARROW`'s shop changes between 1 and 64, `PIGGY_BANK` crafts from a chest, `ABICASE_BLUE_AQUA` totals its Bits as currency, `JACOBS_TICKET` is a material listing its three medal offers, `BEE;4` walks its Kat chain to `BEE;0`, `PACKED_ICE` is bought from Sherry because its craft's `ICE` is gated too, and a fusion-only shard lists fusion. The same test checks that the only loops among expanding ways are unpacking pairs and self-loops, so a new loop shows up when the snapshot is refreshed, not in a user's plan.
- **The CLI, end to end.** One run of `grind plan --json` against the fixture snapshot for an item with at least two levels, compared with the expected plan, and one run with an unknown ID, checking the error message and exit code.

## Required Research

None blocks the build. The counts above were measured on the committed snapshot (NEU `b19b032`). Two questions wait for the market-data import that ships the Ironman option:

- Whether any Bazaar item besides the Booster Cookie is open to Ironman. No source lists one, but none confirms the list is complete.
- Where market purchases sit in the choice rule. That depends on the prices the import brings.

## Out of Scope

- Bazaar and Auction House prices, and choosing the cheapest route across ways. NPC coin prices are used only to pick among coins-only offers.
- Choosing a different way for an item, or stopping expansion at a chosen item. The plan lists the alternatives, and an override parameter can follow when a caller needs one.
- An inventory ("I already have 3 of these").
- Anvil book combining as a recipe derived from book families. No source states which levels combine.
- Importing data for the empty stations. Each gets its own follow-up, as `PLAN.md` says, and joins the plan through its plannable flag.
- Pet state, forge slot scheduling, parallel timing and NPC purchase limits.
- Moving the website's forge and Kat timelines onto the plan query.
