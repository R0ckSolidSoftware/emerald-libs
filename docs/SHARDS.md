# Attribute shards

Attribute shards, the Fusion Machine rules the core applies to them, and the shard records in the snapshot. The rest of the snapshot and its refresh are in [Item catalog](ITEMS.md).

Attribute shards are items whose main ways in, hunting and the Fusion Machine, are not in NEU's item files. Their facts come from [SkyShards](https://github.com/Campionnn/SkyShards), which `pnpm items:import` reads the way it reads NEU: a fresh shallow clone of the default branch's HEAD in the same run, with the revision and commit date recorded in the meta and its MIT licence kept as `LICENSE.skyshards`. `--recorded` fetches the recorded revision instead, as it does for NEU. The importer reads three files, and only these fields:

- `src/desc.json`: each shard's `title` and `how_to_hunt`, the Attribute Menu's text as rich-text segments.
- `public/fusion-properties.json`: `category`, `family`, `fuse_amount`, `synthesized`, `chameleon`, `recipe_type`, `input1` and `input2`, plus `name`, read only to resolve recipe tokens.
- `public/fusion-data.json`: each shard's `type`, its Attribute Menu tab.

The same files also hold fusion results, origins and pair lists. The importer never reads them, because they follow the wiki's "+3" ID rule, which the game disproves (see the rules below). The flags it does read, synthesizable, Chameleon-able and `GENERIC_PLUS`, were checked in the Fusion Machine wherever sources disagreed, and were right every time. For shard facts, the importer reads only NEU's `constants/attribute_shards.json`, for each shard code's item id and ability name; a shard's item, drops and shops come from NEU's item files like any other item's. NEU's families in that file are stale, so the record takes SkyShards'.

## Import checks

SkyShards is an app's data files, not a published dataset, so the import is rejected when its data stops matching, leaving the committed snapshot untouched. The error names the shard, or the file or repeated value when no single shard is at fault. The import fails when:

- a file is missing or does not fit the shape the importer reads;
- the three SkyShards files and NEU do not list the same shard codes;
- a shard name, code or item id appears twice;
- a menu title differs from NEU's ability name;
- a record does not fit the model, such as a tab that is none of the ten;
- a recipe mixes `&` and `|`, or has a token that resolves to nothing;
- a shard has a recipe but no "Fusing" line in its menu text, or the reverse;
- a recipe type is set on a shard with no recipe;
- a shard's item is not in the import. The fusion engine's results depend on every shard, so dropping one would silently change other shards' answers.

## The shard record

`snapshot.shards` holds one record per shard, lowest rarity first, then lower number. A record holds:

- the item id and the menu code, such as `R27`, and the rarity and number the code spells;
- the category, families and tab;
- the input amount, how many of the shard one fusion consumes: 1 for Chameleon, 2 or 5 for the rest;
- the flags synthesizable and Chameleon-able;
- the Special recipe, if any;
- the menu's lines as plain text in game order, with obfuscated segments, control characters and the leading "- " dropped, in two lists: `fusingLines`, the lines starting "Fusing", which word the Special recipe, and `huntingLines`, every other line.

Only facts are stored, never fusion results.

A Special recipe is imported structured, from `input1` and `input2`, not parsed from the menu's English. Each input is a requirement: all of its tokens (`&`) or any of them (`|`), and an empty requirement accepts any shard. A token is tried as a shard name ("Bunbun Shard", resolved to that shard's item id), a rarity, a rarity with `+` for "or higher", a category, a tab and a family, in that order, so "Combat" reads as the category. Earthworm's recipe, for example, takes the Bug family and the Mining tab. A recipe's `GENERIC_PLUS` flag lives inside it, so the flag cannot exist without a recipe.

## Fusion rules

`createFusion` in `packages/core/src/fusion.ts` computes what the Fusion Machine offers for a pair of shards, and the catalog builds it when it is created. Every rule below was confirmed in the Fusion Machine on 2026-10-18, and outputs are listed in the machine's order. A pair is offered at most three shards, never an input or a repeat.

- **Chameleon.** When either input is Chameleon, the machine offers the other input's next three numbers and nothing else. The j-th number missing from that rarity takes number j of the next rarity. A slot is skipped when its shard is not Chameleon-able or is an input, and a pair with nothing left is refused.
  - Chocobun `C48` with Chameleon gives Foxtrot `C49`, then Bramble `U1` and Tide `U2` for the missing `C50` and `C51`.
  - Tenebris with Chameleon gives Blizzard and Tempest. Chameleon itself is next in line, but an input is never offered.
  - Chameleon with Moltenfish is refused, because Doomspiral, Macaw and Shinyfish are not Chameleon-able.
- **Special.** Every Special recipe the pair meets, in either order, comes next. Recipes without `GENERIC_PLUS` come first, highest rarity first, then lower number. `GENERIC_PLUS` recipes follow all of them in the same order.
  - Flash with Crow gives Harpy, then Boreal Owl, two Specials of one rarity, before its ID result Howling Spirit.
  - Phanpyre with Sylvan gives Grove, then Dreadwing, a Rare `GENERIC_PLUS` Special after a Common one, then Beaconmite.
  - Fly with Packrat gives Earthworm, Grove and Rat. Packrat meets Earthworm's Mining requirement through its tab.
- **ID.** A shard's ID result is the next higher-numbered shard of the same rarity and category that is a valid target: synthesizable, with no Special recipe or a `GENERIC_PLUS` one. The wiki's rule, the number three higher, is wrong.
  - Revenant `R27` × 2 gives Folf `R28`, where "+3" predicts Skeletor. Folf × 2 gives Skeletor.
  - Chocobun × 2 gives Firefox, where "+3" predicts nothing.
  - Taurus × 2 gives Lord Jawbus, stepping over Moltenfish, which has a Special recipe, and Shinyfish, which is not synthesizable.
  - Woodlouse `U67` × 2 gives Maggot, then Packrat `U73`, stepping over Red Panda `U70`, which is not synthesizable. This also shows that Packrat is.
- **Which inputs decide.** Inputs of different categories offer both ID results, highest rarity first, then lower number. With the same category, only the result of the higher rarity counts, then of the higher number, whatever the slot.
  - Grove with Mist gives Phanpyre, then Cod.
  - Fly with Grove gives Mudworm in both orders.

A Chameleon output gives 1, a Special 2 and an ID result 1. Pure Reptile's chance to double an output is not modelled.

The engine also answers the reverse question for one shard, which the catalog's `shardOf` returns: its record, its ID origins and its Chameleon origins, each origin as a pair of the origin and its partner. An ID origin is listed with one pair the engine confirms offers the shard as its ID result: the origin with itself, or else its first partner by priority. An origin no pair confirms is left out, because no pair in the machine shows it. A Chameleon origin is paired with Chameleon. The index is built from each shard's own results, never from a table of every pair, and takes tens of milliseconds for every shard.

The catalog's `shards` lists every shard record in record order. Its `fusionsInto` answers the complete reverse question: every pair the machine offers a shard for, with the output's kind and count, each pair once. It lists what `shardOf` leaves out: every partner of an ID origin, and every pair the machine offers a Special for. It is empty for a shard nothing fuses into and for any other item. Its answer comes from a table of every unordered pair, self-pairs included, which is enough because a pair gives the same outputs in either order. Each pair's inputs, and the pairs themselves, are in record order: lowest rarity first, then lower number. The engine sorts the records itself, so the order doesn't depend on how the snapshot lists them. On the committed snapshot the table holds about 132,000 outputs across the 314 shards something fuses into and takes a few tens of milliseconds to build, so the catalog builds it on the first call, not when it loads, and keeps it.

## Choosing a fusion

A plan gets every attribute shard by its cheapest route (see [Plans](ITEMS.md#plans)): hunting it, paying for it, or fusing it. A route costs the shards it consumes per output, counted in three tiers:

- **Guaranteed** shards are hunted every time: caught with a Lasso, Fishing Net or Pocket Black Hole, or taken from Hunting Traps.
- **Paid** shards are ones the planner's other rules give a step: bought for coins, traded or crafted.
- **Chance** shards come from Charm, from Salts, which only raise Charm's odds, and from every other Obtain way, such as a Kuudra drop, since its text can't show it is guaranteed.

A shard's own cost is one shard in the best tier its always-open ways reach, or none when it has no such way. A fusion's cost per output is each input's amount times that input's cost, summed over both slots and divided by the output's count, for each tier. A self-pair takes its input amount in both slots. Fewer chance shards always wins, so 20 trapped shards beat one charmed shard. Then fewer paid shards wins, so a fusion of shards hunted every time beats buying, whatever it costs in coins, while buying beats Charm. Then fewer shards in all wins, and then the earlier pair in record order. A shard takes a fusion only when it costs less than its own way, so a shard hunted every time is never fused, since every fusion costs at least two shards per output, and it is hunted even when an NPC sells it.

The planner solves every shard at once from `fusionsInto`, once per catalog. Shards with a way of their own start at its cost and the rest start with no route. Each pass recomputes every shard from all its pairs until no cost changes. Every cost is positive, and every committed fusion takes at least as many of each input as it gives, so a fusion costs strictly more per output than either input, compared tier by tier. No route takes the shard it makes, so every route is a tree, each pass settles one more level of every tree, and the passes end; a committed test fails if a refresh breaks that. On the committed snapshot 116 shards plan as fusions, including the 80 that can only be fused, 18 are bought, traded or crafted, and the solve takes three passes.
