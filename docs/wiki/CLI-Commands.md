# CLI commands

Install the command with `npm install --global @r0cksolid/emerald-cli`. It needs Node 26 or later. Every command takes `--help`.

## Naming an item

Most names need no quotes, even with several words. Capitals and hyphens don't matter, and you can leave out apostrophes:

```sh
emerald ways aspect of the end
emerald ways divans drill
emerald ways sharp 7
emerald ways bat leg
```

The last two show the shortcut for enchanted books, minions and pets: the name, then a level or a rarity.

If a name fits more than one item, the command stops and lists them, so you can run it again with the id:

```text
emerald ways: "melon" names 2 items:
  Melon  BUILDER_MELON
  Melon  MELON_BLOCK
```

Put quotes around a name with brackets or an id with a `;`, such as `emerald ways "necrons blade (unrefined)"` or `emerald ways "BEE;4"`, because your shell gives those characters a meaning of their own. A name you type with its apostrophe needs them too. When two items only differ in being starred, the plain name means the one without the star.

A misspelt name gets suggestions, but the command never picks one for you. If you aren't sure of a name, use `emerald search`, which forgives typos.

An exact id always wins, so `CARROT` is the item with that id, Carrots, while `carrot` is the item named Carrot.

## `emerald search`

```sh
emerald search leg bee --limit 1
```

```text
Bee  pet family
  Bee  BEE;0  Common
  Bee  BEE;1  Uncommon
  Bee  BEE;2  Rare
  Bee  BEE;3  Epic
> Bee  BEE;4  Legendary
  Bee  BEE;5  Mythic
more: --offset 1
```

Each line has the name, then the id. Pets, minions and enchanted books are grouped, and `>` marks the one you asked for. `--limit` sets how many results to show (25 by default), and `--offset` skips ahead.

## `emerald ways`

```sh
emerald ways enchanted diamond
```

```text
Enchanted Diamond  ENCHANTED_DIAMOND

Activities › Mob drops
  Miner Skeleton Lv 11 · Deep Caverns: 100%, ×1
  Miner Zombie Lv 13 · Deep Caverns: 100%, ×1
  Miner Skeleton Lv 14 · Deep Caverns: 100%, ×1
  Miner Zombie Lv 15 · Deep Caverns: 100%, ×1

Make › Crafting
  160 × Diamond · Requires: Diamond III
  160 × Block of Diamond · makes 9 · Requires: Diamond III
```

Words in brackets after a way are conditions, such as an event or a mayor's perk. `[upgrade]` means the recipe takes a lower version of the same item. A chest's percentage is its chance before any bonuses, and the coins after it are what it costs to open.

## `emerald plan`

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

- **The second line** totals the coins, currencies and station time of the steps. It doesn't price the materials.
- **Needs** lists what you must have unlocked.
- **Gather** lists what to collect or buy, with the first places to get each. `emerald ways` shows the rest. `no known way` means the data has no source for it.
- **Steps** are in the order to do them.

For a realistic forge time, add `--slots 7` with your number of Forge slots. With it you can also pass `--quick-forge 10` for your Quick Forge level, and `--cole` while Cole's Molten Forge perk is active.

To work through a plan while you play, open it in the [interactive mode](Interactive-Mode): run `emerald` and enter `refined diamond x2`.

## `emerald greenhouse`

```sh
emerald greenhouse duskbloom
```

```text
Duskbloom  DUSKBLOOM

Layout
  A A B
  B * C
  C D D

Plants
  *  Duskbloom  DUSKBLOOM · on farmland
  A  Moonflower  MOONFLOWER · on farmland
  B  Shadevine  SHADEVINE · on farmland
  C  Sunflower  DOUBLE_PLANT · on farmland
  D  Dustgrain  DUSTGRAIN · on farmland

Input mutations
  Shadevine  emerald greenhouse SHADEVINE
  Dustgrain  emerald greenhouse DUSTGRAIN
```

`*` is where the mutation appears. **Input mutations** are plants you have to spawn first, each with the command for its own layout.

## `emerald slayer`

```sh
emerald slayer zombie --xp 12000
```

```text
Revenant Horror  zombie
8,000 XP to Zombie Slayer 6, from 12,000 XP (Zombie Slayer 5)

  Tier 1      5 XP  1,600 bosses  3,200,000 coins
  Tier 2     25 XP    320 bosses  2,400,000 coins
  Tier 3    100 XP     80 bosses  1,600,000 coins
  Tier 4    500 XP     16 bosses    800,000 coins
  Tier 5  1,500 XP      6 bosses    600,000 coins
```

Each row is a choice: the bosses of that tier alone that reach the level. Name a slayer by its word, such as `zombie`, or by its boss, such as `sven packmaster`.

- `--xp` is the slayer XP you have. If you only know your level, use `--from 5` instead, which counts from the start of that level.
- `--level` is the level to reach, the next one by default.
- `--tier` shows one tier only.

Mayor perks that raise the XP or lower the cost aren't counted.

## `emerald xp`

```sh
emerald xp healer --from 34
```

```text
3,300,000 XP to Healer 35, from 9,959,640 XP (Healer 34)
```

It works for `catacombs`, `healer`, `mage`, `berserk`, `archer` and `tank`, with the same `--xp`, `--from` and `--level` as `emerald slayer`.

## `emerald config`

```sh
emerald config levels number
```

Writes levels as `Acacia Minion 12` instead of `Acacia Minion XII` from now on. `emerald config levels roman` goes back. To change one command only, add `--levels number` to it.
