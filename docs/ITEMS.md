# Item catalog

SkyBlock items, recipes, mob drops and attribute shards are a committed snapshot under `packages/core/data/`: `snapshot.json`, `snapshot.meta.json`, the build-only [`icon-manifest.json`](ICONS.md#build-manifest), and the original notice of every source. `LICENSE` is the MIT licence of the [NotEnoughUpdates repository](https://github.com/NotEnoughUpdates/NotEnoughUpdates-REPO) (NEU) the records are derived from. Attribute shards' fusion facts and Attribute Menu text come from [SkyShards](https://github.com/Campionnn/SkyShards), whose MIT licence is kept as `LICENSE.skyshards`. `LICENSE.hypixel` retains the official pack's original licence, `LICENSE.minecraft` the client jar's original notice pointing to the Minecraft EULA and Microsoft Services Agreement, and `LICENSE.unifont` Unifont's original licence. The packaged asset notices carry all five.

The meta records the NEU revision and commit date, the SkyShards revision and commit date, the import time, the Minecraft release and its jar, the release's [Unifont](ICONS.md#glyphs) (asset index id and SHA-1, and the zip's object hash), the official Hypixel pack's deployment, format, URL and SHA-1, the record, shard and icon counts, and the skipped entries with their reasons. The snapshot format is version 8 (`SCHEMA_VERSION` in `packages/core/src/snapshot.ts`). It combines generated, head and no-picture icons with pet-family evidence, drop sources that name their mob's item, [pet values](#pet-values), recipe completeness, the game font's [glyph table](ICONS.md#glyphs), the [stat table](#stat-table) and one [shard record](SHARDS.md#the-shard-record) per attribute shard. It requires the Minecraft, Hypixel and Unifont source pins and the SkyShards revision, and the loader rejects every other version.

How item icons and glyphs are resolved, recorded and drawn is in [Item icons and glyphs](ICONS.md), and attribute shards and their fusion rules are in [Attribute shards](SHARDS.md).

## Refreshing the snapshot

Refresh it with `pnpm items:import`, which needs `git` and network access on the machine that runs it. The command makes fresh shallow clones of NEU master and SkyShards master in the system's temporary directory, downloads the pinned Minecraft client jar (see [Pinned release](ICONS.md#sources)), imports them, replaces the snapshot, meta, icon manifest and source notices, and removes both clones; the clones take most of the time. It validates every record before writing, so a failed clone or a rejected import leaves the committed files untouched. An item file that cannot be read, cannot be parsed, or yields a record that does not fit the model is left out whole and listed, so one bad upstream file never blocks a refresh. An import is rejected when no item file can be imported, when more than a tenth of them fail (which points at the importer rather than the data), when two files name the same item, when a levelled book's lore breaks the layout its name is read from or holds a source line with no place, when pets and their [values](#pet-values) disagree, or when SkyShards' data stops matching NEU's shard constants and items, including a shard whose item is missing. `pnpm items:import <repository>` imports a fork or mirror of NEU instead.

`pnpm items:import --recorded [repository]` re-imports with every input the committed `snapshot.meta.json` records instead: the NEU and SkyShards revisions, each fetched shallowly by its commit ID, and the [official inputs](ICONS.md#sources), which are its Minecraft release and jar, its Hypixel pack pin, and its Unifont pin, resolved from the recorded release when the meta has none. It neither consults the pack API nor resolves the Minecraft version, so a change to the importer can be re-run against the same sources and reviewed as a data diff: with an unchanged importer, only the import time changes. A recorded revision the repository no longer serves fails the import with a message naming it. A repository argument, such as a local NEU checkout, replaces the NEU repository in either mode; a default refresh uses that checkout's current commit, and a recorded one fetches the recorded revision from it.

The **Refresh items** workflow (`.github/workflows/refresh-items.yml`) runs the same refresh on GitHub: start it from the Actions tab. It imports onto `main` and, when anything besides the import time changed, pushes the result to a new `items/neu-<revision>-run-<number>` branch, named by the first seven characters of the NEU revision and the run number, in a commit that names the NEU and SkyShards revisions and the Hypixel pack. Its run summary links the pull request to open. A push made with the workflow token starts no workflows, so a person opens the pull request, and that runs the required checks.

The importer records facts and selects nothing: every recipe and NPC offer is kept, and choosing between them is left to the code that calculates. Recipe ids are `<output>:<kind>:<ordinal>` and are stable within one snapshot only. The same input always produces the same snapshot, written one record per line, so review a refresh as an ordinary diff: read the `skipped` list in the meta file, check that the counts moved plausibly, and commit the snapshot, meta, manifest and source notices together. The data directory is excluded from formatting in `.oxfmtrc.json`, and `.gitattributes` pins every text file to LF, so formatting cannot rewrite the data and a Windows checkout keeps the line endings the importer wrote.

Before it writes anything, a refresh checks the snapshot, meta and manifest against their schemas and against each other (`checkImportRecords` in `packages/importer/src/write-import.ts`): the complete manifest, its item references, content identities, safe resource paths and coverage counts, the snapshot's display icons against the manifest, and the manifest's source pins against the meta. `packages/importer/src/committed-data.test.ts` runs the same check over the committed files, so a hand edit to one of them fails the tests. The refresh stages the snapshot, meta, notices and manifest in the data directory, then renames the manifest last. Rejected inputs and failed staging preserve the previous files; a filesystem failure during the rename sequence may already have replaced earlier snapshot or notice files. The manifest itself is replaced atomically. Its JSON contains source recipes and hashes, never upstream pixels.

### Recipe completeness

Every recipe carries a `completeness`: `{ status: 'complete' }`, or `{ status: 'incomplete', issues }` with at least one issue. An issue is `invalid-cost` (source text that cannot be a cost of that recipe kind, kept as written and absent from `costs`), `missing-cost` (a required cost the source does not give, such as a trade without a cost or a Kat upgrade without its previous pet), or `unknown-item` (an item cost whose id has no item file; the cost stays in `costs`). Craft issues name their grid `slot`. An incomplete recipe keeps every cost that could be represented, so it can still be browsed and its known ingredients, links and uses still work, but its costs are partial. A recipe whose output cannot be identified is not a recipe at all and stays in the `skipped` list only, and every invalid cost is also listed there as a left-out ingredient. The meta counts incomplete recipes as `incompleteRecipes`, so a refresh shows unresolved references that the `skipped` list does not. Complete means that every source field the importer supports was represented, not that NEU's data matches the game. Anything that calculates with recipes, such as totalling ingredients or choosing the cheapest recipe, must accept only complete recipes, because an incomplete one would silently understate what the item costs.

## Loading the catalog

`loadItemCatalog(directory, generatedDirectory)` from `@grind/core/loader` (`packages/core/src/loader.ts`) reads `snapshot.json` and `snapshot.meta.json` and indexes them once. It is the only part of the core that reads files; reading needs no git, network or database access. It fails when either file is missing, cannot be parsed, or carries an unsupported schema version, and when the records are malformed, a stat glyph is missing from the glyph table, or a family's members fall in different categories. A parse or version failure names the file. Records are checked before any image is read.

The second argument says whether generated images exist, and is never optional, so a missing setting cannot skip the image checks unnoticed:

- **A directory.** Every unique generated PNG the snapshot names, icons and glyphs alike, must be a regular file in that directory without symlink or junction redirection, or loading fails. Each glyph's width and height are read from its PNG header, so a page can lay text out before the images load.
- **`null`.** No image is read, generated icon references are returned unchecked, and the catalog's glyph table is empty, so `itemGlyphs` finds no glyphs for any item. A consumer without the texture addon's output loads this way.

`createItemCatalog(snapshot, meta, glyphSizes?)` from the main entry, `@grind/core`, builds the same catalog from records already in memory, without Node. Without `glyphSizes` its glyph table is empty as well. The catalog is a set of synchronous lookups: `item`, `recipesFor`, `usesOf`, `dropSourcesFor`, `dropsOf`, `summaryOf`, `shardOf` and `search`. Unknown ids answer `undefined` or an empty list. A new data generation means a new catalog; nothing is reloaded or invalidated in place.

## What the core derives

The core derives an item's category, summary, details and glyphs from its record whenever they are asked for, so none of them is stored in the snapshot.

### Category and summary

Every summary carries one `category`: `item`, `pet`, `minion`, `enchantedBook`, `shard`, `npc`, `mob`, `skin` or `furniture`, in the display order `ITEM_CATEGORIES` in `packages/core/src/category.ts` lists them. `itemCategory` applies these rules in order, and the first that matches wins: a pet type; a minion's `_GENERATOR_<n>` id with the matching `<X> Minion <numeral>` name; the display name "Enchanted Book"; a last lore line `<RARITY> <TYPE> SHARD (ID <code>)`; a lore line `Furniture`; a last lore line ending in `COSMETIC` or an id ending in `_PERSONALITY`, so runes and minion skins are skins; a name ending in `(NPC)`, `(Rift NPC)`, `(Mayor)` or `(Retired Mayor)`; a name ending in `(Monster)`, `(Boss)`, `(Miniboss)`, `(Animal)`, `(Sea Creature)`, `(Pest)`, `(Mythological Creature)` or `(Rift)`; and otherwise `item`. NPCs and mobs are told apart by these suffixes because their ids are inconsistent (`_SC`, `_MAYOR_MONSTER`).

`summarize` makes an item's summary: `id`, `displayName`, `rarity`, `icon` and `category`, plus `badge` and `mobKind` where they apply. The summary's `displayName` drops the suffix its category already states ("Aatrox", not "Aatrox (Mayor)") and any game glyph, a private-use character only a glyph-drawing page shows, with the space after it ("Fine Amber Gemstone", not the same name behind a glyph). The item record keeps the original name. A mob's summary keeps that suffix as its `mobKind`, such as `Miniboss` for "Ashfang (Miniboss)". A summary can carry a `badge`: `mayor` on mayors, which are NPCs, and `ultimate` on ultimate enchantments, whose ids start with `ULTIMATE_` though their names often do not say so (`ULTIMATE_CHIMERA` is Chimera). A levelled enchanted book is shown by the name its lore gives ("Dragon Tracer V", not "Enchanted Book"). Search matches both the source and the shown name, so "mayor" finds Aatrox and "dragon tracer" finds the `AIMING` books. Many items share a source display name (hundreds are named "Enchanted Book"), and even shown names can repeat, so only the `id` tells two summaries apart. `summaryOf` adds the item's `family` when it belongs to one.

### Details

`itemDetails(item, stats)` in `packages/core/src/details.ts` reads an item's lore into structure. The closing rarity line, the last non-empty line when its first word is a rarity, gives the `type` in title case ("EPIC DUNGEON SWORD" is "Dungeon Sword") and leaves the lore; without one the type is empty. Blank lines separate paragraphs, and the lines of one are joined with single spaces. `stats` are the `Name: value` and `Breaking Power N` lines of the opening paragraphs, read until a paragraph holds anything else; a pet's opening kind line ("Mining Mount") is skipped, and its placeholders ("+{DEFENSE}") are kept as written. Each stat carries the `glyph` and `colour` the [stat table](#stat-table) gives its name, when it has them. A pet's details also carry `pet`, its [values](#pet-values) at both ends of its level range, so a page can fill the placeholders in.

Three lines become `tags` wherever they stand: a `Requires …` line, with or without a leading symbol, as a requirement without its final full stop; "This item can be reforged!"; and a "Gemstones:" line, counted as one slot per bracket group. Every other paragraph is kept whole as a text block, so nothing the lore says is lost, except that a run of stat lines in it becomes a `stats` block. A stat line is a signed number or a pet's placeholder, an optional `%`, then a name the stat table holds, written with the table's glyph for it, such as "+55.08❤ Health"; so "+12h Alchemy Level" stays text, as does a sentence that only contains a stat, such as "Gain +30% Ferocity." A `stats` block carries its stats as `stats` carries the opening ones, and its `title` is the paragraph's text before the run, such as "At 250 Accessory Power:", empty when the run opens the paragraph. Text after a paragraph's last run is a text block. An ability's effect keeps its stat lines in its text, since its sentence can run on past them ("You and 4 nearby players gain: +30 Strength +30 Speed for 20 seconds."). Text keeps the pack's private-use characters, so a page can draw them as glyphs.

Before reading, `itemDetails` redraws each old stat symbol with its stat's pack glyph (`packStatSymbols` in `packages/core/src/stats.ts`). A non-ASCII symbol directly before a stat name the stat table gives a private-use glyph, with at most one space and one line break between and no letter after the name, becomes that glyph. The replacement keys on the name, since one symbol marks several stats: "50 ❁ Damage and 30 ❁ Strength" takes Damage's glyph and Strength's. A symbol before another word, such as "⊙ Ender mobs", stays, as does one that ends a line above a `Name: value` line, such as a boss's "Health: 500❤" above "Damage: 15 per second". A stat line whose label leads with its stat's glyph, such as a mob's "❤ Health: 55,000", reads as that stat. The item's `lore` keeps every symbol as written, and the snapshot is unchanged.

`itemGlyphs(item, details, catalog)` in `packages/core/src/glyphs.ts` picks the [glyph table](ICONS.md#glyphs) entry of every character in the item's display name and lore, as written and as redrawn, and of every stat glyph its details use, so a page draws them without another lookup. An entry also carries a `colour` when every stat in the stat table that names its glyph with a colour gives the same one; a glyph that stats of different colours share, or that no stat names, has none. The colour comes from the stat table, not the lore, because the importer strips the lore's formatting codes. A catalog loaded without generated images has an empty glyph table, so `itemGlyphs` then returns nothing.

### Drops

A drop source's `mob` carries its drop table's `id`, the mob's item id and the table's tier as `<item id>__<tier>` (`mobId` in `packages/core/src/drops.ts`), and the mob's item id itself as `itemId`, which may have no item. Its `minCount` is 0 when a kill can drop none, as NEU's "Drop Count: x0-2" says; its percentage is then the roll's, not the odds of getting any. `dropOddsKind` tells how a drop's odds can be read, best first: a plain parsed percentage, a percentage with a qualifier such as "per hit", or odds the data doesn't give (a chance the importer could not read, or a count that can be zero). `dropSourcesFor` answers every drop source of an item, and `dropsOf` the other direction for a mob's own item: every drop source whose `mob.itemId` is the item, across all of the mob's drop tables. Both keep snapshot order. `sortDropSources` orders a list by its odds: plain before qualified before unknown, then by percentage, highest first, with ties going by mob level, lowest first and unlevelled last, then mob name and mob id. It keeps the sources' type, so the catalog's read-only records stay read-only.

### Item ways

`itemWays(catalog, id)` in `packages/core/src/ways.ts` answers how to get an item. It sorts the item's records into a fixed taxonomy without changing them, and adds a book's listed sources, which it reads from the lore. Every way belongs to one of two branches:

- **Obtain** is split into groups, and each group into methods.
  - **Activities:** Mob drops, Slayers, Dungeons, Kuudra, Crystal Nucleus, Glacite Mineshafts, Fossil Excavator, Gathering, Hunting, Garden visitors, Experimentation table, Contests and Mining events.
  - **Buy:** Bazaar and Auction House, NPC shops and trades, and Dark Auction.
  - **Open and break down:** Opening containers.
- **Make** is split by station: Crafting, Forging, Kat, Shard fusion and Enchantment Table. Each station carries a plannable flag (`PLANNABLE`). The flag is true when the same inputs always give the same output, on demand, as they do at all five. The Enchantment Table turns a plain book into a new catalog id, so it is Make, not Change.

The answer lists Obtain by group and Make by station, in that order, and every list is always present. `listWays(answer)` flattens it into one list in the same order, for a caller that iterates every way. An item without ways and an unknown id both answer every list empty, so "has a way" means `listWays(answer).length > 0`, and a caller tells an unknown id apart by looking the item up.

A way carries its place as `branch`, `group` (Obtain only) and `method`, the record it came from, unchanged and typed read-only because the catalog shares it with every caller, and a `tags` list: `MakeTagSchema` for Make ways and `ObtainTagSchema` for Obtain ways, so a gate can only appear on an Obtain way. Narrowing on `method` gives the record's type once `isListedWay` has set listed sources aside, so a way lifted out of the answer still says where it belongs.

Tags are derived from the records, and nothing is stored. A way whose recipe takes an earlier tier of its output is tagged `upgrade`: a lower pet rarity, a lower minion tier or a lower book level, in the output's [family](#families). An upgrade is never Change, because each tier and level is its own catalog id. A Make way and a Buy way can both carry it: an NPC offer that takes an earlier tier, such as the tier XII minions sold for tier XI, is an upgrade too.

An Obtain way is tagged with what gates it: `when` names an event it is open during, and `mayorPerk` names a perk that must be active. A gate names a perk, not a mayor, because a mayor holds only some perks per term and the minister adds one. `packages/core/src/events.ts` keeps the tags in one hand-kept map over a drop's requirement lines, the dropping mob's kind, as its name states it, and an NPC offer's seller. A listed source's gates are instead in its row of the source table, described under the records below. The map:

- **A drop source's requirement lines:** "- Jerry's Workshop" and "- Spooky Festival" are those events, and "the Year of the Pig event." is the Year of the Pig. "- Fishing Festival" is the Fishing Festival perk.
- **The dropping mob's kind:** every drop of a Mythological Creature, as the mob's name marks it, needs the Mythological Ritual perk, because those creatures spawn only from the burrows it opens. NEU's "- Griffin" requirement line marks only some of them, so the name is the key.
- **An NPC offer's seller.** Most gates cover a whole shop:
  - `BINGO_NPC` opens for Bingo, and `FEAR_MONGERER_NPC` for the Spooky Festival.
  - `TYASHOI_ALCHEMIST_NPC` and `VARGUL_NPC` open for The Great Spook.
  - `EINARY_NPC`, `SHERRY_NPC`, `TERRY_NPC` and `FROZEN_ALEX_NPC` open for Jerry's Workshop.
  - `DOUG_NPC` opens under Chivalrous Carnival.
  - `PIG_SHOP_NPC`, `LUKAS_THE_AQUARIST_NPC` and `AGNES_NPC` open for the Years of the Pig, Seal and Witch.
  - `BAKER_NPC` opens for the New Year Celebration.

  `BRYNMOR_NPC` is gated per offer: `FIESTA_FLASK` and the Packrat Shard need Mining Fiesta, and his other offers are always open.

The map leaves out gates that rest on the wiki alone or that sources contradict: `FEAST_BAKER_SCOTT_NPC`'s feast, `LIZ_NPC`'s Stock Exchange and Einary's December-only talismans. A seller with an unlock condition rather than a time, such as `GREGORY_NPC` during a dragon fight, has no tag. `ways.committed.test.ts` fails when a mapped seller, offer or line no longer occurs in the snapshot, so a renamed NPC can't silently drop its tag.

`EVENTS` holds every event the map or the source table uses, each with its clock and, where a primary source settles it, its period. A period is a rule, never a computed next time:

| Event                                                                                             | Clock    | Period                                                                                                                    |
| ------------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------- |
| Jerry's Workshop                                                                                  | SkyBlock | Late Winter 1 to Late Winter 31, the end of the year; a real-December opening is reported but unsettled, and not modelled |
| Bingo                                                                                             | Real     | The 1st of each month at 00:00 `America/New_York`; the length differs by kind, and only Hypixel's API gives it            |
| Year of the Pig                                                                                   | SkyBlock | The whole year when `year % 12 == 11`                                                                                     |
| Spooky Festival, New Year Celebration, Year of the Seal, Year of the Witch, Raffle of the Century | SkyBlock | Not settled                                                                                                               |
| The Great Spook                                                                                   | Real     | Not settled; a yearly window from mid or late October into early November, set anew each year                             |

The SkyBlock clock runs 20 real minutes per SkyBlock day, 31 days per month, and 12 months per year (`SKYBLOCK_MONTHS`). Computing when an event next opens is out of scope.

The records map as follows:

- Craft, forge and Kat recipes go to their stations.
- NPC offers and trades go to Buy, as one method, in snapshot order. They stay recipe kinds in the snapshot, so "recipe kind" and "Make station" are not the same list.
- Each drop source goes to an activity by the first of these rules it matches, in `sortDropSources` order within each:
  1. **Dungeons:** a note starting `Chest Price:`, mob lore with a `Health (MM)` line, or a mob with any drop table named `(Master)` or `(Master Mode)`. Floor-boss chest odds are per chest roll, not per kill, which is why they leave Mob drops.
  2. **Slayers:** a mob id ending `_<digit>_BOSS`, or mob lore matching `Miniboss … Quest`.
  3. **Glacite Mineshafts:** a mob requirement naming them, as the corpses' does.
  4. **Gathering:** a mob requirement starting "Tree Gifts are bundles". A tree gift is earned by cutting a tree down, not by opening an item.
  5. **Opening containers** (under Open and break down): the `GREEN_GIFT`, `RED_GIFT`, `WHITE_GIFT`, `PARTY_GIFT` and `SEAL_TREAT_BAG` tables.
  6. **Mob drops:** everything else.

  "Mob lore" is the lore of the mob's own item record, joined with spaces. Lore is prose NEU editors write by hand, so `ways.committed.test.ts` checks named mobs and that no drop table splits across activities whenever the snapshot is refreshed. Kuudra and the other activities that listed sources fill hold no drops, because no drop source belongs to them. The rules miss `SNIPER_MONSTER` and the five mineshaft mobs, whose records don't name their place; NEU's `panorama` field would, but importing it is a snapshot schema change. An attribute shard's drops stay where the rules put them, because its Hunting way already states that fact.

- Each line of a levelled book's source block gives a listed source, a record holding only the source's name, when its level range covers the book's level. The block is the first `Source:` or `Sources:` heading down to the next blank line. Its lines are bulleted with the range last, ` - Catacombs (I-V)`, or start with the range, `I-V: SkyMart`, where a trailing comma carries the range onto the next line's name.

  `SOURCE_PLACES` in `packages/core/src/sources.ts` gives every source name, exactly as the lore writes it, its method, and optionally the catalog ids it names and its gates. The import fails on a block line that doesn't parse or names a source the table lacks, in or out of the book's level range, so a new name in the block is classified by hand and never dropped. A listed source follows the structured ways of its method. A line makes no way in three cases:
  - **Upgrade items**, such as Severed Hand, apply to a tool and raise an enchantment there, not on a book.
  - **A row's ids** already state the way, when the book has a drop from one of those mobs or an offer from that NPC.
  - **A Make › Crafting row**, when the book has any craft. Most collection lines are such crafts; the collection is the recipe's unlock.

  Bazaar and Auction House holds only listed sources until a market import adds prices to it. A row naming an NPC takes that seller's gate. `isListedWay` tells a listed source from the records its method otherwise holds.

- An attribute shard has at most one Hunting way, holding its hunting lines, and at most one Shard fusion way, holding its fusing lines and its ID and Chameleon origin pairs as separate lists. Each pair gives both shards' ids with the amount the Fusion Machine takes.

`OBTAIN_GROUPS` and `MAKE_STATIONS` list the taxonomy in order, so a caller can derive a flat list of ways from them. `ItemWaysSchema` and `WaySchema` describe the answer, and the model exports one schema per recipe kind (`CraftRecipeSchema` to `TradeRecipeSchema`) for contracts that nest a single kind.

The taxonomy holds only methods the snapshot has data for. A method that never occurs would still be a union member that every switch must handle. The game's other ways wait here until an import fills them:

- **Activities:** Greenhouse, and Quests and milestones.
- **Buy:** Player trades, Shen's Auction and Stonks Auction.
- **Passive:** Minions and Composting.
- **Open and break down:** Salvaging and the Draconic Altar.
- **Make:** Smelting, Brewing, Anvil (book combining), Runic Pedestal (rune fusion, not plannable because it can fail and still consume a rune) and Armor prestige.
- **Change**, which keeps the item and gives it new properties, such as reforges, enchantments and stars.

New mechanics are classified by these rules:

- A distinct activity with its own loot table gets its own method. Anything else folds into Gathering, Mob drops, Hunting or NPC shops and trades.
- Make produces a new catalog id, where each tier and level is its own id. That is why Kat upgrades and book combining are Make. Change keeps the id.
- Currencies such as Bits, Copper, Gems, Chocolate, Motes and medals are costs at a shop, not ways to get an item.
- Collections, skills and commissions are unlock requirements, not ways.

### Earlier steps

Two lookups in `packages/core/src/earlier-steps.ts` reach one step back from an item's own recipes, so a page can plan a forge's or a Kat upgrade's earlier steps from one answer:

- `forgedInputsOf(catalog, recipes)` answers the forge recipes of the item inputs of the given forges, one level deep. Each input counts once, in the order the inputs first appear, and the item's other recipe kinds are ignored.
- `katChainOf(catalog, recipe)` walks a pet's Kat chain down from one of its Kat recipes. Each step's pet input is its item cost in the output's pet family at a lower rarity (`petInputOf`), and the walk continues from that pet's first Kat recipe. It answers the upgrades lowest first, ending with the given recipe, and the NPC offers for the lowest pet. A lower recipe without a pet input ends the chain above it. Without a recipe or a pet input, both lists are empty. `KatChainSchema` describes the answer.

### Plans

`itemPlan(catalog, id, count)` in `packages/core/src/plan.ts` answers the whole of "how do I get this item?": the steps to take, the materials they stop at, and the totals. `count` defaults to 1. An unknown id throws an error naming it, and a count that is not a whole number of at least 1 throws a `RangeError`. So does a plan whose counts or station time would leave the safe-integer range, rather than answer with rounded numbers. `ItemPlanSchema` describes the answer:

- **Steps**, inputs first and the item last, each item once. A step holds the item, its chosen way, how many the plan needs, the runs that takes (the count over the recipe's output count, rounded up), its item inputs and its currency costs for every run together, its coins and station time (the recipe's duration times its runs), the recipe's `unlockText` as its requirement, and the item's other ways, unexpanded.
- **Materials**, the items no step makes, each with its count and every way to get it. An empty list means the data knows no way.
- **Totals** of coins, each currency, and station time.

A currency is an item whose lore has NEU's placeholder line `Used for NEU NPC-Shops`: Copper, Bits, Gems, Motes, Pelts, North Stars, the powders, Anita's medals and others, 22 in all. Shops take them as item costs, and the plan totals them beside coins. A currency never gets a step and is never a material, except when it is the item planned: planning Motes gives no steps and Motes as the only material, with its ways. This also keeps the exchanges between Anita's medals out of every plan.

A way expands only when it is a Make way on a plannable station or a Buy way (an NPC offer or trade), its recipe is complete, and its costs are fixed. A trade cost with a range (`maxCount` above `count`) is not fixed. Two rules keep loops out:

- **Unpacking ways are skipped.** An unpacking way has a single item cost entry, and that item can be made or bought from the way's output. Entries are counted, not ids, so a block's nine-slot recipe packs rather than unpacks. That is why `DIAMOND` plans as a material instead of as "unpack a diamond block".
- **No way that takes an item the plan is still breaking down is chosen.** This is a safety net for loops the first rule misses.

Each item gets one way, by the first of these rules that gives one. Without market prices, the plan cannot compare a craft with a purchase, so the order is fixed:

1. **A coins-only NPC offer.** The plan assumes a player buys what an NPC sells for coins rather than crafting it, even where the craft's inputs cost less. Among several, the plan takes the one costing the fewest coins for the item's whole demand, so one `ARROW` comes from the Weaponsmith and 64 from Jax. On a tie, the first in snapshot order wins, which sorts by seller id. An offer with a `when` or `mayorPerk` tag counts only when nothing always open replaces it: no ungated coins-only offer, and no Make recipe whose inputs each have an ungated way. `PACKED_ICE` is bought from Sherry, during Jerry's Workshop, because its craft needs `ICE`, which only Sherry and event mobs give.
2. **A Make recipe**: the first in ways order whose item inputs each have an ungated way, then the first whose inputs all have a known way, which a currency always has. When no recipe qualifies, it takes the first eligible one. This keeps `PIGGY_BANK` from planning as the repair of a broken bank that nothing produces.
3. **An offer with item or currency costs**, only when it is the item's one eligible offer. Offers with identical costs count as one, and an ungated one among them is taken. When the offers differ, the item is a material listing them: `EMERALD` has 30 villager trades, and picking the first would plan millions of logs.

Otherwise the item is a material.

An item's demand from every step that needs it, at any depth, is merged before its runs are rounded, so an intermediate reached twice is rounded once. Coins and durations are the snapshot's base values. The plan models no pet level, forge slots, parallel steps or NPC purchase limits, and its totals are requirements, not a shopping list.

### Search

`search(query, limit, offset, filter)` answers `{ rows, nextOffset }`. A row is `{ kind: 'item', item }` with an item summary, or `{ kind: 'family', key, members, target? }` with the matching members of one [pet, minion or enchanted book family](#families), each a summary with its `family`. Rows come best match first, skipping `offset` rows. `nextOffset` is the offset of the next page, or `null` when no rows remain. A query of nothing but whitespace, underscores and hyphens matches nothing, and so does a `limit` of zero or less.

The kind of match decides the order, strongest first: the whole name, a prefix, a whole word, the start of a word, the initials, anywhere in the name, a misspelt word, then the letters in order. The last two kinds count only when nothing that passes the filter holds the query as written, so "mayor" lists the mayors and not Maxor, Taylor or Minotaur, while "witer" or "juju bow" (whose words are not adjacent in Juju Shortbow) still finds something. A misspelling may be no edits away under five letters, one edit from five to eight, and two from nine; an edit adds, removes or changes a letter, or swaps two adjacent ones, so "mithirl" finds Mithril. Without the length limit, "rod" would match every name containing "of".

Within one kind, the closer match comes first: for a prefix, the shorter name; for a word or substring, the earlier position; for initials, the fewer initials left over; for a misspelling, the fewer edits, then the longer start shared with the query, so "witer" puts Wither before Winter and Water. The kind always outranks closeness. Equal matches order by shown display name, then id. Case is ignored, each run of whitespace, underscores and hyphens reads as one space, and apostrophes are dropped, so "divans drill" and "giants sword" match Divan's Drill and Giant's Sword as written. The source display name, the shown display name and the id are all matched, and an id match ranks just below the same match on a name.

The filter's `categories` keeps only items in any of them, and its `rarities` keeps only items of any of the picked rarities, so Epic and Legendary together are alternatives. An item must pass both, so Legendary with `pet` keeps only legendary pets. A list left out or empty keeps every item. Filtering happens before ranking groups items into rows and before the page is cut, so pages stay full.

Each item's summary is built, and its names and id are lower-cased and split into words and initials, once, when the catalog is built, and held for that catalog's lifetime. Every item that passes the filter is scored on each call; `pnpm bench:search` measures how long that takes.

## Families

A pet exists once per rarity, a minion once per tier, and an enchanted book once per level, so search groups them. `familyTags` in `packages/core/src/family.ts` decides membership once, when the catalog is built, from each item's own record:

- **Pets.** The importer sets an item's `petType` to the `type` in its NBT `petInfo`, and only when the raw display name also starts with the `[Lvl {LVL}]` placeholder. A `;n` id suffix proves nothing on its own: enchanted books, runes, attribute shards and potions use it too. An item is a pet member when `petType` equals its id before the `;`, the suffix is 0 to 5, and its rarity is the one the suffix stands for (0 Common to 5 Mythic). The family key is `pet:<type>`.
- **Minions.** An id `<X>_GENERATOR_<n>` and a display name `<X> Minion <numeral>` must name the same tier. The family key is `minion:<X>`.
- **Enchanted books.** An id `<ENCHANTMENT>;<level>` named "Enchanted Book", whose lore opens with "Combinable in Anvil", a blank line, then the in-game name and level ("Dragon Tracer V" for `AIMING;5`). The ids are no names: title-casing them gets about a third of the enchantments wrong (`AIMING` is Dragon Tracer, `ULTIMATE_CHIMERA` is Chimera, yet `ULTIMATE_WISE` is Ultimate Wise), and NEU has no id-to-name table. The family key is `book:<ENCHANTMENT>`, its name is that line without the level, and its members order by the id's level. Levels are Roman numerals except `SCUBA`'s above level 1, which the game writes as digits ("Scuba 2"). An enchantment with one level in the snapshot is an ordinary row that still carries its name ("Telekinesis I"). The generic `ENCHANTED_BOOK` has no level and is no member. `pnpm items:import` fails, naming the book, when a levelled book's lore breaks this layout, so a changed source format cannot silently rename every book.

A family needs at least two members in the snapshot. One whose members disagree on the base name or repeat a variant is left out whole, and so is every item that fails a check; such items stay ordinary rows. Families do not use NEU's `constants/` files: they lag the item records and chain distinct pets such as the four wisps. The importer reads one file there, `constants/petnums.json`, and only for [pet values](#pet-values), which the item records do not hold. Some pets' lore names no rarity, so the importer takes a recognized pet's rarity from `petInfo.tier` when the lore gives none. A recipe's earlier-tier input is its item cost in the output's family at a lower order (`earlierTierInputOf`), which marks the recipe as an upgrade. For a Kat recipe that input is its pet input (`petInputOf`, which answers for pets only), so a pet's Kat chain can be walked down one rarity at a time.

A search groups the matching members of one family into one row, placed where the best member ranked, with the members in variant order: rarity for pets, tier for minions, level for books. A query can name one pet or minion variant with a **variant word**: a pet rarity, written in full or as a prefix of at least three letters (`leg`, `myth`, `unc`), or a minion tier as a number or a Roman numeral (`3`, `iii`; of single letters only `v` and `x`). A query needs exactly one such word and at least three other characters, since a letter or two would match nearly every family. Search then ranks the query twice: as typed, and without the word. Every family whose name or id matches the rest as written or by its initials, not through a misspelling or scattered letters, and that has the named variant comes first, whole, with that member as its `target`. The query's own matches outside those families follow. So `leg bee` leads with the whole Bee family and targets the Legendary Bee, and `mithril 3` targets Mithril Minion III. A family row also carries a `target` when the query is one member's id or a name no other member shares, such as `bee;4`, `acacia minion v` or `dragon tracer v`. A page shows a family with a target open, with that member highlighted, and every other family closed, so `bee` leaves the Bee family closed. A family with a single matching member is an ordinary item row. Grouping happens before paging, so `offset` counts rows and a family never spans two pages.

`familyVariants` describes the variants present, never implying absent ones. A pet family reads as its number of rarities (`3 rarities`), since its row names the lowest and highest in a rarity column. Minion tiers and book levels run together, and a gap splits them (`I – III, V` when tier IV is absent); book levels read as the lore writes them (`I – 5` for Scuba).

## Pet values

Pet lore is a template: the Rare Armadillo reads "Defense: +{DEFENSE}" and "Every {0} seconds". The values come from NEU's `constants/petnums.json`, because the item records hold only the placeholders; it falls under the same MIT licence as the rest of the repository. For each pet and rarity it gives every placeholder's value at level 1 and at level 100: a named placeholder such as `{DEFENSE}` is a key of `statNums`, and a numbered one such as `{0}` an index into `otherNums`. An entry with `stats_levelling_curve: "101:200:1"`, today the Legendary Golden, Jade and Rose Dragon, stands for levels 101 to 200 instead, and the pet has none of those values below level 101.

The importer reads a pet's petnums name and rarity from its id: `ARMADILLO;2` is `ARMADILLO` at `RARE`, the suffix counting from 0 for Common through 5 for Mythic to 7 for Special and 8 for Very Special, as the Phoenix has. Every item whose display name or lore holds a placeholder other than `{LVL}` gets `petLevels`: `{ min, max, values }`, where `min` and `max` are the level range, 1 to 100 or the curve's, and `values` maps each placeholder's name without braces (`DEFENSE`, `0`) to `{ atMin, atMax }`, its values at both ends. Only the placeholders the item uses are stored, and the lore keeps them as written. The import is rejected, naming the item, when one of its placeholders has no value in its pet's entry at its rarity, and, naming the pet and rarity, when a petnums entry is used by no item or has a levelling curve of another shape. Both checks catch the item records and petnums drifting apart, which would otherwise show raw placeholders or drop values silently. The pinned revision resolves all 1,487 placeholder uses on its 320 pet items.

An item's details carry the same levels as `pet`. The value at level L is `atMin + (atMax − atMin) × (L − min) / (max − min)`, the straight line NEU uses, computed unrounded by `petValueAt` in `packages/core/src/pet.ts`; each end gives the data's value exactly. A value is a bare number, so the lore supplies its sign and unit: "+{DEFENSE}" reads "+200". Choosing the level and rounding the value are left to the page.

## Stat table

The snapshot's `stats` table maps each stat name to how the game marks it: an optional `glyph`, one code point, and an optional `colour`, a Minecraft colour code from `0` to `f`. The importer derives it from NEU's lore in `packages/importer/src/stat-table.ts`, and writes it with its names in UTF-16 code unit order, so the same input gives the same text. The loader rejects an unknown colour code, and any stat glyph that the glyph table lacks.

- **Names.** Every label that `itemDetails` reads as a stat from any imported item is a name, Breaking Power included. A name with neither glyph nor colour still has an entry, `{}`.
- **Colour.** The importer reads each stat line in raw lore, before formatting codes are stripped. A line written `§7<Name>: §<code><value>` gives its code; a line of another form, and `Breaking Power N`, gives none. A stat takes the code most of its lines give, so a stat with any such line has a colour whether or not it has a glyph. Each line that gives another code is listed in `skipped`, naming the stat, its code and the code chosen. A tie for most common fails the import, naming the stat and the tied codes.
- **Glyph.** Names are matched in stripped lore text, case-sensitively, taking the longest name that starts at each position, and only when no letter follows it, so `❣ Health Regen` counts for Health Regen and not for Health. A character counts when it directly precedes the name, with at most one space between them. In order of precedence, a stat's glyph is:
  1. the pack glyph, a private-use character in the [glyph table](ICONS.md#glyphs), that most often precedes its name;
  2. for a `<member> Fortune` stat listed in `FORTUNE_FAMILIES`, its family stat's pack glyph, such as Farming Fortune's for Melon Slice Fortune; the member keeps its own colour;
  3. otherwise the font symbol that most often precedes its name: a character outside the private-use area that the glyph table draws from Minecraft's own font, such as `☯` for the Wisdoms.

  A tie for most common pack glyph or font symbol fails the import, naming the stat and the tied characters. A `<member> Fortune` stat with no pack glyph that `FORTUNE_FAMILIES` does not list gets no glyph and is listed in `skipped`.

`FORTUNE_FAMILIES`, exported from `stat-table.ts`, maps each member to its family stat, one line per member: crops to Farming Fortune, Mangrove, Fig and Helix to Foraging Fortune, and Ore, Block, Gemstone and Dwarven Metal to Mining Fortune. When Hypixel adds a crop, metal or gemstone whose fortune the pack draws no glyph for, the next import lists it in `skipped` with a reason that names the member; add one line for it beside the others of its family and re-import.

Stat entries in `skipped` have the kind `stat`: one for each stat line whose colour the majority overrules, and one for each fortune left without a glyph. The file is the item file of that line, or the first file that has the fortune.
