# @r0cksolid/emerald-cli

The `emerald` command answers how to get a Hypixel SkyBlock item from a terminal: it finds items, lists every way to get one, plans the steps, materials and totals to make it, shows the Greenhouse layout that spawns a mutation, counts the bosses and cost to reach a slayer level, and counts the XP to a Catacombs or class level. It reads the item snapshot that ships with `@r0cksolid/emerald-core` and needs no network access.

## Install

```sh
npm install --global @r0cksolid/emerald-cli
emerald --help
```

The package installs one command, `emerald`, and depends on `@r0cksolid/emerald-core` at the same version for its snapshot.

## Commands

```sh
emerald search refined diamond
emerald ways refined diamond
emerald plan refined diamond --count 2
emerald greenhouse duskbloom
emerald slayer zombie --xp 12000
emerald xp healer --from 34
emerald config levels number
```

- `emerald search <query>...` finds items by name or id, typos included, taking all its words as one query, and prints each row's shown name, then its id and, unless it is a plain item, its category, such as `Hyperion  HYPERION`. A pet, minion or enchanted book family prints its name, then one line per member with its shown name, id and rarity, and a variant word such as `leg` in `emerald search leg bee` marks the member it names with `>`. `--limit <n>` (default 25) and `--offset <n>` (default 0) page through the rows; when more rows follow, the last line names the `--offset` that shows them.
- `emerald ways <item>...` prints every way to get an item, grouped as Obtain (activities, buying, opening containers) and Make (crafting, forging, Kat, shard fusion, the Enchantment Table, the Anvil, brewing), each with its costs, notes and tags, such as `[upgrade]` or the event that gates it. The title gives the item's shown name and its id, once when they are the same, and the ways name items by their shown names, such as `160 × Lapis Lazuli`. A book's Enchantment Table row says `on gear, not as a book`, since the Table enchants no plain book, and an item no way gives says so first. A name another item anywhere in the snapshot shares is followed by what tells them apart, so an item reads the same in every way: a pet's rarity, such as `Bat · Legendary`, or else the id, such as `Adaptive Belt  ADAPTIVE_BELT`. A way that reads exactly like another under the same heading, such as one offer from two NPCs of one name, is printed once. The Catacombs' reward chests that hold the item are printed one floor and mode a line, each chest with its chance without bonuses and what it then costs to open, such as `Floor I: Obsidian 2.8571% (5,250,000 coins)`. Kuudra's chests are printed one tier a line in the same way. A way that leads with an NPC or a mob names its island after it, such as `Sanger · Torrhus Canyon: 500,000 coins`, when the data has one. A mob's island is one the item data shows it on: for a mob found in many places, such as a sea creature, it is one of them.
- `emerald plan <item>...` leads with the answer. Under the item, one line gives the plan's coins, currencies and station time, at the snapshot's base values (what the steps require, not a shopping list), and how many steps and materials it has. **Needs** lists each step's unlock requirement once, in step order. **Gather** puts each material the steps stop at on one line: its count, its name and its first way, as its method and up to two of that method's sources, such as `Mob drops: Enderman, ⊙ Seer +N more`, and for a collected item an NPC also sells, what buying it instead would cost and from whom; `emerald ways <name>` lists every way. **Steps** numbers the steps, inputs first, each led by its verb (Craft, Forge, Buy … from, Trade for, Upgrade with Kat, Combine, Fuse), with its runs when they differ from its count, what it takes, its tags and its requirement. A fuse step names the pair it fuses, and under it, each led by `or`, the shard's other cheapest pairs with what a run gives and what one output costs in shards. A section with nothing in it is left out. `--count <n>` (default 1) plans for that many. `--slots <n>` adds the forge time of the plan's forge steps for a Forge with that many slots, right after the station time, such as `1h station time, 32m forge time (7 slots, −47.5%)`; `--quick-forge <n>` (default 0) sets the Quick Forge level and `--cole` counts Cole's Molten Forge perk, both only with `--slots`. The percentage is their reduction, to one decimal, left out when it is 0, and a plan with no forge step prints no forge time. The forge time is an upper bound, as [`forgeTime`](https://github.com/R0ckSolidSoftware/emerald-libs/blob/dev/packages/core/src/forge-time.ts) states. The forge flags apply to text output only, so `--json` with them is a usage error; call `forgeTime` on the plan instead.
- `emerald greenhouse <mutation>...` prints how to spawn a Greenhouse mutation: a grid of the plants to place around it, a legend naming each plant, by name then id, and the surface it stands on, and the input mutations, each with the command that shows its own layout. Its title gives the mutation's shown name and its id. A mutation with a special rule, such as Lonelily, prints the rule instead. An item that is not a mutation exits 1.
- `emerald slayer <slayer>...` prints how many bosses of each tier take a slayer to a level, and what starting them costs: a row per tier with its XP per boss, the bosses and their cost, such as `Tier 4  500 XP  200 bosses  10,000,000 coins`. The argument is a slayer's id, the word the game's requirements use, such as `zombie` in Zombie Slayer 7, or its boss's name, such as `sven packmaster`, with or without capitals; anything else exits 1 and lists the slayers. It starts from `--xp <n>` (default 0), the slayer XP already earned, with or without commas, such as `12,000`, or from `--from <level>`, the start of that level, which overstates what is left for a player partway through it; giving both is a usage error. The title names the level it starts in, such as `8,000 XP to Zombie Slayer 6, from 12,000 XP (Zombie Slayer 5)`. `--level <n>` is the level to reach, by default the next one, or the highest once that is reached. `--tier <n>` prints only that tier's row; it applies to text output only, so `--json` with it is a usage error. Riftstalker Bloodfiend's bosses cost Motes, and its rows say so. The rows are base values, as [Slayers](../../docs/ITEMS.md#slayers) describes: every tier is listed, including one the player can't start yet, and no perk that raises a kill's XP or lowers its cost is counted.
- `emerald xp <curve>` prints the XP to reach a level of Catacombs or a dungeon class (`healer`, `mage`, `berserk`, `archer` or `tank`), which all level on the Catacombs curve. It reads as `emerald slayer` does, without the boss line: it starts from `--xp <n>` (default 0), which takes commas too, or from the start of the level `--from <level>` gives, and aims for `--level <n>`, or else the next level, such as `913,962 XP to Catacombs 35, from 12,345,678 XP (Catacombs 34)` for `--xp 12345678`. Levels past 50 go on as far as the XP can be counted exactly, as [Catacombs levels](https://github.com/R0ckSolidSoftware/emerald-libs/blob/dev/docs/ITEMS.md#catacombs-levels) explains. A level already reached says so, and any other curve name exits 2.
- `emerald config levels [roman|number]` prints or saves how runes, enchanted books and minions write their level: `Acacia Minion XII` or `Acacia Minion 12`.

`ways`, `plan` and `greenhouse` take an item by its id or its name, as several words without quotes. The argument names the item of the first of these rules that matches any:

1. an item's id, written exactly, such as `CARROT`, alone or after its shown name, as the commands print an item whose name another item shares, such as `Adaptive Belt  ADAPTIVE_BELT`;
2. a pet as the commands print it when another item shares its name: its shown name, a `·` and its rarity, with or without capitals, such as `wolf · epic` for the Epic Wolf;
3. a shown name, written in the level style the command uses, with or without capitals, apostrophes and hyphens, such as `aspect of the end`, `sharpness vii` or `divans drill`. A name several items have, such as `melon`, names none of them, except that a name an item shares only with its starred version names the unstarred one: `adaptive belt` is `ADAPTIVE_BELT`, not `STARRED_ADAPTIVE_BELT`;
4. an item's id with or without capitals, such as `hyperion` for `HYPERION`;
5. a pet, minion or enchanted book family and one variant word, as `emerald search` marks with `>`, such as `sharp 7` for Sharpness VII or `bat leg` for the Legendary Bat. A query whose words fit two families, such as `fire 2`, names neither.

So `carrot` names Carrot (`CARROT_ITEM`), not Carrots, whose id is `CARROT`. In the rules after the second, a `·` reads as a space, so `bat · leg` still names the Legendary Bat.

Anything else exits 1 and lists, by name and id, up to five items the argument could mean: the items that share the name, the family members it fits, or the search's best matches. A misspelling or the start of a name, such as `termin`, is suggested but never picked, since a plan for the wrong item looks just like a plan for the right one. Every id the commands print can be passed straight back. `emerald --help` lists the commands, then its options, then one example of each command, such as `emerald plan terminator`, then the exit codes, and `emerald --version` prints the installed version. `emerald <command> --help` prints the command's examples right after its usage line, then its argument and options. Each command except `config` also takes `--snapshot <dir>`, which loads another snapshot directory instead of the packaged one, a relative path being taken from the current directory, and `--levels <roman|number>`, which overrides the saved level style for one run.

`emerald plan refined diamond --count 2` prints:

```text
2 × Refined Diamond  REFINED_DIAMOND
16h station time · 3 steps · 1 material  (base values)

Needs
  Diamond III · Diamond VII · HotM 2

Gather
  102,400  Diamond  Gathering: Mining
  Every way to get one: emerald ways <name>

Steps
  1. Craft 640 Enchanted Diamond ← 102,400 Diamond  Requires: Diamond III
  2. Craft 4 Enchanted Diamond Block ← 640 Enchanted Diamond  Requires: Diamond VII
  3. Forge 2 Refined Diamond ← 4 Enchanted Diamond Block · 16h  Requires: HotM 2
```

## Interactive mode

Bare `emerald` in a terminal opens an interactive mode, a quest log. A palette asks what you want to make: type a name, add `x2` for more, and press Enter. An item opens as a quest: its plan as a checklist, one row per item, with the coins, steps and station time left. **Needs** lists each step's unlock requirement once, as `emerald plan` does. **Gather** lists the materials and currencies, and **Make, in order** the steps, each after its inputs, with the quest's item last. Each row names the steps it is for, and a step with a requirement carries a `⚑`; selecting it names the requirement on the line under the checklist, before what the step takes. A window too short for all of Needs shows what fits and how many more there are, or leaves the section out. A gathered material shows its skill and, when an NPC sells it, the price of buying the rest. You tick rows off as you go, and the totals drain. A tick means you have that item, so what it is made from is no longer needed for it: a row that only ticked steps need reads as covered, and a row that an unticked step still needs part of shows what is left of it, such as `9,600× Enchanted Mithril of 12,192`. Ticking an item you already own, such as the Beacon III of a Beacon V quest, leaves only the upgrade from it. `remaining` in [`src/interactive/quest.ts`](src/interactive/quest.ts) owns the rule.

When you have only part of what a row needs, type how many you have. The first digit opens a number field in the selected row, over the number entered before, and Enter saves it. Type it in full or shortened as the game shows it, such as `6,553,600` or `137.1k`. The row then shows what is left, such as `◐ 28× Raw Chicken of 128`, with `100 in hand` on its second line, and whatever only it needs shrinks to match. Typing as many as the row needs, or more, ticks it, and typing 0 clears the number. The number is what you have in hand now, so lower a material's once you craft with it. Ticking a row keeps the number entered before, and unticking it brings that number back. Every screen names items as `emerald ways` does, each in its rarity's colour.

Quests are kept between runs, saved after every key that changes one, so closing the window loses nothing. With nothing typed, the palette lists what you opened before, latest first, each quest in progress with how far it has come, such as `3/28`, and Enter resumes it with its ticks and numbers. A quest with only a number entered is in progress too, but only rows you have in full count towards the `3`. Quests in progress stay listed; of everything else, only the latest few do. The same item at another count is a quest of its own, since a tick means having as many as that count needs: `terminator x2` never touches the ticks of `terminator x1`, and `terminator` alone resumes whichever is in progress, the latest if both are. `r` then Enter starts a quest over by unticking every row and clearing every number; any other key cancels. That is also how to abandon a quest: with nothing ticked or entered, it drops off the list as you open others.

The quests, and the XP you enter on a level page, live in `quests.json`, beside [the settings file](#settings). Two windows can be open at once: each saves only what you change in it, and shows what the other saved from its next key on. A palette keeps its rows still while you move through it, and shows the other window's quests once you are back on its first row with nothing typed, or open it again. Starting a quest over leaves the rows the other window ticked or entered a number for since, and says so. Nothing locks the file, though: when both windows save at once, each having read it before the other wrote it, the later save replaces what the earlier one changed. A tick or number for an item that a newer snapshot takes out of the plan is dropped when the quest is resumed, a number that now covers its row becomes a tick, and a quest for an item the snapshot no longer has is kept in the file but not listed. A quest for an item no known way gives any more is kept too, and the palette lists the item's page instead. If the file can't be read, the mode opens without the saved quests and never writes over it: the title line warns you, and quitting prints the file's path and the reason. Once you fix, move or delete it, the next key saves what you ticked or entered meanwhile, as it does after a save that failed. CLI 0.5.0 can't read a file this version has saved, and treats it the same way.

Not everything is made. A mob opens a page of its drops, best odds first, and the shards hunted from it, one row per method; each of its variants is a tab, with a drop table of its own, even when the data gives it no drops, and with its level in the title and its island at the start of its Where line. Its Health line is the variant's, by the community wiki, and a dungeon mob's names each floor: `F7` is Floor VII, and `M7` the same in Master Mode. A mob whose health the wiki doesn't settle has no such line. An NPC opens a page of its island, with its coordinates when known, and what it sells, and an item with no known way a page of what it is used in. A Greenhouse mutation opens a page of its layout, drawn as `emerald greenhouse` draws it: the grid and the surface its own slot needs, then one row per plant with its letters, its surface and whether it is itself a mutation. Each kind of plant draws its letters in a colour of its own, in the grid and in its row. A mutation with a special rule states the rule instead. Enter on a page's row opens that item, so an input mutation opens its own layout, and an item with a quest in progress resumes it.

Each slayer, Catacombs and each dungeon class has a page too, which counts what is left to a level from the XP you enter. The palette finds it by its name: a slayer's id, name or boss, such as `wolf`, `wolf slayer` or `sven packmaster`, or `catacombs` or a class, such as `mage`. An exact name lists the page first, above the items and mobs the query finds. Part of one, from its first word or a later one, lists it right below the top result once you have typed three letters, so `cata` finds Catacombs and `slayer` all six slayers. A misspelt name finds no page. A query with a count, such as `wolf x2`, finds no such page.

- **A slayer** takes your total XP, as the game's slayer menu shows it, and lists each tier with how many of its bosses reach the level and what they cost. Each row counts bosses of that tier alone. Enter opens the tier's boss.
- **Catacombs or a class** takes your level and the XP into it, as the game's Catacombs menu shows them. XP beyond what the level needs rolls over into the next ones, so if you know only your total, leave the level at 0 and type it on **XP into it**, the row the page opens on: `12,345,678` becomes level 34 with 2,386,038 into it. Digits go into the selected row: a level on **Level** and **Reach**, and the XP on **XP into it**. Changing the level keeps the XP into it, up to one short of what that level needs. A **Reach** you are already at or past becomes the next level, and a level past the last one the page counts to becomes that one.
- **The floors of Catacombs**, normal and Master Mode, are listed below its goal. **Runs** is how many runs of that floor alone reach the level. A number with a `~`, such as `~5,000`, is the community wiki's base XP for a run, before your score and bonuses, so its runs are usually more than you need. Type what one run gives you instead, in full or as `45k`; typing 0 brings the wiki's number back. A floor the wiki states none for shows dashes until you type one. The table scrolls in a small window, and shortens the names to `F7` and `M7` when long numbers need the room, then leaves out the thousands separators. While you type a very long number, the runs make way for it.

**Reach** starts at the next level each time you open a page, and ← / → changes it. A slayer at its highest level says so and lists no bosses; the Catacombs curve goes on past level 50, as in `emerald xp`. The XP you enter is kept for the next run: one total for each slayer, Catacombs and class, and what a run gives for each floor. `emerald slayer` and `emerald xp` don't read it, so a script gets the same answer every time.

| Key               | Palette                             | Quest                                     | Page                                 |
| ----------------- | ----------------------------------- | ----------------------------------------- | ------------------------------------ |
| Typing, Backspace | Edits the query, including `q`      | Shortcuts below; `q` quits                | `q` quits                            |
| ↑ / ↓, PgUp, PgDn | Choose a row                        | Move through the checklist                | Move through the rows                |
| ← / →             | Pick a family's variant             |                                           | Pick the mob's variant, or a level   |
| Enter             | Open the row                        | Show the row's ways in an overlay         | Open the row                         |
| Space or `x`      | Types                               | Tick the row off, or back on              |                                      |
| `0`–`9`           | Types                               | Enter how many of the row's item you have | Enter an XP or level on a level page |
| `r`, then Enter   | Types, then opens the row           | Start the quest over                      |                                      |
| Ctrl+K            | Clear the query                     | Open the palette                          | Open the palette                     |
| `/`               | Types                               | Open the palette                          | Open the palette                     |
| Esc               | Close it, or clear it with no quest | Go back, or open the palette              | Go back, or open the palette         |
| Ctrl+C            | Quit                                | Quit                                      | Quit                                 |

While a number field is open, on a quest or a level page, it takes digits, one decimal point and, last, one `k` for thousands or `m` for millions, in either case, so `k` no longer moves up. Commas and anything else that doesn't fit are ignored. A number that isn't whole is rounded down when saved, so `1.2345k` is 1,234 and `137.1` without a suffix is 137. Backspace deletes the last character, and Ctrl+W or Ctrl+U everything. Enter saves the number, or changes nothing when nothing is left in the field, and Esc or quitting drops it. A key that moves the selection or changes a level, or Ctrl+K, saves it first.

Home and End jump to the first or last row. Outside the palette, `j` / `k` and `h` / `l` also do what ↑ / ↓ and ← / → do, and `g` / `G` what Home / End do. In the palette, Ctrl+W deletes the query's last word and Ctrl+U all of it. In a window too small to draw in, only the keys that quit do anything.

The ways overlay opens with how many of the item the plan needs and how the plan gets it, then how many are left when ticks have reduced it. It then lists every way to get the item, a shard's fusion options, its up to three cheapest pairs, each with the shards one output costs by chance, paid and guaranteed, and the pair the plan fuses marked as planned, and what uses the item. ↑ / ↓, PgUp / PgDn and Home / End move over its rows, scrolling through one taller than the window. Enter opens what the selected row names, and the overlay's last line says what that is: a mob, on the drop table the row is about, an NPC, an ingredient, a shard, or an item this one is used in. When a row names several, ← / → picks one, such as an ingredient of a recipe. A slayer boss named without a tier opens at its highest, which drops the most. A mob named by its variant, such as Exalted Sphinx, opens on that variant, the first one named when there are several. A row that names nothing else, such as a collection, opens nothing. Esc from what you opened comes back to the same row, and Esc or `q` closes the overlay.

The mode runs on the alternate screen and restores the terminal when it exits, including after an error. Without a terminal on both stdin and stdout, bare `emerald` prints usage and exits 2, so a script never lands in it.

## Scripts and agents

The commands never prompt, and apart from colour their output does not change when a terminal is attached.

- Only the result goes to stdout, or the help that `--help` asks for. Errors go to stderr, one line each; a usage error adds a line pointing to the command's `--help`, an unknown command is followed by the usage, and an argument that names no one item is followed by one line per candidate.
- `--json` prints one JSON document, exactly the answer of the `@r0cksolid/emerald-core` query behind the command: `ItemCatalog.search`, `itemWays`, `itemPlan`, `catalog.greenhouse.layoutFor`, `slayerGoal` or `levelGoal`. `emerald ways --json` prints an array of ways. Errors stay text on stderr even then.
- Text is coloured when stdout is a terminal that supports colour. `NO_COLOR` turns colour off. `FORCE_COLOR` forces it on, even when stdout is piped, and takes precedence over `NO_COLOR`. `--json` is never coloured.
- The exit code is 0 on success, 1 when the request can't be answered, such as an argument that names no item or an unreadable snapshot, and 2 on a usage error, such as a missing argument, an unknown option or an option value out of range. A search that matches nothing prints nothing and exits 0.
- Output follows the saved level style, so pass `--levels` to pin a script's output.

## Settings

The one setting is the level style. Runes, enchanted books and minions write their level as the game does, such as `Acacia Minion XII`, until `emerald config levels number` saves digits instead, such as `Acacia Minion 12`; `emerald config levels roman` goes back, and `emerald config levels` prints the current style. The saved style applies to the interactive mode and to every command's text and `--json` output, unless `--levels` overrides it for one command, which then doesn't read the settings file. Every other name and all lore stay as the game writes them.

`emerald config` saves its settings in `emerald/settings.json` under `$XDG_CONFIG_HOME` when that is an absolute path, otherwise under `%APPDATA%` on Windows, otherwise under `~/.config`. `emerald config --help` prints the path. A missing file means the defaults. A file that can't be read as settings fails any command that reads it, and the interactive mode, with one line naming it. A command given `--levels` doesn't read it, nor do `--help` and a usage error, and `emerald config levels <style>` replaces it.

## Requirements

Node 26 or later (`"engines": { "node": ">=26" }`).

## Licence

The code is MIT, copyright R0ck Solid Software (`LICENSE`). The command bundles its JavaScript dependencies, whose licences are in `dist/THIRD-PARTY-NOTICES.txt`. The item data comes from `@r0cksolid/emerald-core`'s snapshot, which stays under its sources' terms, some of them non-commercial; that package's README credits each source.

This package is not affiliated with or endorsed by Hypixel or Mojang. It is not an official Minecraft product.
