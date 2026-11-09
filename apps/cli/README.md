# @r0cksolid/emerald-cli

The `emerald` command answers how to get a Hypixel SkyBlock item from a terminal: it finds items, lists every way to get one, plans the steps, materials and totals to make it, and shows the Greenhouse layout that spawns a mutation. It reads the item snapshot that ships with `@r0cksolid/emerald-core` and needs no network access.

## Install

```sh
npm install --global @r0cksolid/emerald-cli
emerald --help
```

The package installs one command, `emerald`, and depends on `@r0cksolid/emerald-core` at the same version for its snapshot.

## Commands

```sh
emerald search refined diamond
emerald ways REFINED_DIAMOND
emerald plan REFINED_DIAMOND --count 2
emerald greenhouse DUSKBLOOM
emerald config levels number
```

- `emerald search <query>...` finds items by name or id, typos included, and prints each row's id, shown name and category. A pet, minion or enchanted book family prints one line per member, and a variant word such as `leg` in `emerald search leg bee` marks the member it names with `>`. `--limit <n>` (default 25) and `--offset <n>` (default 0) page through the rows.
- `emerald ways <item-id>` prints every way to get an item, grouped as Obtain (activities, buying, opening containers) and Make (crafting, forging, Kat, shard fusion, the Enchantment Table), each with its costs, notes and tags, such as `[upgrade]` or the event that gates it.
- `emerald plan <item-id>` prints the steps that make an item, inputs first, then the materials those steps stop at, each with its ways, then the total coins, currencies and station time. An attribute shard, as a step or a material, also lists up to three fusion options, its cheapest pairs, each with the shards one output costs, by chance, paid and guaranteed; a fused shard's first is marked as the pair the plan takes. `--count <n>` (default 1) plans for that many.
- `emerald greenhouse <mutation-id>` prints how to spawn a Greenhouse mutation: a grid of the plants to place around it, a legend naming each plant and the surface it stands on, and the input mutations, each with the command that shows its own layout. A mutation with a special rule, such as Lonelily, prints the rule instead.
- `emerald config levels [roman|number]` prints or saves how runes, enchanted books and minions write their level: `Acacia Minion XII` or `Acacia Minion 12`.

Every id the commands print can be passed straight to `emerald ways` or `emerald plan`. `emerald <command> --help` lists a command's options. Each command except `config` also takes `--snapshot <dir>`, which loads another snapshot directory instead of the packaged one, and `--levels <roman|number>`, which overrides the saved level style for one run.

`emerald plan REFINED_DIAMOND --count 2` prints:

```text
2 × REFINED_DIAMOND  Refined Diamond

Steps
  1. 640 × ENCHANTED_DIAMOND · Crafting, 640 runs
     102,400 × DIAMOND
     Requires: Diamond IV
  2. 4 × ENCHANTED_DIAMOND_BLOCK · Crafting, 4 runs
     640 × ENCHANTED_DIAMOND
     Requires: Diamond VIII
  3. 2 × REFINED_DIAMOND · Forging, 2 runs
     4 × ENCHANTED_DIAMOND_BLOCK · 16h
     Requires: HotM 2

Materials
  102,400 × DIAMOND
    Activities › Gathering
      Mining collection
    Make › Crafting
      1 × DIAMOND_BLOCK · makes 9

Totals, at base values
  Station time: 16h
```

Bare `emerald` in a terminal opens an interactive mode: type an item's name and it opens as a checklist of its plan, which you tick off as you go. A mob opens a page of its drops, an NPC a page of what it sells, and a Greenhouse mutation a page of its layout, whose input mutations open their own. Without a terminal on both stdin and stdout, bare `emerald` prints usage and exits 2.

## Scripts and agents

The commands never prompt, and apart from colour their output does not change when a terminal is attached.

- stdout carries only the result, or the help that `--help` asks for. Usage errors and other errors go to stderr, one line per error.
- `--json` prints one JSON document, exactly the answer of the `@r0cksolid/emerald-core` query behind the command: `ItemCatalog.search`, `itemWays`, `itemPlan` or `greenhouseLayout`.
- Text is coloured when stdout is a terminal that supports colour. `NO_COLOR` turns colour off. `FORCE_COLOR` forces it on, even when stdout is piped, and takes precedence over `NO_COLOR`. `--json` is never coloured.
- The exit code is 0 on success, 1 when the request can't be answered, such as an unknown id or an unreadable snapshot, and 2 on a usage error. A search that matches nothing prints nothing and exits 0.
- Output follows the saved level style, so pass `--levels` to pin a script's output.

## Settings

`emerald config` saves its settings in `emerald/settings.json` under `$XDG_CONFIG_HOME` when that is an absolute path, otherwise under `%APPDATA%` on Windows, otherwise under `~/.config`. `emerald config --help` prints the path. A missing file means the defaults.

## Requirements

Node 26 or later (`"engines": { "node": ">=26" }`).

## Licence

The code is MIT, copyright R0ck Solid Software (`LICENSE`). The command bundles its JavaScript dependencies, whose licences are in `dist/THIRD-PARTY-NOTICES.txt`. The item data comes from `@r0cksolid/emerald-core`'s snapshot, which stays under its sources' terms; that package's README credits each source.

This package is not affiliated with or endorsed by Hypixel or Mojang. It is not an official Minecraft product.
