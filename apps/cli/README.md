# @r0cksolid/emerald-cli

Find out how to get any Hypixel SkyBlock item, from your terminal. The `emerald` command searches items, lists every way to get one, and plans the steps, materials and coins to make it. It works offline.

## Install

```sh
npm install --global @r0cksolid/emerald-cli
```

It needs Node 26 or later.

## Try it

```sh
emerald plan refined diamond --count 2
```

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

To tick that list off while you play, run `emerald` on its own and enter `refined diamond x2`. The interactive mode turns a plan into a checklist and remembers your progress.

## Commands

| Command                             | What it answers                                          |
| ----------------------------------- | -------------------------------------------------------- |
| `emerald search leg bee`            | Which items match, typos included                        |
| `emerald ways hyperion`             | Every way to get an item                                 |
| `emerald plan terminator --count 2` | The steps, materials, coins and time to make it          |
| `emerald greenhouse duskbloom`      | The plants to place around a Greenhouse mutation         |
| `emerald slayer zombie --xp 12000`  | How many bosses to the next slayer level, and their cost |
| `emerald xp healer --from 34`       | The XP to the next Catacombs or class level              |
| `emerald config levels number`      | Writes levels as `12` instead of `XII` from now on       |

Most names need no quotes, and capitals don't matter. Put quotes around anything with an apostrophe, brackets or a `;`, such as `emerald ways "necron's blade (unrefined)"`. If a name fits several items, the command usually lists them with their ids, and you can pass an id instead, such as `emerald ways "BEE;4"`. Add `--help` to any command for its options, or `--json` to any but `config` for output a script can read.

## Guides

- [CLI commands](https://github.com/R0ckSolidSoftware/emerald-libs/wiki/CLI-Commands): each command, with its output explained
- [Interactive mode](https://github.com/R0ckSolidSoftware/emerald-libs/wiki/Interactive-Mode): quests, level pages and every key
- [Scripting with the CLI](https://github.com/R0ckSolidSoftware/emerald-libs/wiki/Scripting-with-the-CLI): JSON, exit codes and colour
- [Upgrading from 0.6.0](https://github.com/R0ckSolidSoftware/emerald-libs/wiki/Upgrading-from-0.6.0)

To use the same answers from your own code, install [`@r0cksolid/emerald-core`](https://www.npmjs.com/package/@r0cksolid/emerald-core).

## Licence

The code is MIT, copyright R0ck Solid Software (`LICENSE`). The command bundles its JavaScript dependencies, whose licences are in `dist/THIRD-PARTY-NOTICES.txt`. The item data comes from `@r0cksolid/emerald-core`'s snapshot, which stays under its sources' terms, some of them non-commercial; that package's README credits each source.

This package is not affiliated with or endorsed by Hypixel or Mojang. It is not an official Minecraft product.
